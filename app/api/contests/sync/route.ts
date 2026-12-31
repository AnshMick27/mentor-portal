import { jsonError } from "@/lib/api/errors";
import { requireUser } from "@/lib/auth/requireUser";
import { syncContests } from "@/lib/contests/sync";

/** Mentor only: fetch LeetCode's contest list now instead of waiting for the nightly job (SPEC.md §8.13). No body. */
export async function POST(request: Request): Promise<Response> {
  const auth = await requireUser(request, ["mentor"]);
  if (!auth.ok) return auth.response;
  try {
    return Response.json({ added: await syncContests() });
  } catch (error) {
    console.error("POST /api/contests/sync failed:", error);
    return jsonError(502, "Could not get the contests from LeetCode. Try again later, or add the contest by hand.");
  }
}
