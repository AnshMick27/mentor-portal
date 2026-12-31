import { StatusChip, type ChipTone } from "@/components/ui/StatusChip";
import { textLinkClasses } from "@/components/ui/TextLink";
import { formatIstDay, formatIstTime } from "@/lib/dates/ist";
import { placeLink } from "@/lib/meetings/plan";
import { SLOT_STATUS_LABEL, type MeetingSlot, type SlotStatus } from "@/lib/validation/meeting";

const TONE: Record<SlotStatus, ChipTone> = { open: "neutral", booked: "info", done: "success", missed: "warning", cancelled: "danger" };

export function SlotStatusChip({ status }: { status: SlotStatus }) {
  return <StatusChip tone={TONE[status]}>{SLOT_STATUS_LABEL[status]}</StatusChip>;
}

export const slotTime = (slot: MeetingSlot) => `${formatIstTime(slot.startsAt)} IST · ${slot.minutes} min`;
export const slotWhen = (slot: MeetingSlot) => `${formatIstDay(slot.startsAt)}, ${slotTime(slot)}`;

export function Place({ place }: { place?: string }) {
  if (!place) return null;
  const href = placeLink(place);
  return (
    <p className="text-sm break-words">
      <span className="font-medium">Where:</span>{" "}
      {href ? (
        <a href={href} target="_blank" rel="noopener noreferrer" className={textLinkClasses({ inline: true, className: "break-all" })}>
          {place}
        </a>
      ) : (
        place
      )}
    </p>
  );
}

export function Topic({ topic }: { topic?: string }) {
  if (!topic) return null;
  return (
    <p className="text-sm break-words">
      <span className="font-medium">Topic:</span> {topic}
    </p>
  );
}

export function MeetingNotes({ notes }: { notes?: string }) {
  if (!notes) return null;
  return (
    <div className="rounded-md bg-surface p-3 text-sm">
      <p className="font-medium">Notes</p>
      <p className="break-words whitespace-pre-wrap">{notes}</p>
    </div>
  );
}

/** One meeting with its outcome and notes, read-only: the student's own history and the mentor's student profile. */
export function MeetingSummary({ slot }: { slot: MeetingSlot }) {
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-semibold">{slotWhen(slot)}</span>
        <SlotStatusChip status={slot.status} />
      </div>
      <p className="text-sm text-muted">With {slot.mentorName}</p>
      <Topic topic={slot.topic} />
      <MeetingNotes notes={slot.notes} />
    </>
  );
}
