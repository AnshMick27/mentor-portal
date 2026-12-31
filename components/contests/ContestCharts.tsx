"use client";

import type { ReactElement } from "react";
import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { ContestRow } from "@/lib/contests/trend";
import { contestName } from "@/lib/contests/trend";
import { CONTEST_QUESTIONS } from "@/lib/validation/contest";

const BLUE = "#2563eb";
const AXIS_TICK = { fill: "currentColor", fontSize: 12, opacity: 0.75 };
const TOOLTIP = { borderRadius: 8, fontSize: 13, color: "#111" };
const MARGIN = { top: 8, right: 12, bottom: 0, left: 0 };
const compact = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 });

/** The latest contests the student took part in, oldest first, as the charts draw them. */
export function contestChartPoints(rows: readonly ContestRow[], max = 12) {
  return rows
    .flatMap(({ contest, result }) =>
      result?.participated && result.solved !== undefined
        ? [{ label: `${contest.kind === "weekly" ? "W" : "B"}${contest.number}`, name: contestName(contest), solved: result.solved, rank: result.rank }]
        : [],
    )
    .slice(0, max)
    .reverse();
}

function Chart({ title, children }: { title: string; children: ReactElement }) {
  return (
    <figure className="flex min-w-0 flex-col gap-2 rounded-lg border border-line p-3">
      <figcaption className="text-sm font-medium">{title}</figcaption>
      <div aria-hidden="true" className="h-44 w-full">
        <ResponsiveContainer width="100%" height="100%">
          {children}
        </ResponsiveContainer>
      </div>
    </figure>
  );
}

/** Questions solved and rank, one chart each (never two scales on one). The history list below holds the same numbers in text. */
export function ContestCharts({ rows }: { rows: readonly ContestRow[] }) {
  const points = contestChartPoints(rows);
  if (points.length < 2) return null;
  const nameOf = (label: unknown) => points.find((point) => point.label === label)?.name ?? "";
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <Chart title={`Questions solved (out of ${CONTEST_QUESTIONS})`}>
        <BarChart data={points} margin={MARGIN}>
          <CartesianGrid strokeOpacity={0.15} vertical={false} />
          <XAxis dataKey="label" tick={AXIS_TICK} minTickGap={8} />
          <YAxis domain={[0, CONTEST_QUESTIONS]} ticks={[0, 1, 2, 3, 4]} tick={AXIS_TICK} width={24} />
          <Tooltip labelFormatter={nameOf} formatter={(value) => [`${Number(value)} solved`]} separator="" contentStyle={TOOLTIP} cursor={{ fillOpacity: 0.1 }} />
          <Bar dataKey="solved" name="" fill={BLUE} radius={[4, 4, 0, 0]} maxBarSize={24} isAnimationActive={false} />
        </BarChart>
      </Chart>
      <Chart title="Rank (higher on the chart is better)">
        <LineChart data={points} margin={MARGIN}>
          <CartesianGrid strokeOpacity={0.15} vertical={false} />
          <XAxis dataKey="label" tick={AXIS_TICK} minTickGap={8} padding={{ left: 12, right: 12 }} />
          <YAxis reversed domain={[1, "auto"]} tick={AXIS_TICK} tickFormatter={(value) => compact.format(Number(value))} width={40} />
          <Tooltip labelFormatter={nameOf} formatter={(value) => [`Rank ${Number(value).toLocaleString("en-IN")}`]} separator="" contentStyle={TOOLTIP} />
          <Line dataKey="rank" name="" type="linear" stroke={BLUE} strokeWidth={2} dot={{ r: 4, fill: BLUE }} connectNulls isAnimationActive={false} />
        </LineChart>
      </Chart>
    </div>
  );
}
