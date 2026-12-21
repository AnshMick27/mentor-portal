import type { ChipTone } from "@/components/ui/StatusChip";

/**
 * Ansh's rule: a student who misses more than this many main deadlines is removed from the process. The portal only
 * counts down; a mentor still removes the student by hand (SPEC.md §8.8).
 */
export const MISS_LIMIT = 3;

export type MissCountdown = {
  missed: number;
  /** Misses still allowed before the student is over the limit (0 = the next miss crosses it). */
  left: number;
  overLimit: boolean;
  tone: ChipTone;
  label: string;
};

/** Countdown from `studentStats.missedCount` (tasks past their due date with no on-time counted attempt). */
export function missCountdown(missedCount: number): MissCountdown {
  const missed = Math.max(0, Math.floor(missedCount));
  const left = Math.max(0, MISS_LIMIT - missed);
  const overLimit = missed > MISS_LIMIT;
  if (overLimit) {
    return { missed, left, overLimit, tone: "danger", label: `Over the limit: missed ${missed} (more than ${MISS_LIMIT})` };
  }
  if (left === 0) {
    return { missed, left, overLimit, tone: "danger", label: `Missed ${missed} · no misses left` };
  }
  const tone: ChipTone = missed === 0 ? "success" : left === 1 ? "warning" : "neutral";
  return { missed, left, overLimit, tone, label: `Missed ${missed} · ${left} ${left === 1 ? "miss" : "misses"} left` };
}

/** What the student reads on their home screen (T54b): a title and one plain sentence. */
export function studentMissMessage(countdown: MissCountdown): { title: string; body: string } {
  const rule = `If you miss the deadline of more than ${MISS_LIMIT} tasks, you will be removed from the process and the group. Work sent after the deadline does not count as on time.`;
  if (countdown.overLimit) {
    return {
      title: `You have missed ${countdown.missed} deadlines`,
      body: `That is more than the ${MISS_LIMIT} allowed. Talk to your mentor.`,
    };
  }
  if (countdown.left === 0) {
    return {
      title: `You have missed ${countdown.missed} deadlines: no misses left`,
      body: "Missing one more deadline will remove you from the process and the group.",
    };
  }
  const more = `${countdown.left} more ${countdown.left === 1 ? "deadline" : "deadlines"}`;
  return {
    title: countdown.missed === 0 ? `No missed deadlines: you can miss at most ${more}` : `Missed ${countdown.missed}: you can miss ${more}`,
    body: rule,
  };
}
