"use client";

import { useCallback } from "react";
import { useSignedInProfile } from "@/components/auth/AuthProvider";
import { ContestReminder } from "@/components/contests/StudentContests";
import { QueryStatus } from "@/components/QueryStatus";
import { StudentDashboard } from "@/components/student/StudentDashboard";
import { StudentLeaderboard } from "@/components/student/StudentLeaderboard";
import { PageHeader } from "@/components/ui/PageHeader";
import { useAsyncData } from "@/components/useAsyncData";
import { loadStudentDashboard } from "@/lib/dashboard/studentQueries";
import { getClientDb } from "@/lib/firebase/client";

export default function StudentHomePage() {
  const { uid, name, archivedBatch } = useSignedInProfile();
  const load = useCallback(() => loadStudentDashboard(getClientDb(), uid, new Date(), archivedBatch), [uid, archivedBatch]);
  const { state, reload } = useAsyncData(load, "Could not load your dashboard. Please try again.");
  return (
    <>
      <PageHeader
        title={`Hi, ${name}`}
        tabTitle="Home"
        subtitle={archivedBatch ? "Your past feedback and numbers." : "What is due this week, and how you are doing."}
      />
      {state.status === "ready" ? (
        <div className="flex flex-col gap-8">
          {!archivedBatch && <ContestReminder uid={uid} />}
          <StudentDashboard data={state.data} archivedBatch={archivedBatch} />
          {/* The leaderboard belongs to the current batch (T52c). */}
          {!archivedBatch && <StudentLeaderboard />}
        </div>
      ) : (
        <QueryStatus state={state} onRetry={reload} loadingLabel="Loading your dashboard…" />
      )}
    </>
  );
}
