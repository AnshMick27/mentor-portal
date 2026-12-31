import { deleteApp, initializeApp, type App } from "firebase-admin/app";
import { getFirestore, type Firestore } from "firebase-admin/firestore";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { bookSlot, openSlots } from "@/lib/meetings/store";
import type { UserProfile } from "@/lib/validation/user";
import { setupSeededRulesEnv } from "./fixtures";
import { RULES_TEST_PROJECT_ID } from "./testEnv";

// Real transactions on the emulator (SPEC.md §8.14): the in-memory fake Admin SDK cannot show a race.
const admin = vi.hoisted(() => ({ db: undefined as unknown }));
vi.mock("@/lib/firebase/admin", () => ({ getAdminDb: () => admin.db }));

setupSeededRulesEnv();
let app: App;
let db: Firestore;
beforeAll(() => {
  app = initializeApp({ projectId: RULES_TEST_PROJECT_ID }, "race");
  db = getFirestore(app);
  admin.db = db;
});
afterAll(() => deleteApp(app));

const user = (uid: string, role: UserProfile["role"]): UserProfile => ({ uid, name: uid, email: `${uid}@college.test`, role, onboarded: true, showOnLeaderboard: false });
const mentor = user("mentor1", "mentor");
const now = new Date("2026-11-10T09:00:00+05:30");
const open = (times: string[]) => openSlots({ date: "2026-11-11", times, minutes: 30 }, mentor, now);
const accepted = (results: { ok: boolean }[]) => results.filter((result) => result.ok).length;

describe("meetings under concurrent requests", () => {
  beforeEach(async () => {
    expect(await open(["10:00", "11:00", "12:00", "13:00"])).toEqual({ ok: true, count: 4 });
  });

  it("never passes six slots a day", async () => {
    const results = await Promise.all([open(["14:00", "15:00"]), open(["16:00", "17:00"])]);
    expect(accepted(results)).toBe(1);
    expect((await db.collection("meetingSlots").get()).size).toBe(6);
  });

  it("gives one slot to one student", async () => {
    const id = (await db.collection("meetingSlots").get()).docs[0].id;
    expect(accepted(await Promise.all(["alice", "bob"].map((uid) => bookSlot(id, user(uid, "student"), "t", now))))).toBe(1);
  });

  it("gives one student one coming meeting", async () => {
    const [a, b] = (await db.collection("meetingSlots").get()).docs;
    expect(accepted(await Promise.all([a, b].map((slot) => bookSlot(slot.id, user("alice", "student"), "t", now))))).toBe(1);
  });
});
