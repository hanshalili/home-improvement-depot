import { z } from "zod";
import { requireOwner } from "@/lib/server/auth";
import { ApiError, errorResponse } from "@/lib/server/errors";
import { compareProductSheet, MAX_SHEET_BYTES, productSheet, saveProductSheet, undoProductSheet } from "@/lib/server/products";
import { assertSameOrigin, readJson } from "@/lib/server/security";
import { requireShop } from "@/lib/server/shop";

const NO_STORE = { headers: { "Cache-Control": "no-store" } };
async function readUpload(request: Request): Promise<string> {
  const parsed = z.object({ csv: z.string().min(1) }).strict().safeParse(await readJson(request, MAX_SHEET_BYTES + 1024));
  if (!parsed.success) throw new ApiError(422, "Choose a product list saved as a CSV file.");
  return parsed.data.csv;
}

export async function GET(request: Request) {
  try {
    requireShop(); requireOwner(request);
    // The first character tells Excel to read accents correctly.
    return new Response(`\uFEFF${productSheet()}`, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": 'attachment; filename="products.csv"', "Cache-Control": "private, no-store" } });
  } catch (error) { return errorResponse(error); }
}

/** Says what a spreadsheet would change, without changing anything. */
export async function POST(request: Request) {
  try {
    requireShop(); assertSameOrigin(request); requireOwner(request);
    return Response.json({ changes: compareProductSheet(await readUpload(request)) }, NO_STORE);
  } catch (error) { return errorResponse(error); }
}

export async function PUT(request: Request) {
  try {
    requireShop(); assertSameOrigin(request); const owner = requireOwner(request);
    const { added, changed } = saveProductSheet(await readUpload(request), owner.id);
    return Response.json({ message: `Saved: ${added} added and ${changed} changed. The shop now shows them.` }, NO_STORE);
  } catch (error) { return errorResponse(error); }
}

/** Undoes the last upload. */
export async function DELETE(request: Request) {
  try {
    requireShop(); assertSameOrigin(request); const owner = requireOwner(request);
    undoProductSheet(owner.id);
    return Response.json({ message: "The last upload is undone. Products are as they were before it." }, NO_STORE);
  } catch (error) { return errorResponse(error); }
}
