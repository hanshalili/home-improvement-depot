import { z } from "zod";
import { requireOwner } from "@/lib/server/auth";
import { ApiError, errorResponse } from "@/lib/server/errors";
import { comparePriceList, currentPriceListCsv, MAX_PRICE_LIST_BYTES, restorePriceList, savePriceList, setShowsHiddenSizes } from "@/lib/server/price-list";
import { assertSameOrigin, readJson } from "@/lib/server/security";
import { requireShop } from "@/lib/server/shop";

export async function GET(request: Request) {
  try {
    requireShop();
    requireOwner(request);
    // The first character tells Excel to read inch marks and accents correctly.
    return new Response(`\uFEFF${currentPriceListCsv().replace(/^\uFEFF/, "")}`, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": 'attachment; filename="price-list.csv"', "Cache-Control": "private, no-store" } });
  } catch (error) { return errorResponse(error); }
}

const upload = z.object({ csv: z.string().min(1), listId: z.string().max(60).optional() }).strict();
async function readUpload(request: Request) {
  const parsed = upload.safeParse(await readJson(request, MAX_PRICE_LIST_BYTES + 1024));
  if (!parsed.success) throw new ApiError(422, "Choose a price list saved as a CSV file.");
  return parsed.data;
}
const NO_STORE = { headers: { "Cache-Control": "no-store" } };

/** Says what a spreadsheet would change, without changing anything. */
export async function POST(request: Request) {
  try {
    requireShop();
    assertSameOrigin(request);
    requireOwner(request);
    const { csv, listId } = await readUpload(request);
    return Response.json({ changes: comparePriceList(csv, listId) }, NO_STORE);
  } catch (error) { return errorResponse(error); }
}

export async function PUT(request: Request) {
  try {
    requireShop();
    assertSameOrigin(request);
    const owner = requireOwner(request);
    const { csv, listId } = await readUpload(request);
    const summary = savePriceList(csv, owner.id, { listId });
    return Response.json({ message: `Price list saved with ${summary.rows} products and sizes. The shop now uses it.` }, NO_STORE);
  } catch (error) { return errorResponse(error); }
}

/** Goes back to a saved copy, or lets the store preview sizes that are still hidden from customers. */
export async function PATCH(request: Request) {
  try {
    requireShop();
    assertSameOrigin(request);
    const owner = requireOwner(request);
    const parsed = z.union([z.object({ restore: z.string().max(60), listId: z.string().max(60) }).strict(), z.object({ showHidden: z.boolean() }).strict()]).safeParse(await readJson(request));
    if (!parsed.success) throw new ApiError(422, "Choose a saved copy.");
    if ("showHidden" in parsed.data) {
      setShowsHiddenSizes(parsed.data.showHidden);
      return Response.json({ message: parsed.data.showHidden ? "This preview now shows hidden sizes too." : "This preview now shows only what customers will see." }, NO_STORE);
    }
    restorePriceList(parsed.data.restore, owner.id, parsed.data.listId);
    return Response.json({ message: "The saved copy is back in use. The list you had is saved too." }, NO_STORE);
  } catch (error) { return errorResponse(error); }
}
