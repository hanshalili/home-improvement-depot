import { requireOwner } from "@/lib/server/auth";
import { queryInquiries } from "@/lib/server/inquiries";
import { ApiError, errorResponse } from "@/lib/server/errors";
import { assertSameOrigin, readJson } from "@/lib/server/security";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    requireOwner(request);
    const parameters = new URL(request.url).searchParams;
    // Contact searches use POST so names/emails are not copied into access-log URLs.
    if (parameters.has("q")) throw new ApiError(422,"Submit contact searches in the private search form.");
    const query = Object.fromEntries(parameters);
    return Response.json(queryInquiries(query),{headers:{"Cache-Control":"private, no-store"}});
  }
  catch (error) { return errorResponse(error); }
}

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    requireOwner(request);
    return Response.json(queryInquiries(await readJson(request,2048)),{headers:{"Cache-Control":"private, no-store"}});
  } catch (error) { return errorResponse(error); }
}
