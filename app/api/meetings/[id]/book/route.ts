import { jsonError } from "@/lib/api/errors";
import { parseBody } from "@/lib/api/parseBody";
import { requireUser } from "@/lib/auth/requireUser";
import { bookSlot } from "@/lib/meetings/store";
import { bookSlotSchema } from "@/lib/validation/meeting";

/** Student: book a free one-to-one slot (SPEC.md §8.14). */
export async function POST(request: Request, ctx: RouteContext<"/api/meetings/[id]/book">): Promise<Response> {
  const auth = await requireUser(request, ["student"]);
  if (!auth.ok) return auth.response;
  const { id } = await ctx.params;
  const body = await parseBody(request, bookSlotSchema);
  if (!body.ok) return body.response;
  try {
    const result = await bookSlot(id, auth.value, body.data.topic);
    return result.ok ? Response.json({ id }) : jsonError(result.status, result.message);
  } catch (error) {
    console.error("POST /api/meetings/[id]/book failed:", error);
    return jsonError(500, "Could not book the meeting. Please try again.");
  }
}
