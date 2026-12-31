"use client";

import { useCallback } from "react";
import { useSignedInProfile } from "@/components/auth/AuthProvider";
import { MentorMeetings } from "@/components/meetings/MentorMeetings";
import { ExportButton } from "@/components/mentor/ExportButton";
import { QueryStatus, Refreshing } from "@/components/QueryStatus";
import { PageHeader } from "@/components/ui/PageHeader";
import { useAsyncData } from "@/components/useAsyncData";
import { useNow } from "@/components/useNow";
import { getClientDb } from "@/lib/firebase/client";
import { loadAllMeetings } from "@/lib/meetings/queries";

export default function MentorMeetingsPage() {
  const profile = useSignedInProfile();
  const now = useNow(60_000);
  const load = useCallback(() => loadAllMeetings(getClientDb(), new Date()), []);
  const { state, reload, refresh, refreshing } = useAsyncData(load, "Could not load the meetings. Please try again.");
  return (
    <>
      <PageHeader title="One-to-one meetings" tabTitle="Meetings" subtitle="Who has booked, and notes from each meeting." actions={<ExportButton path="/api/meetings/export" />} />
      {refreshing && <Refreshing />}
      {state.status === "ready" ? (
        <MentorMeetings slots={state.data} now={now} mentorUid={profile.role === "mentor" ? profile.uid : undefined} onChanged={refresh} />
      ) : (
        <QueryStatus state={state} onRetry={reload} loadingLabel="Loading the meetings…" />
      )}
    </>
  );
}
