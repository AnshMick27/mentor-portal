import type { ReactNode } from "react";
import { Card } from "@/components/ui/Card";
import { Note } from "@/components/ui/Note";
import { StatusChip, type ChipTone } from "@/components/ui/StatusChip";
import { contestName, contestTrend, VERDICT_LABEL, type ContestAverage, type ContestRow, type ContestTrend, type Verdict } from "@/lib/contests/trend";
import { formatIstDay } from "@/lib/dates/ist";
import { CONTEST_QUESTIONS, type ContestResult } from "@/lib/validation/contest";
import { ContestCharts } from "./ContestCharts";

export const formatRank = (rank: number | undefined) => (rank === undefined ? "no rank" : `rank ${rank.toLocaleString("en-IN")}`);

const VERDICT: Record<Verdict, { tone: ChipTone; note: "success" | "info" | "warning"; title: string }> = {
  improving: { tone: "success", note: "success", title: "Improving" },
  steady: { tone: "neutral", note: "info", title: "Holding steady" },
  slipping: { tone: "warning", note: "warning", title: "Lower than before" },
};

export function VerdictChip({ trend }: { trend: ContestTrend | undefined }) {
  if (!trend) return <StatusChip tone="neutral">Too early to say</StatusChip>;
  return <StatusChip tone={VERDICT[trend.verdict].tone}>{VERDICT_LABEL[trend.verdict]}</StatusChip>;
}

const averageText = (average: ContestAverage) =>
  `${average.solved.toFixed(1)} solved, ${average.rank === undefined ? "no rank" : `rank ${average.rank.toLocaleString("en-IN")}`}`;

function TrendNote({ trend }: { trend: ContestTrend }) {
  const { note, title } = VERDICT[trend.verdict];
  const span = trend.size === 1 ? "contest" : `${trend.size} contests`;
  return (
    <Note tone={note} title={title}>
      <p>
        Last {span}: {averageText(trend.recent)}
        {trend.size > 1 ? " on average" : ""}. The {span} before: {averageText(trend.earlier)}.
      </p>
    </Note>
  );
}

export function resultText(result: ContestResult): string {
  return result.participated ? `${result.solved ?? 0} of ${CONTEST_QUESTIONS} solved · ${formatRank(result.rank)}` : "Did not take part";
}

/** "+1 solved · 1,200 places better", in words so colour is never needed. */
export function changeText(change: NonNullable<ContestRow["change"]>): string {
  const solved = change.solved === 0 ? "same number solved" : `${Math.abs(change.solved)} ${change.solved > 0 ? "more" : "fewer"} solved`;
  if (change.rank === undefined) return solved;
  const rank = change.rank === 0 ? "same rank" : `${Math.abs(change.rank).toLocaleString("en-IN")} places ${change.rank > 0 ? "better" : "lower"}`;
  return `${solved}, ${rank}`;
}

/** Verdict and charts (nothing before there are two contests to compare). */
export function ContestTrendView({ rows }: { rows: readonly ContestRow[] }) {
  const trend = contestTrend(rows);
  if (!trend) return <p className="text-sm text-muted">The trend appears after two contests with a result.</p>;
  return (
    <div className="flex flex-col gap-3">
      <TrendNote trend={trend} />
      <ContestCharts rows={rows} />
    </div>
  );
}

/** Every contest with its result and the change since the last one taken. `action` adds e.g. an edit button per row. */
export function ContestHistory({ rows, action }: { rows: readonly ContestRow[]; action?: (row: ContestRow) => ReactNode }) {
  return (
    <ul className="flex flex-col gap-3">
      {rows.map((row) => (
        <Card as="li" key={row.contest.id} className="flex flex-col gap-1">
          <span className="flex flex-wrap items-baseline justify-between gap-x-3">
            <span className="font-semibold">{contestName(row.contest)}</span>
            <span className="text-sm text-muted">{formatIstDay(row.contest.startsAt)}</span>
          </span>
          <span className={row.result ? "" : "text-muted"}>{row.result ? resultText(row.result) : "Not filled in"}</span>
          {row.change && <span className="text-sm text-muted">Since the last one: {changeText(row.change)}</span>}
          {action?.(row)}
        </Card>
      ))}
    </ul>
  );
}
