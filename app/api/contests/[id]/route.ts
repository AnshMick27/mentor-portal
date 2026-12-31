import { jsonError } from "@/lib/api/errors";
import { requireUser } from "@/lib/auth/requireUser";
import { deleteContest } from "@/lib/contests/store";

/** Mentor only: remove a contest added by mistake; refused once a student has answered (SPEC.md §8.13). */
export async function DELETE(request: Request, ctx: RouteContext<"/api/contests/[id]">): Promise<Response> {
  const auth = await requireUser(request, ["mentor"]);
  if (!auth.ok) return auth.response;
  const { id } = await ctx.params;
  try {
    const result = await deleteContest(id);
    return result.ok ? Response.json({ id: result.id }) : jsonError(result.status, result.message);
  } catch (error) {
    console.error("DELETE /api/contests/[id] failed:", error);
    return jsonError(500, "Could not delete the contest. Please try again.");
  }
}
