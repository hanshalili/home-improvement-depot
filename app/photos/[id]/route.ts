import { errorResponse } from "@/lib/server/errors";
import { readPhoto } from "@/lib/server/products";

/** Photos the store added in its dashboard. An address never gets a different photo, so browsers may keep it. */
export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const photo = readPhoto((await context.params).id);
    if (!photo) return new Response("Not found", { status: 404 });
    return new Response(photo.bytes, { headers: { "Content-Type": photo.type, "Cache-Control": "public, max-age=31536000, immutable", "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "default-src 'none'" } });
  } catch (error) { return errorResponse(error); }
}
