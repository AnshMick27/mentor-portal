"use client";

import { useApiAction } from "@/components/useApiAction";
import { Button } from "@/components/ui/Button";
import { Note } from "@/components/ui/Note";

/** Mentor: run the nightly LeetCode fetch now. */
export function FetchContestsButton({ onFetched }: { onFetched: () => void }) {
  const { run, busy, error } = useApiAction();
  return (
    <div className="flex flex-col gap-2">
      <Button
        variant="secondary"
        size="sm"
        className="self-start"
        busy={busy}
        busyLabel="Fetching…"
        onClick={() => void run({ path: "/api/contests/sync", method: "POST" }).then((ok) => ok && onFetched())}
      >
        Fetch from LeetCode now
      </Button>
      {error && <Note tone="danger">{error}</Note>}
    </div>
  );
}
