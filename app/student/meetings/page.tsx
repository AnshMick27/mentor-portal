"use client";

import { useCallback } from "react";
import { useSignedInProfile } from "@/components/auth/AuthProvider";
import { StudentMeetings } from "@/components/meetings/StudentMeetings";
import { QueryStatus, Refreshing } from "@/components/QueryStatus";
import { PageHeader } from "@/components/ui/PageHeader";
import { useAsyncData } from "@/components/useAsyncData";
import { useNow } from "@/components/useNow";
import { getClientDb } from "@/lib/firebase/client";
import { loadStudentMeetings } from "@/lib/meetings/queries";

export default function StudentMeetingsPage() {
  const { uid, archivedBatch } = useSignedInProfile();
  const now = useNow(60_000);
  const load = useCallback(() => loadStudentMeetings(getClientDb(), uid, new Date(), archivedBatch), [uid, archivedBatch]);
  const { state, reload, refresh, refreshing } = useAsyncData(load, "Could not load the meetings. Please try again.");
  return (
    <>
      <PageHeader title="One-to-one meetings" tabTitle="Meetings" subtitle="Book time with a mentor and read the notes afterwards." />
      {refreshing && <Refreshing />}
      {state.status === "ready" ? (
        <StudentMeetings data={state.data} now={now} archived={Boolean(archivedBatch)} onChanged={refresh} />
      ) : (
        <QueryStatus state={state} onRetry={reload} loadingLabel="Loading the meetings…" />
      )}
    </>
  );
}
