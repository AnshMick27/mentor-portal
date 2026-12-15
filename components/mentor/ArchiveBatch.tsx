"use client";

import { useState } from "react";
import { useAuth } from "@/components/auth/AuthProvider";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Field, inputClasses } from "@/components/ui/Field";
import { Note } from "@/components/ui/Note";
import { Section } from "@/components/ui/Section";
import { apiFetch } from "@/lib/api/client";
import { ARCHIVE_LABEL_MAX, archiveRequestSchema, archiveResponseSchema, type ArchiveSummary } from "@/lib/archive/archivePlan";

export type ArchiveStep = "idle" | "confirm" | "working";

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** Presentational part (render-tested): label field, then an inline confirm naming the batch, then the result. */
export function ArchiveBatchControls({
  label,
  step,
  error,
  fieldError,
  done,
  onLabel,
  onStart,
  onCancel,
  onConfirm,
}: {
  label: string;
  step: ArchiveStep;
  error?: string;
  fieldError?: string;
  done?: ArchiveSummary;
  onLabel: (value: string) => void;
  onStart: () => void;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const name = label.trim();
  return (
    <Section title="Archive this batch">
      <Card className="flex flex-col gap-4">
        <p className="text-sm text-muted">
          When a batch ends: every task (drafts too) and every approved student moves to the archive, so the next batch
          starts clean. Nothing is deleted. Old students can still sign in to read their past work but cannot submit.
          Students waiting for approval are not archived.
        </p>
        <Note tone="warning">
          Download the Excel export first (top of this page). Afterwards it only holds the new batch.
        </Note>
        {done && (
          <Note tone="success" live>
            Archived {plural(done.tasks, "task")} and {plural(done.students, "student")} as {done.label}.
          </Note>
        )}
        {step === "idle" ? (
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <Field label="Batch name" hint={'For example "Batch 2026". Shown next to archived tasks and students.'} error={fieldError}>
              {(control) => (
                <input
                  {...control}
                  type="text"
                  value={label}
                  maxLength={ARCHIVE_LABEL_MAX}
                  onChange={(event) => onLabel(event.target.value)}
                  className={inputClasses}
                />
              )}
            </Field>
            <Button variant="secondary" onClick={onStart} className="self-start sm:self-end">
              Archive batch…
            </Button>
          </div>
        ) : (
          <div
            role="group"
            aria-label={`Archive ${name}`}
            className="flex flex-col gap-2 rounded-lg border border-red-300 bg-red-50 p-3 text-sm text-red-900 dark:border-red-800 dark:bg-red-950 dark:text-red-100"
          >
            <p>
              Archive every task and every approved student as <span className="font-semibold break-words">{name}</span>?
              They leave every dashboard, stat, leaderboard and export. There is no un-archive.
            </p>
            <div className="flex flex-wrap gap-2">
              <Button variant="danger" size="sm" onClick={onConfirm} busy={step === "working"} busyLabel="Archiving…">
                Yes, archive
              </Button>
              <Button variant="secondary" size="sm" onClick={onCancel} disabled={step === "working"}>
                Cancel
              </Button>
            </div>
          </div>
        )}
        {error && <Note tone="danger">{error}</Note>}
      </Card>
    </Section>
  );
}

/** Mentor-only archive action (T52b, SPEC.md §8.11). `onArchived` reloads the dashboard. */
export function ArchiveBatch({ onArchived }: { onArchived: () => void }) {
  const { getIdToken } = useAuth();
  const [label, setLabel] = useState("");
  const [step, setStep] = useState<ArchiveStep>("idle");
  const [error, setError] = useState<string>();
  const [fieldError, setFieldError] = useState<string>();
  const [done, setDone] = useState<ArchiveSummary>();

  function start() {
    const parsed = archiveRequestSchema.safeParse({ label });
    setFieldError(parsed.success ? undefined : parsed.error.issues[0]?.message);
    if (parsed.success) setStep("confirm");
  }

  async function run() {
    setStep("working");
    setError(undefined);
    const result = await apiFetch(getIdToken, "/api/archive", { method: "POST", body: { label: label.trim() } });
    const parsed = result.ok ? archiveResponseSchema.safeParse(result.data) : undefined;
    if (parsed?.success) {
      setDone(parsed.data.archived);
      setLabel("");
      setStep("idle");
      onArchived();
      return;
    }
    setError(result.ok ? "Archiving finished, but the reply was unreadable. Reload the page to check." : result.message);
    setStep("confirm");
  }

  return (
    <ArchiveBatchControls
      label={label}
      step={step}
      error={error}
      fieldError={fieldError}
      done={done}
      onLabel={setLabel}
      onStart={start}
      onCancel={() => {
        setStep("idle");
        setError(undefined);
      }}
      onConfirm={() => void run()}
    />
  );
}
