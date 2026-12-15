import { z } from "zod";
import type { Role } from "@/lib/validation/user";

// Archiving a batch (SPEC.md §8.11, T52a): which docs change, the request and the reply. Pure, so the browser
// (T52b) and the server share it.

export const ARCHIVE_LABEL_MAX = 40;

/** `POST /api/archive` body: the batch label, e.g. "Batch 2026". */
export const archiveRequestSchema = z.strictObject({
  label: z
    .string()
    .trim()
    .min(1, 'Give the batch a name, e.g. "Batch 2026".')
    .max(ARCHIVE_LABEL_MAX, `The batch name must be at most ${ARCHIVE_LABEL_MAX} characters.`),
});
export type ArchiveRequest = z.infer<typeof archiveRequestSchema>;

/** `POST /api/archive` reply: what was archived in this run. */
export const archiveResponseSchema = z.object({
  archived: z.object({ label: z.string(), tasks: z.number().int().min(0), students: z.number().int().min(0) }),
});
export type ArchiveSummary = z.infer<typeof archiveResponseSchema>["archived"];

/** True once a mentor archived this account's batch. Staff keep the field harmlessly if they were students before. */
export function isArchivedUser(user: { archivedBatch?: string }): boolean {
  return typeof user.archivedBatch === "string" && user.archivedBatch.length > 0;
}

export type ArchiveCandidateUser = {
  uid: string;
  role: Role;
  removed?: boolean;
  pendingApproval?: boolean;
  archivedBatch?: string;
};

/**
 * Students who move to the archive: approved, not removed, not archived already. Pending students (likely the next
 * batch signing up early), removed accounts and staff stay as they are.
 */
export function studentsToArchive(users: readonly ArchiveCandidateUser[]): string[] {
  return users
    .filter((user) => user.role === "student" && user.removed !== true && user.pendingApproval !== true && !isArchivedUser(user))
    .map((user) => user.uid);
}

/** Every task not archived yet, drafts included. */
export function tasksToArchive(tasks: readonly { id: string; status: string }[]): string[] {
  return tasks.filter((task) => task.status !== "archived").map((task) => task.id);
}

/** Splits ids into runs of at most `size` (Firestore takes at most 500 writes per transaction). */
export function chunk<T>(items: readonly T[], size: number): T[][] {
  const runs: T[][] = [];
  for (let i = 0; i < items.length; i += size) runs.push(items.slice(i, i + size));
  return runs;
}
