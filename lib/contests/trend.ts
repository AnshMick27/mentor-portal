import { CONTEST_MINUTES, CONTEST_SCHEDULE, type Contest, type ContestInput, type ContestKind, type ContestResult } from "@/lib/validation/contest";
import { toIstInputValue } from "@/lib/dates/ist";

// Pure maths for the LeetCode contest tracker (SPEC.md §8.13). A LOWER rank is better.

const DAY_MS = 24 * 60 * 60 * 1000;
/** The home screen stops asking about a contest after two weeks; it can still be filled in on the Contests page. */
const ASK_FOR_DAYS = 14;
/** With equal questions solved, average ranks within 5% of each other count as "steady". */
const RANK_TOLERANCE = 0.05;

export const contestName = (contest: { kind: ContestKind; number: number }) => `${CONTEST_SCHEDULE[contest.kind].label} ${contest.number}`;

export function contestEnded(contest: Contest, now: Date): boolean {
  return now.getTime() >= contest.startsAt.getTime() + CONTEST_MINUTES * 60_000;
}

export type ContestRow = {
  contest: Contest;
  /** Absent = the student has not answered yet. */
  result?: ContestResult;
  /** Against the previous contest they took part in. `rank` > 0 = that many places better. */
  change?: { solved: number; rank?: number };
};

/** One student's contests, newest first, each with their result and the change since the last one they took. */
export function contestRows(contests: readonly Contest[], results: readonly ContestResult[]): ContestRow[] {
  const byContest = new Map(results.map((result) => [result.contestId, result]));
  let previous: ContestResult | undefined;
  const rows = [...contests]
    .sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime())
    .map((contest): ContestRow => {
      const result = byContest.get(contest.id);
      if (!result) return { contest };
      if (!result.participated || result.solved === undefined) return { contest, result };
      const row: ContestRow = { contest, result };
      if (previous?.solved !== undefined) {
        row.change = {
          solved: result.solved - previous.solved,
          ...(result.rank !== undefined && previous.rank !== undefined ? { rank: previous.rank - result.rank } : {}),
        };
      }
      previous = result;
      return row;
    });
  return rows.reverse();
}

export type Verdict = "improving" | "steady" | "slipping";
export const VERDICT_LABEL: Record<Verdict, string> = { improving: "Improving", steady: "Steady", slipping: "Slipping" };
export type ContestAverage = { solved: number; rank?: number };
export type ContestTrend = {
  verdict: Verdict;
  /** How many contests each side holds (1–3). */
  size: number;
  recent: ContestAverage;
  earlier: ContestAverage;
};

function average(results: readonly ContestResult[]): ContestAverage {
  const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;
  const ranks = results.flatMap((result) => result.rank ?? []);
  return { solved: mean(results.map((result) => result.solved ?? 0)), ...(ranks.length > 0 ? { rank: Math.round(mean(ranks)) } : {}) };
}

/**
 * Improving or not: the latest contests (up to 3) against the same number before them, so one bad Sunday does not
 * decide it. Questions solved come first; the rank decides only when those are equal. Undefined below two contests.
 */
export function contestTrend(rows: readonly ContestRow[]): ContestTrend | undefined {
  const taken = rows.flatMap((row) => (row.result?.participated && row.result.solved !== undefined ? [row.result] : []));
  const size = Math.min(3, Math.floor(taken.length / 2));
  if (size === 0) return undefined;
  const recent = average(taken.slice(0, size));
  const earlier = average(taken.slice(size, size * 2));
  return { size, recent, earlier, verdict: verdictOf(recent, earlier) };
}

function verdictOf(recent: ContestAverage, earlier: ContestAverage): Verdict {
  const solved = recent.solved - earlier.solved;
  if (Math.abs(solved) > 1e-9) return solved > 0 ? "improving" : "slipping";
  if (recent.rank === undefined || earlier.rank === undefined) return "steady";
  const better = (earlier.rank - recent.rank) / earlier.rank;
  if (Math.abs(better) <= RANK_TOLERANCE) return "steady";
  return better > 0 ? "improving" : "slipping";
}

/** Contests that ended in the last two weeks and have no answer yet, newest first: what the home screen asks about. */
export function contestsToAsk(rows: readonly ContestRow[], now: Date): Contest[] {
  return rows
    .filter(({ contest, result }) => !result && contestEnded(contest, now) && now.getTime() - contest.startsAt.getTime() < ASK_FOR_DAYS * DAY_MS)
    .map((row) => row.contest);
}

/** What the "Add a contest" form starts with: the one after the latest of that kind; blank when there is none. */
export function suggestContest(contests: readonly Contest[], kind: ContestKind): { number?: number; date?: string } {
  const latest = contests.filter((contest) => contest.kind === kind).sort((a, b) => b.number - a.number)[0];
  if (!latest) return {};
  const date = new Date(latest.startsAt.getTime() + CONTEST_SCHEDULE[kind].everyDays * DAY_MS);
  return { number: latest.number + 1, date: toIstInputValue(date.toISOString()).slice(0, 10) } satisfies Partial<ContestInput>;
}

export type ContestStudent = { uid: string; name: string; rollNo?: string };
export type ContestStanding = { student: ContestStudent; result: ContestResult };

/** One contest for mentors: who took part (best rank first), who said they did not, and who has not answered. */
export function contestStandings(contest: Contest, students: readonly ContestStudent[], results: readonly ContestResult[]) {
  const byUid = new Map(results.filter((result) => result.contestId === contest.id).map((result) => [result.uid, result]));
  const took: ContestStanding[] = [];
  const skipped: ContestStudent[] = [];
  const waiting: ContestStudent[] = [];
  for (const student of students) {
    const result = byUid.get(student.uid);
    if (!result) waiting.push(student);
    else if (result.participated) took.push({ student, result });
    else skipped.push(student);
  }
  took.sort(
    (a, b) =>
      (a.result.rank ?? Infinity) - (b.result.rank ?? Infinity) || // Infinity - Infinity is NaN: falls through
      (b.result.solved ?? 0) - (a.result.solved ?? 0) ||
      a.student.name.localeCompare(b.student.name),
  );
  return { took, skipped, waiting };
}

