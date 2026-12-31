import "server-only";
import { FieldValue, Timestamp } from "firebase-admin/firestore";
import { getAdminDb } from "@/lib/firebase/admin";
import { slotDocToView, type MeetingRecord, type MeetingSlot, type OpenSlotsInput } from "@/lib/validation/meeting";
import type { UserProfile } from "@/lib/validation/user";
import { hasStarted, planSlots } from "./plan";

type Refusal = { ok: false; status: 400 | 403 | 404 | 409; message: string };
export type MeetingResult = { ok: true } | Refusal;

const SLOTS = "meetingSlots";
const NOT_FOUND: Refusal = { ok: false, status: 404, message: "Meeting not found." };
const NOT_YOURS: Refusal = { ok: false, status: 403, message: "Only the mentor of this meeting can change it." };
const refuse = (message: string): Refusal => ({ ok: false, status: 409, message });

/** Clears everything about the student, so an open slot (readable by all students) never names anyone. */
const FREE_AGAIN = {
  status: "open",
  studentUid: FieldValue.delete(),
  studentName: FieldValue.delete(),
  studentRollNo: FieldValue.delete(),
  topic: FieldValue.delete(),
  bookedAt: FieldValue.delete(),
};

/** Opens slots on one day. The day's slots are read inside the transaction, so two tabs cannot pass six together. */
export async function openSlots(input: OpenSlotsInput, mentor: UserProfile, now = new Date()): Promise<{ ok: true; count: number } | Refusal> {
  const db = getAdminDb();
  return db.runTransaction(async (tx) => {
    const sameDay = await tx.get(db.collection(SLOTS).where("mentorUid", "==", mentor.uid).where("date", "==", input.date));
    const plan = planSlots(input, sameDay.docs.flatMap((d) => slotDocToView(d.id, d.data()) ?? []), now);
    if (!plan.ok) return refuse(plan.message);
    for (const startsAt of plan.starts) {
      tx.create(db.collection(SLOTS).doc(), {
        mentorUid: mentor.uid,
        mentorName: mentor.name,
        date: input.date,
        startsAt: Timestamp.fromDate(startsAt),
        minutes: input.minutes,
        ...(input.place ? { place: input.place } : {}),
        status: "open",
        createdAt: Timestamp.fromDate(now),
      });
    }
    return { ok: true, count: plan.starts.length };
  });
}

/** Loads the slot in a transaction and applies what `decide` returns: a refusal, field changes, or "delete". */
async function changeSlot(id: string, decide: (slot: MeetingSlot) => Refusal | Record<string, unknown> | "delete"): Promise<MeetingResult> {
  const db = getAdminDb();
  const ref = db.collection(SLOTS).doc(id);
  return db.runTransaction(async (tx): Promise<MeetingResult> => {
    const snapshot = await tx.get(ref);
    const slot = snapshot.exists ? slotDocToView(id, snapshot.data()) : undefined;
    if (!slot) return NOT_FOUND;
    const change = decide(slot);
    if (change === "delete") tx.delete(ref);
    else if (isRefusal(change)) return change;
    else tx.update(ref, change);
    return { ok: true };
  });
}

function isRefusal(change: Refusal | Record<string, unknown>): change is Refusal {
  return "ok" in change && change.ok === false;
}

/** Removes a slot nobody has booked. */
export async function deleteOpenSlot(id: string, mentorUid: string): Promise<MeetingResult> {
  return changeSlot(id, (slot) => {
    if (slot.mentorUid !== mentorUid) return NOT_YOURS;
    return slot.status === "open" ? "delete" : refuse("A student has booked this slot. Cancel the meeting instead.");
  });
}

/** Books a free future slot. A student holds one coming meeting at a time, so six slots reach six students. */
export async function bookSlot(id: string, student: UserProfile, topic: string, now = new Date()): Promise<MeetingResult> {
  const db = getAdminDb();
  const ref = db.collection(SLOTS).doc(id);
  return db.runTransaction(async (tx): Promise<MeetingResult> => {
    const [snapshot, own] = await Promise.all([tx.get(ref), tx.get(db.collection(SLOTS).where("studentUid", "==", student.uid))]);
    const slot = snapshot.exists ? slotDocToView(id, snapshot.data()) : undefined;
    if (!slot) return NOT_FOUND;
    if (slot.status !== "open") return refuse("Someone has just booked this slot. Please choose another one.");
    if (hasStarted(slot, now)) return refuse("This slot has already started. Please choose another one.");
    const mine = own.docs.flatMap((d) => slotDocToView(d.id, d.data()) ?? []);
    if (mine.some((other) => other.status === "booked" && !hasStarted(other, now))) {
      return refuse("You already have a meeting booked. Cancel it first to choose another slot.");
    }
    tx.update(ref, {
      status: "booked",
      studentUid: student.uid,
      studentName: student.name,
      ...(student.rollNo ? { studentRollNo: student.rollNo } : {}),
      topic,
      bookedAt: Timestamp.fromDate(now),
    });
    return { ok: true };
  });
}

/**
 * Calls off a booked meeting before it starts. By the student: the slot is free again. By its mentor: it is marked
 * cancelled and stays in the student's list, so they can see it is off.
 */
export async function cancelMeeting(id: string, user: UserProfile, now = new Date()): Promise<MeetingResult> {
  return changeSlot(id, (slot) => {
    if (user.role === "student" && slot.studentUid !== user.uid) return NOT_FOUND;
    if (user.role !== "student" && slot.mentorUid !== user.uid) return NOT_YOURS;
    if (slot.status !== "booked") return refuse("This meeting is not booked any more.");
    if (hasStarted(slot, now)) return refuse("This meeting has already started, so it can't be cancelled.");
    return user.role === "student" ? FREE_AGAIN : { status: "cancelled", cancelledAt: Timestamp.fromDate(now) };
  });
}

/** Records whether the meeting happened, and the notes the student will read. Can be edited later. */
export async function recordMeeting(id: string, mentorUid: string, record: MeetingRecord, now = new Date()): Promise<MeetingResult> {
  return changeSlot(id, (slot) => {
    if (slot.mentorUid !== mentorUid) return NOT_YOURS;
    if (slot.status === "open" || slot.status === "cancelled") return refuse("Nobody has booked this meeting, so there is nothing to record.");
    if (!hasStarted(slot, now)) return refuse("You can write notes once the meeting has started.");
    return { status: record.status, notes: record.notes || FieldValue.delete(), recordedAt: Timestamp.fromDate(now) };
  });
}
