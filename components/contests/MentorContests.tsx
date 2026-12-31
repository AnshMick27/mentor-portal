"use client";

import { useState, type FormEvent } from "react";
import { useApiAction } from "@/components/useApiAction";
import { Button } from "@/components/ui/Button";
import { Card, cardClasses } from "@/components/ui/Card";
import { ConfirmAction } from "@/components/ui/ConfirmAction";
import { Disclosure } from "@/components/ui/Disclosure";
import { EmptyState } from "@/components/ui/EmptyState";
import { Field, inputClasses } from "@/components/ui/Field";
import { Note } from "@/components/ui/Note";
import { Section } from "@/components/ui/Section";
import { TextLink } from "@/components/ui/TextLink";
import type { MentorContestsData } from "@/lib/contests/queries";
import { contestEnded, contestName, contestRows, contestStandings, contestTrend, suggestContest, type ContestStudent } from "@/lib/contests/trend";
import { formatIstDay } from "@/lib/dates/ist";
import { CONTEST_KINDS, CONTEST_SCHEDULE, contestInputSchema, type Contest, type ContestKind } from "@/lib/validation/contest";
import { FetchContestsButton } from "./FetchContestsButton";
import { resultText, VerdictChip } from "./ContestProgress";

/** Starts from the next contest after the latest one; remount it (`key`) after adding so it moves on. */
export function AddContestForm({ contests, onAdded }: { contests: readonly Contest[]; onAdded: () => void }) {
  const first = suggestContest(contests, "weekly");
  const [kind, setKind] = useState<ContestKind>("weekly");
  const [number, setNumber] = useState(first.number === undefined ? "" : String(first.number));
  const [date, setDate] = useState(first.date ?? "");
  const { run, busy, error, setError } = useApiAction();

  function chooseKind(next: ContestKind) {
    const suggestion = suggestContest(contests, next);
    setKind(next);
    setNumber(suggestion.number === undefined ? "" : String(suggestion.number));
    setDate(suggestion.date ?? "");
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    const parsed = contestInputSchema.safeParse({ kind, number: number.trim() ? Number(number) : undefined, date });
    if (!parsed.success) return setError(parsed.error.issues[0]?.message);
    if (await run({ path: "/api/contests", method: "POST", body: parsed.data })) onAdded();
  }

  return (
    <form onSubmit={(event) => void submit(event)} noValidate className="flex flex-col gap-4">
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Contest">
          {(control) => (
            <select {...control} className={inputClasses} value={kind} onChange={(event) => chooseKind(event.target.value as ContestKind)}>
              {CONTEST_KINDS.map((value) => (
                <option key={value} value={value}>
                  {CONTEST_SCHEDULE[value].label}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field label="Number">
          {(control) => <input {...control} className={inputClasses} type="number" inputMode="numeric" min={1} value={number} onChange={(event) => setNumber(event.target.value)} />}
        </Field>
        <Field label="Date (IST)">
          {(control) => <input {...control} className={inputClasses} type="date" value={date} onChange={(event) => setDate(event.target.value)} />}
        </Field>
      </div>
      {error && <Note tone="danger">{error}</Note>}
      <Button type="submit" size="sm" className="self-start" busy={busy} busyLabel="Adding…">
        Add contest
      </Button>
    </form>
  );
}

const names = (students: readonly ContestStudent[]) => students.map((student) => student.name).join(", ");

function ContestCard({ contest, data, now, canEdit, onChanged }: { contest: Contest; data: MentorContestsData; now: Date; canEdit: boolean; onChanged: () => void }) {
  const { took, skipped, waiting } = contestStandings(contest, data.students, data.results);
  const ended = contestEnded(contest, now);
  const answered = took.length + skipped.length;
  // Counts every stored answer (also from a student since removed), as the server does before it allows a delete.
  const deletable = canEdit && !data.results.some((result) => result.contestId === contest.id);
  return (
    <li>
      <Disclosure
        className={cardClasses()}
        summary={
          <span className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
            <span className="font-semibold">{contestName(contest)}</span>
            <span className="text-sm text-muted">
              {formatIstDay(contest.startsAt)} · {ended ? `${answered} of ${data.students.length} filled in` : "Not held yet"}
            </span>
          </span>
        }
      >
        <div className="mt-3 flex flex-col gap-3 border-t border-line pt-3">
          {took.length > 0 && (
            <ol className="flex flex-col gap-2">
              {took.map(({ student, result }) => (
                <li key={student.uid} className="flex flex-wrap items-baseline justify-between gap-x-3">
                  <TextLink href={`/mentor/students/${student.uid}`}>{student.name}</TextLink>
                  <span className="text-sm tabular-nums">{resultText(result)}</span>
                </li>
              ))}
            </ol>
          )}
          {skipped.length > 0 && (
            <p className="text-sm break-words">
              <span className="font-medium">Did not take part ({skipped.length}):</span> {names(skipped)}
            </p>
          )}
          {ended && waiting.length > 0 && (
            <p className="text-sm break-words">
              <span className="font-medium">Not filled in ({waiting.length}):</span> {names(waiting)}
            </p>
          )}
          {!ended && <p className="text-sm text-muted">Students are asked for their result once it ends.</p>}
          {deletable && (
            <ConfirmAction
              label={`Delete ${contestName(contest)}`}
              question="Delete this contest? Nobody has filled it in yet. A recent contest that is on LeetCode is added again at night."
              yes="Yes, delete"
              path={`/api/contests/${contest.id}`}
              method="DELETE"
              onDone={onChanged}
            >
              Delete
            </ConfirmAction>
          )}
        </div>
      </Disclosure>
    </li>
  );
}

/** Mentor and viewer Contests page (SPEC.md §8.13); viewers get no form and no delete. */
export function MentorContests({ data, now, canEdit, onChanged }: { data: MentorContestsData; now: Date; canEdit: boolean; onChanged: () => void }) {
  const students = [...data.students].sort((a, b) => a.name.localeCompare(b.name));
  return (
    <div className="flex flex-col gap-8">
      {canEdit && (
        <Section title="New contests">
          <p className="text-sm text-muted">Weekly and biweekly contests are added from LeetCode every night.</p>
          <FetchContestsButton onFetched={onChanged} />
          <Disclosure className={cardClasses()} summary={<span className="font-medium">Contest missing? Add it by hand</span>}>
            <div className="mt-3">
              <AddContestForm key={data.contests.map((contest) => contest.id).join()} contests={data.contests} onAdded={onChanged} />
            </div>
          </Disclosure>
        </Section>
      )}
      <Section title="Contests" count={data.contests.length}>
        {data.contests.length === 0 ? (
          <EmptyState>No contests yet.</EmptyState>
        ) : (
          <ul className="flex flex-col gap-3">
            {data.contests.map((contest) => (
              <ContestCard key={contest.id} contest={contest} data={data} now={now} canEdit={canEdit} onChanged={onChanged} />
            ))}
          </ul>
        )}
      </Section>
      {data.contests.length > 0 && (
        <Section title="Who is improving" count={students.length}>
          <p className="text-sm text-muted">From the contests above. Open a student for their charts and full history.</p>
          <Card padding="none">
            <ul className="divide-y divide-line">
              {students.map((student) => {
                const rows = contestRows(data.contests, data.results.filter((result) => result.uid === student.uid));
                const latest = rows.find((row) => row.result)?.result;
                return (
                  <li key={student.uid} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-4 py-3">
                    <span className="flex min-w-0 flex-col">
                      <TextLink strong href={`/mentor/students/${student.uid}`} className="break-words">
                        {student.name}
                      </TextLink>
                      <span className="text-sm text-muted">{latest ? `Latest: ${resultText(latest)}` : "Nothing filled in yet"}</span>
                    </span>
                    <VerdictChip trend={contestTrend(rows)} />
                  </li>
                );
              })}
            </ul>
          </Card>
        </Section>
      )}
    </div>
  );
}
