import "server-only";
import { Timestamp, type Firestore } from "firebase-admin/firestore";
import { chunk, studentsToArchive, tasksToArchive, type ArchiveSummary } from "@/lib/archive/archivePlan";
import { getAdminDb } from "@/lib/firebase/admin";
import { recomputeAllAfter } from "@/lib/stats/recompute";
import { taskDocToDto } from "@/lib/tasks/taskDoc";
import { storedUserSchema } from "@/lib/validation/user";

/** Tasks per transaction: one write each. */
const TASKS_PER_RUN = 400;
/** Students per transaction: up to three writes each (user, archived stats, stats delete). */
const STUDENTS_PER_RUN = 150;

/**
 * Archives the batch (SPEC.md §8.11, T52a). Runs in several transactions (Firestore caps one at 500 writes); each
 * re-reads its docs and skips anything archived meanwhile, so a run stopped halfway is finished by running it again.
 * A student's `studentStats` doc moves to `archivedStudentStats/{uid}`: their home keeps their numbers, while
 * dashboards, the leaderboard and the export (which read `studentStats`) only see the new batch.
 */
export async function archiveBatch(label: string, mentorUid: string, now = new Date()): Promise<ArchiveSummary> {
  const db = getAdminDb();
  const [usersSnapshot, tasksSnapshot] = await Promise.all([
    db.collection("users").where("role", "==", "student").get(),
    db.collection("tasks").get(),
  ]);
  const users = usersSnapshot.docs.flatMap((doc) => {
    const parsed = storedUserSchema.safeParse(doc.data());
    return parsed.success ? [{ uid: doc.id, ...parsed.data }] : [];
  });
  const tasks = tasksSnapshot.docs.flatMap((doc) => taskDocToDto(doc.id, doc.data()) ?? []);
  const at = Timestamp.fromDate(now);

  let taskCount = 0;
  for (const ids of chunk(tasksToArchive(tasks), TASKS_PER_RUN)) taskCount += await archiveTasks(db, ids, label, at);
  let studentCount = 0;
  for (const uids of chunk(studentsToArchive(users), STUDENTS_PER_RUN)) {
    studentCount += await archiveStudents(db, uids, label, mentorUid, at);
  }

  await archiveContests(db, label, at);

  await recomputeAllAfter(`POST /api/archive (${label})`);
  return { label, tasks: taskCount, students: studentCount };
}

async function archiveTasks(db: Firestore, ids: readonly string[], label: string, at: Timestamp): Promise<number> {
  return db.runTransaction(async (tx) => {
    const refs = ids.map((id) => db.collection("tasks").doc(id));
    const snapshots = await Promise.all(refs.map((ref) => tx.get(ref)));
    let count = 0;
    snapshots.forEach((snapshot, i) => {
      if (!snapshot.exists || snapshot.data()?.status === "archived") return;
      tx.update(refs[i], { status: "archived", archivedBatch: label, archivedAt: at });
      count += 1;
    });
    return count;
  });
}

/** Contests move with the batch (SPEC.md §8.13), so the next batch is not asked about old ones. Those still to come stay. */
async function archiveContests(db: Firestore, label: string, at: Timestamp): Promise<void> {
  const snapshot = await db.collection("contests").get();
  const ids = snapshot.docs.filter((doc) => !doc.data().archivedBatch && doc.data().startsAt.toMillis() <= at.toMillis()).map((doc) => doc.id);
  for (const run of chunk(ids, TASKS_PER_RUN)) {
    await db.runTransaction(async (tx) => {
      const refs = run.map((id) => db.collection("contests").doc(id));
      const snapshots = await Promise.all(refs.map((ref) => tx.get(ref)));
      snapshots.forEach((doc, i) => {
        if (doc.exists && !doc.data()?.archivedBatch) tx.update(refs[i], { archivedBatch: label, archivedAt: at });
      });
    });
  }
}

async function archiveStudents(
  db: Firestore,
  uids: readonly string[],
  label: string,
  mentorUid: string,
  at: Timestamp,
): Promise<number> {
  return db.runTransaction(async (tx) => {
    const userRefs = uids.map((uid) => db.collection("users").doc(uid));
    const statsRefs = uids.map((uid) => db.collection("studentStats").doc(uid));
    const [userSnaps, statsSnaps] = await Promise.all([
      Promise.all(userRefs.map((ref) => tx.get(ref))),
      Promise.all(statsRefs.map((ref) => tx.get(ref))),
    ]);
    let count = 0;
    uids.forEach((uid, i) => {
      const parsed = storedUserSchema.safeParse(userSnaps[i].data());
      if (!parsed.success) return;
      // Re-checked inside the transaction: removed, approved-state or archived may have changed since the plan.
      if (studentsToArchive([{ uid, ...parsed.data }]).length === 0) return;
      tx.update(userRefs[i], { archivedBatch: label, archivedAt: at, archivedBy: mentorUid });
      const stats = statsSnaps[i].data();
      if (stats) {
        tx.set(db.collection("archivedStudentStats").doc(uid), { ...stats, archivedBatch: label });
        tx.delete(statsRefs[i]);
      }
      count += 1;
    });
    return count;
  });
}
