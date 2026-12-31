"use client";

import { useState, type FormEvent } from "react";
import { useApiAction } from "@/components/useApiAction";
import { Button } from "@/components/ui/Button";
import { Field, inputClasses } from "@/components/ui/Field";
import { Note } from "@/components/ui/Note";
import { contestName } from "@/lib/contests/trend";
import { CONTEST_QUESTIONS, contestResultInputSchema, type Contest, type ContestResult } from "@/lib/validation/contest";

const SKIPPED = "skipped";

/** The student's answer for one contest: questions solved (or "did not take part") and rank. */
export function ContestResultForm({ contest, result, onSaved, onCancel }: { contest: Contest; result?: ContestResult; onSaved: () => void; onCancel?: () => void }) {
  const [solved, setSolved] = useState(result ? (result.participated ? String(result.solved ?? 0) : SKIPPED) : "");
  const [rank, setRank] = useState(result?.rank === undefined ? "" : String(result.rank));
  const { run, busy, error, setError } = useApiAction();
  const participated = solved !== SKIPPED;

  async function submit(event: FormEvent) {
    event.preventDefault();
    const body = participated
      ? { participated, ...(solved ? { solved: Number(solved) } : {}), ...(rank.trim() ? { rank: Number(rank) } : {}) }
      : { participated };
    const parsed = contestResultInputSchema.safeParse(body);
    if (!parsed.success) return setError(parsed.error.issues[0]?.message);
    if (await run({ path: `/api/contests/${contest.id}/result`, method: "POST", body: parsed.data })) onSaved();
  }

  return (
    <form onSubmit={(event) => void submit(event)} aria-label={`Your result in ${contestName(contest)}`} noValidate className="flex flex-col gap-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Questions solved">
          {(control) => (
            <select {...control} className={inputClasses} value={solved} onChange={(event) => setSolved(event.target.value)}>
              <option value="">Choose…</option>
              {Array.from({ length: CONTEST_QUESTIONS + 1 }, (_, n) => (
                <option key={n} value={n}>
                  {n} of {CONTEST_QUESTIONS}
                </option>
              ))}
              <option value={SKIPPED}>I did not take part</option>
            </select>
          )}
        </Field>
        {participated && (
          <Field label={solved === "0" ? "Rank (if you got one)" : "Rank"}>
            {(control) => (
              <input {...control} className={inputClasses} type="number" inputMode="numeric" min={1} step={1} value={rank} onChange={(event) => setRank(event.target.value)} />
            )}
          </Field>
        )}
      </div>
      {error && <Note tone="danger">{error}</Note>}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" size="sm" busy={busy} busyLabel="Saving…">
          Save result
        </Button>
        {onCancel && (
          <Button variant="secondary" size="sm" disabled={busy} onClick={onCancel}>
            Cancel
          </Button>
        )}
      </div>
    </form>
  );
}
