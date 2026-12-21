import { describe, expect, it } from "vitest";
import { withMissedCounts, type StudentRow } from "@/lib/students/list";
import { MISS_LIMIT, missCountdown } from "@/lib/students/missLimit";

describe("missCountdown", () => {
  it("counts down from the limit of 3", () => {
    expect(MISS_LIMIT).toBe(3);
    expect(missCountdown(0)).toMatchObject({ left: 3, overLimit: false, tone: "success", label: "Missed 0 · 3 misses left" });
    expect(missCountdown(1)).toMatchObject({ left: 2, overLimit: false, tone: "neutral", label: "Missed 1 · 2 misses left" });
    expect(missCountdown(2)).toMatchObject({ left: 1, overLimit: false, tone: "warning", label: "Missed 2 · 1 miss left" });
  });

  it("at exactly 3 has no misses left but is not yet over the limit", () => {
    expect(missCountdown(3)).toMatchObject({ left: 0, overLimit: false, tone: "danger", label: "Missed 3 · no misses left" });
  });

  it("is over the limit after more than 3", () => {
    expect(missCountdown(4)).toMatchObject({ left: 0, overLimit: true, tone: "danger", label: "Over the limit: missed 4 (more than 3)" });
    expect(missCountdown(7).label).toBe("Over the limit: missed 7 (more than 3)");
  });

  it("treats bad input as zero", () => {
    expect(missCountdown(-2)).toMatchObject({ missed: 0, left: 3 });
  });
});

describe("withMissedCounts", () => {
  const rows: StudentRow[] = [
    { uid: "s1", name: "A", email: "a@college.ac.in", onboarded: true, removed: false },
    { uid: "s2", name: "B", email: "b@college.ac.in", onboarded: false, removed: false },
  ];

  it("adds counts to rows that have stats and leaves the others alone", () => {
    const result = withMissedCounts(rows, new Map([["s1", 2]]));
    expect(result[0]?.missedCount).toBe(2);
    expect(result[1]).not.toHaveProperty("missedCount");
  });
});
