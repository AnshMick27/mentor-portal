"use client";

import { useCallback, useState } from "react";
import { useAuth } from "@/components/auth/AuthProvider";
import { apiFetch } from "@/lib/api/client";

type Call = { path: string; method: "POST" | "PATCH" | "DELETE"; body?: unknown };

/** One write to our API with a busy flag and a plain-English error. `run` resolves to true when the server accepted it. */
export function useApiAction() {
  const { getIdToken } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const run = useCallback(
    async ({ path, method, body }: Call): Promise<boolean> => {
      setBusy(true);
      setError(undefined);
      const result = await apiFetch(getIdToken, path, { method, body });
      setBusy(false);
      if (!result.ok) setError(result.message);
      return result.ok;
    },
    [getIdToken],
  );
  return { run, busy, error, setError };
}
