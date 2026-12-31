import { jsonError } from "@/lib/api/errors";
import { requireUser } from "@/lib/auth/requireUser";
import { buildContestWorkbook, loadContestExport } from "@/lib/export/activity";
import { xlsxResponse } from "@/lib/export/xlsx";

export const maxDuration = 60;

/** Mentor and viewer: contest results of the current batch as an Excel file (SPEC.md §8.13). */
export async function GET(request: Request): Promise<Response> {
  const auth = await requireUser(request, ["mentor", "viewer"]);
  if (!auth.ok) return auth.response;
  try {
    const now = new Date();
    return xlsxResponse(await buildContestWorkbook(await loadContestExport(), now), "leetcode-contests", now);
  } catch (error) {
    console.error("GET /api/contests/export failed:", error);
    return jsonError(500, "Could not build the export. Please try again.");
  }
}
