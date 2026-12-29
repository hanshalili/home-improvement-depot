import { requireOwner } from "@/lib/server/auth";
import { ApiError, errorResponse } from "@/lib/server/errors";
import { readUpload } from "@/lib/server/uploads";

/** A file a customer sent. Photos open in the browser; a PDF is always downloaded, because it can hold more than a picture. */
export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    requireOwner(request);
    const file = readUpload((await context.params).id);
    if (!file) throw new ApiError(404, "That file was not found.");
    return new Response(file.bytes, { headers: {
      "Content-Type": file.type,
      "Content-Disposition": `${file.type.startsWith("image/") ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(file.name).replace(/['()]/g, escape)}`,
      "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "default-src 'none'; sandbox",
    } });
  } catch (error) { return errorResponse(error); }
}
