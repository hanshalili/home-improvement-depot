import { cookies } from "next/headers";
import { CUSTOMER_VIEW_COOKIE } from "../types";
import type { OwnerViewData } from "../types";
import { getSessionOwner, SESSION_COOKIE } from "./auth";
import type { Owner } from "./auth";
import { getVisibilityMap, readSourceCatalog } from "./catalog";
import { shopEnabled } from "./shop";

/** The signed-in person from the dashboard who is looking at a shop page, or null for every customer. For deciding what a page shows; anything that saves must still call requireOwner. */
export async function shopOwner(): Promise<Owner | null> {
  return shopEnabled() ? getSessionOwner((await cookies()).get(SESSION_COOKIE)?.value) : null;
}

/** True while a signed-in owner has chosen "See as customer". */
export async function seesAsCustomer(): Promise<boolean> {
  return (await cookies()).has(CUSTOMER_VIEW_COOKIE) && Boolean(await shopOwner());
}

/** What the edit controls on the shop need, or null for everyone who is not signed in to the dashboard. Every save checks the sign-in again. */
export async function ownerView(): Promise<OwnerViewData | null> {
  if (!await shopOwner()) return null;
  const { categories, products } = readSourceCatalog(), visibility = getVisibilityMap();
  return {
    asCustomer: await seesAsCustomer(),
    collections: categories.map(({ slug, name }) => ({ slug, name })),
    hidden: products.filter(({ id }) => visibility[id] === false).map(({ id, name }) => ({ id, name })),
  };
}
