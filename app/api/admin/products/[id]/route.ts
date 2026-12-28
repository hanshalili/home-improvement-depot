import { randomUUID } from "node:crypto";
import { z } from "zod";
import { requireOwner } from "@/lib/server/auth";
import { readSourceCatalog } from "@/lib/server/catalog";
import { transaction } from "@/lib/server/db";
import { ApiError, errorResponse } from "@/lib/server/errors";
import { assertSameOrigin, readJson } from "@/lib/server/security";

export async function PATCH(request: Request, context: {params:Promise<{id:string}>}) {
  try {
    assertSameOrigin(request); const owner = requireOwner(request);
    const parsed = z.object({published:z.boolean()}).strict().safeParse(await readJson(request,1024));
    if (!parsed.success) throw new ApiError(422,"Choose a valid product visibility.");
    const {id} = await context.params;
    if (!readSourceCatalog().products.some((product) => product.id === id)) throw new ApiError(404,"That product was not found.");
    transaction((db) => {
      const now=Date.now();
      db.prepare("INSERT INTO product_visibility(product_id,published,updated_at) VALUES(?,?,?) ON CONFLICT(product_id) DO UPDATE SET published=excluded.published,updated_at=excluded.updated_at").run(id,parsed.data.published?1:0,now);
      db.prepare("INSERT INTO audit_events(id,owner_id,action,entity_id,details,created_at) VALUES(?,?,?,?,?,?)").run(randomUUID(),owner.id,"product.visibility",id,JSON.stringify(parsed.data),now);
    });
    return Response.json({message:"Product visibility updated.",published:parsed.data.published},{headers:{"Cache-Control":"no-store"}});
  } catch (error) { return errorResponse(error); }
}
