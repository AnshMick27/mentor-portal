import { collection, getDocs, limit, orderBy, query, Timestamp, where, type Firestore, type Query } from "firebase/firestore";
import { slotDocToView, type MeetingSlot } from "@/lib/validation/meeting";

const OPEN_LIMIT = 60;
const COMING_LIMIT = 200;
const PAST_LIMIT = 100;

const slots = (db: Firestore) => collection(db, "meetingSlots");

async function load(q: Query): Promise<MeetingSlot[]> {
  const snapshot = await getDocs(q);
  return snapshot.docs.flatMap((d) => slotDocToView(d.id, d.data()) ?? []);
}

/** Free slots still to come, soonest first. Needs the status + startsAt index. */
export function openSlotsQuery(db: Firestore, now: Date) {
  return query(slots(db), where("status", "==", "open"), where("startsAt", ">", Timestamp.fromDate(now)), orderBy("startsAt"), limit(OPEN_LIMIT));
}

/** One student's meetings; for students the rules require exactly this filter. */
export function meetingsOfQuery(db: Firestore, uid: string) {
  return query(slots(db), where("studentUid", "==", uid));
}

export const loadMeetingsOf = (db: Firestore, uid: string) => load(meetingsOfQuery(db, uid));

export type StudentMeetingsData = { own: MeetingSlot[]; open: MeetingSlot[] };

/** The student page. An archived student sees only their own history; the rules refuse them the free slots. */
export async function loadStudentMeetings(db: Firestore, uid: string, now: Date, archivedBatch?: string): Promise<StudentMeetingsData> {
  const [own, open] = await Promise.all([loadMeetingsOf(db, uid), archivedBatch ? [] : load(openSlotsQuery(db, now))]);
  return { own, open };
}

/** Every mentor's slots (mentor/viewer): all that are coming plus the latest that have started. */
export async function loadAllMeetings(db: Firestore, now: Date): Promise<MeetingSlot[]> {
  const at = Timestamp.fromDate(now);
  const [coming, past] = await Promise.all([
    load(query(slots(db), where("startsAt", ">", at), orderBy("startsAt"), limit(COMING_LIMIT))),
    load(query(slots(db), where("startsAt", "<=", at), orderBy("startsAt", "desc"), limit(PAST_LIMIT))),
  ]);
  return [...coming, ...past];
}

/** The next meetings of any status, for the mentor home; the caller keeps the booked ones. */
export function loadComingMeetings(db: Firestore, now: Date): Promise<MeetingSlot[]> {
  return load(query(slots(db), where("startsAt", ">", Timestamp.fromDate(now)), orderBy("startsAt"), limit(COMING_LIMIT)));
}
