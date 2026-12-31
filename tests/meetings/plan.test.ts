import { describe, expect, it } from "vitest";
import { placeLink, planSlots, splitMentorSlots, splitOwnMeetings } from "@/lib/meetings/plan";
import type { MeetingSlot, OpenSlotsInput, SlotStatus } from "@/lib/validation/meeting";

const now = new Date("2026-11-10T09:00:00+05:30");
const slot = (id: string, time: string, status: SlotStatus, day = "2026-11-10"): MeetingSlot => ({
  id, mentorUid: "m1", mentorName: "M", date: day, startsAt: new Date(`${day}T${time}:00+05:30`), minutes: 30, status,
});
const input = (times: string[], date = "2026-11-10"): OpenSlotsInput => ({ date, times, minutes: 30 });

describe("planSlots", () => {
  it("allows six a day, not a seventh; cancelled ones do not count", () => {
    const five = ["10:00", "11:00", "12:00", "13:00", "14:00"].map((t, i) => slot(String(i), t, i % 2 ? "booked" : "open"));
    expect(planSlots(input(["15:00"]), five, now).ok).toBe(true);
    expect(planSlots(input(["15:00", "16:00"]), five, now)).toMatchObject({ ok: false, message: expect.stringContaining("add 1 more") });
    expect(planSlots(input(["15:00", "16:00"]), [...five.slice(1), slot("x", "15:00", "cancelled")], now).ok).toBe(true);
  });
  it("refuses past times, duplicates and overlaps; back to back is fine", () => {
    expect(planSlots(input(["08:59"]), [], now).ok).toBe(false);
    expect(planSlots(input(["10:00", "10:00"]), [], now).ok).toBe(false);
    expect(planSlots(input(["10:15"]), [slot("a", "10:00", "open")], now).ok).toBe(false);
    expect(planSlots(input(["10:30", "09:30"]), [slot("a", "10:00", "open")], now)).toEqual({
      ok: true,
      starts: [new Date("2026-11-10T09:30:00+05:30"), new Date("2026-11-10T10:30:00+05:30")],
    });
  });
});

describe("lists", () => {
  it("mentor: started without outcome, coming, finished; unused past slots are dropped", () => {
    const lists = splitMentorSlots(
      [slot("late", "11:00", "booked"), slot("free", "10:00", "open"), slot("write", "08:00", "booked"), slot("unused", "07:00", "open"), slot("done", "06:00", "done"), slot("off", "12:00", "cancelled")],
      now,
    );
    expect(lists.toRecord.map((s) => s.id)).toEqual(["write"]);
    expect(lists.upcoming.map((s) => s.id)).toEqual(["free", "late"]);
    expect(lists.past.map((s) => s.id)).toEqual(["off", "done"]);
  });
  it("student: the coming meeting and the rest", () => {
    const own = splitOwnMeetings([slot("done", "06:00", "done"), slot("next", "11:00", "booked"), slot("off", "12:00", "cancelled")], now);
    expect(own.next?.id).toBe("next");
    expect(own.past.map((s) => s.id)).toEqual(["off", "done"]);
  });
  it("only https links are clickable", () => {
    expect(placeLink("https://meet.google.com/abc")).toBe("https://meet.google.com/abc");
    for (const text of ["Room 204", "javascript:alert(1)", "http://x.y", "https://a b"]) expect(placeLink(text)).toBeUndefined();
  });
});
