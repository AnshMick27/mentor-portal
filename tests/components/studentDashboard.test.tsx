import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { primaryWeekTaskId, StudentDashboard } from "@/components/student/StudentDashboard";
import type { StudentDashboardData } from "@/lib/dashboard/studentQueries";
import type { SubmissionView } from "@/lib/submissions/submissionDoc";
import type { TaskDto } from "@/lib/validation/task";

const ts = (iso: string) => ({ toDate: () => new Date(iso) });

const resumeTask: TaskDto = {
  id: "r1",
  title: "Resume review",
  type: "resume",
  description: "",
  dueAt: "2026-10-03T18:29:00.000Z",
  status: "published",
  maxAttempts: 3,
  createdBy: "m1",
  createdAt: "2026-09-20T00:00:00.000Z",
  updatedAt: "2026-09-20T00:00:00.000Z",
};
const codingTask: TaskDto = { ...resumeTask, id: "c1", title: "Two sum", type: "coding" };

function result(id: string, taskId: string, score: number): SubmissionView {
  return {
    id,
    taskId,
    uid: "u1",
    type: taskId === "c1" ? "coding" : "resume",
    attempt: 1,
    createdAt: new Date("2026-09-30T06:30:00Z"),
    status: "done",
    content: "text",
    result: { score, summary: `Summary ${id}`, strengths: ["Clear"], improvements: [], nextSteps: [] },
  };
}

const full: StudentDashboardData = {
  tasks: [resumeTask, codingTask],
  week: [
    { ...codingTask, attemptsUsed: 0 },
    { ...resumeTask, attemptsUsed: 1, bestScore: 7.5 },
  ],
  latest: [result("s1", "r1", 7.5), result("s2", "gone", 4), result("s3", "c1", 10)],
  stats: {
    name: "Asha",
    rollNo: "0827CS1",
    branch: "CSE",
    tasksDue: 3,
    tasksSubmitted: 2,
    missedCount: 1,
    avgBySkill: { coding: 10, resume: 7.5 },
    overallAvg: 8.8,
    recentScores: [],
    latestNextSteps: ["Quantify impact", "Add links", "Fix grammar", "Fourth step"],
    needsAttention: true,
    needsAttentionReason: "Missed 2 of the last 4 tasks",
    showOnLeaderboard: false,
    updatedAt: ts("2026-09-30T00:00:00Z"),
  },
};

const NOW = new Date("2026-10-01T06:00:00Z"); // 11:30 am IST, two days before the tasks are due
const render = (data: StudentDashboardData) => renderToStaticMarkup(<StudentDashboard data={data} now={NOW} />);

describe("StudentDashboard miss countdown (T54b)", () => {
  const withMissed = (missedCount: number): StudentDashboardData => ({ ...full, stats: full.stats && { ...full.stats, missedCount } });

  it("tells the student how many more deadlines they can miss, and the rule", () => {
    const html = render(full);
    expect(html).toContain("Missed 1: you can miss 2 more deadlines");
    expect(html).toContain("more than 3 tasks, you will be removed from the process and the group");
    expect(html.indexOf("you can miss 2 more")).toBeLessThan(html.indexOf("This week"));
    expect(render(withMissed(0))).toContain("No missed deadlines: you can miss at most 3 more deadlines");
    expect(render(withMissed(2))).toContain("Missed 2: you can miss 1 more deadline<");
  });

  it("warns loudly with no misses left and over the limit", () => {
    const last = render(withMissed(3));
    expect(last).toContain("You have missed 3 deadlines: no misses left");
    expect(last).toContain('role="alert"');
    expect(render(withMissed(5))).toContain("That is more than the 3 allowed. Talk to your mentor.");
  });

  it("is not shown without stats or for an archived student", () => {
    expect(render({ ...full, stats: undefined })).not.toContain("deadlines");
    const archived = renderToStaticMarkup(<StudentDashboard data={full} now={NOW} archivedBatch="Batch 2025" />);
    expect(archived).not.toContain("you can miss");
  });
});

describe("StudentDashboard", () => {
  it("shows summary numbers, skill averages and this week's tasks with their state", () => {
    const html = render(full);
    expect(html).toContain("8.8 / 10");
    expect(html).toContain("Coding</dt>");
    expect(html).not.toContain("Written intro</dt>"); // no intro score yet
    expect(html).toContain('href="/student/tasks/c1"');
    expect(html).toContain(">Not started</span>");
    expect(html).toContain("Due in 2 days (3 Oct 2026, 11:59 pm IST)");
    expect(html).toContain("Best 7.5 / 10 · 1 of 3 attempts used");
    expect(html).toContain(">Can improve · 2 tries left</span>");
    expect(html).toContain('href="/student/tasks"');
  });

  it("lists the latest results expandable, all closed, with a type label when the task is gone", () => {
    const html = render(full);
    expect(html.match(/<details/g)).toHaveLength(3);
    expect(html).not.toContain("<details open"); // collapsed so the list stays short at 360 px (UX-04)
    expect(html).toContain("Summary s1");
    expect(html).toContain(">Resume<"); // task "gone" falls back to its type label
  });

  it("puts what is due first: This week, Next steps, Latest feedback, then numbers and Progress (UX-04)", () => {
    const html = render(full);
    const order = ["This week", "Next steps", "Latest feedback", "Your numbers", "Progress"].map((title) =>
      html.indexOf(`>${title}</h2>`),
    );
    expect(order.every((index) => index >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });

  it("highlights only the first task with nothing sent yet, with a Start label", () => {
    const html = render(full);
    expect(html.match(/bg-blue-50/g)).toHaveLength(1);
    expect(html.match(/Start →/g)).toHaveLength(1);
    const linkTag = (id: string) => /<a [^>]*>/.exec(html.slice(html.lastIndexOf("<a ", html.indexOf(`href="/student/tasks/${id}"`))))?.[0];
    expect(linkTag("c1")).toContain("bg-blue-50");
    expect(linkTag("r1")).not.toContain("bg-blue-50");
    expect(primaryWeekTaskId(full.week)).toBe("c1");
    expect(primaryWeekTaskId([{ ...full.week[1]! }])).toBeUndefined(); // already submitted
    expect(primaryWeekTaskId([{ ...full.week[0]!, attemptsUsed: 1 }])).toBeUndefined(); // being checked
  });

  it("shows at most 3 next steps and never the needs-attention flag", () => {
    const html = render(full);
    expect(html).toContain("Fix grammar");
    expect(html).not.toContain("Fourth step");
    expect(html).not.toContain("Missed 2 of the last 4 tasks");
  });

  it("has friendly empty states for a brand-new student without stats", () => {
    const html = render({ tasks: [], week: [], latest: [] });
    expect(html).toContain("Nothing due in the next 7 days.");
    expect(html).toContain("No feedback yet.");
    expect(html).toContain("Your next steps appear here");
    expect(html).toContain("—");
  });
});
