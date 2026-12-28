import { z } from "zod";
import { ApiError,errorResponse } from "@/lib/server/errors";
import { createQuoteCheckout } from "@/lib/server/payments";
import { assertSameOrigin,consumeRateLimit,networkBucket,readJson,requestBucket } from "@/lib/server/security";

export const runtime="nodejs";
export async function POST(request:Request){
  try{
    assertSameOrigin(request);
    consumeRateLimit(requestBucket(request,"payment-checkout"),12,15*60000);
    const network=networkBucket(request,"payment-checkout");if(network)consumeRateLimit(network,120,15*60000);
    const body=z.object({token:z.string().regex(/^[A-Za-z0-9_-]{43}$/)}).strict().safeParse(await readJson(request,512));
    if(!body.success)throw new ApiError(422,"Use the payment link supplied by the showroom. Customer-submitted amounts are not accepted.");
    return Response.json(await createQuoteCheckout(body.data.token),{headers:{"Cache-Control":"private, no-store"}});
  }catch(error){return errorResponse(error);}
}
