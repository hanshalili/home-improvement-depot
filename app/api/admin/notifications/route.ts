import { requireOwner } from "@/lib/server/auth";
import { errorResponse } from "@/lib/server/errors";
import { getOperationsSnapshot } from "@/lib/server/operations";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET(request: Request) {
  try {
    requireOwner(request);
    return Response.json(getOperationsSnapshot(), { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    return errorResponse(error);
  }
}
