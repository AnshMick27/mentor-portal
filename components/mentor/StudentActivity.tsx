"use client";

import { useCallback } from "react";
import { ContestHistory, ContestTrendView } from "@/components/contests/ContestProgress";
import { MeetingSummary } from "@/components/meetings/MeetingParts";
import { QueryStatus } from "@/components/QueryStatus";
import { Card, cardClasses } from "@/components/ui/Card";
import { Disclosure } from "@/components/ui/Disclosure";
import { EmptyState } from "@/components/ui/EmptyState";
import { Section } from "@/components/ui/Section";
import { useAsyncData } from "@/components/useAsyncData";
import { loadStudentContests } from "@/lib/contests/queries";
import type { ContestRow } from "@/lib/contests/trend";
import { getClientDb } from "@/lib/firebase/client";
import { loadMeetingsOf } from "@/lib/meetings/queries";
import type { MeetingSlot } from "@/lib/validation/meeting";

/** On the mentor's student profile: LeetCode contests (§8.13) and one-to-one meetings (§8.14). */
export function StudentActivity({ uid, archivedBatch }: { uid: string; archivedBatch?: string }) {
  const load = useCallback(async () => {
    const [contests, meetings] = await Promise.all([loadStudentContests(getClientDb(), uid, archivedBatch), loadMeetingsOf(getClientDb(), uid)]);
    return { contests, meetings };
  }, [uid, archivedBatch]);
  const { state, reload } = useAsyncData(load, "Could not load the contests and meetings. Please try again.");
  if (state.status !== "ready") return <QueryStatus state={state} onRetry={reload} loadingLabel="Loading contests and meetings…" />;
  return <StudentActivityView {...state.data} />;
}

export function StudentActivityView({ contests, meetings }: { contests: readonly ContestRow[]; meetings: readonly MeetingSlot[] }) {
  const answered = contests.filter((row) => row.result);
  const sorted = [...meetings].sort((a, b) => b.startsAt.getTime() - a.startsAt.getTime());
  return (
    <>
      <Section title="LeetCode contests">
        {answered.length === 0 ? (
          <EmptyState>No contest results filled in.</EmptyState>
        ) : (
          <>
            <ContestTrendView rows={answered} />
            <Disclosure className={cardClasses()} summary={<span className="font-medium">All results ({answered.length})</span>}>
              <div className="mt-3">
                <ContestHistory rows={answered} />
              </div>
            </Disclosure>
          </>
        )}
      </Section>
      <Section title="One-to-one meetings" count={meetings.length}>
        {sorted.length === 0 ? (
          <EmptyState>No meetings booked.</EmptyState>
        ) : (
          <ul className="flex flex-col gap-3">
            {sorted.map((slot) => (
              <Card as="li" key={slot.id} className="flex flex-col gap-2">
                <MeetingSummary slot={slot} />
              </Card>
            ))}
          </ul>
        )}
      </Section>
    </>
  );
}
