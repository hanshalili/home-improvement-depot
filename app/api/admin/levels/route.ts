import { z } from "zod";
import { requireStoreOwner } from "@/lib/server/auth";
import { deleteLevel, MAX_DISCOUNT_PERCENT, saveLevel } from "@/lib/server/customers";
import { ApiError, errorResponse } from "@/lib/server/errors";
import { assertSameOrigin, readJson } from "@/lib/server/security";
import { requireAccounts } from "@/lib/server/shop";

const schema = z.object({ id: z.uuid().optional(), name: z.string().trim().min(2).max(40), percent: z.number().int().min(1).max(MAX_DISCOUNT_PERCENT) }).strict();

async function change(request: Request, apply: (body: unknown, ownerId: string) => string) {
  try {
    requireAccounts();
    assertSameOrigin(request);
    const owner = requireStoreOwner(request);
    return Response.json({ message: apply(await readJson(request, 1024), owner.id) }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) { return errorResponse(error); }
}

/** Adds a level, or changes one along with every customer on it. */
export async function PUT(request: Request) {
  return change(request, (body, ownerId) => {
    const parsed = schema.safeParse(body);
    if (!parsed.success) throw new ApiError(422, `Enter a name and a whole-number discount from 1 to ${MAX_DISCOUNT_PERCENT}.`);
    saveLevel(parsed.data, ownerId);
    return "Discount level saved.";
  });
}

export async function DELETE(request: Request) {
  return change(request, (body, ownerId) => {
    const parsed = z.object({ id: z.uuid() }).strict().safeParse(body);
    if (!parsed.success) throw new ApiError(422, "Choose a discount level.");
    deleteLevel(parsed.data.id, ownerId);
    return "Discount level removed.";
  });
}
