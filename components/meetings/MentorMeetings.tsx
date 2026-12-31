"use client";

import { useState, type FormEvent } from "react";
import { useApiAction } from "@/components/useApiAction";
import { Button } from "@/components/ui/Button";
import { Card, cardClasses } from "@/components/ui/Card";
import { ConfirmAction } from "@/components/ui/ConfirmAction";
import { EmptyState } from "@/components/ui/EmptyState";
import { Field, inputClasses, textareaClasses } from "@/components/ui/Field";
import { Note } from "@/components/ui/Note";
import { Section } from "@/components/ui/Section";
import { TextLink } from "@/components/ui/TextLink";
import { formatIstDay } from "@/lib/dates/ist";
import { groupByDay, istDay, splitMentorSlots } from "@/lib/meetings/plan";
import { MAX_SLOTS_PER_DAY, MEETING_MINUTES, NOTES_MAX, openSlotsSchema, PLACE_MAX, type MeetingRecord, type MeetingSlot } from "@/lib/validation/meeting";
import { MeetingNotes, Place, slotTime, slotWhen, SlotStatusChip, Topic } from "./MeetingParts";

/** One day, up to six start times. The server checks the daily limit and overlaps again. */
export function OpenSlotsForm({ now, onOpened }: { now: Date; onOpened: () => void }) {
  const [date, setDate] = useState("");
  const [times, setTimes] = useState<string[]>(Array<string>(MAX_SLOTS_PER_DAY).fill(""));
  const [minutes, setMinutes] = useState(30);
  const [place, setPlace] = useState("");
  const { run, busy, error, setError } = useApiAction();

  async function submit(event: FormEvent) {
    event.preventDefault();
    const parsed = openSlotsSchema.safeParse({ date, times: times.filter(Boolean), minutes, ...(place.trim() ? { place } : {}) });
    if (!parsed.success) return setError(parsed.error.issues[0]?.message);
    if (!(await run({ path: "/api/meetings", method: "POST", body: parsed.data }))) return;
    // Length and place usually stay the same for the next day.
    setDate("");
    setTimes(Array<string>(MAX_SLOTS_PER_DAY).fill(""));
    onOpened();
  }

  return (
    <form onSubmit={(event) => void submit(event)} noValidate className={cardClasses({ className: "flex flex-col gap-4" })}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Date">
          {(control) => <input {...control} className={inputClasses} type="date" min={istDay(now)} value={date} onChange={(event) => setDate(event.target.value)} />}
        </Field>
        <Field label="Length">
          {(control) => (
            <select {...control} className={inputClasses} value={minutes} onChange={(event) => setMinutes(Number(event.target.value))}>
              {MEETING_MINUTES.map((value) => (
                <option key={value} value={value}>
                  {value} minutes
                </option>
              ))}
            </select>
          )}
        </Field>
      </div>
      <fieldset className="flex flex-col gap-1.5">
        <legend className="font-medium">Start times (IST)</legend>
        <p className="text-sm text-muted">At most {MAX_SLOTS_PER_DAY} a day. Leave the ones you don&apos;t need empty.</p>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {times.map((time, index) => (
            <input
              key={index}
              type="time"
              aria-label={`Start time ${index + 1}`}
              className={inputClasses}
              value={time}
              onChange={(event) => setTimes(times.map((old, i) => (i === index ? event.target.value : old)))}
            />
          ))}
        </div>
      </fieldset>
      <Field label="Where (optional)" hint="A room or a meeting link. Every student can see it.">
        {(control) => <input {...control} className={inputClasses} maxLength={PLACE_MAX} value={place} onChange={(event) => setPlace(event.target.value)} />}
      </Field>
      {error && <Note tone="danger">{error}</Note>}
      <Button type="submit" size="sm" className="self-start" busy={busy} busyLabel="Opening…">
        Open slots
      </Button>
    </form>
  );
}

function RecordForm({ slot, onSaved, onCancel }: { slot: MeetingSlot; onSaved: () => void; onCancel?: () => void }) {
  const [status, setStatus] = useState<MeetingRecord["status"]>(slot.status === "missed" ? "missed" : "done");
  const [notes, setNotes] = useState(slot.notes ?? "");
  const { run, busy, error } = useApiAction();
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (await run({ path: `/api/meetings/${slot.id}`, method: "PATCH", body: { status, notes } })) onSaved();
  }
  return (
    <form onSubmit={(event) => void submit(event)} aria-label={`Record the meeting with ${slot.studentName ?? "the student"}`} className="flex flex-col gap-3 border-t border-line pt-3">
      <Field label="Did it happen?">
        {(control) => (
          <select {...control} className={inputClasses} value={status} onChange={(event) => setStatus(event.target.value === "missed" ? "missed" : "done")}>
            <option value="done">Yes, we met</option>
            <option value="missed">No, the student did not come</option>
          </select>
        )}
      </Field>
      <Field label="Notes" hint="This student can read these notes. Other students can't.">
        {(control) => <textarea {...control} className={textareaClasses} rows={5} maxLength={NOTES_MAX} value={notes} onChange={(event) => setNotes(event.target.value)} />}
      </Field>
      {error && <Note tone="danger">{error}</Note>}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" size="sm" busy={busy} busyLabel="Saving…">
          Save
        </Button>
        {onCancel && (
          <Button variant="secondary" size="sm" disabled={busy} onClick={onCancel}>
            Cancel
          </Button>
        )}
      </div>
    </form>
  );
}

/** Who booked: name (linked to the profile) and roll number. */
export function BookedBy({ slot }: { slot: MeetingSlot }) {
  if (!slot.studentUid) return null;
  return (
    <p className="break-words">
      <TextLink strong href={`/mentor/students/${slot.studentUid}`}>
        {slot.studentName ?? "Student"}
      </TextLink>
      {slot.studentRollNo && <span className="text-sm text-muted"> · {slot.studentRollNo}</span>}
    </p>
  );
}

type Actions = { mentorUid?: string; onChanged: () => void };

function ComingSlot({ slot, showMentor, mentorUid, onChanged }: { slot: MeetingSlot; showMentor: boolean } & Actions) {
  const own = slot.mentorUid === mentorUid;
  return (
    <Card as="li" className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-semibold">{slotTime(slot)}</span>
        <SlotStatusChip status={slot.status} />
      </div>
      <BookedBy slot={slot} />
      {showMentor && <p className="text-sm text-muted">With {slot.mentorName}</p>}
      <Topic topic={slot.topic} />
      <Place place={slot.place} />
      {own &&
        (slot.status === "open" ? (
          <ConfirmAction label={`Remove the free slot at ${slotWhen(slot)}`} question="Remove this free slot?" yes="Yes, remove" path={`/api/meetings/${slot.id}`} method="DELETE" onDone={onChanged}>
            Remove slot
          </ConfirmAction>
        ) : (
          <ConfirmAction
            label={`Cancel the meeting with ${slot.studentName ?? "the student"}`}
            question="Cancel this meeting? The student sees it as cancelled on their Meetings page, so message them too."
            yes="Yes, cancel it"
            path={`/api/meetings/${slot.id}/cancel`}
            method="POST"
            onDone={onChanged}
          >
            Cancel meeting
          </ConfirmAction>
        ))}
    </Card>
  );
}

function StartedSlot({ slot, showMentor, mentorUid, onChanged }: { slot: MeetingSlot; showMentor: boolean } & Actions) {
  const [editing, setEditing] = useState(false);
  const own = slot.mentorUid === mentorUid && slot.status !== "cancelled";
  const waiting = slot.status === "booked";
  return (
    <Card as="li" className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-semibold">{slotWhen(slot)}</span>
        <SlotStatusChip status={slot.status} />
      </div>
      <BookedBy slot={slot} />
      {showMentor && <p className="text-sm text-muted">With {slot.mentorName}</p>}
      <Topic topic={slot.topic} />
      {own && (waiting || editing) ? (
        <RecordForm
          slot={slot}
          onCancel={waiting ? undefined : () => setEditing(false)}
          onSaved={() => {
            setEditing(false);
            onChanged();
          }}
        />
      ) : (
        <>
          <MeetingNotes notes={slot.notes} />
          {own && (
            <Button variant="secondary" size="sm" className="self-start" aria-label={`Edit the notes for ${slot.studentName ?? "the student"}`} onClick={() => setEditing(true)}>
              Edit notes
            </Button>
          )}
        </>
      )}
    </Card>
  );
}

/** Mentor and viewer Meetings page (SPEC.md §8.14). `mentorUid` is unset for viewers, who only read. */
export function MentorMeetings({ slots, now, mentorUid, onChanged }: { slots: readonly MeetingSlot[]; now: Date } & Actions) {
  const [everyone, setEveryone] = useState(mentorUid === undefined);
  const shown = everyone ? slots : slots.filter((slot) => slot.mentorUid === mentorUid);
  const { toRecord, upcoming, past } = splitMentorSlots(shown, now);
  const booked = upcoming.filter((slot) => slot.status === "booked").length;
  const actions = { mentorUid, onChanged, showMentor: everyone };
  return (
    <div className="flex flex-col gap-8">
      {mentorUid && (
        <Section title="Open slots">
          <OpenSlotsForm now={now} onOpened={onChanged} />
        </Section>
      )}
      {mentorUid && (
        <Field label="Show">
          {(control) => (
            <select {...control} className={inputClasses} value={everyone ? "all" : "mine"} onChange={(event) => setEveryone(event.target.value === "all")}>
              <option value="mine">My meetings</option>
              <option value="all">All mentors&apos; meetings</option>
            </select>
          )}
        </Field>
      )}
      {toRecord.length > 0 && (
        <Section title="Write notes" count={toRecord.length}>
          <ul className="flex flex-col gap-3">
            {toRecord.map((slot) => (
              <StartedSlot key={slot.id} slot={slot} {...actions} />
            ))}
          </ul>
        </Section>
      )}
      <Section title="Coming up">
        {upcoming.length === 0 ? (
          <EmptyState>No slots open.</EmptyState>
        ) : (
          <>
            <p className="text-sm text-muted">
              {booked} booked, {upcoming.length - booked} free.
            </p>
            {groupByDay(upcoming).map(({ day, slots: daySlots }) => (
              <Section key={day} level={3} title={formatIstDay(daySlots[0].startsAt)}>
                <ul className="flex flex-col gap-3">
                  {daySlots.map((slot) => (
                    <ComingSlot key={slot.id} slot={slot} {...actions} />
                  ))}
                </ul>
              </Section>
            ))}
          </>
        )}
      </Section>
      <Section title="Past meetings" count={past.length}>
        {past.length === 0 ? (
          <EmptyState>Finished meetings and their notes appear here.</EmptyState>
        ) : (
          <ul className="flex flex-col gap-3">
            {past.map((slot) => (
              <StartedSlot key={slot.id} slot={slot} {...actions} />
            ))}
          </ul>
        )}
      </Section>
    </div>
  );
}
