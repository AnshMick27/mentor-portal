import { jsonError } from "@/lib/api/errors";
import { parseBody } from "@/lib/api/parseBody";
import { requireUser } from "@/lib/auth/requireUser";
import { createContest } from "@/lib/contests/store";
import { contestInputSchema } from "@/lib/validation/contest";

/** Mentor only: add a LeetCode contest for students to fill in (SPEC.md §8.13). */
export async function POST(request: Request): Promise<Response> {
  const auth = await requireUser(request, ["mentor"]);
  if (!auth.ok) return auth.response;
  const body = await parseBody(request, contestInputSchema);
  if (!body.ok) return body.response;
  try {
    const result = await createContest(body.data, auth.value.uid);
    return result.ok ? Response.json({ id: result.id }, { status: 201 }) : jsonError(result.status, result.message);
  } catch (error) {
    console.error("POST /api/contests failed:", error);
    return jsonError(500, "Could not add the contest. Please try again.");
  }
}
