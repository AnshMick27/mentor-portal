import { cardClasses } from "@/components/ui/Card";
import { formatScore } from "@/components/ui/Score";
import { Section } from "@/components/ui/Section";
import { StatusChip, type ChipTone } from "@/components/ui/StatusChip";
import { formatIst } from "@/lib/dates/ist";
import type { Trend, TypeProgress } from "@/lib/progress/typeProgress";
import { TASK_TYPE_LABEL } from "@/lib/validation/task";

// "Your progress in <type>" (SPEC.md §8.12, T53). Up and down are said in words, never by colour alone.

const TREND_TONE: Record<Trend, ChipTone> = { up: "success", down: "danger", same: "neutral" };
const TREND_WORD: Record<Trend, string> = { up: "Up", down: "Down", same: "Same" };

function signed(delta: number): string {
  return delta > 0 ? `+${delta.toFixed(1)}` : delta.toFixed(1);
}

function Headline({ progress }: { progress: TypeProgress }) {
  const { delta, trend, previous } = progress;
  const text = trend === "same" ? `Same score as on ${previous.title}` : `${signed(delta)} since ${previous.title}`;
  return (
    <p className="flex flex-wrap items-center gap-2 text-sm">
      <StatusChip tone={TREND_TONE[trend]}>{TREND_WORD[trend]}</StatusChip>
      <span className="break-words">{text}</span>
    </p>
  );
}

/**
 * The progress block. `audience` picks the wording ("Your progress" for the student, "Progress" for mentors and
 * viewers); `level` the heading level (h2 on the task page, h3 inside a profile row).
 */
export function TypeProgressView({
  progress,
  audience,
  level = 2,
}: {
  progress: TypeProgress;
  audience: "student" | "mentor";
  level?: 2 | 3;
}) {
  const typeLabel = TASK_TYPE_LABEL[progress.type];
  const title = `${audience === "student" ? "Your progress" : "Progress"} in ${typeLabel}`;
  const Sub = level === 2 ? "h3" : "h4";
  const last = audience === "student" ? "Last time you were asked to work on" : "Last time's points to work on";
  return (
    <Section title={title} level={level}>
      <div className={cardClasses({ className: "flex flex-col gap-4" })}>
        <Headline progress={progress} />

        <div className="flex flex-col gap-2">
          <Sub className="text-sm font-semibold">Best score on each {typeLabel.toLowerCase()} task</Sub>
          <ol className="flex flex-col gap-1 text-sm">
            {progress.history.map((point) => (
              <li key={point.taskId} className="flex items-baseline justify-between gap-3">
                <span className="min-w-0 break-words">
                  {point.current ? <span className="font-semibold">{point.title} (this task)</span> : point.title}
                  <span className="text-muted"> · due {formatIst(point.dueAt)}</span>
                </span>
                <span className="shrink-0 font-medium tabular-nums">{formatScore(point.score)}</span>
              </li>
            ))}
          </ol>
        </div>

        {progress.judge && (
          <p className="text-sm">
            Tests passed: {progress.judge.now.passed} / {progress.judge.now.total} now, {progress.judge.before.passed} /{" "}
            {progress.judge.before.total} on {progress.previous.title}.
          </p>
        )}

        {progress.criteria.length > 0 && (
          <div className="flex flex-col gap-2">
            <Sub className="text-sm font-semibold">By criterion, against {progress.previous.title}</Sub>
            <ul className="flex flex-col gap-2 text-sm">
              {progress.criteria.map((criterion) => (
                <li key={criterion.name} className="flex flex-wrap items-center justify-between gap-2">
                  <span className="min-w-0 break-words">{criterion.name}</span>
                  <span className="flex items-center gap-2 tabular-nums">
                    {criterion.before === undefined ? (
                      <span>{formatScore(criterion.now)} · new</span>
                    ) : (
                      <>
                        <span>
                          {formatScore(criterion.before)} → {formatScore(criterion.now)}
                        </span>
                        {criterion.trend && <StatusChip tone={TREND_TONE[criterion.trend]}>{TREND_WORD[criterion.trend]}</StatusChip>}
                      </>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {progress.lastImprovements.length > 0 && (
          <div className="flex flex-col gap-2">
            <Sub className="text-sm font-semibold">
              {last} ({progress.previous.title})
            </Sub>
            <ul className="list-disc space-y-1 pl-5 text-sm">
              {progress.lastImprovements.map((item, index) => (
                <li key={index} className="break-words">
                  {item}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </Section>
  );
}
