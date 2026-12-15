import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { TypeProgressView } from "@/components/progress/TypeProgress";
import { StudentProfile } from "@/components/mentor/StudentProfile";
import { StudentTaskDetail } from "@/components/student/StudentTaskDetail";
import { typeProgress } from "@/lib/progress/typeProgress";
import type { SubmissionView } from "@/lib/submissions/submissionDoc";
import type { TaskDto } from "@/lib/validation/task";

vi.mock("@/components/auth/AuthProvider", () => ({ useAuth: () => ({ getIdToken: async () => "token" }) }));

const task = (id: string, dueAt: string, extra: Partial<TaskDto> = {}): TaskDto => ({
  id,
  title: `Resume ${id}`,
  type: "resume",
  description: "",
  dueAt,
  status: "published",
  maxAttempts: 3,
  createdBy: "m1",
  createdAt: "2026-09-01T00:00:00.000Z",
  updatedAt: "2026-09-01T00:00:00.000Z",
  ...extra,
});

let n = 0;
function attempt(taskId: string, score: number, extra: Partial<SubmissionView> = {}): SubmissionView {
  n += 1;
  return {
    id: `s${n}`,
    taskId,
    uid: "u1",
    type: "resume",
    attempt: 1,
    createdAt: new Date(`2026-10-${String(n).padStart(2, "0")}T10:00:00Z`),
    status: "done",
    content: "x",
    result: { score, summary: "", strengths: [], improvements: [], nextSteps: [] },
    ...extra,
  };
}

const crit = (name: string, score: number) => ({ name, score, comment: "" });

const r1 = task("r1", "2026-10-05T18:29:00.000Z");
const r2 = task("r2", "2026-10-20T18:29:00.000Z");
const r3 = task("r3", "2026-11-05T18:29:00.000Z");

describe("typeProgress (T53)", () => {
  it("shows nothing on a first task of a type, or before this task has a counted score", () => {
    expect(typeProgress("r1", [r1, r2], [attempt("r1", 5)])).toBeUndefined();
    expect(typeProgress("r2", [r1, r2], [attempt("r1", 5)])).toBeUndefined();
    expect(typeProgress("r2", [r1, r2], [attempt("r1", 5), attempt("r2", 7, { status: "queued", result: undefined })])).toBeUndefined();
  });

  it("compares best scores with the previous task by due date and lists the history oldest first", () => {
    const progress = typeProgress("r3", [r3, r1, r2], [attempt("r1", 4), attempt("r2", 6), attempt("r2", 5.5), attempt("r3", 7.5)]);
    expect(progress?.history.map((p) => [p.taskId, p.score, p.current])).toEqual([
      ["r1", 4, false],
      ["r2", 6, false],
      ["r3", 7.5, true],
    ]);
    expect(progress?.previous.taskId).toBe("r2");
    expect(progress).toMatchObject({ delta: 1.5, trend: "up" });
  });

  it("ignores late and failed attempts, drafts, other types and later tasks", () => {
    const tasks = [r1, r2, r3, task("d", "2026-10-10T18:29:00.000Z", { status: "draft" }), task("c", "2026-10-12T18:29:00.000Z", { type: "coding" })];
    const progress = typeProgress("r2", tasks, [
      attempt("r1", 9, { late: true }),
      attempt("r1", 3),
      attempt("r1", 0, { status: "error", result: undefined }),
      attempt("d", 10),
      attempt("c", 10),
      attempt("r2", 3),
      attempt("r3", 10),
    ]);
    expect(progress?.history.map((p) => p.taskId)).toEqual(["r1", "r2"]);
    expect(progress).toMatchObject({ delta: 0, trend: "same" });
  });

  it("matches criteria by name (case and spaces ignored) and marks new ones", () => {
    const before = attempt("r1", 5, { result: { score: 5, summary: "", strengths: [], improvements: ["Add numbers"], nextSteps: [], criteria: [crit("Impact", 4), crit("Format", 6), crit("Clarity", 5)] } });
    const now = attempt("r2", 6, { result: { score: 6, summary: "", strengths: [], improvements: [], nextSteps: [], criteria: [crit(" impact", 7), crit("Format", 5), crit("Clarity", 5), crit("Keywords", 6)] } });
    const progress = typeProgress("r2", [r1, r2], [before, now]);
    expect(progress?.criteria).toEqual([
      { name: " impact", now: 7, before: 4, trend: "up" },
      { name: "Format", now: 5, before: 6, trend: "down" },
      { name: "Clarity", now: 5, before: 5, trend: "same" },
      { name: "Keywords", now: 6 },
    ]);
    expect(progress?.lastImprovements).toEqual(["Add numbers"]);
  });

  it("compares tests passed on coding tasks", () => {
    const c1 = task("c1", "2026-10-05T18:29:00.000Z", { type: "coding" });
    const c2 = task("c2", "2026-10-20T18:29:00.000Z", { type: "coding" });
    const judge = (passed: number) => ({ score: passed, summary: "", strengths: [], improvements: [], nextSteps: [], judge: { passed, total: 10, verdict: "WA" } });
    const progress = typeProgress("c2", [c1, c2], [attempt("c1", 4, { type: "coding", result: judge(4) }), attempt("c2", 8, { type: "coding", result: judge(8) })]);
    expect(progress?.judge).toEqual({ now: { passed: 8, total: 10 }, before: { passed: 4, total: 10 } });
  });

  it("works for an archived batch's tasks", () => {
    const a1 = { ...r1, status: "archived" as const };
    const a2 = { ...r2, status: "archived" as const };
    expect(typeProgress("r2", [a1, a2], [attempt("r1", 5), attempt("r2", 4)])).toMatchObject({ delta: -1, trend: "down" });
  });
});

describe("TypeProgressView (T53)", () => {
  const progress = typeProgress("r2", [r1, r2], [
    attempt("r1", 5, { result: { score: 5, summary: "", strengths: [], improvements: ["Quantify results"], nextSteps: [], criteria: [crit("Impact", 4)] } }),
    attempt("r2", 6.5, { result: { score: 6.5, summary: "", strengths: [], improvements: [], nextSteps: [], criteria: [crit("Impact", 6)] } }),
  ]);
  if (!progress) throw new Error("expected progress");

  it("says the change in words, lists scores, criteria and last time's points", () => {
    const html = renderToStaticMarkup(<TypeProgressView progress={progress} audience="student" />);
    expect(html).toContain("Your progress in Resume");
    expect(html).toContain("+1.5 since Resume r1");
    expect(html).toContain(">Up<");
    expect(html).toContain("Resume r2 (this task)");
    expect(html).toContain("6.5 / 10");
    expect(html).toContain("4.0 / 10 → 6.0 / 10");
    expect(html).toContain("Last time you were asked to work on");
    expect(html).toContain("Quantify results");
    expect(html).toContain("<h2");
    expect(html).toContain("<h3");
  });

  it("uses mentor wording and a lower heading level on the profile", () => {
    const html = renderToStaticMarkup(<TypeProgressView progress={progress} audience="mentor" level={3} />);
    expect(html).toContain("Progress in Resume");
    expect(html).not.toContain("Your progress");
    expect(html).toContain("Last time&#x27;s points to work on");
    expect(html).not.toContain("<h2");
  });

  it("appears on the student task page when given", () => {
    const now = new Date("2026-10-25T00:00:00Z");
    const html = renderToStaticMarkup(<StudentTaskDetail task={r2} submissions={[]} now={now} typeProgress={progress} />);
    expect(html).toContain("Your progress in Resume");
    expect(renderToStaticMarkup(<StudentTaskDetail task={r2} submissions={[]} now={now} />)).not.toContain("Your progress");
  });

  it("appears in the mentor profile's task row", () => {
    const subs = [
      attempt("r1", 5),
      attempt("r2", 7),
    ];
    const html = renderToStaticMarkup(
      <StudentProfile
        data={{
          uid: "u1",
          user: { name: "Kabir", email: "k@college.ac.in", role: "student", onboarded: true, showOnLeaderboard: false },
          tasks: [r1, r2],
          firstPage: { submissions: subs },
        }}
        submissions={subs}
        now={new Date("2026-10-25T00:00:00Z")}
        hasMore={false}
        loadingMore={false}
        onLoadMore={() => undefined}
      />,
    );
    expect(html).toContain("Progress in Resume");
    expect(html).toContain("+2.0 since Resume r1");
  });
});
