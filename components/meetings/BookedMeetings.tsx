"use client";

import { useCallback } from "react";
import { cardClasses } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { Section } from "@/components/ui/Section";
import { TextLink } from "@/components/ui/TextLink";
import { useAsyncData } from "@/components/useAsyncData";
import { loadComingMeetings } from "@/lib/meetings/queries";
import { getClientDb } from "@/lib/firebase/client";
import type { MeetingSlot } from "@/lib/validation/meeting";
import { slotWhen } from "./MeetingParts";
import { BookedBy } from "./MentorMeetings";

const SHOWN = 6;

/** Mentor home: who has booked a one-to-one, soonest first (every mentor's meetings). */
export function BookedMeetings() {
  const load = useCallback(() => loadComingMeetings(getClientDb(), new Date()), []);
  const { state } = useAsyncData(load, "Could not load the meetings. Open the Meetings page to try again.");
  if (state.status === "loading") return null;
  return <BookedMeetingsView slots={state.status === "ready" ? state.data : []} error={state.status === "error" ? state.message : undefined} />;
}

export function BookedMeetingsView({ slots, error }: { slots: readonly MeetingSlot[]; error?: string }) {
  const booked = slots.filter((slot) => slot.status === "booked");
  return (
    <Section
      title="Booked one-to-ones"
      count={error ? undefined : booked.length}
      action={
        <TextLink href="/mentor/meetings" className="inline-flex min-h-11 items-center text-sm">
          All meetings
        </TextLink>
      }
    >
      {error || booked.length === 0 ? (
        <EmptyState>{error ?? "Nobody has booked a meeting."}</EmptyState>
      ) : (
        <ul className={cardClasses({ padding: "none", className: "divide-y divide-line" })}>
          {booked.slice(0, SHOWN).map((slot) => (
            <li key={slot.id} className="flex flex-col px-4 py-3">
              <BookedBy slot={slot} />
              <span className="text-sm text-muted">
                {slotWhen(slot)} with {slot.mentorName}
              </span>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}
