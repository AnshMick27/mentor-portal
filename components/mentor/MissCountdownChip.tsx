import { StatusChip } from "@/components/ui/StatusChip";
import { missCountdown } from "@/lib/students/missLimit";

/** "Missed 1 · 2 misses left": how close a student is to the miss limit (more than 3 missed main deadlines). */
export function MissCountdownChip({ missedCount }: { missedCount: number }) {
  const countdown = missCountdown(missedCount);
  return <StatusChip tone={countdown.tone}>{countdown.label}</StatusChip>;
}
