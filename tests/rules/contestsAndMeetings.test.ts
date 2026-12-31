import { assertFails, assertSucceeds } from "@firebase/rules-unit-testing";
import { collection, deleteDoc, doc, getDoc, getDocs, setDoc, Timestamp, updateDoc, type Firestore } from "firebase/firestore";
import { beforeEach, describe, expect, it } from "vitest";
import { loadMentorContests, loadStudentContests } from "@/lib/contests/queries";
import { loadAllMeetings, loadComingMeetings, loadMeetingsOf, loadStudentMeetings } from "@/lib/meetings/queries";
import { dbAs as contextAs, setupSeededRulesEnv, UID } from "./fixtures";

const env = setupSeededRulesEnv();
const dbAs = (testEnv: ReturnType<typeof env>, uid: string) => contextAs(testEnv, uid) as unknown as Firestore;
const now = new Date("2026-11-10T09:00:00+05:30");
const at = (hours: number) => Timestamp.fromMillis(now.getTime() + hours * 3_600_000);

// Runs the exact queries of the pages (SPEC.md §8.13, §8.14) against the rules.
beforeEach(async () => {
  await env().withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    const slot = (startsAt: Timestamp, extra: object) => ({ mentorUid: UID.mentor, mentorName: "Mentor", date: "2026-11-10", minutes: 30, startsAt, ...extra });
    const user = { name: "X", email: "x@college.test", role: "student", onboarded: true, showOnLeaderboard: false };
    await Promise.all([
      setDoc(doc(db, "contests", "weekly-1"), { kind: "weekly", number: 1, startsAt: at(-200) }),
      setDoc(doc(db, "contests", "weekly-0"), { kind: "weekly", number: 0, startsAt: at(-400), archivedBatch: "B" }),
      setDoc(doc(db, "contestResults", "alice_weekly-1"), { uid: UID.alice, contestId: "weekly-1", participated: true, solved: 2, rank: 50 }),
      setDoc(doc(db, "contestResults", "bob_weekly-1"), { uid: UID.bob, contestId: "weekly-1", participated: false }),
      setDoc(doc(db, "meetingSlots", "open"), slot(at(2), { status: "open" })),
      setDoc(doc(db, "meetingSlots", "alices"), slot(at(3), { status: "booked", studentUid: UID.alice, studentName: "Alice", topic: "t" })),
      setDoc(doc(db, "meetingSlots", "bobs"), slot(at(-3), { status: "done", studentUid: UID.bob, studentName: "Bob", notes: "private to Bob" })),
      setDoc(doc(db, "users", "archived"), { ...user, archivedBatch: "B" }),
      setDoc(doc(db, "users", "pending"), { ...user, pendingApproval: true }),
      setDoc(doc(db, "users", "removed"), { ...user, removed: true }),
    ]);
  });
});

describe("contests", () => {
  it("students load the batch's contests with only their own results", async () => {
    const rows = await loadStudentContests(dbAs(env(), UID.alice), UID.alice);
    expect(rows.map((row) => [row.contest.id, row.result?.rank])).toEqual([["weekly-1", 50]]);
    await assertFails(getDoc(doc(dbAs(env(), UID.alice), "contestResults", "bob_weekly-1")));
    await assertFails(getDocs(collection(dbAs(env(), UID.alice), "contestResults")));
    await assertFails(loadStudentContests(dbAs(env(), UID.alice), UID.bob));
  });
  it("an archived student sees their own batch's contests", async () => {
    expect((await loadStudentContests(dbAs(env(), "archived"), "archived", "B")).map((row) => row.contest.id)).toEqual(["weekly-0"]);
  });
  it("mentor and viewer load everyone's", async () => {
    for (const uid of [UID.mentor, UID.viewer]) {
      const data = await loadMentorContests(dbAs(env(), uid));
      expect(data.contests.map((c) => c.id)).toEqual(["weekly-1"]);
      expect(data.results).toHaveLength(2);
      expect(data.students.map((s) => s.uid).sort()).toEqual([UID.alice, UID.bob]);
    }
  });
});

describe("meetings", () => {
  it("a student sees free slots and their own meetings, never another student's or its notes", async () => {
    const db = dbAs(env(), UID.alice);
    const data = await loadStudentMeetings(db, UID.alice, now);
    expect([data.open.map((s) => s.id), data.own.map((s) => s.id)]).toEqual([["open"], ["alices"]]);
    await assertFails(getDoc(doc(db, "meetingSlots", "bobs")));
    await assertFails(loadMeetingsOf(db, UID.bob));
    await assertFails(getDocs(collection(db, "meetingSlots")));
    expect((await loadMeetingsOf(dbAs(env(), UID.bob), UID.bob))[0].notes).toBe("private to Bob");
  });
  it("an archived student reads their own history but no free slots", async () => {
    const db = dbAs(env(), "archived");
    expect(await loadStudentMeetings(db, "archived", now, "B")).toEqual({ own: [], open: [] });
    await assertFails(getDoc(doc(db, "meetingSlots", "open")));
  });
  it("mentor and viewer see every meeting", async () => {
    for (const uid of [UID.mentor, UID.viewer]) {
      expect((await loadAllMeetings(dbAs(env(), uid), now)).map((s) => s.id)).toEqual(["open", "alices", "bobs"]);
      expect((await loadComingMeetings(dbAs(env(), uid), now)).map((s) => s.id)).toEqual(["open", "alices"]);
    }
  });
});

describe("closed to everyone else, and to writes", () => {
  it("pending, removed and unprovisioned accounts read nothing", async () => {
    for (const uid of ["pending", "removed", UID.stranger]) {
      const db = dbAs(env(), uid);
      for (const [name, id] of [["contests", "weekly-1"], ["contestResults", "alice_weekly-1"], ["meetingSlots", "open"]]) await assertFails(getDoc(doc(db, name, id)));
    }
  });
  it("nobody writes from a client", async () => {
    for (const uid of [UID.alice, UID.mentor, UID.viewer]) {
      const db = dbAs(env(), uid);
      await assertSucceeds(getDoc(doc(db, "contests", "weekly-1")));
      await assertFails(setDoc(doc(db, "contests", "weekly-2"), { number: 2 }));
      await assertFails(setDoc(doc(db, "contestResults", "alice_weekly-1"), { uid: UID.alice, rank: 1 }));
      await assertFails(updateDoc(doc(db, "meetingSlots", "open"), { status: "booked", studentUid: uid }));
      await assertFails(updateDoc(doc(db, "meetingSlots", "alices"), { notes: "x" }));
      await assertFails(deleteDoc(doc(db, "meetingSlots", "alices")));
    }
  });
});
