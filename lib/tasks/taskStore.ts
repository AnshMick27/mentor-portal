import "server-only";
import { Timestamp } from "firebase-admin/firestore";
import { getAdminDb } from "@/lib/firebase/admin";
import { taskDocToDto } from "@/lib/tasks/taskDoc";
import {
  isEditableTask,
  taskInputSchema,
  type EditableTaskDto,
  type TaskDto,
  type TaskInput,
  type TaskPatch,
  type ValidTask,
} from "@/lib/validation/task";

const LIST_LIMIT = 200;

type TaskError = { ok: false; status: number; message: string };
export type TaskResult = { ok: true; task: TaskDto } | TaskError;

/** `updateTask`'s result; `affectsStats` is true when status, type or due date changed (stats must be recomputed). */
export type TaskUpdateResult = { ok: true; task: TaskDto; affectsStats: boolean } | TaskError;

const NOT_FOUND: TaskError = { ok: false, status: 404, message: "Task not found." };

export const ARCHIVED_TASK = "This task is archived with its batch, so it can't be changed or deleted.";
/** Archived tasks are kept as their batch left them (T52a, SPEC.md §8.11). */
const ARCHIVED: TaskError = { ok: false, status: 409, message: ARCHIVED_TASK };

function tasks() {
  return getAdminDb().collection("tasks");
}

/**
 * `taskSecrets/{taskId}`: scenario grading notes (T50). Students can read task docs, so anything they must not see
 * lives here; the rules deny every client (SPEC.md §7).
 */
function secrets() {
  return getAdminDb().collection("taskSecrets");
}

/** The scenario grading notes of a task, if any. Server only (the feedback route and the mentor API). */
export async function getGradingNotes(taskId: string): Promise<string | undefined> {
  const snapshot = await secrets().doc(taskId).get();
  const notes: unknown = snapshot.data()?.gradingNotes;
  return typeof notes === "string" && notes ? notes : undefined;
}

/**
 * Firestore data for a validated task. `coding` and `lateUntil` are omitted (not undefined) when unset;
 * `gradingNotes` never goes on the task doc.
 */
function toStored(task: ValidTask) {
  const { title, type, description, status, maxAttempts, coding, dueAt, lateUntil } = task;
  return {
    title,
    type,
    description,
    status,
    maxAttempts,
    ...(coding ? { coding } : {}),
    dueAt: Timestamp.fromDate(new Date(dueAt)),
    ...(lateUntil ? { lateUntil: Timestamp.fromDate(new Date(lateUntil)) } : {}),
  };
}

/** A validated task's fields as the API returns them: dates as UTC ISO, `lateUntil` omitted when unset. */
function toDtoFields(task: ValidTask) {
  const { dueAt, lateUntil, ...rest } = task;
  return {
    ...rest,
    dueAt: new Date(dueAt).toISOString(),
    ...(lateUntil ? { lateUntil: new Date(lateUntil).toISOString() } : {}),
  };
}

/** All tasks, drafts included, latest due date first. Mentor/viewer only (enforced by the route). */
export async function listTasks(): Promise<TaskDto[]> {
  const snapshot = await tasks().orderBy("dueAt", "desc").limit(LIST_LIMIT).get();
  return snapshot.docs.flatMap((doc) => taskDocToDto(doc.id, doc.data()) ?? []);
}

export const TYPE_LOCKED = "This task already has submissions, so its type can't change.";
export const PROBLEM_LOCKED = "This task already has submissions, so its problem can't change.";

function submissionsFor(taskId: string) {
  return getAdminDb().collection("submissions").where("taskId", "==", taskId);
}

/** True once any student has submitted to the task (any status); the edit form then locks type and problem. */
export async function taskHasSubmissions(taskId: string): Promise<boolean> {
  return !(await submissionsFor(taskId).limit(1).get()).empty;
}

/** One task for the mentor API, with its grading notes. */
export async function getTask(id: string): Promise<TaskResult> {
  const [snapshot, gradingNotes] = await Promise.all([tasks().doc(id).get(), getGradingNotes(id)]);
  const task = snapshot.exists ? taskDocToDto(id, snapshot.data()) : undefined;
  return task ? { ok: true, task: { ...task, ...(gradingNotes ? { gradingNotes } : {}) } } : NOT_FOUND;
}

export async function createTask(task: ValidTask, createdBy: string): Promise<TaskDto> {
  const ref = tasks().doc();
  const now = Timestamp.now();
  // The task and its grading notes are written together, so a scenario task never exists without them.
  await getAdminDb().runTransaction(async (tx) => {
    tx.create(ref, { ...toStored(task), createdBy, createdAt: now, updatedAt: now });
    if (task.gradingNotes) tx.set(secrets().doc(ref.id), { gradingNotes: task.gradingNotes });
  });
  const at = now.toDate().toISOString();
  return { ...toDtoFields(task), id: ref.id, createdBy, createdAt: at, updatedAt: at };
}

/** Applies a patch to a stored task, giving a full task to re-validate with `taskInputSchema`. */
export function mergeTaskPatch(existing: EditableTaskDto, patch: TaskPatch): TaskInput {
  const { title, description, dueAt, status, maxAttempts } = existing;
  const type = patch.type ?? existing.type;
  // A coding task changed to another type drops its coding settings unless the patch sends new ones.
  const coding =
    patch.coding === null ? undefined : (patch.coding ?? (type === "coding" ? existing.coding : undefined));
  const lateUntil = patch.lateUntil === null ? undefined : (patch.lateUntil ?? existing.lateUntil);
  // Same for grading notes: they only belong to a scenario task.
  const gradingNotes =
    patch.gradingNotes === null ? undefined : (patch.gradingNotes ?? (type === "scenario" ? existing.gradingNotes : undefined));
  return { title, description, dueAt, status, maxAttempts, ...patch, type, coding, lateUntil, gradingNotes };
}

/**
 * Deletes a task and its `taskStats` doc in one transaction (T37). Students' submissions are kept: they stay in
 * their history and stop counting, like attempts on an unpublished task. The caller recomputes stats afterwards.
 */
export async function deleteTask(id: string): Promise<{ ok: true } | TaskError> {
  const db = getAdminDb();
  const ref = tasks().doc(id);
  return db.runTransaction(async (tx): Promise<{ ok: true } | TaskError> => {
    const snapshot = await tx.get(ref);
    if (!snapshot.exists) return NOT_FOUND;
    if (snapshot.data()?.status === "archived") return ARCHIVED;
    tx.delete(ref);
    tx.delete(db.collection("taskStats").doc(id));
    tx.delete(db.collection("taskSecrets").doc(id));
    return { ok: true };
  });
}

/** Edits (incl. publish/unpublish) a task: merge, re-validate the whole task, then write it in one transaction. */
export async function updateTask(id: string, patch: TaskPatch): Promise<TaskUpdateResult> {
  const db = getAdminDb();
  const ref = tasks().doc(id);
  return db.runTransaction(async (tx): Promise<TaskUpdateResult> => {
    const secretRef = db.collection("taskSecrets").doc(id);
    const [snapshot, secret] = await Promise.all([tx.get(ref), tx.get(secretRef)]);
    const stored = snapshot.exists ? taskDocToDto(id, snapshot.data()) : undefined;
    if (!stored) return NOT_FOUND;
    if (!isEditableTask(stored)) return ARCHIVED;
    const notes: unknown = secret.data()?.gradingNotes;
    const existing = typeof notes === "string" && notes ? { ...stored, gradingNotes: notes } : stored;

    const merged = taskInputSchema.safeParse(mergeTaskPatch(existing, patch));
    if (!merged.success) {
      return { ok: false, status: 400, message: merged.error.issues[0]?.message ?? "Invalid task." };
    }

    // Once students have submitted, the type and the judge problem are fixed: changing them would mix results
    // that were marked against something else.
    const typeChanged = existing.type !== merged.data.type;
    const problemChanged = existing.coding?.problemSlug !== merged.data.coding?.problemSlug;
    if ((typeChanged || problemChanged) && !(await tx.get(submissionsFor(id).limit(1))).empty) {
      return { ok: false, status: 409, message: typeChanged ? TYPE_LOCKED : PROBLEM_LOCKED };
    }

    const fields = toDtoFields(merged.data);
    const affectsStats =
      existing.status !== merged.data.status || existing.type !== merged.data.type || existing.dueAt !== fields.dueAt;
    const now = Timestamp.now();
    const createdAt = Timestamp.fromDate(new Date(existing.createdAt));
    tx.set(ref, { ...toStored(merged.data), createdBy: existing.createdBy, createdAt, updatedAt: now });
    if (merged.data.gradingNotes) tx.set(secretRef, { gradingNotes: merged.data.gradingNotes });
    else if (secret.exists) tx.delete(secretRef);
    return {
      ok: true,
      affectsStats,
      task: {
        ...fields,
        id,
        createdBy: existing.createdBy,
        createdAt: existing.createdAt,
        updatedAt: now.toDate().toISOString(),
      },
    };
  });
}
