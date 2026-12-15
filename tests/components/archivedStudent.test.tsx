import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { StudentDashboard } from "@/components/student/StudentDashboard";
import { taskChip } from "@/components/student/taskStatus";
import { ARCHIVED_TASK_REASON, submitAvailability } from "@/lib/submissions/availability";
import { groupStudentTasks } from "@/lib/tasks/studentBoard";
import type { TaskDto } from "@/lib/validation/task";

const NOW = new Date("2026-12-15T06:00:00Z");

const task = (id: string, extra: Partial<TaskDto> = {}): TaskDto => ({
  id,
  title: `Task ${id}`,
  type: "resume",
  description: "",
  dueAt: "2026-12-20T18:29:00.000Z", // still in the future: archived early
  status: "archived",
  archivedBatch: "Batch 2026",
  maxAttempts: 3,
  createdBy: "m1",
  createdAt: "2026-09-01T00:00:00.000Z",
  updatedAt: "2026-09-01T00:00:00.000Z",
  ...extra,
});

describe("archived student's home (T52c)", () => {
  const data = { tasks: [task("a")], week: [], latest: [] };

  it("says the batch is archived and hides This week and Next steps", () => {
    const html = renderToStaticMarkup(<StudentDashboard data={data} now={NOW} archivedBatch="Batch 2026" />);
    expect(html).toContain("Your batch (Batch 2026) has been archived");
    expect(html).toContain("you can&#x27;t submit anything new");
    expect(html).toContain('href="/student/tasks"');
    expect(html).not.toContain("This week");
    expect(html).not.toContain("Next steps");
    expect(html).toContain("Latest feedback");
    expect(html).toContain("Your numbers");
  });

  it("a current student sees no archive note", () => {
    const html = renderToStaticMarkup(<StudentDashboard data={{ ...data, tasks: [] }} now={NOW} />);
    expect(html).not.toContain("has been archived");
    expect(html).toContain("This week");
  });
});

describe("archived tasks on the board and task page (T52c)", () => {
  it("are never due soon, even before their due date", () => {
    const progress = new Map([["done", { attemptsUsed: 1, bestScore: 7 }]]);
    const board = groupStudentTasks([task("open"), task("done"), task("draft", { status: "draft" })], progress, NOW);
    expect(board.dueSoon).toEqual([]);
    expect(board.submitted.map((t) => t.id)).toEqual(["done"]);
    expect(board.missed.map((t) => t.id)).toEqual(["open"]);
  });

  it("take no submissions and read Missed or Closed", () => {
    expect(submitAvailability(task("a"), 0, NOW)).toEqual({ open: false, reason: ARCHIVED_TASK_REASON });
    expect(taskChip({ ...task("a"), attemptsUsed: 0 }, NOW).label).toBe("Missed");
    expect(taskChip({ ...task("a"), attemptsUsed: 1, bestScore: 6 }, NOW).label).toBe("Closed");
  });
});
