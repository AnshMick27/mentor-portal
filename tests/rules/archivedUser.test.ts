import { assertFails, assertSucceeds } from "@firebase/rules-unit-testing";
import { collection, doc, getDoc, getDocs, limit, query, setDoc, updateDoc, where } from "firebase/firestore";
import { describe, it } from "vitest";
import { dbAs, setupSeededRulesEnv, SUBMISSION, TASK, UID } from "./fixtures";

const env = setupSeededRulesEnv();

const OLD_TASK = "task-archived-2026";
const OTHER_BATCH_TASK = "task-archived-2025";

/** Alice's batch (2026) was archived (T52a): her user doc and two archived tasks, one of hers, one older. */
async function archiveAlice() {
  await env().withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    const base = (await getDoc(doc(db, "tasks", TASK.published))).data() ?? {};
    await Promise.all([
      updateDoc(doc(db, "users", UID.alice), { archivedBatch: "Batch 2026" }),
      setDoc(doc(db, "tasks", OLD_TASK), { ...base, status: "archived", archivedBatch: "Batch 2026" }),
      setDoc(doc(db, "tasks", OTHER_BATCH_TASK), { ...base, status: "archived", archivedBatch: "Batch 2025" }),
      setDoc(doc(db, "archivedStudentStats", UID.alice), { name: "Alice", archivedBatch: "Batch 2026" }),
    ]);
  });
}

const archivedTasksOf = (uid: string, batch: string) =>
  query(collection(dbAs(env(), uid), "tasks"), where("status", "==", "archived"), where("archivedBatch", "==", batch), limit(200));

describe("an archived student (T52a)", () => {
  it("reads their own user doc, submissions and archived stats", async () => {
    await archiveAlice();
    const db = dbAs(env(), UID.alice);
    await assertSucceeds(getDoc(doc(db, "users", UID.alice)));
    await assertSucceeds(getDoc(doc(db, "submissions", SUBMISSION.alice)));
    await assertSucceeds(getDocs(query(collection(db, "submissions"), where("uid", "==", UID.alice), limit(5))));
    await assertSucceeds(getDoc(doc(db, "archivedStudentStats", UID.alice)));
  });

  it("reads the archived tasks of their own batch only", async () => {
    await archiveAlice();
    const db = dbAs(env(), UID.alice);
    await assertSucceeds(getDoc(doc(db, "tasks", OLD_TASK)));
    await assertSucceeds(getDocs(archivedTasksOf(UID.alice, "Batch 2026")));
    await assertFails(getDoc(doc(db, "tasks", OTHER_BATCH_TASK)));
    await assertFails(getDocs(archivedTasksOf(UID.alice, "Batch 2025")));
  });

  it("cannot read the new batch's published tasks", async () => {
    await archiveAlice();
    const db = dbAs(env(), UID.alice);
    await assertFails(getDoc(doc(db, "tasks", TASK.published)));
    await assertFails(getDocs(query(collection(db, "tasks"), where("status", "==", "published"), limit(200))));
  });

  it("cannot un-archive themselves or write anything", async () => {
    await archiveAlice();
    const db = dbAs(env(), UID.alice);
    await assertFails(updateDoc(doc(db, "users", UID.alice), { archivedBatch: "" }));
    await assertFails(setDoc(doc(db, "archivedStudentStats", UID.alice), { name: "x" }));
  });
});

describe("archived tasks and stats for everyone else (T52a)", () => {
  it("current students cannot read archived tasks or other students' archived stats", async () => {
    await archiveAlice();
    const db = dbAs(env(), UID.bob);
    await assertSucceeds(getDoc(doc(db, "tasks", TASK.published)));
    await assertFails(getDoc(doc(db, "tasks", OLD_TASK)));
    await assertFails(getDocs(archivedTasksOf(UID.bob, "Batch 2026")));
    await assertFails(getDoc(doc(db, "archivedStudentStats", UID.alice)));
  });

  it("mentors and viewers read archived tasks and archived stats", async () => {
    await archiveAlice();
    for (const uid of [UID.mentor, UID.viewer]) {
      await assertSucceeds(getDoc(doc(dbAs(env(), uid), "tasks", OLD_TASK)));
      await assertSucceeds(getDocs(archivedTasksOf(uid, "Batch 2025")));
      await assertSucceeds(getDoc(doc(dbAs(env(), uid), "archivedStudentStats", UID.alice)));
    }
  });

  it("strangers read nothing archived", async () => {
    await archiveAlice();
    await assertFails(getDoc(doc(dbAs(env(), UID.stranger), "tasks", OLD_TASK)));
    await assertFails(getDoc(doc(dbAs(env(), UID.stranger), "archivedStudentStats", UID.alice)));
  });
});
