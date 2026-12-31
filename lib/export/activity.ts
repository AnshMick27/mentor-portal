import "server-only";
import { contestEnded, contestName, contestRows, contestTrend, VERDICT_LABEL } from "@/lib/contests/trend";
import { formatIstDay, formatIstTime } from "@/lib/dates/ist";
import { getAdminDb } from "@/lib/firebase/admin";
import { hasStarted } from "@/lib/meetings/plan";
import { splitStudents, toStudentRow, type StudentRow } from "@/lib/students/list";
import { contestDocToView, contestResultDocToView, type Contest, type ContestResult } from "@/lib/validation/contest";
import { SLOT_STATUS_LABEL, slotDocToView, type MeetingSlot } from "@/lib/validation/meeting";
import { newWorkbook, styleHeader, workbookBytes } from "./xlsx";

// Excel downloads for contests (SPEC.md §8.13) and one-to-one meetings (§8.14): the current batch only.

const STUDENT_COLUMNS = [
  { header: "Name", key: "name", width: 24 },
  { header: "Roll no", key: "rollNo", width: 16 },
  { header: "Branch", key: "branch", width: 10 },
];
const studentCells = (student: StudentRow) => ({ name: student.name, rollNo: student.rollNo ?? "", branch: student.branch ?? "" });

/** Approved, onboarded, not removed, not archived; by name. */
async function loadCurrentStudents(): Promise<StudentRow[]> {
  const snapshot = await getAdminDb().collection("users").where("role", "==", "student").get();
  return splitStudents(snapshot.docs.flatMap((d) => toStudentRow(d.id, d.data()) ?? [])).active.filter((row) => row.onboarded);
}

export type ContestExport = { students: StudentRow[]; contests: Contest[]; results: ContestResult[] };

export async function loadContestExport(): Promise<ContestExport> {
  const db = getAdminDb();
  const [students, contests, results] = await Promise.all([loadCurrentStudents(), db.collection("contests").get(), db.collection("contestResults").get()]);
  return {
    students,
    contests: contests.docs.flatMap((d) => contestDocToView(d.id, d.data()) ?? []).filter((contest) => !contest.archivedBatch),
    results: results.docs.flatMap((d) => contestResultDocToView(d.data()) ?? []),
  };
}

/** "Students": totals and trend, one row each. "All results": every student × every contest held, gaps included. */
export async function buildContestWorkbook(input: ContestExport, now: Date) {
  const book = newWorkbook(now);
  const held = input.contests.filter((contest) => contestEnded(contest, now));
  const summary = book.addWorksheet("Students");
  summary.columns = [
    ...STUDENT_COLUMNS,
    { header: "Contests taken", key: "taken", width: 15 },
    { header: "Did not take part", key: "skipped", width: 17 },
    { header: "Not filled in", key: "missing", width: 13 },
    { header: "Avg solved", key: "avgSolved", width: 11 },
    { header: "Avg rank", key: "avgRank", width: 10 },
    { header: "Best rank", key: "bestRank", width: 10 },
    { header: "Trend", key: "trend", width: 16 },
  ];
  const all = book.addWorksheet("All results");
  all.columns = [
    ...STUDENT_COLUMNS,
    { header: "Contest", key: "contest", width: 24 },
    { header: "Date (IST)", key: "date", width: 18 },
    { header: "Took part", key: "tookPart", width: 13 },
    { header: "Solved (of 4)", key: "solved", width: 13 },
    { header: "Rank", key: "rank", width: 10 },
  ];
  const mean = (values: number[]) => (values.length === 0 ? null : values.reduce((sum, value) => sum + value, 0) / values.length);
  for (const student of input.students) {
    const rows = contestRows(held, input.results.filter((result) => result.uid === student.uid));
    const taken = rows.flatMap((row) => (row.result?.participated ? [row.result] : []));
    const ranks = taken.flatMap((result) => result.rank ?? []);
    const avgSolved = mean(taken.map((result) => result.solved ?? 0));
    const avgRank = mean(ranks);
    const trend = contestTrend(rows);
    const missing = rows.filter((row) => !row.result).length;
    summary.addRow({
      ...studentCells(student),
      taken: taken.length,
      skipped: rows.length - taken.length - missing,
      missing,
      avgSolved: avgSolved === null ? null : Math.round(avgSolved * 10) / 10,
      avgRank: avgRank === null ? null : Math.round(avgRank),
      bestRank: ranks.length === 0 ? null : Math.min(...ranks),
      trend: trend ? VERDICT_LABEL[trend.verdict] : "Too early to say",
    });
    for (const { contest, result } of rows) {
      all.addRow({
        ...studentCells(student),
        contest: contestName(contest),
        date: formatIstDay(contest.startsAt),
        tookPart: result ? (result.participated ? "Yes" : "No") : "Not filled in",
        solved: result?.solved ?? null,
        rank: result?.rank ?? null,
      });
    }
  }
  styleHeader(summary);
  styleHeader(all);
  return workbookBytes(book);
}

export type MeetingExport = { students: StudentRow[]; slots: MeetingSlot[] };

export async function loadMeetingExport(): Promise<MeetingExport> {
  const [students, slots] = await Promise.all([loadCurrentStudents(), getAdminDb().collection("meetingSlots").get()]);
  return { students, slots: slots.docs.flatMap((d) => slotDocToView(d.id, d.data()) ?? []) };
}

/** "Meetings": every booked, finished or cancelled meeting with its notes, newest first. "Students": how often each was met. */
export async function buildMeetingWorkbook(input: MeetingExport, now: Date) {
  const book = newWorkbook(now);
  const students = new Map(input.students.map((student) => [student.uid, student]));
  const slots = input.slots
    .filter((slot) => slot.status !== "open" && slot.studentUid !== undefined && students.has(slot.studentUid))
    .sort((a, b) => b.startsAt.getTime() - a.startsAt.getTime());

  const meetings = book.addWorksheet("Meetings");
  meetings.columns = [
    { header: "Date (IST)", key: "date", width: 18 },
    { header: "Time (IST)", key: "time", width: 11 },
    { header: "Minutes", key: "minutes", width: 8 },
    { header: "Mentor", key: "mentor", width: 22 },
    ...STUDENT_COLUMNS,
    { header: "Topic", key: "topic", width: 36 },
    { header: "Status", key: "status", width: 21 },
    { header: "Notes", key: "notes", width: 60 },
  ];
  for (const slot of slots) {
    const student = students.get(slot.studentUid ?? "");
    if (!student) continue;
    meetings.addRow({
      ...studentCells(student),
      date: formatIstDay(slot.startsAt),
      time: formatIstTime(slot.startsAt),
      minutes: slot.minutes,
      mentor: slot.mentorName,
      topic: slot.topic ?? "",
      status: SLOT_STATUS_LABEL[slot.status],
      notes: slot.notes ?? "",
    });
  }
  for (const key of ["topic", "notes"]) meetings.getColumn(key).alignment = { wrapText: true, vertical: "top" };

  const summary = book.addWorksheet("Students");
  summary.columns = [
    ...STUDENT_COLUMNS,
    { header: "Meetings done", key: "done", width: 14 },
    { header: "Did not come", key: "missed", width: 13 },
    { header: "Last met (IST)", key: "last", width: 18 },
    { header: "Next booked (IST)", key: "next", width: 28 },
  ];
  for (const student of input.students) {
    const own = slots.filter((slot) => slot.studentUid === student.uid);
    const done = own.filter((slot) => slot.status === "done");
    const next = own.find((slot) => slot.status === "booked" && !hasStarted(slot, now));
    summary.addRow({
      ...studentCells(student),
      done: done.length,
      missed: own.filter((slot) => slot.status === "missed").length,
      last: done[0] ? formatIstDay(done[0].startsAt) : "",
      next: next ? `${formatIstDay(next.startsAt)}, ${formatIstTime(next.startsAt)}` : "",
    });
  }
  styleHeader(meetings);
  styleHeader(summary);
  return workbookBytes(book);
}
