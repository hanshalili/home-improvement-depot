import { z } from "zod";
import { requireOwner } from "@/lib/server/auth";
import { ApiError,errorResponse } from "@/lib/server/errors";
import { createPaymentQuote,listPaymentQuotes,paymentsConfiguration,revokePaymentQuote } from "@/lib/server/payments";
import { assertSameOrigin,consumeRateLimit,readJson } from "@/lib/server/security";

export const runtime="nodejs";
type Context={params:Promise<{id:string}>};
async function inquiryId(context:Context){const {id}=await context.params;if(!z.uuid().safeParse(id).success)throw new ApiError(422,"Choose a valid inquiry.");return id;}
export async function GET(request:Request,context:Context){
  try{requireOwner(request);const id=await inquiryId(context);return Response.json({quotes:listPaymentQuotes(id),configuration:paymentsConfiguration()},{headers:{"Cache-Control":"private, no-store"}});}
  catch(error){return errorResponse(error);}
}
export async function POST(request:Request,context:Context){
  try{const owner=requireOwner(request);assertSameOrigin(request);consumeRateLimit(`payment-quote:${owner.id}`,20,15*60000);const id=await inquiryId(context);const result=createPaymentQuote(id,owner.id,await readJson(request,2048),request.headers.get("idempotency-key")||"");return Response.json(result,{status:result.replayed?200:201,headers:{"Cache-Control":"private, no-store"}});}
  catch(error){return errorResponse(error);}
}
export async function DELETE(request:Request,context:Context){
  try{const owner=requireOwner(request);assertSameOrigin(request);consumeRateLimit(`payment-quote-revoke:${owner.id}`,20,15*60000);const id=await inquiryId(context);const body=z.object({quoteId:z.uuid()}).strict().safeParse(await readJson(request,512));if(!body.success)throw new ApiError(422,"Choose a valid payment quote.");return Response.json(revokePaymentQuote(id,body.data.quoteId,owner.id),{headers:{"Cache-Control":"private, no-store"}});}
  catch(error){return errorResponse(error);}
}
