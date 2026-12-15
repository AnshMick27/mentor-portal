import { jsonError } from "@/lib/api/errors";
import { parseBody } from "@/lib/api/parseBody";
import { archiveBatch } from "@/lib/archive/archiveBatch";
import { archiveRequestSchema } from "@/lib/archive/archivePlan";
import { requireUser } from "@/lib/auth/requireUser";

/**
 * Mentor only: archive the batch (SPEC.md §8.11, T52a). Every task and every approved, active student is archived
 * under `label`; running it again archives only what is new since.
 */
export async function POST(request: Request): Promise<Response> {
  const auth = await requireUser(request, ["mentor"]);
  if (!auth.ok) return auth.response;
  const body = await parseBody(request, archiveRequestSchema);
  if (!body.ok) return body.response;
  try {
    return Response.json({ archived: await archiveBatch(body.data.label, auth.value.uid) });
  } catch (error) {
    console.error("POST /api/archive failed:", error);
    return jsonError(500, "Could not finish archiving. Nothing is lost: press Archive again to finish the rest.");
  }
}
