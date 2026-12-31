"use client";

import { useCallback } from "react";
import { useSignedInProfile } from "@/components/auth/AuthProvider";
import { StudentContests } from "@/components/contests/StudentContests";
import { QueryStatus, Refreshing } from "@/components/QueryStatus";
import { PageHeader } from "@/components/ui/PageHeader";
import { useAsyncData } from "@/components/useAsyncData";
import { useNow } from "@/components/useNow";
import { loadStudentContests } from "@/lib/contests/queries";
import { getClientDb } from "@/lib/firebase/client";

export default function StudentContestsPage() {
  const { uid, archivedBatch } = useSignedInProfile();
  const now = useNow(60_000);
  const load = useCallback(() => loadStudentContests(getClientDb(), uid, archivedBatch), [uid, archivedBatch]);
  const { state, reload, refresh, refreshing } = useAsyncData(load, "Could not load your contests. Please try again.");
  return (
    <>
      <PageHeader title="LeetCode contests" subtitle="Fill in each contest after it ends to see if you are improving." />
      {refreshing && <Refreshing />}
      {state.status === "ready" ? (
        <StudentContests rows={state.data} now={now} canEdit={!archivedBatch} onChanged={refresh} />
      ) : (
        <QueryStatus state={state} onRetry={reload} loadingLabel="Loading your contests…" />
      )}
    </>
  );
}
