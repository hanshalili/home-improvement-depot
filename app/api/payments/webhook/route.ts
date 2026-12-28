import { ApiError,errorResponse } from "@/lib/server/errors";
import { processPaymentWebhook } from "@/lib/server/payments";

export const runtime="nodejs";
export async function POST(request:Request){
  try{
    const signature=request.headers.get("stripe-signature");
    if(!signature||signature.length>2048)throw new ApiError(400,"A valid payment webhook signature is required.");
    const reader=request.body?.getReader();if(!reader)throw new ApiError(400,"A webhook payload is required.");
    const chunks:Uint8Array[]=[];let size=0;
    for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>262144){await reader.cancel();throw new ApiError(413,"Webhook payload is too large.");}chunks.push(value);}
    return Response.json(await processPaymentWebhook(Buffer.concat(chunks),signature),{headers:{"Cache-Control":"no-store"}});
  }catch(error){return errorResponse(error);}
}
