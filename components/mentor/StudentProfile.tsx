import type { ReactNode } from "react";
import { TypeProgressView } from "@/components/progress/TypeProgress";
import { MissCountdownChip } from "@/components/mentor/MissCountdownChip";
import { AttemptList } from "@/components/student/SubmissionHistory";
import { Button } from "@/components/ui/Button";
import { cardClasses } from "@/components/ui/Card";
import { Disclosure } from "@/components/ui/Disclosure";
import { EmptyState } from "@/components/ui/EmptyState";
import { Note } from "@/components/ui/Note";
import { PageHeader } from "@/components/ui/PageHeader";
import { ProgressBar } from "@/components/ui/ProgressBar";
import { formatScore } from "@/components/ui/Score";
import { Section } from "@/components/ui/Section";
import { Stat } from "@/components/ui/Stat";
import { StatusChip, type ChipTone } from "@/components/ui/StatusChip";
import { skillAverages } from "@/lib/dashboard/student";
import { attemptsOnOtherTasks, PROFILE_STATE_LABEL, profileTaskRows, type ProfileTaskRow } from "@/lib/dashboard/profile";
import type { StudentProfileData } from "@/lib/dashboard/profileQueries";
import { formatIst } from "@/lib/dates/ist";
import { MISS_LIMIT } from "@/lib/students/missLimit";
import { typeProgress, type TypeProgress } from "@/lib/progress/typeProgress";
import type { SubmissionView } from "@/lib/submissions/submissionDoc";
import { TASK_TYPE_LABEL } from "@/lib/validation/task";


const STATE_TONE: Record<ProfileTaskRow["state"], ChipTone> = {
  submitted: "success",
  missed: "warning",
  open: "neutral",
};

/** A score out of 10 with its bar underneath (Stitch design, T40c); just "—" before the first score. */
function ScoreStat({ label, value }: { label: string; value: number | undefined }) {
  return (
    <Stat label={label} value={formatScore(value)}>
      {value !== undefined && (
        <dd className="mt-1">
          <ProgressBar value={value} max={10} tone={value >= 7 ? "success" : value >= 5 ? "primary" : "warning"} />
        </dd>
      )}
    </Stat>
  );
}

function TaskRow({ row, now, progress }: { row: ProfileTaskRow; now: Date; progress?: TypeProgress }) {
  return (
    <li>
      <Disclosure
        className={cardClasses()}
        summary={
          <span className="flex flex-col gap-0.5">
          <span className="font-semibold break-words">{row.task.title}</span>
          <span className="text-sm text-muted">
            {TASK_TYPE_LABEL[row.task.type]} · Due {formatIst(row.task.dueAt)}
          </span>
          <span className="text-sm">
            <StatusChip tone={STATE_TONE[row.state]}>{PROFILE_STATE_LABEL[row.state]}</StatusChip>
            {" · "}
            {row.attemptsUsed} of {row.task.maxAttempts} attempts
            {row.bestScore !== undefined && <> · Best {formatScore(row.bestScore)}</>}
          </span>
          </span>
        }
      >
        <div className="mt-3 border-t border-line pt-3">
          {row.attempts.length === 0 ? (
            <EmptyState>No attempts.</EmptyState>
          ) : (
            <AttemptList submissions={row.attempts} now={now} audience="mentor" />
          )}
          {progress && (
            <div className="mt-4">
              <TypeProgressView progress={progress} audience="mentor" level={3} />
            </div>
          )}
        </div>
      </Disclosure>
    </li>
  );
}

/** A mentor's/viewer's read-only view of one student (SPEC.md §8.6): stats, every task, every attempt. */
export function StudentProfile({
  data,
  submissions,
  now,
  hasMore,
  loadingMore,
  onLoadMore,
  activity,
  actions,
}: {
  data: StudentProfileData;
  submissions: readonly SubmissionView[];
  now: Date;
  hasMore: boolean;
  loadingMore: boolean;
  onLoadMore: () => void;
  /** Mentor-only controls (Remove / Restore), shown under the student's details. */
  /** Contests and one-to-one meetings (§8.13, §8.14), shown after the tasks. */
  activity?: ReactNode;
  actions?: ReactNode;
}) {
  const { user, stats } = data;
  const rows = profileTaskRows(data.tasks, submissions, now);
  const others = attemptsOnOtherTasks(data.tasks, submissions);
  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-3">
        <PageHeader
          title={user.name}
          back={{ href: "/mentor/students", label: "Students" }}
          badge={
            user.removed === true ? (
              <StatusChip tone="danger">Removed</StatusChip>
            ) : user.archivedBatch ? (
              <StatusChip tone="neutral">Archived · {user.archivedBatch}</StatusChip>
            ) : undefined
          }
          subtitle={
            <>
              <p>
                {user.rollNo ?? "No roll number yet"} · {user.branch ?? "—"}
              </p>
              <p className="break-all">{user.email}</p>
            </>
          }
        />
      </div>

      {user.removed === true && (
        <Note tone="neutral">
          Removed from the portal: this student cannot sign in and is left out of dashboards and the export. Their work
          below is kept.
        </Note>
      )}

      {user.archivedBatch && user.removed !== true && (
        <Note tone="neutral">
          Archived with {user.archivedBatch}: these are the tasks and numbers of that batch, kept as they were. This student
          can still sign in to read their past work but cannot submit, and is left out of the current dashboards and export.
        </Note>
      )}

      {stats && !user.archivedBatch && user.removed !== true && (
        <p className="flex flex-wrap items-center gap-2 text-sm text-muted">
          <MissCountdownChip missedCount={stats.missedCount} />
          <span>More than {MISS_LIMIT} missed deadlines means removal from the process.</span>
        </p>
      )}

      {stats?.needsAttention && !user.archivedBatch && (
        <Note tone="warning">Needs attention: {stats.needsAttentionReason ?? "flagged"}</Note>
      )}

      <dl className={cardClasses({ padding: "none", className: "grid grid-cols-2 gap-x-6 gap-y-6 p-4 sm:grid-cols-4 sm:p-6" })}>
        <Stat label="Submitted" value={String(stats?.tasksSubmitted ?? 0)} />
        <Stat label="Missed" value={String(stats?.missedCount ?? 0)} />
        <ScoreStat label="Average" value={stats?.overallAvg} />
        {skillAverages(stats).map((skill) => (
          <ScoreStat key={skill.type} label={skill.label} value={skill.average} />
        ))}
      </dl>

      <Section title="Tasks">
        {rows.length === 0 ? (
          <EmptyState>No published tasks yet.</EmptyState>
        ) : (
          <ul className="flex flex-col gap-3">
            {rows.map((row) => (
              <TaskRow key={row.task.id} row={row} now={now} progress={typeProgress(row.task.id, data.tasks, submissions)} />
            ))}
          </ul>
        )}
        {others > 0 && (
          <p className="text-sm text-muted">
            {others} more attempt{others === 1 ? "" : "s"} on tasks that are no longer published.
          </p>
        )}
        {hasMore && (
          <Button variant="secondary" size="sm" className="self-start" onClick={onLoadMore} busy={loadingMore} busyLabel="Loading…">
            Load older attempts
          </Button>
        )}
      </Section>

      {activity}

      {actions && (
        <Section title="Access">
          <p className="text-sm text-muted">
            {user.removed === true
              ? "Restore this student to give them their access back."
              : "Remove this student if they are not your mentee. Their work is kept."}
          </p>
          {actions}
        </Section>
      )}
    </div>
  );
}
