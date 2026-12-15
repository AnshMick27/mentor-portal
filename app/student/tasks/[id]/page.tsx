"use client";

import { use, useCallback } from "react";
import { useSignedInProfile } from "@/components/auth/AuthProvider";
import { QueryStatus } from "@/components/QueryStatus";
import { StudentTaskDetail } from "@/components/student/StudentTaskDetail";
import { useOwnTaskSubmissions } from "@/components/student/useOwnTaskSubmissions";
import { PageHeader } from "@/components/ui/PageHeader";
import { BackLink } from "@/components/ui/TextLink";
import { useAsyncData } from "@/components/useAsyncData";
import { useNow } from "@/components/useNow";
import { getClientDb } from "@/lib/firebase/client";
import { typeProgress } from "@/lib/progress/typeProgress";
import { loadStudentTask, loadTypeHistory } from "@/lib/tasks/studentQueries";
import { isValidTaskId } from "@/lib/validation/task";

/** The title is only known once the task loads, so keep the back link in place and say what is loading. */
function Loading({ state, onRetry }: { state: Parameters<typeof QueryStatus>[0]["state"]; onRetry: () => void }) {
  return (
    <>
      <BackLink href="/student/tasks">My tasks</BackLink>
      <QueryStatus state={state} onRetry={onRetry} loadingLabel="Loading the task…" />
    </>
  );
}

export default function StudentTaskPage({ params }: PageProps<"/student/tasks/[id]">) {
  const { id } = use(params);
  const { uid, archivedBatch } = useSignedInProfile();
  const load = useCallback(
    async () => (isValidTaskId(id) ? loadStudentTask(getClientDb(), id, archivedBatch) : undefined),
    [id, archivedBatch],
  );
  const { state, reload } = useAsyncData(load, "Could not load this task. Please try again.");
  const hasTask = state.status === "ready" && state.data !== undefined;
  const history = useOwnTaskSubmissions(uid, id, hasTask);
  // Progress on this task type (T53): the other tasks of the type and the student's attempts on them.
  const taskType = state.status === "ready" ? state.data?.type : undefined;
  const loadType = useCallback(
    async () => (taskType ? loadTypeHistory(getClientDb(), uid, taskType, archivedBatch) : undefined),
    [uid, taskType, archivedBatch],
  );
  const typeHistory = useAsyncData(loadType, "Could not load your earlier tasks.").state;
  // Ticks so an attempt stuck > 10 minutes flips to "Judge timed out" without a reload.
  const now = useNow(15_000);

  if (state.status !== "ready") return <Loading state={state} onRetry={reload} />;
  const task = state.data;
  if (!task) {
    return (
      <>
        <PageHeader title="Task not found" back={{ href: "/student/tasks", label: "My tasks" }} />
        <p>This task does not exist or is not available yet.</p>
      </>
    );
  }
  if (history.state.status !== "ready") return <Loading state={history.state} onRetry={history.retry} />;
  // The live list is the freshest for this task; the type history supplies the earlier ones. A failed load only
  // leaves the block out.
  const progress =
    typeHistory.status === "ready" && typeHistory.data
      ? typeProgress(task.id, typeHistory.data.tasks, [
          ...typeHistory.data.submissions.filter((submission) => submission.taskId !== task.id),
          ...history.state.data,
        ])
      : undefined;
  return <StudentTaskDetail task={task} submissions={history.state.data} now={now} typeProgress={progress} />;
}
