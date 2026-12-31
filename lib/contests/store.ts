import "server-only";
import { Timestamp } from "firebase-admin/firestore";
import { getAdminDb } from "@/lib/firebase/admin";
import {
  contestDocToView,
  contestIdOf,
  contestStart,
  isContestId,
  type ContestInput,
  type ContestResultInput,
} from "@/lib/validation/contest";
import { contestEnded, contestName } from "./trend";

export type StoreResult = { ok: true; id: string } | { ok: false; status: 400 | 403 | 404 | 409; message: string };

const NOT_FOUND = { ok: false, status: 404, message: "Contest not found." } as const;

/** Adds a contest students can fill in. The id is `kind-number`, so the same contest cannot be added twice. */
export async function createContest(input: ContestInput, mentorUid: string, now = new Date()): Promise<StoreResult> {
  const startsAt = contestStart(input.kind, input.date);
  if (!startsAt) return { ok: false, status: 400, message: "Choose the contest date." };
  const db = getAdminDb();
  const id = contestIdOf(input.kind, input.number);
  const ref = db.collection("contests").doc(id);
  return db.runTransaction(async (tx): Promise<StoreResult> => {
    if ((await tx.get(ref)).exists) return { ok: false, status: 409, message: `${contestName(input)} has already been added.` };
    tx.create(ref, {
      kind: input.kind,
      number: input.number,
      startsAt: Timestamp.fromDate(startsAt),
      createdBy: mentorUid,
      createdAt: Timestamp.fromDate(now),
    });
    return { ok: true, id };
  });
}

/** Removes a contest added by mistake. Refused once a student has answered, so no result is ever lost. */
export async function deleteContest(id: string): Promise<StoreResult> {
  if (!isContestId(id)) return NOT_FOUND;
  const db = getAdminDb();
  const ref = db.collection("contests").doc(id);
  return db.runTransaction(async (tx): Promise<StoreResult> => {
    const [contest, results] = await Promise.all([
      tx.get(ref),
      tx.get(db.collection("contestResults").where("contestId", "==", id).limit(1)),
    ]);
    if (!contest.exists) return NOT_FOUND;
    if (!results.empty) return { ok: false, status: 409, message: "Students have already filled this in, so it can't be deleted." };
    tx.delete(ref);
    return { ok: true, id };
  });
}

/** Saves the student's own result; sending again corrects it. Only after the contest has ended. */
export async function saveContestResult(id: string, uid: string, input: ContestResultInput, now = new Date()): Promise<StoreResult> {
  if (!isContestId(id)) return NOT_FOUND;
  const db = getAdminDb();
  const contestRef = db.collection("contests").doc(id);
  const resultRef = db.collection("contestResults").doc(`${uid}_${id}`);
  return db.runTransaction(async (tx): Promise<StoreResult> => {
    const [contestSnapshot, existing] = await Promise.all([tx.get(contestRef), tx.get(resultRef)]);
    const contest = contestSnapshot.exists ? contestDocToView(id, contestSnapshot.data()) : undefined;
    if (!contest || contest.archivedBatch) return NOT_FOUND;
    if (!contestEnded(contest, now)) return { ok: false, status: 409, message: "This contest has not ended yet. Come back after it finishes." };
    const at = Timestamp.fromDate(now);
    tx.set(resultRef, {
      uid,
      contestId: id,
      participated: input.participated,
      ...(input.solved !== undefined ? { solved: input.solved } : {}),
      ...(input.rank !== undefined ? { rank: input.rank } : {}),
      createdAt: existing.data()?.createdAt ?? at,
      updatedAt: at,
    });
    return { ok: true, id };
  });
}
