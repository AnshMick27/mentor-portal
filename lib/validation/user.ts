import { z } from "zod";

export const ROLES = ["student", "mentor", "viewer"] as const;
export const roleSchema = z.enum(ROLES);
export type Role = z.infer<typeof roleSchema>;

/** SPEC.md §6. */
export const BRANCHES = ["CSE", "IT", "CSIT", "CSE-AIML", "CY", "CSE-DS", "EC", "ME", "OTHER"] as const;
export const branchSchema = z.enum(BRANCHES);
export type Branch = z.infer<typeof branchSchema>;

/** The fields of `users/{uid}` the app relies on (`createdAt` is server-only bookkeeping). */
export const storedUserSchema = z.object({
  name: z.string(),
  email: z.string(),
  role: roleSchema,
  rollNo: z.string().optional(),
  branch: branchSchema.optional(),
  onboarded: z.boolean(),
  showOnLeaderboard: z.boolean().default(false),
  /** Set by a mentor (T34a): access blocked, data kept, reversible. Absent = active. */
  removed: z.boolean().optional(),
  /** New students wait for a mentor (T48, SPEC §8.10). Absent = approved (everyone who signed up before T48). */
  pendingApproval: z.boolean().optional(),
  /**
   * Set when a mentor archives the batch (T52a, SPEC §8.11): the batch label. An archived student reads their own
   * history but cannot submit and leaves every new-batch number. Absent = current batch. `archivedAt`/`archivedBy`
   * are server-only bookkeeping.
   */
  archivedBatch: z.string().optional(),
});
export type StoredUser = z.infer<typeof storedUserSchema>;

/** What the API returns about a user, and what `requireUser` hands to route handlers. */
export type UserProfile = StoredUser & { uid: string };
