import { z } from "zod";
import { requireOwner } from "@/lib/server/auth";
import { readSourceCatalog } from "@/lib/server/catalog";
import { transaction } from "@/lib/server/db";
import { ApiError, errorResponse } from "@/lib/server/errors";
import { MAX_PRICE_LIST_BYTES } from "@/lib/server/price-list";
import { getEditableProduct, removeProduct, saveProduct, setPublished } from "@/lib/server/products";
import { assertSameOrigin, readJson } from "@/lib/server/security";
import { requireShop } from "@/lib/server/shop";

type Context = {params:Promise<{id:string}>};
const PRIVATE = {headers:{"Cache-Control":"no-store"}};

export async function GET(request: Request, context: Context) {
  try {
    requireShop(); requireOwner(request);
    return Response.json({product:getEditableProduct((await context.params).id)},PRIVATE);
  } catch (error) { return errorResponse(error); }
}

export async function PUT(request: Request, context: Context) {
  try {
    requireShop(); assertSameOrigin(request); const owner = requireOwner(request);
    const product = saveProduct((await context.params).id,await readJson(request,MAX_PRICE_LIST_BYTES),owner.id);
    return Response.json({message:`${product.name} is saved. ${product.published ? "The shop now shows it." : "Customers cannot see it."}`,product},PRIVATE);
  } catch (error) { return errorResponse(error); }
}

export async function PATCH(request: Request, context: Context) {
  try {
    assertSameOrigin(request); const owner = requireOwner(request);
    const parsed = z.object({published:z.boolean()}).strict().safeParse(await readJson(request,1024));
    if (!parsed.success) throw new ApiError(422,"Choose a valid product visibility.");
    const {id} = await context.params;
    if (!readSourceCatalog().products.some((product) => product.id === id)) throw new ApiError(404,"That product was not found.");
    transaction((db) => setPublished(db,id,parsed.data.published,owner.id));
    return Response.json({message:"Product visibility updated.",published:parsed.data.published},PRIVATE);
  } catch (error) { return errorResponse(error); }
}

/** Removes a product the store added. Products that came with the website can only be hidden. */
export async function DELETE(request: Request, context: Context) {
  try {
    requireShop(); assertSameOrigin(request); const owner = requireOwner(request);
    const name = removeProduct((await context.params).id,owner.id);
    return Response.json({message:`${name} is removed from the shop.`},PRIVATE);
  } catch (error) { return errorResponse(error); }
}
