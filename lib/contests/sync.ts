import "server-only";
import { Timestamp } from "firebase-admin/firestore";
import { getAdminDb } from "@/lib/firebase/admin";
import { fetchLeetCodeContests } from "./leetcode";

const DAY_MS = 24 * 60 * 60 * 1000;
/** Two weeks back (as long as students are asked about a contest) and just over a week ahead. */
const BACK_DAYS = 14;
const AHEAD_DAYS = 8;

/**
 * Adds LeetCode's recent and coming contests that the portal does not have yet; existing ones (typed in by a mentor,
 * or archived with an old batch) are never changed. Safe to run again. Returns how many were added; throws when
 * LeetCode cannot be read.
 */
export async function syncContests(now = new Date()): Promise<number> {
  const listed = await fetchLeetCodeContests();
  const from = now.getTime() - BACK_DAYS * DAY_MS;
  const to = now.getTime() + AHEAD_DAYS * DAY_MS;
  const wanted = listed.filter(({ startsAt }) => startsAt.getTime() >= from && startsAt.getTime() <= to);
  if (wanted.length === 0) return 0;
  const db = getAdminDb();
  return db.runTransaction(async (tx) => {
    const refs = wanted.map((contest) => db.collection("contests").doc(contest.id));
    const existing = await Promise.all(refs.map((ref) => tx.get(ref)));
    let added = 0;
    wanted.forEach(({ kind, number, startsAt }, i) => {
      if (existing[i].exists) return;
      tx.create(refs[i], { kind, number, startsAt: Timestamp.fromDate(startsAt), createdBy: "leetcode", createdAt: Timestamp.fromDate(now) });
      added += 1;
    });
    return added;
  });
}

/** For the nightly job: logs instead of throwing, so LeetCode being down never affects the stats. */
export async function syncContestsQuietly(): Promise<void> {
  try {
    console.info(`Nightly contest sync: ${await syncContests()} added`);
  } catch (error) {
    console.error("Nightly contest sync failed:", error);
  }
}
