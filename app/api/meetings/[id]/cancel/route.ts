import { jsonError } from "@/lib/api/errors";
import { requireUser } from "@/lib/auth/requireUser";
import { cancelMeeting } from "@/lib/meetings/store";

/** The student who booked, or the slot's mentor: call off a meeting before it starts (SPEC.md §8.14). No body. */
export async function POST(request: Request, ctx: RouteContext<"/api/meetings/[id]/cancel">): Promise<Response> {
  const auth = await requireUser(request, ["student", "mentor"]);
  if (!auth.ok) return auth.response;
  const { id } = await ctx.params;
  try {
    const result = await cancelMeeting(id, auth.value);
    return result.ok ? Response.json({ id }) : jsonError(result.status, result.message);
  } catch (error) {
    console.error("POST /api/meetings/[id]/cancel failed:", error);
    return jsonError(500, "Could not cancel the meeting. Please try again.");
  }
}
