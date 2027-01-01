import { z } from "zod";
import { requireOwner } from "@/lib/server/auth";
import { ApiError, errorResponse } from "@/lib/server/errors";
import { createQuotePayment, getQuotePayment } from "@/lib/server/quote-payment";
import { assertSameOrigin, consumeRateLimit, readJson } from "@/lib/server/security";

type Context = { params: Promise<{ id: string }> };
const NO_STORE = { headers: { "Cache-Control": "private, no-store" } };
async function inquiryId(context: Context) {
  const { id } = await context.params;
  if (!z.uuid().safeParse(id).success) throw new ApiError(422, "Choose a valid inquiry.");
  return id;
}

export async function GET(request: Request, context: Context) {
  try { requireOwner(request); return Response.json(await getQuotePayment(await inquiryId(context)), NO_STORE); }
  catch (error) { return errorResponse(error); }
}
export async function POST(request: Request, context: Context) {
  try {
    assertSameOrigin(request); const owner = requireOwner(request);
    consumeRateLimit(`shopify-link:${owner.id}`, 30, 15 * 60_000);
    const id = await inquiryId(context);
    await createQuotePayment(id, await readJson(request, 32_768), owner.id);
    return Response.json(await getQuotePayment(id), { status: 201, ...NO_STORE });
  } catch (error) { return errorResponse(error); }
}
