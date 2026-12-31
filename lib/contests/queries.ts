import { collection, getDocs, limit, orderBy, query, where, type Firestore } from "firebase/firestore";
import { splitStudents, toStudentRow } from "@/lib/students/list";
import { allStudentsQuery } from "@/lib/students/listQuery";
import { contestDocToView, contestResultDocToView, type Contest, type ContestResult } from "@/lib/validation/contest";
import { contestRows, type ContestRow, type ContestStudent } from "./trend";

/** About a year of weekly and biweekly contests. */
const CONTEST_LIMIT = 80;
/** Contests on the mentor page: 8 × ~50 students keeps one visit near 400 result reads. */
export const MENTOR_CONTESTS_SHOWN = 8;

export function contestsQuery(db: Firestore) {
  return query(collection(db, "contests"), orderBy("startsAt", "desc"), limit(CONTEST_LIMIT));
}

/** One student's results; for students the rules require exactly this filter. */
export function contestResultsOfQuery(db: Firestore, uid: string) {
  return query(collection(db, "contestResults"), where("uid", "==", uid));
}

async function loadContests(db: Firestore, archivedBatch?: string): Promise<Contest[]> {
  const snapshot = await getDocs(contestsQuery(db));
  return snapshot.docs.flatMap((d) => contestDocToView(d.id, d.data()) ?? []).filter((contest) => contest.archivedBatch === archivedBatch);
}

/** One student's contests of their batch, newest first (their own page, and the mentor's student profile). */
export async function loadStudentContests(db: Firestore, uid: string, archivedBatch?: string): Promise<ContestRow[]> {
  const [contests, results] = await Promise.all([loadContests(db, archivedBatch), getDocs(contestResultsOfQuery(db, uid))]);
  return contestRows(contests, results.docs.flatMap((d) => contestResultDocToView(d.data()) ?? []));
}

export type MentorContestsData = { contests: Contest[]; students: ContestStudent[]; results: ContestResult[] };

/** The latest contests of the current batch with every active student's answers (mentor/viewer). */
export async function loadMentorContests(db: Firestore): Promise<MentorContestsData> {
  const [allContests, users] = await Promise.all([loadContests(db), getDocs(allStudentsQuery(db))]);
  const contests = allContests.slice(0, MENTOR_CONTESTS_SHOWN);
  const students = splitStudents(users.docs.flatMap((d) => toStudentRow(d.id, d.data()) ?? [])).active.filter((row) => row.onboarded);
  if (contests.length === 0) return { contests, students, results: [] };
  const results = await getDocs(query(collection(db, "contestResults"), where("contestId", "in", contests.map((contest) => contest.id))));
  return { contests, students, results: results.docs.flatMap((d) => contestResultDocToView(d.data()) ?? []) };
}
