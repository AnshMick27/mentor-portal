import { jsonError } from "@/lib/api/errors";
import { parseBody } from "@/lib/api/parseBody";
import { requireUser } from "@/lib/auth/requireUser";
import { openSlots } from "@/lib/meetings/store";
import { openSlotsSchema } from "@/lib/validation/meeting";

/** Mentor only: open one-to-one slots on one day, at most six a day (SPEC.md §8.14). */
export async function POST(request: Request): Promise<Response> {
  const auth = await requireUser(request, ["mentor"]);
  if (!auth.ok) return auth.response;
  const body = await parseBody(request, openSlotsSchema);
  if (!body.ok) return body.response;
  try {
    const result = await openSlots(body.data, auth.value);
    return result.ok ? Response.json({ count: result.count }, { status: 201 }) : jsonError(result.status, result.message);
  } catch (error) {
    console.error("POST /api/meetings failed:", error);
    return jsonError(500, "Could not open the slots. Please try again.");
  }
}
