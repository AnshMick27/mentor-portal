import { jsonError } from "@/lib/api/errors";
import { parseBody } from "@/lib/api/parseBody";
import { requireUser } from "@/lib/auth/requireUser";
import { saveContestResult } from "@/lib/contests/store";
import { contestResultInputSchema } from "@/lib/validation/contest";

/** Student: their own questions solved and rank for one contest; sending again corrects it (SPEC.md §8.13). */
export async function POST(request: Request, ctx: RouteContext<"/api/contests/[id]/result">): Promise<Response> {
  const auth = await requireUser(request, ["student"]);
  if (!auth.ok) return auth.response;
  const { id } = await ctx.params;
  const body = await parseBody(request, contestResultInputSchema);
  if (!body.ok) return body.response;
  try {
    const result = await saveContestResult(id, auth.value.uid, body.data);
    return result.ok ? Response.json({ id: result.id }) : jsonError(result.status, result.message);
  } catch (error) {
    console.error("POST /api/contests/[id]/result failed:", error);
    return jsonError(500, "Could not save your result. Please try again.");
  }
}
