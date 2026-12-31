import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { MentorContests } from "@/components/contests/MentorContests";
import { ContestReminderNote, StudentContests } from "@/components/contests/StudentContests";
import { BookedMeetingsView } from "@/components/meetings/BookedMeetings";
import { MentorMeetings } from "@/components/meetings/MentorMeetings";
import { StudentMeetings } from "@/components/meetings/StudentMeetings";
import { StudentActivityView } from "@/components/mentor/StudentActivity";
import { contestRows } from "@/lib/contests/trend";
import { contestStart, type Contest, type ContestResult } from "@/lib/validation/contest";
import type { MeetingSlot, SlotStatus } from "@/lib/validation/meeting";

vi.mock("@/components/auth/AuthProvider", () => ({ useAuth: () => ({ getIdToken: async () => "t" }) }));

const now = new Date("2026-11-10T09:00:00+05:30");
const noop = () => undefined;
const contest = (number: number, date: string): Contest => ({ id: `weekly-${number}`, kind: "weekly", number, startsAt: contestStart("weekly", date) as Date });
const contests = [contest(3, "2026-11-08"), contest(2, "2026-11-01"), contest(1, "2026-10-25")];
const results: ContestResult[] = [
  { uid: "a", contestId: "weekly-1", participated: true, solved: 1, rank: 12000 },
  { uid: "a", contestId: "weekly-2", participated: true, solved: 2, rank: 8000 },
  { uid: "b", contestId: "weekly-2", participated: false },
];
const slot = (id: string, time: string, status: SlotStatus, extra: Partial<MeetingSlot> = {}): MeetingSlot => ({
  id, mentorUid: "m1", mentorName: "Ansh", date: "2026-11-10", startsAt: new Date(`2026-11-10T${time}:00+05:30`), minutes: 30, status, ...extra,
});
const asha = { studentUid: "a", studentName: "Asha", studentRollNo: "R1", topic: "Resume" };

describe("student contests", () => {
  const rows = contestRows(contests, results.filter((r) => r.uid === "a"));
  it("asks for the unanswered contest, says whether they improve, lists the change", () => {
    const html = renderToStaticMarkup(<StudentContests rows={rows} now={now} canEdit onChanged={noop} />);
    expect(html).toContain("Your result in Weekly Contest 3");
    expect(html).toContain("Improving");
    expect(html).toContain("2 of 4 solved · rank 8,000");
    expect(html).toContain("1 more solved, 4,000 places better");
  });
  it("is read-only once archived", () => {
    const html = renderToStaticMarkup(<StudentContests rows={rows} now={now} canEdit={false} onChanged={noop} />);
    expect(html).not.toContain("<form");
    expect(html).not.toContain("<button");
  });
  it("home reminder only when something is missing", () => {
    expect(renderToStaticMarkup(<ContestReminderNote names={[]} />)).toBe("");
    expect(renderToStaticMarkup(<ContestReminderNote names={["Weekly Contest 3"]} />)).toContain("How did Weekly Contest 3 go?");
  });
});

describe("mentor contests", () => {
  const data = { contests, results, students: [{ uid: "a", name: "Asha" }, { uid: "b", name: "Bilal" }] };
  it("shows who filled it in and who has not; the form starts at the next contest", () => {
    const html = renderToStaticMarkup(<MentorContests data={data} now={now} canEdit onChanged={noop} />);
    expect(html).toContain("2 of 2 filled in");
    expect(html).toContain("Not filled in (2):");
    expect(html).toContain("Did not take part (1):");
    expect(html).toContain('value="4"');
    expect(html).toContain('value="2026-11-15"');
    expect(html.match(/aria-label="Delete Weekly/g)).toHaveLength(1);
  });
  it("viewers get no form and no buttons", () => {
    const html = renderToStaticMarkup(<MentorContests data={data} now={now} canEdit={false} onChanged={noop} />);
    expect(html).not.toContain("<form");
    expect(html).not.toContain("<button");
  });
});

describe("meetings", () => {
  const slots = [
    slot("free", "10:00", "open"),
    slot("next", "11:00", "booked", { ...asha, place: "https://meet.google.com/x" }),
    slot("write", "08:00", "booked", asha),
    slot("done", "07:00", "done", { ...asha, notes: "Practise graphs" }),
    slot("other", "12:00", "booked", { ...asha, studentName: "Chitra", mentorUid: "m2", mentorName: "Dev" }),
  ];
  it("mentor: who booked, what to write up, only their own at first", () => {
    const html = renderToStaticMarkup(<MentorMeetings slots={slots} now={now} mentorUid="m1" onChanged={noop} />);
    expect(html).toContain("1 booked, 1 free.");
    expect(html).toContain('href="/mentor/students/a"');
    expect(html).toContain("Record the meeting with Asha");
    expect(html).toContain("This student can read these notes.");
    expect(html).not.toContain("Chitra");
  });
  it("viewer: every mentor's meetings, read-only", () => {
    const html = renderToStaticMarkup(<MentorMeetings slots={slots} now={now} onChanged={noop} />);
    expect(html).toContain("Chitra");
    expect(html).toContain("Practise graphs");
    expect(html).not.toContain("<form");
    expect(html).not.toContain("<button");
  });
  it("student: free slots are bookable; with a coming meeting they are not; notes show afterwards", () => {
    const free = renderToStaticMarkup(<StudentMeetings data={{ open: [slots[0]], own: [slots[3]] }} now={now} archived={false} onChanged={noop} />);
    expect(free).toContain(">Book</button>");
    expect(free).toContain("Practise graphs");
    const held = renderToStaticMarkup(<StudentMeetings data={{ open: [slots[0]], own: [slots[1]] }} now={now} archived={false} onChanged={noop} />);
    expect(held).not.toContain(">Book</button>");
    expect(held).toContain("Cancel meeting");
    expect(held).toContain('href="https://meet.google.com/x"');
  });
  it("mentor home and student profile", () => {
    expect(renderToStaticMarkup(<BookedMeetingsView slots={slots.slice(0, 2)} />)).toContain("Asha");
    expect(renderToStaticMarkup(<BookedMeetingsView slots={[]} />)).toContain("Nobody has booked a meeting.");
    const profile = renderToStaticMarkup(<StudentActivityView contests={contestRows(contests, results.filter((r) => r.uid === "a"))} meetings={slots.slice(1, 4)} />);
    expect(profile).toContain("LeetCode contests");
    expect(profile).toContain("Practise graphs");
  });
});
