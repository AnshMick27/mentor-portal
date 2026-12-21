import { z } from "zod";
import { timestampLike } from "@/lib/validation/timestamp";
import { storedUserSchema, type Branch } from "@/lib/validation/user";

/** One student account as the mentor's student list shows it. */
export type StudentRow = {
  uid: string;
  name: string;
  email: string;
  rollNo?: string;
  branch?: Branch;
  onboarded: boolean;
  removed: boolean;
  /** Waiting for a mentor's approval (T48); absent = approved. */
  pending?: boolean;
  /** The batch label once a mentor archived this student (T52a); absent = current batch. */
  archivedBatch?: string;
  /** When the account was created (first sign-in); missing on very old docs. */
  joinedAt?: Date;
  /** Main deadlines missed, from `studentStats`; absent when the student has no stats doc (e.g. not onboarded). */
  missedCount?: number;
};

const userDocSchema = storedUserSchema.extend({ createdAt: timestampLike.optional() });

/** A `users/{uid}` doc → a row; anything that is not a valid student doc is skipped (undefined). */
export function toStudentRow(uid: string, data: unknown): StudentRow | undefined {
  const parsed = userDocSchema.safeParse(data);
  if (!parsed.success || parsed.data.role !== "student") return undefined;
  const { name, email, rollNo, branch, onboarded, removed, pendingApproval, archivedBatch, createdAt } = parsed.data;
  return {
    uid,
    name,
    email,
    onboarded,
    removed: removed === true,
    ...(pendingApproval === true ? { pending: true } : {}),
    ...(archivedBatch ? { archivedBatch } : {}),
    ...(rollNo ? { rollNo } : {}),
    ...(branch ? { branch } : {}),
    ...(createdAt ? { joinedAt: createdAt.toDate() } : {}),
  };
}

/** Adds each student's `missedCount` (uid → count) to their row; rows without stats are left as they are. */
export function withMissedCounts(rows: readonly StudentRow[], missed: ReadonlyMap<string, number>): StudentRow[] {
  return rows.map((row) => {
    const missedCount = missed.get(row.uid);
    return missedCount === undefined ? row : { ...row, missedCount };
  });
}

/** Case-insensitive match on name, email or roll number; blank search keeps everyone. */
export function searchStudents(rows: readonly StudentRow[], search: string): StudentRow[] {
  const needle = search.trim().toLowerCase();
  if (!needle) return [...rows];
  return rows.filter((row) => [row.name, row.email, row.rollNo ?? ""].some((field) => field.toLowerCase().includes(needle)));
}

/**
 * Waiting for approval (T48), active, removed and archived (T52a) students, each by name. A removed student is only
 * under removed; an archived one only under archived.
 */
export function splitStudents(rows: readonly StudentRow[]): {
  pending: StudentRow[];
  active: StudentRow[];
  removed: StudentRow[];
  archived: StudentRow[];
} {
  const byName = (a: StudentRow, b: StudentRow) => a.name.localeCompare(b.name) || a.email.localeCompare(b.email);
  return {
    pending: rows.filter((row) => !row.removed && !row.archivedBatch && row.pending === true).sort(byName),
    active: rows.filter((row) => !row.removed && !row.archivedBatch && row.pending !== true).sort(byName),
    removed: rows.filter((row) => row.removed).sort(byName),
    archived: rows.filter((row) => !row.removed && row.archivedBatch).sort(byName),
  };
}

/** `POST /api/students/[uid]/approve` reply (T48). */
export const approvalResponseSchema = z.object({ student: z.object({ uid: z.string(), pendingApproval: z.literal(false) }) });

/** `POST /api/students/[uid]/remove|restore` reply. */
export const removalResponseSchema = z.object({ student: z.object({ uid: z.string(), removed: z.boolean() }) });
