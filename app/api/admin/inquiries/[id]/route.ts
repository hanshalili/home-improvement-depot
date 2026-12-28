import { z } from "zod";
import { requireOwner } from "@/lib/server/auth";
import { getInquiry, inquiryStatuses, updateInquiryStatus } from "@/lib/server/inquiries";
import { ApiError, errorResponse } from "@/lib/server/errors";
import { assertSameOrigin, readJson } from "@/lib/server/security";

export async function GET(request: Request, context: {params:Promise<{id:string}>}) {
  try {
    requireOwner(request);
    const id = (await context.params).id;
    if (!z.uuid().safeParse(id).success) throw new ApiError(422,"Choose a valid inquiry.");
    const inquiry = getInquiry(id);
    if (!inquiry) throw new ApiError(404,"That inquiry was not found.");
    return Response.json({inquiry},{headers:{"Cache-Control":"private, no-store"}});
  } catch (error) { return errorResponse(error); }
}

export async function PATCH(request: Request, context: {params:Promise<{id:string}>}) {
  try {
    assertSameOrigin(request); const owner = requireOwner(request);
    const parsed = z.object({status:z.enum(inquiryStatuses)}).strict().safeParse(await readJson(request,1024));
    if (!parsed.success) throw new ApiError(422,"Choose a valid inquiry status.");
    updateInquiryStatus((await context.params).id,parsed.data.status,owner.id);
    return Response.json({message:"Inquiry updated."},{headers:{"Cache-Control":"no-store"}});
  } catch (error) { return errorResponse(error); }
}
