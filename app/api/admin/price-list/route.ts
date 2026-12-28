import { z } from "zod";
import { requireOwner } from "@/lib/server/auth";
import { ApiError, errorResponse } from "@/lib/server/errors";
import { currentPriceListCsv, MAX_PRICE_LIST_BYTES, savePriceList } from "@/lib/server/price-list";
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

export async function PUT(request: Request) {
  try {
    requireShop();
    assertSameOrigin(request);
    const owner = requireOwner(request);
    const parsed = z.object({ csv: z.string().min(1) }).strict().safeParse(await readJson(request, MAX_PRICE_LIST_BYTES));
    if (!parsed.success) throw new ApiError(422, "Choose a price list saved as a CSV file.");
    const summary = savePriceList(parsed.data.csv, owner.id);
    return Response.json({ message: `Price list saved with ${summary.rows} products. The shop now uses it.` }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) { return errorResponse(error); }
}
