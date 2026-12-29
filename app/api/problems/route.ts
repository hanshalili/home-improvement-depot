import { ApiError, errorResponse } from "@/lib/server/errors";
import { recordReport, reportInput } from "@/lib/server/problems";
import { assertSameOrigin, consumeRateLimit, networkBucket, readJson, requestBucket } from "@/lib/server/security";

export const runtime = "nodejs";
const WINDOW = 15 * 60 * 1000;

/** Takes a failure noticed by a visitor's browser. Whatever it sends is reduced to the fixed values in problems.ts. */
export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    // The network comes first: a browser that refuses cookies is one of the problems worth hearing about.
    consumeRateLimit(networkBucket(request, "problem") ?? requestBucket(request, "problem"), 20, WINDOW);
    consumeRateLimit("problem:all", 200, WINDOW);
    const parsed = reportInput.safeParse(await readJson(request, 1024));
    if (!parsed.success) throw new ApiError(422, "This report is not complete.");
    recordReport(parsed.data);
    return new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });
  } catch (error) { return errorResponse(error); }
}
