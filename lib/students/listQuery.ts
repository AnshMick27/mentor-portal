import { collection, getDocs, limit, query, where, type Firestore } from "firebase/firestore";
import { toStudentRow, withMissedCounts, type StudentRow } from "@/lib/students/list";
import { storedStudentStatsSchema } from "@/lib/validation/stats";

/** Far above a batch of ~50 plus stray sign-ups, so nobody is silently cut off. */
const STUDENT_LIST_LIMIT = 1000;

/** Every student account, including not-yet-onboarded and removed ones (mentor/viewer only, by the rules). */
export function allStudentsQuery(db: Firestore) {
  return query(collection(db, "users"), where("role", "==", "student"), limit(STUDENT_LIST_LIMIT));
}

/** Every current-batch `studentStats` doc (mentor/viewer only, by the rules). */
function studentStatsQuery(db: Firestore) {
  return query(collection(db, "studentStats"), limit(STUDENT_LIST_LIMIT));
}

/** Every student account plus their missed-deadline count from `studentStats` (one read per student, ~100 for a batch of 50). */
export async function loadStudentList(db: Firestore): Promise<StudentRow[]> {
  const [userSnapshot, statsSnapshot] = await Promise.all([getDocs(allStudentsQuery(db)), getDocs(studentStatsQuery(db))]);
  const missed = new Map<string, number>();
  for (const d of statsSnapshot.docs) {
    const parsed = storedStudentStatsSchema.safeParse(d.data());
    if (parsed.success) missed.set(d.id, parsed.data.missedCount);
  }
  return withMissedCounts(
    userSnapshot.docs.flatMap((d) => toStudentRow(d.id, d.data()) ?? []),
    missed,
  );
}
