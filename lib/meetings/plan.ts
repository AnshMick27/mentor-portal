import { fromIstInputValue, toIstInputValue } from "@/lib/dates/ist";
import { MAX_SLOTS_PER_DAY, type MeetingSlot, type OpenSlotsInput } from "@/lib/validation/meeting";

// Pure rules for one-to-one meetings (SPEC.md §8.14), shared by the server and the pages.

type SlotTime = Pick<MeetingSlot, "startsAt" | "minutes" | "status">;

const start = (slot: { startsAt: Date }) => slot.startsAt.getTime();
const end = (slot: { startsAt: Date; minutes: number }) => slot.startsAt.getTime() + slot.minutes * 60_000;

export const hasStarted = (slot: { startsAt: Date }, now: Date) => start(slot) <= now.getTime();

/** The IST calendar day of an instant, YYYY-MM-DD. */
export const istDay = (at: Date) => toIstInputValue(at.toISOString()).slice(0, 10);

export type SlotPlan = { ok: true; starts: Date[] } | { ok: false; message: string };

/**
 * The slots to create, or why not: at most six a day per mentor (cancelled ones do not count), all in the future,
 * none overlapping each other or a slot this mentor already has that day.
 */
export function planSlots(input: OpenSlotsInput, sameDay: readonly SlotTime[], now: Date): SlotPlan {
  const taken = sameDay.filter((slot) => slot.status !== "cancelled");
  if (taken.length + input.times.length > MAX_SLOTS_PER_DAY) {
    const left = Math.max(0, MAX_SLOTS_PER_DAY - taken.length);
    return {
      ok: false,
      message: `At most ${MAX_SLOTS_PER_DAY} meetings a day. You already have ${taken.length} slot${taken.length === 1 ? "" : "s"} that day, so you can add ${left} more.`,
    };
  }
  const starts: Date[] = [];
  for (const time of [...input.times].sort()) {
    const iso = fromIstInputValue(`${input.date}T${time}`);
    if (!iso) return { ok: false, message: "Enter each start time." };
    const slot = { startsAt: new Date(iso), minutes: input.minutes };
    if (hasStarted(slot, now)) return { ok: false, message: `${time} on that day has already passed.` };
    const others = [...taken, ...starts.map((startsAt) => ({ startsAt, minutes: input.minutes }))];
    if (others.some((other) => start(slot) < end(other) && start(other) < end(slot))) {
      return { ok: false, message: `${time} overlaps another slot that day.` };
    }
    starts.push(slot.startsAt);
  }
  return { ok: true, starts };
}

/** Slots grouped by IST day, in the order given. */
export function groupByDay(slots: readonly MeetingSlot[]): { day: string; slots: MeetingSlot[] }[] {
  const groups = new Map<string, MeetingSlot[]>();
  for (const slot of slots) {
    const group = groups.get(slot.date);
    if (group) group.push(slot);
    else groups.set(slot.date, [slot]);
  }
  return [...groups].map(([day, items]) => ({ day, slots: items }));
}

/**
 * The mentor page's three lists: meetings that started but have no outcome yet (oldest first), what is coming (free
 * and booked, soonest first) and what is finished (newest first). A free slot whose time passed is dropped.
 */
export function splitMentorSlots(slots: readonly MeetingSlot[], now: Date) {
  const sorted = [...slots].sort((a, b) => start(a) - start(b));
  return {
    toRecord: sorted.filter((slot) => slot.status === "booked" && hasStarted(slot, now)),
    upcoming: sorted.filter((slot) => (slot.status === "open" || slot.status === "booked") && !hasStarted(slot, now)),
    past: sorted.filter((slot) => slot.status === "done" || slot.status === "missed" || slot.status === "cancelled").reverse(),
  };
}

/** A student's own meetings: the one coming up, and the rest newest first. */
export function splitOwnMeetings(slots: readonly MeetingSlot[], now: Date) {
  const next = slots.find((slot) => slot.status === "booked" && !hasStarted(slot, now));
  return { next, past: slots.filter((slot) => slot !== next).sort((a, b) => start(b) - start(a)) };
}

/** Only an https link becomes clickable; anything else (a room, "call me") is shown as text. */
export function placeLink(place: string): string | undefined {
  if (!/^https:\/\/\S+$/i.test(place)) return undefined;
  return URL.canParse(place) ? place : undefined;
}
