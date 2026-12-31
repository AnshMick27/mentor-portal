import { z } from "zod";
import { fromIstInputValue } from "@/lib/dates/ist";
import { timestampLike } from "@/lib/validation/timestamp";

// LeetCode contest tracker (SPEC.md §8.13): the contests a mentor adds and the result each student types in.

export const CONTEST_KINDS = ["weekly", "biweekly"] as const;
export type ContestKind = (typeof CONTEST_KINDS)[number];

/** LeetCode's fixed start times in IST (Sunday morning, Saturday evening) and how often each contest runs. */
export const CONTEST_SCHEDULE: Record<ContestKind, { label: string; startsAt: string; everyDays: number }> = {
  weekly: { label: "Weekly Contest", startsAt: "08:00", everyDays: 7 },
  biweekly: { label: "Biweekly Contest", startsAt: "20:00", everyDays: 14 },
};
export const CONTEST_MINUTES = 90;
export const CONTEST_QUESTIONS = 4;
export const MAX_RANK = 200_000;

/** Contest day (YYYY-MM-DD) + kind → the start instant; undefined for an impossible date. */
export function contestStart(kind: ContestKind, date: string): Date | undefined {
  const iso = fromIstInputValue(`${date}T${CONTEST_SCHEDULE[kind].startsAt}`);
  return iso ? new Date(iso) : undefined;
}

/** `POST /api/contests` body (mentor). */
export const contestInputSchema = z
  .strictObject({
    kind: z.enum(CONTEST_KINDS, "Choose weekly or biweekly."),
    number: z.number("Enter the contest number.").int("Enter a whole contest number.").min(1, "Enter the contest number.").max(9999, "That contest number is too large."),
    date: z.string("Choose the contest date."),
  })
  .refine((input) => contestStart(input.kind, input.date) !== undefined, { message: "Choose the contest date.", path: ["date"] });
export type ContestInput = z.infer<typeof contestInputSchema>;

/** `POST /api/contests/[id]/result` body (student: their own result). */
export const contestResultInputSchema = z
  .strictObject({
    participated: z.boolean("Say whether you took part."),
    solved: z.number("Choose how many questions you solved.").int().min(0).max(CONTEST_QUESTIONS, `A contest has ${CONTEST_QUESTIONS} questions.`).optional(),
    rank: z.number("Enter your rank as a number.").int("Enter your rank as a whole number.").min(1, "Your rank must be 1 or more.").max(MAX_RANK, "That rank is too large. Please check it.").optional(),
  })
  .superRefine((input, ctx) => {
    if (!input.participated) {
      if (input.solved !== undefined || input.rank !== undefined) {
        ctx.addIssue({ code: "custom", message: "Leave questions and rank empty if you did not take part." });
      }
      return;
    }
    if (input.solved === undefined) ctx.addIssue({ code: "custom", path: ["solved"], message: "Choose how many questions you solved." });
    // LeetCode may give no rank to someone who solved nothing.
    else if (input.solved > 0 && input.rank === undefined) ctx.addIssue({ code: "custom", path: ["rank"], message: "Enter the rank you got." });
  });
export type ContestResultInput = z.infer<typeof contestResultInputSchema>;

/** `contests/{kind-number}` as stored (SPEC.md §6). */
export const storedContestSchema = z.object({
  kind: z.enum(CONTEST_KINDS),
  number: z.number().int(),
  startsAt: timestampLike,
  /** Set when the batch is archived (§8.11); absent = current batch. */
  archivedBatch: z.string().optional(),
});

/** `contestResults/{uid}_{contestId}` as stored. */
export const storedContestResultSchema = z.object({
  uid: z.string(),
  contestId: z.string(),
  participated: z.boolean(),
  solved: z.number().int().optional(),
  rank: z.number().int().optional(),
});

export type Contest = { id: string; kind: ContestKind; number: number; startsAt: Date; archivedBatch?: string };
export type ContestResult = z.infer<typeof storedContestResultSchema>;

export const contestIdOf = (kind: ContestKind, number: number) => `${kind}-${number}`;
export const isContestId = (id: string) => /^(weekly|biweekly)-\d{1,4}$/.test(id);

export function contestDocToView(id: string, data: unknown): Contest | undefined {
  const parsed = storedContestSchema.safeParse(data);
  return parsed.success ? { id, ...parsed.data, startsAt: parsed.data.startsAt.toDate() } : undefined;
}

export function contestResultDocToView(data: unknown): ContestResult | undefined {
  const parsed = storedContestResultSchema.safeParse(data);
  return parsed.success ? parsed.data : undefined;
}
