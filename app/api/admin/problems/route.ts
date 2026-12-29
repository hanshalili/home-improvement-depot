import { requireStoreOwner } from "@/lib/server/auth";
import { errorResponse } from "@/lib/server/errors";
import { clearProblems } from "@/lib/server/problems";
import { assertSameOrigin } from "@/lib/server/security";

export const runtime = "nodejs";

export function DELETE(request: Request) {
  try {
    assertSameOrigin(request);
    requireStoreOwner(request);
    clearProblems();
    return Response.json({ message: "The list is empty again. You get an email if a problem comes back." }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) { return errorResponse(error); }
}
