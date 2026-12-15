import { Timestamp } from "firebase-admin/firestore";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST as archivePost } from "@/app/api/archive/route";
import { POST as feedbackPost } from "@/app/api/feedback/route";
import { POST as mePost } from "@/app/api/me/route";
import { DELETE as taskDelete, PATCH as taskPatch } from "@/app/api/tasks/[id]/route";
import { ARCHIVED_MESSAGE } from "@/lib/api/errors";
import { ARCHIVED_TASK } from "@/lib/tasks/taskStore";
import { fakeAdmin, requestWithToken } from "../auth/fakeAdmin";

vi.mock("@/lib/firebase/admin", async () => (await import("../auth/fakeAdmin")).fakeAdmin.module);
vi.mock("@/lib/config/env", async () => {
  const { fakeEnv } = await import("../auth/fakeAdmin");
  return { getServerEnv: () => fakeEnv };
});
vi.mock("@/lib/ai/provider", () => ({ generateFeedback: vi.fn() }));

const past = Timestamp.fromDate(new Date("2026-09-20T18:29:00Z"));

function request(token: string | undefined, method: string, body?: unknown): Request {
  const headers: Record<string, string> = token ? { authorization: `Bearer ${token}` } : {};
  if (body !== undefined) headers["content-type"] = "application/json";
  return new Request("http://localhost/api/x", { method, headers, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) });
}

async function archive(token: string | undefined, body: unknown = { label: "Batch 2026" }) {
  const response = await archivePost(request(token, "POST", body));
  return { status: response.status, body: (await response.json()) as Record<string, unknown> };
}

const taskCtx = (id: string) => ({ params: Promise.resolve({ id }) });

function student(uid: string, fields: Record<string, unknown> = {}) {
  fakeAdmin.tokens.set(uid, { uid, email: `${uid}@college.ac.in`, email_verified: true, name: uid });
  fakeAdmin.users.set(uid, {
    name: uid,
    email: `${uid}@college.ac.in`,
    role: "student",
    onboarded: true,
    rollNo: `ROLL-${uid}`,
    branch: "CSE",
    showOnLeaderboard: true,
    ...fields,
  });
}

function task(id: string, status: string) {
  fakeAdmin.collection("tasks").set(id, {
    title: `Task ${id}`,
    type: "resume",
    description: "d",
    dueAt: past,
    status,
    maxAttempts: 3,
    createdBy: "m1",
    createdAt: past,
    updatedAt: past,
  });
}

beforeEach(() => {
  fakeAdmin.reset();
  const staff = (role: string) => ({ name: role, email: `${role}@college.ac.in`, role, onboarded: true, showOnLeaderboard: false });
  fakeAdmin.tokens.set("mentor", { uid: "m1", email: "ansh@college.ac.in", email_verified: true });
  fakeAdmin.tokens.set("viewer", { uid: "v1", email: "boss@college.ac.in", email_verified: true });
  fakeAdmin.users.set("m1", staff("mentor"));
  fakeAdmin.users.set("v1", staff("viewer"));
  student("alice");
  student("waiting", { pendingApproval: true });
  student("gone", { removed: true });
  task("t1", "published");
  task("t2", "draft");
  fakeAdmin.collection("studentStats").set("alice", { name: "alice", tasksDue: 1, showOnLeaderboard: true });
  fakeAdmin.collection("taskStats").set("t1", { submittedCount: 1, notSubmittedUids: [] });
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

describe("POST /api/archive — who may archive (T52a)", () => {
  it("401 without a token, 403 for viewers and students; nothing changes", async () => {
    expect((await archive(undefined)).status).toBe(401);
    expect((await archive("viewer")).status).toBe(403);
    expect((await archive("alice")).status).toBe(403);
    expect(fakeAdmin.collection("tasks").get("t1")).toMatchObject({ status: "published" });
    expect(fakeAdmin.users.get("alice")?.archivedBatch).toBeUndefined();
  });

  it("400 for a missing or blank label", async () => {
    expect((await archive("mentor", {})).status).toBe(400);
    expect((await archive("mentor", { label: "  " })).status).toBe(400);
  });
});

describe("POST /api/archive — what it does (T52a)", () => {
  it("archives every task and every approved, active student; pending, removed and staff stay", async () => {
    const result = await archive("mentor", { label: " Batch 2026 " });
    expect(result).toEqual({ status: 200, body: { archived: { label: "Batch 2026", tasks: 2, students: 1 } } });
    for (const id of ["t1", "t2"]) expect(fakeAdmin.collection("tasks").get(id)).toMatchObject({ status: "archived", archivedBatch: "Batch 2026" });
    expect(fakeAdmin.users.get("alice")).toMatchObject({ archivedBatch: "Batch 2026", archivedBy: "m1" });
    for (const uid of ["waiting", "gone", "m1", "v1"]) expect(fakeAdmin.users.get(uid)?.archivedBatch).toBeUndefined();
  });

  it("moves the student's stats to archivedStudentStats and keeps the archived task's stats", async () => {
    await archive("mentor");
    expect(fakeAdmin.collection("studentStats").has("alice")).toBe(false);
    expect(fakeAdmin.collection("archivedStudentStats").get("alice")).toMatchObject({ name: "alice", tasksDue: 1, archivedBatch: "Batch 2026" });
    // The recompute after archiving neither deletes the archived task's stats nor recreates the student's.
    expect(fakeAdmin.collection("taskStats").get("t1")).toEqual({ submittedCount: 1, notSubmittedUids: [] });
  });

  it("running it again archives only what is new since", async () => {
    await archive("mentor");
    student("next");
    task("t3", "published");
    const again = await archive("mentor", { label: "Batch 2027" });
    expect(again.body).toEqual({ archived: { label: "Batch 2027", tasks: 1, students: 1 } });
    expect(fakeAdmin.users.get("alice")).toMatchObject({ archivedBatch: "Batch 2026" });
    expect(fakeAdmin.collection("tasks").get("t1")).toMatchObject({ archivedBatch: "Batch 2026" });
    expect(fakeAdmin.users.get("next")).toMatchObject({ archivedBatch: "Batch 2027" });
  });
});

describe("after archiving (T52a)", () => {
  it("an archived student is refused by every API route but /api/me, which keeps them archived", async () => {
    await archive("mentor");
    const feedback = await feedbackPost(request("alice", "POST", { taskId: "t1", content: "x" }));
    expect(feedback.status).toBe(403);
    expect(await feedback.json()).toEqual({ error: ARCHIVED_MESSAGE });

    const me = await mePost(requestWithToken("alice"));
    expect(me.status).toBe(200);
    expect(((await me.json()) as { profile: Record<string, unknown> }).profile).toMatchObject({ archivedBatch: "Batch 2026", role: "student" });
    expect(fakeAdmin.users.get("alice")).toMatchObject({ archivedBatch: "Batch 2026" });
  });

  it("archived tasks cannot be edited, published or deleted (409)", async () => {
    await archive("mentor");
    for (const body of [{ title: "New title" }, { status: "published" }]) {
      const response = await taskPatch(request("mentor", "PATCH", body), taskCtx("t1"));
      expect(response.status).toBe(409);
      expect(await response.json()).toEqual({ error: ARCHIVED_TASK });
    }
    const deleted = await taskDelete(request("mentor", "DELETE"), taskCtx("t1"));
    expect(deleted.status).toBe(409);
    expect(fakeAdmin.collection("tasks").get("t1")).toMatchObject({ status: "archived", title: "Task t1" });
  });

  it("a mentor cannot archive a task through PATCH", async () => {
    const response = await taskPatch(request("mentor", "PATCH", { status: "archived" }), taskCtx("t1"));
    expect(response.status).toBe(400);
    expect(fakeAdmin.collection("tasks").get("t1")).toMatchObject({ status: "published" });
  });

  it("a student archived earlier who is now a mentor is not refused", async () => {
    await archive("mentor");
    fakeAdmin.users.set("alice", { ...fakeAdmin.users.get("alice"), role: "mentor" });
    expect((await archive("alice", { label: "Batch 2027" })).status).toBe(200);
  });
});
