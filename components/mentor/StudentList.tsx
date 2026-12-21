"use client";

import { useState } from "react";
import { cardClasses } from "@/components/ui/Card";
import { Disclosure } from "@/components/ui/Disclosure";
import { EmptyState } from "@/components/ui/EmptyState";
import { inputClasses } from "@/components/ui/Field";
import { PageHeader } from "@/components/ui/PageHeader";
import { Section } from "@/components/ui/Section";
import { StatusChip } from "@/components/ui/StatusChip";
import { TextLink } from "@/components/ui/TextLink";
import { formatIst } from "@/lib/dates/ist";
import { searchStudents, splitStudents, type StudentRow } from "@/lib/students/list";
import { ApproveStudentButton } from "./ApproveStudentButton";
import { MissCountdownChip } from "./MissCountdownChip";
import { RemoveStudentButton } from "./RemoveStudentButton";

function Row({ row, canEdit, onChanged }: { row: StudentRow; canEdit: boolean; onChanged: () => void }) {
  // The miss countdown is for the current batch only: not for pending, removed or archived students.
  const showCountdown = row.missedCount !== undefined && !row.removed && !row.archivedBatch && row.pending !== true;
  return (
    <li className={cardClasses({ className: "flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between" })}>
      <div className="flex min-w-0 flex-col gap-0.5 text-sm">
        <TextLink href={`/mentor/students/${row.uid}`} strong className="text-base tracking-wide uppercase break-words">
          {row.name}
        </TextLink>
        <span className="break-all text-muted">{row.email}</span>
        <span className="text-muted">
          {row.rollNo ?? "No roll number"} · {row.branch ?? "—"}
          {row.joinedAt && <> · Joined {formatIst(row.joinedAt.toISOString())}</>}
        </span>
        {(row.removed || !row.onboarded || row.pending === true || row.archivedBatch || showCountdown) && (
          <span className="mt-1 flex flex-wrap gap-2">
            {showCountdown && <MissCountdownChip missedCount={row.missedCount ?? 0} />}
            {row.removed && <StatusChip tone="danger">Removed</StatusChip>}
            {row.archivedBatch && !row.removed && <StatusChip tone="neutral">Archived · {row.archivedBatch}</StatusChip>}
            {row.pending === true && !row.removed && <StatusChip tone="info">Waiting for approval</StatusChip>}
            {!row.onboarded && <StatusChip tone="warning">Onboarding not finished</StatusChip>}
          </span>
        )}
      </div>
      {/* An archived student's account is kept as their batch left it (T52b): nothing to approve or remove. */}
      {canEdit && !(row.archivedBatch && !row.removed) && (
        <div className="flex shrink-0 flex-wrap items-start gap-2 self-start sm:max-w-xs sm:self-center">
          {row.pending === true && !row.removed && <ApproveStudentButton uid={row.uid} name={row.name} onChanged={onChanged} />}
          <RemoveStudentButton uid={row.uid} name={row.name} removed={row.removed} onChanged={onChanged} />
        </div>
      )}
    </li>
  );
}

function Group({
  title,
  rows,
  empty,
  canEdit,
  onChanged,
}: {
  title: string;
  rows: StudentRow[];
  empty: string;
  canEdit: boolean;
  onChanged: () => void;
}) {
  return (
    <Section title={title} count={rows.length}>
      {rows.length === 0 ? (
        <EmptyState>{empty}</EmptyState>
      ) : (
        <ul className="flex flex-col gap-3">
          {rows.map((row) => (
            <Row key={row.uid} row={row} canEdit={canEdit} onChanged={onChanged} />
          ))}
        </ul>
      )}
    </Section>
  );
}

/** Page header, rendered by the page so it stays while the list loads. */
export function StudentListHeader({ canEdit }: { canEdit: boolean }) {
  return (
    <PageHeader
      title="Students"
      back={{ href: "/mentor", label: "Dashboard" }}
      subtitle={`Everyone who has signed in with a college email. ${canEdit ? "Remove anyone who is not your mentee." : "Read-only view."}`}
    />
  );
}

/** Every student account, searchable; mentors approve new students (T48), remove and restore; viewers only read (T34b). */
export function StudentList({ rows, canEdit, onChanged }: { rows: StudentRow[]; canEdit: boolean; onChanged: () => void }) {
  const [search, setSearch] = useState("");
  const { pending, active, removed, archived } = splitStudents(searchStudents(rows, search));
  return (
    <div className="flex flex-col gap-6">
      <label className="flex flex-col gap-1 text-sm font-medium">
        Search by name, email or roll number
        <input
          type="search"
          value={search}
          placeholder="e.g. 0827CS, Asha, @college email"
          onChange={(event) => setSearch(event.target.value)}
          className={`${inputClasses} font-normal`}
        />
      </label>
      {(pending.length > 0 || canEdit) && (
        <Group
          title="Waiting for approval"
          rows={pending}
          empty={search ? "No waiting student matches." : "Nobody is waiting. New students appear here after they sign up."}
          canEdit={canEdit}
          onChanged={onChanged}
        />
      )}
      <Group
        title="Active"
        rows={active}
        empty={search ? "No active student matches." : "No students yet."}
        canEdit={canEdit}
        onChanged={onChanged}
      />
      <Group
        title="Removed"
        rows={removed}
        empty={search ? "No removed student matches." : "Nobody has been removed."}
        canEdit={canEdit}
        onChanged={onChanged}
      />
      {archived.length > 0 && (
        <Section title="Archived" count={archived.length}>
          <Disclosure
            summary={`Show ${archived.length} archived ${archived.length === 1 ? "student" : "students"} from earlier batches`}
            className={cardClasses({ padding: "sm" })}
            summaryClassName="text-sm font-medium"
          >
            <ul className="mt-3 flex flex-col gap-3">
              {archived.map((row) => (
                <Row key={row.uid} row={row} canEdit={canEdit} onChanged={onChanged} />
              ))}
            </ul>
          </Disclosure>
        </Section>
      )}
    </div>
  );
}
