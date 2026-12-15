import type { SubmissionView } from "@/lib/submissions/submissionDoc";
import { countsForScore } from "@/lib/submissions/scoring";
import type { TaskDto, TaskType } from "@/lib/validation/task";

// Progress on a repeated task type (SPEC.md §8.12, T53). Pure: worked out in the browser from submissions already
// stored. Only counted attempts (finished, scored, on time) are compared, like every score in the portal.

export type Trend = "up" | "down" | "same";

export type TypeProgressPoint = { taskId: string; title: string; dueAt: string; score: number; current: boolean };

export type CriterionChange = { name: string; now: number; before?: number; trend?: Trend };

export type TypeProgress = {
  type: TaskType;
  /** Every task of this type up to and including this one that has a counted score, oldest first. */
  history: TypeProgressPoint[];
  /** The task just before this one (with a counted score). */
  previous: TypeProgressPoint;
  /** Best score now minus best score on the previous task, one decimal. */
  delta: number;
  trend: Trend;
  /** AI tasks: this task's criteria (best attempt) against the previous task's, matched by name. */
  criteria: CriterionChange[];
  /** Coding tasks: tests passed in the best attempt, now and on the previous task. */
  judge?: { now: { passed: number; total: number }; before: { passed: number; total: number } };
  /** The previous best attempt's improvement points. */
  lastImprovements: string[];
};

type Counted = SubmissionView & { result: NonNullable<SubmissionView["result"]> };

/** The best counted attempt (highest score; the earlier one on a tie). */
function bestAttempt(submissions: readonly SubmissionView[]): Counted | undefined {
  let best: Counted | undefined;
  for (const submission of submissions) {
    if (!countsForScore(submission)) continue;
    const counted = submission as Counted;
    if (
      !best ||
      counted.result.score > best.result.score ||
      (counted.result.score === best.result.score && counted.createdAt < best.createdAt)
    ) {
      best = counted;
    }
  }
  return best;
}

const round1 = (value: number) => Math.round(value * 10) / 10;
const trendOf = (delta: number): Trend => (delta > 0 ? "up" : delta < 0 ? "down" : "same");
const key = (name: string) => name.trim().toLowerCase();

/** Due date, then id, so the order never depends on how the tasks were loaded. */
function byDue(a: TaskDto, b: TaskDto): number {
  return Date.parse(a.dueAt) - Date.parse(b.dueAt) || a.id.localeCompare(b.id);
}

/**
 * Progress for `taskId`: undefined unless this task has a counted score AND an earlier task of the same type has one.
 * `tasks` are the tasks the viewer can see (drafts are ignored); `submissions` are ONE student's, any task.
 */
export function typeProgress(taskId: string, tasks: readonly TaskDto[], submissions: readonly SubmissionView[]): TypeProgress | undefined {
  const current = tasks.find((task) => task.id === taskId);
  if (!current || current.status === "draft") return undefined;

  const sameType = tasks
    .filter((task) => task.type === current.type && task.status !== "draft" && byDue(task, current) <= 0)
    .sort(byDue);

  const byTask = new Map<string, SubmissionView[]>();
  for (const submission of submissions) byTask.set(submission.taskId, [...(byTask.get(submission.taskId) ?? []), submission]);

  const scored = sameType.flatMap((task) => {
    const best = bestAttempt(byTask.get(task.id) ?? []);
    return best ? [{ task, best }] : [];
  });
  const now = scored[scored.length - 1];
  const before = scored[scored.length - 2];
  if (!now || now.task.id !== current.id || !before) return undefined;

  const point = ({ task, best }: (typeof scored)[number]): TypeProgressPoint => ({
    taskId: task.id,
    title: task.title,
    dueAt: task.dueAt,
    score: best.result.score,
    current: task.id === current.id,
  });

  const delta = round1(now.best.result.score - before.best.result.score);
  const earlier = new Map((before.best.result.criteria ?? []).map((criterion) => [key(criterion.name), criterion.score]));
  const criteria = (now.best.result.criteria ?? []).map((criterion): CriterionChange => {
    const was = earlier.get(key(criterion.name));
    return was === undefined
      ? { name: criterion.name, now: criterion.score }
      : { name: criterion.name, now: criterion.score, before: was, trend: trendOf(round1(criterion.score - was)) };
  });
  const judgeNow = now.best.result.judge;
  const judgeBefore = before.best.result.judge;

  return {
    type: current.type,
    history: scored.map(point),
    previous: point(before),
    delta,
    trend: trendOf(delta),
    criteria,
    ...(judgeNow && judgeBefore
      ? {
          judge: {
            now: { passed: judgeNow.passed, total: judgeNow.total },
            before: { passed: judgeBefore.passed, total: judgeBefore.total },
          },
        }
      : {}),
    lastImprovements: before.best.result.improvements,
  };
}
