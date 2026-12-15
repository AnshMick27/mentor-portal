import { FirebaseError } from "firebase/app";
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  where,
  type Firestore,
  type QuerySnapshot,
  type Unsubscribe,
} from "firebase/firestore";
import { submissionDocToView, type SubmissionView } from "@/lib/submissions/submissionDoc";
import type { TaskDto, TaskType } from "@/lib/validation/task";
import { boardTasks } from "./studentBoard";
import { taskDocToDto } from "./taskDoc";

const TASK_LIMIT = 200;
const SUBMISSION_LIMIT = 1000;
/** Attempts are capped at 10 per task, so 20 covers them plus a few errors. */
export const TASK_HISTORY_LIMIT = 20;

/**
 * Student reads go straight to Firestore (SPEC.md §5). Each query MUST carry the filter the rules check,
 * or Firestore rejects it: tasks by `status == "published"`, submissions by the student's own uid.
 */
export function publishedTasksQuery(db: Firestore) {
  return query(collection(db, "tasks"), where("status", "==", "published"), limit(TASK_LIMIT));
}

/**
 * The archived tasks of one batch (T52b/T52c): what an archived student reads (the rules check both filters) and what a
 * mentor sees on that student's profile. Equality filters only: no composite index.
 */
export function archivedTasksQuery(db: Firestore, batch: string) {
  return query(collection(db, "tasks"), where("status", "==", "archived"), where("archivedBatch", "==", batch), limit(TASK_LIMIT));
}

export function ownSubmissionsQuery(db: Firestore, uid: string) {
  return query(collection(db, "submissions"), where("uid", "==", uid), limit(SUBMISSION_LIMIT));
}

/** The student's own attempts on one task, newest first. Needs the composite index in firestore.indexes.json. */
export function ownTaskSubmissionsQuery(db: Firestore, uid: string, taskId: string) {
  return query(
    collection(db, "submissions"),
    where("uid", "==", uid),
    where("taskId", "==", taskId),
    orderBy("createdAt", "desc"),
    limit(TASK_HISTORY_LIMIT),
  );
}

function toViews(snapshot: QuerySnapshot): SubmissionView[] {
  return snapshot.docs.flatMap((d) => submissionDocToView(d.id, d.data()) ?? []);
}

/**
 * Published tasks plus all of the student's own submissions, for the student board. `batch` = an archived student's
 * batch label (T52c): then their batch's archived tasks instead.
 */
export async function loadStudentBoard(
  db: Firestore,
  uid: string,
  batch?: string,
): Promise<{ tasks: TaskDto[]; submissions: SubmissionView[] }> {
  const [taskSnapshot, submissionSnapshot] = await Promise.all([
    getDocs(batch ? archivedTasksQuery(db, batch) : publishedTasksQuery(db)),
    getDocs(ownSubmissionsQuery(db, uid)),
  ]);
  const tasks = taskSnapshot.docs.flatMap((d) => taskDocToDto(d.id, d.data()) ?? []);
  return { tasks: boardTasks(tasks), submissions: toViews(submissionSnapshot) };
}

/**
 * The student's own attempts on every task of one type (T53, progress on a repeated type). Carries the uid filter the
 * rules require; equality filters only, so no composite index.
 */
export function ownSubmissionsOfTypeQuery(db: Firestore, uid: string, type: TaskType) {
  return query(collection(db, "submissions"), where("uid", "==", uid), where("type", "==", type), limit(SUBMISSION_LIMIT));
}

/**
 * What "Your progress in <type>" needs (SPEC.md §8.12): the tasks of that type the student can see (published, or for an
 * archived student their batch's) and their own attempts on that type. Two reads.
 */
export async function loadTypeHistory(
  db: Firestore,
  uid: string,
  type: TaskType,
  batch?: string,
): Promise<{ tasks: TaskDto[]; submissions: SubmissionView[] }> {
  const [taskSnapshot, submissionSnapshot] = await Promise.all([
    getDocs(batch ? archivedTasksQuery(db, batch) : publishedTasksQuery(db)),
    getDocs(ownSubmissionsOfTypeQuery(db, uid, type)),
  ]);
  const tasks = boardTasks(taskSnapshot.docs.flatMap((d) => taskDocToDto(d.id, d.data()) ?? []));
  return { tasks: tasks.filter((task) => task.type === type), submissions: toViews(submissionSnapshot) };
}

/**
 * One published task, or undefined if missing, a draft, or not readable. For an archived student (`batch`, T52c): one
 * archived task of their batch instead (the rules refuse every other).
 */
export async function loadStudentTask(db: Firestore, taskId: string, batch?: string): Promise<TaskDto | undefined> {
  let task: TaskDto | undefined;
  try {
    const snapshot = await getDoc(doc(db, "tasks", taskId));
    task = snapshot.exists() ? taskDocToDto(snapshot.id, snapshot.data()) : undefined;
  } catch (error) {
    // Drafts are unreadable for students, which looks the same as "not found" to them.
    if (!(error instanceof FirebaseError && error.code === "permission-denied")) throw error;
  }
  if (batch) return task?.status === "archived" && task.archivedBatch === batch ? task : undefined;
  return task?.status === "published" ? task : undefined;
}

/** Live list of the student's own attempts on one task (newest first). Returns the unsubscribe function. */
export function watchOwnTaskSubmissions(
  db: Firestore,
  uid: string,
  taskId: string,
  onData: (submissions: SubmissionView[]) => void,
  onError: (error: Error) => void,
): Unsubscribe {
  return onSnapshot(ownTaskSubmissionsQuery(db, uid, taskId), (snapshot) => onData(toViews(snapshot)), onError);
}
