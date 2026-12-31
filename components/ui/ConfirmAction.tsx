"use client";

import { useState } from "react";
import { useApiAction } from "@/components/useApiAction";
import { Button } from "@/components/ui/Button";
import { Note } from "@/components/ui/Note";

/** A button that asks once more in place before it calls the API (no browser dialog). `label` names the thing for screen readers. */
export function ConfirmAction({
  children,
  label,
  question,
  yes,
  no = "Keep it",
  path,
  method,
  onDone,
}: {
  children: string;
  label: string;
  question: string;
  yes: string;
  no?: string;
  path: string;
  method: "POST" | "DELETE";
  onDone: () => void;
}) {
  const [asking, setAsking] = useState(false);
  const { run, busy, error } = useApiAction();
  if (!asking) {
    return (
      <Button variant="secondary" size="sm" className="self-start" aria-label={label} onClick={() => setAsking(true)}>
        {children}
      </Button>
    );
  }
  return (
    <div role="group" aria-label={label} className="flex flex-col gap-2 text-sm">
      <p>{question}</p>
      <div className="flex flex-wrap gap-2">
        <Button
          variant="danger"
          size="sm"
          busy={busy}
          busyLabel="Working…"
          onClick={() =>
            void run({ path, method }).then((ok) => {
              if (!ok) return;
              setAsking(false);
              onDone();
            })
          }
        >
          {yes}
        </Button>
        <Button variant="secondary" size="sm" disabled={busy} onClick={() => setAsking(false)}>
          {no}
        </Button>
      </div>
      {error && <Note tone="danger">{error}</Note>}
    </div>
  );
}
