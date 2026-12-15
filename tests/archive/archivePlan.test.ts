import { describe, expect, it } from "vitest";
import { archiveRequestSchema, chunk, isArchivedUser, studentsToArchive, tasksToArchive } from "@/lib/archive/archivePlan";
import { countedStudents } from "@/lib/stats/compute";
import { splitStudents, type StudentRow } from "@/lib/students/list";

describe("archive plan (T52a)", () => {
  it("archives approved, active students only", () => {
    const uids = studentsToArchive([
      { uid: "a", role: "student" },
      { uid: "notOnboardedYet", role: "student" },
      { uid: "pending", role: "student", pendingApproval: true },
      { uid: "removed", role: "student", removed: true },
      { uid: "done", role: "student", archivedBatch: "Batch 2025" },
      { uid: "m", role: "mentor" },
      { uid: "v", role: "viewer" },
    ]);
    expect(uids).toEqual(["a", "notOnboardedYet"]);
  });

  it("archives every task not archived yet, drafts included", () => {
    expect(
      tasksToArchive([
        { id: "p", status: "published" },
        { id: "d", status: "draft" },
        { id: "x", status: "archived" },
      ]),
    ).toEqual(["p", "d"]);
  });

  it("a label is required, trimmed and at most 40 characters", () => {
    expect(archiveRequestSchema.parse({ label: "  Batch 2026 " })).toEqual({ label: "Batch 2026" });
    expect(archiveRequestSchema.safeParse({ label: "   " }).success).toBe(false);
    expect(archiveRequestSchema.safeParse({ label: "x".repeat(41) }).success).toBe(false);
    expect(archiveRequestSchema.safeParse({ label: "ok", extra: 1 }).success).toBe(false);
  });

  it("chunks ids for transactions", () => {
    expect(chunk([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
    expect(chunk([], 2)).toEqual([]);
  });

  it("an empty label is not archived", () => {
    expect(isArchivedUser({})).toBe(false);
    expect(isArchivedUser({ archivedBatch: "" })).toBe(false);
    expect(isArchivedUser({ archivedBatch: "Batch 2026" })).toBe(true);
  });

  it("archived students leave the class stats", () => {
    const base = { name: "n", role: "student" as const, onboarded: true };
    expect(countedStudents([{ ...base, uid: "a" }, { ...base, uid: "b", archivedBatch: "Batch 2026" }]).map((u) => u.uid)).toEqual(["a"]);
  });

  it("the student list puts archived students in their own group", () => {
    const row = (uid: string, extra: Partial<StudentRow> = {}): StudentRow => ({ uid, name: uid, email: `${uid}@x`, onboarded: true, removed: false, ...extra });
    const groups = splitStudents([row("a"), row("old", { archivedBatch: "Batch 2026" }), row("gone", { removed: true, archivedBatch: "Batch 2026" })]);
    expect(groups.active.map((r) => r.uid)).toEqual(["a"]);
    expect(groups.archived.map((r) => r.uid)).toEqual(["old"]);
    expect(groups.removed.map((r) => r.uid)).toEqual(["gone"]);
  });
});
