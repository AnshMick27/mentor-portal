"use client";

import { useState, type FormEvent } from "react";
import { useApiAction } from "@/components/useApiAction";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { ConfirmAction } from "@/components/ui/ConfirmAction";
import { EmptyState } from "@/components/ui/EmptyState";
import { Field, textareaClasses } from "@/components/ui/Field";
import { Note } from "@/components/ui/Note";
import { Section } from "@/components/ui/Section";
import { formatIstDay } from "@/lib/dates/ist";
import { groupByDay, hasStarted, splitOwnMeetings } from "@/lib/meetings/plan";
import type { StudentMeetingsData } from "@/lib/meetings/queries";
import { TOPIC_MAX, type MeetingSlot } from "@/lib/validation/meeting";
import { MeetingSummary, Place, slotTime, slotWhen } from "./MeetingParts";

function BookForm({ slot, onBooked, onCancel }: { slot: MeetingSlot; onBooked: () => void; onCancel: () => void }) {
  const [topic, setTopic] = useState("");
  const { run, busy, error, setError } = useApiAction();
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!topic.trim()) return setError("Say what you want to talk about.");
    if (await run({ path: `/api/meetings/${slot.id}/book`, method: "POST", body: { topic } })) onBooked();
  }
  return (
    <form onSubmit={(event) => void submit(event)} className="mt-1 flex w-full flex-col gap-3 border-t border-line pt-3">
      <Field label="What do you want to talk about?">
        {(control) => <textarea {...control} className={textareaClasses} rows={3} maxLength={TOPIC_MAX} value={topic} onChange={(event) => setTopic(event.target.value)} />}
      </Field>
      {error && <Note tone="danger">{error}</Note>}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" size="sm" busy={busy} busyLabel="Booking…">
          Book this slot
        </Button>
        <Button variant="secondary" size="sm" disabled={busy} onClick={onCancel}>
          Back
        </Button>
      </div>
    </form>
  );
}

/** The student's Meetings page (SPEC.md §8.14): the coming meeting, free slots, past meetings with notes. */
export function StudentMeetings({ data, now, archived, onChanged }: { data: StudentMeetingsData; now: Date; archived: boolean; onChanged: () => void }) {
  const [choosing, setChoosing] = useState<string>();
  const { next, past } = splitOwnMeetings(data.own, now);
  const days = groupByDay(data.open.filter((slot) => !hasStarted(slot, now)));
  return (
    <div className="flex flex-col gap-8">
      {next && (
        <Section title="Your next meeting">
          <Card className="flex flex-col gap-2">
            <MeetingSummary slot={next} />
            <Place place={next.place} />
            {!archived && (
              <ConfirmAction
                label="Cancel your meeting"
                question="Cancel this meeting? Another student can then book the slot."
                yes="Yes, cancel it"
                path={`/api/meetings/${next.id}/cancel`}
                method="POST"
                onDone={onChanged}
              >
                Cancel meeting
              </ConfirmAction>
            )}
          </Card>
        </Section>
      )}
      {!archived && (
        <Section title="Free slots">
          {next && <p className="text-sm text-muted">You can hold one coming meeting at a time. Cancel yours to choose another slot.</p>}
          {days.length === 0 ? (
            <EmptyState>No free slots right now. They appear here when a mentor opens them.</EmptyState>
          ) : (
            days.map(({ day, slots }) => (
              <Section key={day} level={3} title={formatIstDay(slots[0].startsAt)}>
                <ul className="flex flex-col gap-3">
                  {slots.map((slot) => (
                    <Card as="li" key={slot.id} padding="sm" className="flex flex-wrap items-center justify-between gap-2">
                      <span className="flex min-w-0 flex-col">
                        <span className="font-medium">{slotTime(slot)}</span>
                        <span className="text-sm text-muted break-words">With {slot.mentorName}</span>
                        <Place place={slot.place} />
                      </span>
                      {choosing === slot.id && !next ? (
                        <BookForm
                          slot={slot}
                          onCancel={() => setChoosing(undefined)}
                          onBooked={() => {
                            setChoosing(undefined);
                            onChanged();
                          }}
                        />
                      ) : (
                        !next && (
                          <Button size="sm" variant="secondary" aria-label={`Book ${slotWhen(slot)} with ${slot.mentorName}`} onClick={() => setChoosing(slot.id)}>
                            Book
                          </Button>
                        )
                      )}
                    </Card>
                  ))}
                </ul>
              </Section>
            ))
          )}
        </Section>
      )}
      <Section title="Past meetings" count={past.length}>
        {past.length === 0 ? (
          <EmptyState>Your meetings and your mentor&apos;s notes appear here afterwards.</EmptyState>
        ) : (
          <ul className="flex flex-col gap-3">
            {past.map((slot) => (
              <Card as="li" key={slot.id} className="flex flex-col gap-2">
                <MeetingSummary slot={slot} />
              </Card>
            ))}
          </ul>
        )}
      </Section>
    </div>
  );
}
