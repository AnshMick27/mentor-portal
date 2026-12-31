import { z } from "zod";
import { fromIstInputValue } from "@/lib/dates/ist";
import { timestampLike } from "@/lib/validation/timestamp";

// One-to-one meetings (SPEC.md §8.14): a mentor opens up to six slots a day, students book them.

export const MAX_SLOTS_PER_DAY = 6;
export const MEETING_MINUTES = [15, 20, 30, 45, 60] as const;
export const PLACE_MAX = 200;
export const TOPIC_MAX = 300;
export const NOTES_MAX = 3000;

/** open = free · booked · done / missed = what the mentor recorded · cancelled = the mentor called it off. */
export const SLOT_STATUSES = ["open", "booked", "done", "missed", "cancelled"] as const;
export type SlotStatus = (typeof SLOT_STATUSES)[number];
export const SLOT_STATUS_LABEL: Record<SlotStatus, string> = {
  open: "Free",
  booked: "Booked",
  done: "Done",
  missed: "Student did not come",
  cancelled: "Cancelled by mentor",
};

/** `POST /api/meetings` body (mentor): one day, one to six start times (IST). */
export const openSlotsSchema = z
  .strictObject({
    date: z.string("Choose a date.").regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a date."),
    times: z
      .array(z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Enter each start time."))
      .min(1, "Add at least one start time.")
      .max(MAX_SLOTS_PER_DAY, `You can open at most ${MAX_SLOTS_PER_DAY} slots a day.`),
    minutes: z.union(MEETING_MINUTES.map((minutes) => z.literal(minutes)), "Choose how long each meeting is."),
    place: z.string().trim().max(PLACE_MAX, `Keep the place under ${PLACE_MAX} characters.`).optional(),
  })
  .refine((input) => fromIstInputValue(`${input.date}T00:00`) !== undefined, { message: "Choose a date.", path: ["date"] });
export type OpenSlotsInput = z.infer<typeof openSlotsSchema>;

/** `POST /api/meetings/[id]/book` body (student). */
export const bookSlotSchema = z.strictObject({
  topic: z.string("Say what you want to talk about.").trim().min(1, "Say what you want to talk about.").max(TOPIC_MAX, `Keep it under ${TOPIC_MAX} characters.`),
});

/** `PATCH /api/meetings/[id]` body (the slot's mentor, once the meeting has started). */
export const meetingRecordSchema = z.strictObject({
  status: z.enum(["done", "missed"], "Choose whether the meeting happened."),
  notes: z.string().trim().max(NOTES_MAX, `Keep the notes under ${NOTES_MAX} characters.`),
});
export type MeetingRecord = z.infer<typeof meetingRecordSchema>;

/** `meetingSlots/{id}` as stored (SPEC.md §6). An open slot holds no student fields: every student can read it. */
export const storedSlotSchema = z.object({
  mentorUid: z.string(),
  mentorName: z.string(),
  /** The IST day, YYYY-MM-DD: the daily limit counts on it. */
  date: z.string(),
  startsAt: timestampLike,
  minutes: z.number().int(),
  place: z.string().optional(),
  status: z.enum(SLOT_STATUSES),
  studentUid: z.string().optional(),
  studentName: z.string().optional(),
  studentRollNo: z.string().optional(),
  topic: z.string().optional(),
  notes: z.string().optional(),
});
export type MeetingSlot = Omit<z.infer<typeof storedSlotSchema>, "startsAt"> & { id: string; startsAt: Date };

export function slotDocToView(id: string, data: unknown): MeetingSlot | undefined {
  const parsed = storedSlotSchema.safeParse(data);
  return parsed.success ? { id, ...parsed.data, startsAt: parsed.data.startsAt.toDate() } : undefined;
}
