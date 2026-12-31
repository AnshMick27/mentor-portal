"use client";

import { useCallback } from "react";
import { useSignedInProfile } from "@/components/auth/AuthProvider";
import { MentorContests } from "@/components/contests/MentorContests";
import { ExportButton } from "@/components/mentor/ExportButton";
import { QueryStatus, Refreshing } from "@/components/QueryStatus";
import { PageHeader } from "@/components/ui/PageHeader";
import { useAsyncData } from "@/components/useAsyncData";
import { useNow } from "@/components/useNow";
import { loadMentorContests, MENTOR_CONTESTS_SHOWN } from "@/lib/contests/queries";
import { getClientDb } from "@/lib/firebase/client";

export default function MentorContestsPage() {
  const profile = useSignedInProfile();
  const now = useNow(60_000);
  const load = useCallback(() => loadMentorContests(getClientDb()), []);
  const { state, reload, refresh, refreshing } = useAsyncData(load, "Could not load the contests. Please try again.");
  return (
    <>
      <PageHeader title="LeetCode contests" subtitle={`The latest ${MENTOR_CONTESTS_SHOWN} contests. Students type in their own results.`} actions={<ExportButton path="/api/contests/export" />} />
      {refreshing && <Refreshing />}
      {state.status === "ready" ? (
        <MentorContests data={state.data} now={now} canEdit={profile.role === "mentor"} onChanged={refresh} />
      ) : (
        <QueryStatus state={state} onRetry={reload} loadingLabel="Loading the contests…" />
      )}
    </>
  );
}
