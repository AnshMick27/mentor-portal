import ExcelJS from "exceljs";
import { Timestamp } from "firebase-admin/firestore";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as archivePost } from "@/app/api/archive/route";
import { GET as contestsExport } from "@/app/api/contests/export/route";
import { POST as syncPost } from "@/app/api/contests/sync/route";
import { GET as meetingsExport } from "@/app/api/meetings/export/route";
import { parseContest } from "@/lib/contests/leetcode";
import { fakeAdmin } from "../auth/fakeAdmin";

vi.mock("@/lib/firebase/admin", async () => (await import("../auth/fakeAdmin")).fakeAdmin.module);
vi.mock("@/lib/config/env", async () => {
  const { fakeEnv } = await import("../auth/fakeAdmin");
  return { getServerEnv: () => fakeEnv };
});

const DAY = 86_400_000;
const inDays = (days: number) => Timestamp.fromMillis(Date.now() + days * DAY);
const request = (token: string | undefined, method = "GET", body?: unknown) =>
  new Request("http://localhost/api/x", { method, headers: token ? { authorization: `Bearer ${token}` } : {}, ...(body ? { body: JSON.stringify(body) } : {}) });
const contests = () => fakeAdmin.collection("contests");
const listed = (title: string, days: number) => ({ title, startTime: Math.floor((Date.now() + days * DAY) / 1000) });
function leetcode(reply: () => Response) {
  const mock = vi.fn(async () => reply());
  vi.stubGlobal("fetch", mock);
  return mock;
}

beforeEach(() => {
  fakeAdmin.reset();
  const add = (uid: string, email: string, role: string, extra = {}) => {
    fakeAdmin.tokens.set(uid, { uid, email, email_verified: true });
    fakeAdmin.users.set(uid, { name: uid, email, role, onboarded: true, showOnLeaderboard: false, ...extra });
  };
  add("m1", "ansh@college.ac.in", "mentor");
  add("v1", "boss@college.ac.in", "viewer");
  add("alice", "alice@college.ac.in", "student", { rollNo: "R1", branch: "CSE" });
  add("bob", "bob@college.ac.in", "student", { rollNo: "R2", branch: "IT" });
  add("gone", "gone@college.ac.in", "student", { archivedBatch: "Batch 2025" });
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => vi.unstubAllGlobals());

describe("fetching contests from LeetCode", () => {
  it("reads weekly and biweekly titles only", () => {
    expect(parseContest("Biweekly Contest 199", 1798900200)).toEqual({ id: "biweekly-199", kind: "biweekly", number: 199, startsAt: new Date("2027-01-02T14:30:00Z") });
    expect(parseContest("Warm Up Contest", 1)).toBeUndefined();
  });

  it("adds recent and coming contests once and leaves existing ones alone", async () => {
    contests().set("weekly-10", { kind: "weekly", number: 10, startsAt: inDays(-3), archivedBatch: "Batch 2025" });
    leetcode(() => Response.json({ data: { allContests: [listed("Weekly Contest 12", 11), listed("Weekly Contest 11", 4), listed("Weekly Contest 10", -3), listed("Biweekly Contest 5", -10), listed("Weekly Contest 8", -17), listed("Sponsor Cup", 1)] } }));
    expect(await (await syncPost(request("m1", "POST"))).json()).toEqual({ added: 2 });
    expect([...contests().keys()].sort()).toEqual(["biweekly-5", "weekly-10", "weekly-11"]);
    expect(contests().get("weekly-10")).toMatchObject({ archivedBatch: "Batch 2025" });
    expect(await (await syncPost(request("m1", "POST"))).json()).toEqual({ added: 0 });
  });

  it("is for mentors, and says so plainly when LeetCode refuses or changes its reply", async () => {
    const mock = leetcode(() => new Response("blocked", { status: 403 }));
    for (const token of ["v1", "alice"]) expect((await syncPost(request(token, "POST"))).status).toBe(403);
    expect(mock).not.toHaveBeenCalled();
    expect((await syncPost(request("m1", "POST"))).status).toBe(502);
    leetcode(() => Response.json({ data: { somethingElse: [] } }));
    expect((await syncPost(request("m1", "POST"))).status).toBe(502);
    expect(contests().size).toBe(0);
  });

  it("archiving a batch leaves contests that have not started", async () => {
    contests().set("weekly-1", { kind: "weekly", number: 1, startsAt: inDays(-3) });
    contests().set("weekly-2", { kind: "weekly", number: 2, startsAt: inDays(4) });
    await archivePost(request("m1", "POST", { label: "Batch 2026" }));
    expect(contests().get("weekly-1")).toHaveProperty("archivedBatch");
    expect(contests().get("weekly-2")).not.toHaveProperty("archivedBatch");
  });
});

async function sheets(response: Response): Promise<Record<string, unknown[][]>> {
  const book = new ExcelJS.Workbook();
  await book.xlsx.load(await response.arrayBuffer());
  return Object.fromEntries(
    book.worksheets.map((sheet) => {
      const rows: unknown[][] = [];
      sheet.eachRow((row) => rows.push((row.values as unknown[]).slice(1)));
      return [sheet.name, rows.slice(1)];
    }),
  );
}

describe("Excel downloads", () => {
  it("mentor and viewer only", async () => {
    for (const get of [contestsExport, meetingsExport]) {
      expect([(await get(request(undefined))).status, (await get(request("alice"))).status]).toEqual([401, 403]);
      const response = await get(request("v1"));
      expect(response.status).toBe(200);
      expect(response.headers.get("content-disposition")).toMatch(/filename="[a-z-]+-\d{4}-\d\d-\d\d\.xlsx"/);
    }
  });

  it("contests: totals and trend per student, every held contest, current batch only", async () => {
    contests().set("weekly-1", { kind: "weekly", number: 1, startsAt: inDays(-10) });
    contests().set("weekly-2", { kind: "weekly", number: 2, startsAt: inDays(-3) });
    contests().set("weekly-3", { kind: "weekly", number: 3, startsAt: inDays(4) });
    contests().set("weekly-0", { kind: "weekly", number: 0, startsAt: inDays(-400), archivedBatch: "Batch 2025" });
    const results = fakeAdmin.collection("contestResults");
    results.set("1", { uid: "alice", contestId: "weekly-1", participated: true, solved: 1, rank: 9000 });
    results.set("2", { uid: "alice", contestId: "weekly-2", participated: true, solved: 2, rank: 5000 });
    results.set("3", { uid: "bob", contestId: "weekly-2", participated: false });
    results.set("4", { uid: "gone", contestId: "weekly-0", participated: true, solved: 4, rank: 1 });
    const book = await sheets(await contestsExport(request("m1")));
    expect(book.Students).toEqual([
      ["alice", "R1", "CSE", 2, 0, 0, 1.5, 7000, 5000, "Improving"],
      ["bob", "R2", "IT", 0, 1, 1, , , , "Too early to say"],
    ]);
    expect(book["All results"].map((row) => [row[0], row[3], row[5]])).toEqual([
      ["alice", "Weekly Contest 2", "Yes"],
      ["alice", "Weekly Contest 1", "Yes"],
      ["bob", "Weekly Contest 2", "No"],
      ["bob", "Weekly Contest 1", "Not filled in"],
    ]);
  });

  it("meetings: who, status and notes, without free slots or old batches; counts per student", async () => {
    const slot = (id: string, days: number, fields: object) =>
      fakeAdmin.collection("meetingSlots").set(id, { mentorUid: "m1", mentorName: "Ansh", date: "2026-01-01", minutes: 30, startsAt: inDays(days), ...fields });
    slot("free", 2, { status: "open" });
    slot("next", 3, { status: "booked", studentUid: "alice", topic: "Resume" });
    slot("done", -3, { status: "done", studentUid: "alice", topic: "DSA", notes: "=Practise graphs" });
    slot("missed", -4, { status: "missed", studentUid: "bob" });
    slot("old", -400, { status: "done", studentUid: "gone" });
    const book = await sheets(await meetingsExport(request("m1")));
    expect(book.Meetings.map((row) => [row[3], row[4], row[7], row[8], row[9]])).toEqual([
      ["Ansh", "alice", "Resume", "Booked", ""],
      ["Ansh", "alice", "DSA", "Done", "=Practise graphs"],
      ["Ansh", "bob", "", "Student did not come", ""],
    ]);
    expect(book.Students.map((row) => [row[0], row[3], row[4], Boolean(row[5]), Boolean(row[6])])).toEqual([
      ["alice", 1, 0, true, true],
      ["bob", 0, 1, false, false],
    ]);
  });
});
