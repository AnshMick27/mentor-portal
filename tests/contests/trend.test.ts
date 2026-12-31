import { describe, expect, it } from "vitest";
import { contestRows, contestStandings, contestsToAsk, contestTrend, suggestContest } from "@/lib/contests/trend";
import { contestInputSchema, contestResultInputSchema, contestStart, type Contest, type ContestResult } from "@/lib/validation/contest";

const contest = (number: number, date: string): Contest => ({ id: `weekly-${number}`, kind: "weekly", number, startsAt: contestStart("weekly", date) as Date });
const result = (number: number, solved: number | null, rank?: number, uid = "a"): ContestResult => ({
  uid,
  contestId: `weekly-${number}`,
  participated: solved !== null,
  ...(solved === null ? {} : { solved }),
  ...(rank === undefined ? {} : { rank }),
});
const contests = [contest(1, "2026-11-01"), contest(2, "2026-11-08"), contest(3, "2026-11-15"), contest(4, "2026-11-22")];
const trendOf = (...results: ContestResult[]) => contestTrend(contestRows(contests, results));

describe("contestRows", () => {
  it("is newest first and compares with the last contest taken, skipping ones not taken; a lower rank is better", () => {
    const rows = contestRows(contests, [result(1, 1, 9000), result(2, null), result(3, 2, 7000)]);
    expect(rows.map((row) => row.contest.number)).toEqual([4, 3, 2, 1]);
    expect(rows.map((row) => row.change)).toEqual([undefined, { solved: 1, rank: 2000 }, undefined, undefined]);
  });
});

describe("contestTrend", () => {
  it("needs two contests taken", () => {
    expect(trendOf()).toBeUndefined();
    expect(trendOf(result(1, 2, 5000), result(2, null))).toBeUndefined();
  });
  it("more solved wins even with a lower rank", () => {
    expect(trendOf(result(1, 1, 4000), result(2, 2, 5000))?.verdict).toBe("improving");
    expect(trendOf(result(1, 3, 4000), result(2, 2, 2000))?.verdict).toBe("slipping");
  });
  it("equal solved: the rank decides, within 5% is steady, no rank is steady", () => {
    expect(trendOf(result(1, 2, 10000), result(2, 2, 8000))?.verdict).toBe("improving");
    expect(trendOf(result(1, 2, 10000), result(2, 2, 12000))?.verdict).toBe("slipping");
    expect(trendOf(result(1, 2, 10000), result(2, 2, 10400))?.verdict).toBe("steady");
    expect(trendOf(result(1, 0), result(2, 0))?.verdict).toBe("steady");
  });
  it("compares equal-sized groups", () => {
    expect(trendOf(result(1, 1, 100), result(2, 2, 300), result(3, 2, 200), result(4, 3, 100))).toEqual({
      verdict: "improving",
      size: 2,
      recent: { solved: 2.5, rank: 150 },
      earlier: { solved: 1.5, rank: 200 },
    });
  });
});

describe("asking, suggesting and standings", () => {
  it("asks only once the contest has ended (90 min), for two weeks, until answered", () => {
    const rows = contestRows(contests, [result(3, 2, 10)]);
    const at = (iso: string) => contestsToAsk(rows, new Date(iso)).map((c) => c.number);
    expect(at("2026-11-22T09:29:00+05:30")).toEqual([]);
    expect(at("2026-11-22T09:30:00+05:30")).toEqual([4]);
    expect(at("2026-11-21T08:00:00+05:30")).toEqual([2]);
  });
  it("suggests the next number and date per kind", () => {
    expect(suggestContest(contests, "weekly")).toEqual({ number: 5, date: "2026-11-29" });
    expect(suggestContest(contests, "biweekly")).toEqual({});
  });
  it("orders by rank, no rank last, and lists who skipped and who has not answered", () => {
    const people = ["a", "b", "c", "d", "e"].map((uid) => ({ uid, name: uid }));
    const s = contestStandings(contests[0], people, [result(1, 0, undefined, "a"), result(1, 2, 900, "b"), result(1, 3, 100, "c"), result(1, null, undefined, "d")]);
    expect(s.took.map((x) => x.student.uid)).toEqual(["c", "b", "a"]);
    expect(s.skipped.map((x) => x.uid)).toEqual(["d"]);
    expect(s.waiting.map((x) => x.uid)).toEqual(["e"]);
  });
});

describe("validation", () => {
  it("contest: real date, positive number, no extra fields", () => {
    const good = { kind: "weekly", number: 480, date: "2026-11-01" };
    expect(contestInputSchema.safeParse(good).success).toBe(true);
    for (const bad of [{ date: "2026-02-31" }, { number: 0 }, { number: 1.5 }, { kind: "daily" }, { createdBy: "x" }]) {
      expect(contestInputSchema.safeParse({ ...good, ...bad }).success).toBe(false);
    }
  });
  it("result: rank needed when something was solved, nothing else when not taking part", () => {
    const ok = (body: unknown) => contestResultInputSchema.safeParse(body).success;
    expect(ok({ participated: true, solved: 2, rank: 5 })).toBe(true);
    expect(ok({ participated: true, solved: 0 })).toBe(true);
    expect(ok({ participated: false })).toBe(true);
    expect(ok({ participated: true, solved: 2 })).toBe(false);
    expect(ok({ participated: true, solved: 5, rank: 5 })).toBe(false);
    expect(ok({ participated: true, solved: 2, rank: 0 })).toBe(false);
    expect(ok({ participated: false, solved: 2 })).toBe(false);
    expect(ok({ participated: false, uid: "bob" })).toBe(false);
  });
});
