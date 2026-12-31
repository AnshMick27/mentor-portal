import { Timestamp } from "firebase-admin/firestore";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST as archivePost } from "@/app/api/archive/route";
import { DELETE as contestDelete } from "@/app/api/contests/[id]/route";
import { POST as resultPost } from "@/app/api/contests/[id]/result/route";
import { POST as contestPost } from "@/app/api/contests/route";
import { POST as bookPost } from "@/app/api/meetings/[id]/book/route";
import { POST as cancelPost } from "@/app/api/meetings/[id]/cancel/route";
import { DELETE as slotDelete, PATCH as slotPatch } from "@/app/api/meetings/[id]/route";
import { POST as slotsPost } from "@/app/api/meetings/route";
import { fakeAdmin } from "../auth/fakeAdmin";

vi.mock("@/lib/firebase/admin", async () => (await import("../auth/fakeAdmin")).fakeAdmin.module);
vi.mock("@/lib/config/env", async () => {
  const { fakeEnv } = await import("../auth/fakeAdmin");
  return { getServerEnv: () => fakeEnv };
});

function request(token: string | undefined, body?: unknown): Request {
  const headers: Record<string, string> = token ? { authorization: `Bearer ${token}` } : {};
  return new Request("http://localhost/api/x", { method: "POST", headers, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
}
const ctx = (id: string) => ({ params: Promise.resolve({ id }) });
type Handler = (request: Request, context: ReturnType<typeof ctx>) => Promise<Response>;
const call = async (handler: Handler, token: string | undefined, id: string, body?: unknown) => (await handler(request(token, body), ctx(id))).status;

const HOUR = 3_600_000;
const slots = () => fakeAdmin.collection("meetingSlots");
function slot(id: string, hoursFromNow: number, fields: Record<string, unknown> = {}) {
  slots().set(id, {
    mentorUid: "m1", mentorName: "Ansh", date: "2026-01-01", minutes: 30, status: "open",
    startsAt: Timestamp.fromMillis(Date.now() + hoursFromNow * HOUR), ...fields,
  });
}
const bookedBy = (uid: string) => ({ status: "booked", studentUid: uid, studentName: uid, studentRollNo: "R1", topic: "Resume", bookedAt: Timestamp.now() });

beforeEach(() => {
  fakeAdmin.reset();
  const add = (uid: string, email: string, role: string, extra = {}) => {
    fakeAdmin.tokens.set(uid, { uid, email, email_verified: true });
    fakeAdmin.users.set(uid, { name: uid, email, role, onboarded: true, showOnLeaderboard: false, ...extra });
  };
  add("m1", "ansh@college.ac.in", "mentor");
  add("m2", "co@college.ac.in", "mentor");
  add("v1", "boss@college.ac.in", "viewer");
  add("alice", "alice@college.ac.in", "student", { rollNo: "R1", branch: "CSE" });
  add("bob", "bob@college.ac.in", "student", { rollNo: "R2", branch: "CSE" });
  add("old", "old@college.ac.in", "student", { archivedBatch: "Batch 2025" });
});

describe("contests", () => {
  const input = { kind: "weekly", number: 480, date: "2026-01-04" };
  const add = async (token: string | undefined, body: unknown = input) => (await contestPost(request(token, body))).status;

  it("only mentors add one, once", async () => {
    expect([await add(undefined), await add("alice"), await add("v1")]).toEqual([401, 403, 403]);
    expect([await add("m1"), await add("m2")]).toEqual([201, 409]);
    expect((fakeAdmin.collection("contests").get("weekly-480")?.startsAt as Timestamp).toDate().toISOString()).toBe("2026-01-04T02:30:00.000Z");
  });

  it("a student saves their own result and can correct it; nobody else can", async () => {
    await add("m1");
    const send = (token: string, body: unknown, id = "weekly-480") => call(resultPost, token, id, body);
    expect(await send("alice", { participated: true, solved: 2, rank: 9000 })).toBe(200);
    expect(await send("alice", { participated: true, solved: 3, rank: 5000 })).toBe(200);
    expect(fakeAdmin.collection("contestResults").size).toBe(1);
    expect(fakeAdmin.collection("contestResults").get("alice_weekly-480")).toMatchObject({ uid: "alice", solved: 3, rank: 5000 });
    expect([await send("m1", { participated: false }), await send("old", { participated: false })]).toEqual([403, 403]);
    expect([await send("bob", { participated: false }, "weekly-1"), await send("bob", { participated: false }, "a/b")]).toEqual([404, 404]);
    expect(await send("bob", { participated: true, solved: 2, rank: 1, uid: "alice" })).toBe(400);
  });

  it("refuses a result before the contest ends", async () => {
    fakeAdmin.collection("contests").set("weekly-9", { kind: "weekly", number: 9, startsAt: Timestamp.fromMillis(Date.now() - HOUR) });
    expect(await call(resultPost, "alice", "weekly-9", { participated: false })).toBe(409);
  });

  it("deletes only an unanswered contest", async () => {
    await add("m1");
    expect(await call(contestDelete, "v1", "weekly-480")).toBe(403);
    await call(resultPost, "alice", "weekly-480", { participated: false });
    expect(await call(contestDelete, "m1", "weekly-480")).toBe(409);
    fakeAdmin.collection("contestResults").clear();
    expect(await call(contestDelete, "m1", "weekly-480")).toBe(200);
  });

  it("archiving the batch closes its contests", async () => {
    await add("m1");
    expect((await archivePost(request("m1", { label: "Batch 2026" }))).status).toBe(200);
    expect(fakeAdmin.collection("contests").get("weekly-480")).toMatchObject({ archivedBatch: "Batch 2026" });
    fakeAdmin.users.set("new", { ...fakeAdmin.users.get("bob"), archivedBatch: "" });
    fakeAdmin.tokens.set("new", { uid: "new", email: "new@college.ac.in", email_verified: true });
    expect(await call(resultPost, "new", "weekly-480", { participated: false })).toBe(404);
  });
});

describe("opening slots", () => {
  const day = new Date(Date.now() + 5 * 24 * HOUR).toISOString().slice(0, 10);
  const open = async (token: string, times: string[]) => (await slotsPost(request(token, { date: day, times, minutes: 30 }))).status;

  it("six a day for each mentor; students and viewers cannot", async () => {
    expect([await open("alice", ["10:00"]), await open("v1", ["10:00"])]).toEqual([403, 403]);
    expect(await open("m1", ["10:00", "11:00", "12:00", "13:00"])).toBe(201);
    expect(await open("m1", ["14:00", "15:00", "16:00"])).toBe(409);
    expect(await open("m1", ["14:00", "15:00"])).toBe(201);
    expect(await open("m1", ["17:00"])).toBe(409);
    expect(slots().size).toBe(6);
    expect(await open("m2", ["10:00"])).toBe(201);
    expect(await open("m2", ["11", "12", "13", "14", "15", "16", "17"].map((h) => `${h}:00`))).toBe(400);
  });
});

describe("booking and cancelling", () => {
  const topic = { topic: "Mock interview" };

  it("records who booked; the slot is then taken", async () => {
    slot("s1", 5);
    expect(await call(bookPost, "alice", "s1", topic)).toBe(200);
    expect(slots().get("s1")).toMatchObject({ status: "booked", studentUid: "alice", studentName: "alice", studentRollNo: "R1", topic: "Mock interview" });
    expect(await call(bookPost, "bob", "s1", topic)).toBe(409);
  });

  it("refuses mentors, archived students, started slots, an empty topic and a second coming meeting", async () => {
    slot("s1", 5);
    slot("s2", 6);
    slot("past", -1);
    expect([await call(bookPost, "m1", "s1", topic), await call(bookPost, "old", "s1", topic)]).toEqual([403, 403]);
    expect(await call(bookPost, "alice", "past", topic)).toBe(409);
    expect(await call(bookPost, "alice", "s1", { topic: "  " })).toBe(400);
    expect(await call(bookPost, "alice", "nope", topic)).toBe(404);
    slot("before", -30, bookedBy("alice"));
    expect(await call(bookPost, "alice", "s1", topic)).toBe(200);
    expect(await call(bookPost, "alice", "s2", topic)).toBe(409);
  });

  it("a student's cancel frees the slot and removes every trace of them", async () => {
    slot("s1", 5, bookedBy("alice"));
    expect(await call(cancelPost, "bob", "s1")).toBe(404);
    expect(await call(cancelPost, "alice", "s1")).toBe(200);
    expect(Object.keys(slots().get("s1") ?? {}).sort()).toEqual(["date", "mentorName", "mentorUid", "minutes", "startsAt", "status"]);
  });

  it("the mentor's cancel keeps it visible as cancelled; other mentors and viewers cannot; not after the start", async () => {
    slot("s1", 5, bookedBy("alice"));
    slot("s2", -1, bookedBy("alice"));
    expect([await call(cancelPost, "m2", "s1"), await call(cancelPost, "v1", "s1")]).toEqual([403, 403]);
    expect(await call(cancelPost, "m1", "s1")).toBe(200);
    expect(slots().get("s1")).toMatchObject({ status: "cancelled", studentUid: "alice" });
    expect([await call(cancelPost, "m1", "s2"), await call(cancelPost, "alice", "s2")]).toEqual([409, 409]);
  });

  it("removes only a free slot of one's own", async () => {
    slot("free", 5);
    slot("taken", 5, bookedBy("alice"));
    expect([await call(slotDelete, "m2", "free"), await call(slotDelete, "m1", "taken")]).toEqual([403, 409]);
    expect(await call(slotDelete, "m1", "free")).toBe(200);
    expect(slots().has("free")).toBe(false);
  });
});

describe("notes", () => {
  const record = { status: "done", notes: "Practise graphs." };
  it("only the slot's mentor, only once started, only when booked; can be edited", async () => {
    slot("s1", -1, bookedBy("alice"));
    slot("later", 5, bookedBy("bob"));
    slot("free", -1);
    for (const token of ["m2", "v1", "alice"]) expect(await call(slotPatch, token, "s1", record)).toBe(403);
    expect([await call(slotPatch, "m1", "later", record), await call(slotPatch, "m1", "free", record)]).toEqual([409, 409]);
    expect(await call(slotPatch, "m1", "s1", record)).toBe(200);
    expect(slots().get("s1")).toMatchObject({ status: "done", notes: "Practise graphs." });
    expect(await call(slotPatch, "m1", "s1", { status: "missed", notes: "" })).toBe(200);
    expect(slots().get("s1")).toMatchObject({ status: "missed" });
    expect(slots().get("s1")).not.toHaveProperty("notes");
  });
});
