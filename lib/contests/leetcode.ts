import "server-only";
import { z } from "zod";
import type { Contest, ContestKind } from "@/lib/validation/contest";
import { contestIdOf } from "@/lib/validation/contest";

const URL = "https://leetcode.com/graphql";
const QUERY = "{ allContests { title startTime } }";
const TIMEOUT_MS = 10_000;

const replySchema = z.object({
  data: z.object({ allContests: z.array(z.object({ title: z.string(), startTime: z.number().int().positive() })).min(1) }),
});

/** "Weekly Contest 535" → weekly 535; special contests (sponsored, warm-up) are skipped. */
export function parseContest(title: string, startTime: number): Contest | undefined {
  const match = /^(Weekly|Biweekly) Contest (\d{1,4})$/.exec(title.trim());
  if (!match) return undefined;
  const kind = match[1].toLowerCase() as ContestKind;
  const number = Number(match[2]);
  return { id: contestIdOf(kind, number), kind, number, startsAt: new Date(startTime * 1000) };
}

/**
 * LeetCode's public contest list, past and upcoming (the same data its contest page shows; no account, and nothing
 * about our students is sent). It is not a documented API, so callers must cope with a throw: mentors can still add
 * a contest by hand.
 */
export async function fetchLeetCodeContests(fetchImpl: typeof fetch = fetch): Promise<Contest[]> {
  const response = await fetchImpl(URL, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ query: QUERY }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
    cache: "no-store",
  });
  if (!response.ok) throw new Error(`LeetCode answered ${response.status}`);
  const reply = replySchema.parse(await response.json());
  return reply.data.allContests.flatMap(({ title, startTime }) => parseContest(title, startTime) ?? []);
}
