"use client";

import { useCallback, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { Note } from "@/components/ui/Note";
import { Section } from "@/components/ui/Section";
import { TextLink } from "@/components/ui/TextLink";
import { useAsyncData } from "@/components/useAsyncData";
import { loadStudentContests } from "@/lib/contests/queries";
import { contestEnded, contestName, contestsToAsk, type ContestRow } from "@/lib/contests/trend";
import { formatIstDay } from "@/lib/dates/ist";
import { getClientDb } from "@/lib/firebase/client";
import { ContestHistory, ContestTrendView } from "./ContestProgress";
import { ContestResultForm } from "./ContestResultForm";

/** The student's Contests page (SPEC.md §8.13): what to fill in, am I improving, every contest. `canEdit` is off once archived. */
export function StudentContests({ rows, now, canEdit, onChanged }: { rows: readonly ContestRow[]; now: Date; canEdit: boolean; onChanged: () => void }) {
  const [editing, setEditing] = useState<string>();
  const ask = canEdit ? contestsToAsk(rows, now) : [];
  const history = rows.filter((row) => contestEnded(row.contest, now) && !ask.includes(row.contest));
  if (ask.length === 0 && history.length === 0) {
    return <EmptyState>No contests yet. Your mentor adds each LeetCode contest here, then you fill in how it went.</EmptyState>;
  }
  return (
    <div className="flex flex-col gap-8">
      {ask.length > 0 && (
        <Section title="How did it go?" count={ask.length}>
          <ul className="flex flex-col gap-3">
            {ask.map((contest) => (
              <Card as="li" key={contest.id} className="flex flex-col gap-3">
                <span className="flex flex-wrap items-baseline justify-between gap-x-3">
                  <span className="font-semibold">{contestName(contest)}</span>
                  <span className="text-sm text-muted">{formatIstDay(contest.startsAt)}</span>
                </span>
                <ContestResultForm contest={contest} onSaved={onChanged} />
              </Card>
            ))}
          </ul>
        </Section>
      )}
      <Section title="Are you improving?">
        <ContestTrendView rows={rows} />
      </Section>
      {history.length > 0 && (
        <Section title="Your contests" count={history.length}>
          <ContestHistory
            rows={history}
            action={
              canEdit
                ? (row) =>
                    editing === row.contest.id ? (
                      <div className="mt-2 border-t border-line pt-3">
                        <ContestResultForm
                          contest={row.contest}
                          result={row.result}
                          onCancel={() => setEditing(undefined)}
                          onSaved={() => {
                            setEditing(undefined);
                            onChanged();
                          }}
                        />
                      </div>
                    ) : (
                      <Button
                        variant="secondary"
                        size="sm"
                        className="mt-1 self-start"
                        aria-label={`${row.result ? "Change" : "Add"} your result in ${contestName(row.contest)}`}
                        onClick={() => setEditing(row.contest.id)}
                      >
                        {row.result ? "Change" : "Add result"}
                      </Button>
                    )
                : undefined
            }
          />
        </Section>
      )}
    </div>
  );
}

/** Home-screen reminder after a contest; nothing while loading, on error or when all is filled in. */
export function ContestReminder({ uid }: { uid: string }) {
  const load = useCallback(async () => contestsToAsk(await loadStudentContests(getClientDb(), uid), new Date()), [uid]);
  const { state } = useAsyncData(load, "Could not load the contests.");
  return state.status === "ready" ? <ContestReminderNote names={state.data.map(contestName)} /> : null;
}

export function ContestReminderNote({ names }: { names: readonly string[] }) {
  if (names.length === 0) return null;
  return (
    <Note tone="info" title={names.length === 1 ? `How did ${names[0]} go?` : `${names.length} contests to fill in`}>
      <p>
        Add how many questions you solved and your rank.{" "}
        <TextLink inline href="/student/contests">
          Fill it in
        </TextLink>
      </p>
    </Note>
  );
}
