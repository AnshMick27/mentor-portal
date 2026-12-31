import { jsonError } from "@/lib/api/errors";
import { parseBody } from "@/lib/api/parseBody";
import { requireUser } from "@/lib/auth/requireUser";
import { deleteOpenSlot, recordMeeting } from "@/lib/meetings/store";
import { meetingRecordSchema } from "@/lib/validation/meeting";

/** The slot's mentor: record whether the meeting happened, and its notes (SPEC.md §8.14). */
export async function PATCH(request: Request, ctx: RouteContext<"/api/meetings/[id]">): Promise<Response> {
  const auth = await requireUser(request, ["mentor"]);
  if (!auth.ok) return auth.response;
  const { id } = await ctx.params;
  const body = await parseBody(request, meetingRecordSchema);
  if (!body.ok) return body.response;
  try {
    const result = await recordMeeting(id, auth.value.uid, body.data);
    return result.ok ? Response.json({ id }) : jsonError(result.status, result.message);
  } catch (error) {
    console.error("PATCH /api/meetings/[id] failed:", error);
    return jsonError(500, "Could not save the notes. Please try again.");
  }
}

/** The slot's mentor: remove a slot nobody has booked. */
export async function DELETE(request: Request, ctx: RouteContext<"/api/meetings/[id]">): Promise<Response> {
  const auth = await requireUser(request, ["mentor"]);
  if (!auth.ok) return auth.response;
  const { id } = await ctx.params;
  try {
    const result = await deleteOpenSlot(id, auth.value.uid);
    return result.ok ? Response.json({ id }) : jsonError(result.status, result.message);
  } catch (error) {
    console.error("DELETE /api/meetings/[id] failed:", error);
    return jsonError(500, "Could not remove the slot. Please try again.");
  }
}
