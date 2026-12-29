import { z } from "zod";
import { requireOwner } from "@/lib/server/auth";
import { ApiError, errorResponse } from "@/lib/server/errors";
import { clearReady, saveReady } from "@/lib/server/ready";
import { assertSameOrigin, readJson } from "@/lib/server/security";

type Context = { params: Promise<{ id: string }> };
const NO_STORE = { headers: { "Cache-Control": "no-store" } };
async function inquiryId(context: Context) {
  const { id } = await context.params;
  if (!z.uuid().safeParse(id).success) throw new ApiError(422, "Choose a valid inquiry.");
  return id;
}

export async function PUT(request: Request, context: Context) {
  try {
    assertSameOrigin(request); const owner = requireOwner(request);
    saveReady(await inquiryId(context), await readJson(request, 1024), owner.id);
    return Response.json({ message: "Saved. Now send the message to the customer below." }, NO_STORE);
  } catch (error) { return errorResponse(error); }
}
export async function DELETE(request: Request, context: Context) {
  try {
    assertSameOrigin(request); const owner = requireOwner(request);
    clearReady(await inquiryId(context), owner.id);
    return Response.json({ message: "The day and time are removed." }, NO_STORE);
  } catch (error) { return errorResponse(error); }
}
