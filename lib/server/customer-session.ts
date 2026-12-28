import "server-only";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { cache } from "react";
import { CUSTOMER_COOKIE, getSessionCustomer } from "./customers";
import { accountsEnabled, getShopItems, shopEnabled } from "./shop";

/** Read once per page, however many parts of the page ask. */
export const currentCustomer = cache(async () => accountsEnabled() ? getSessionCustomer((await cookies()).get(CUSTOMER_COOKIE)?.value) : null);

/** Everything the shop sells at this visitor's prices, or null while the shop is off. */
export async function visitorItems() {
  return shopEnabled() ? getShopItems((await currentCustomer())?.discountPercent) : null;
}

/** Every shop page starts here: it hides the page when the shop is off and prices it for this visitor. */
export async function openShop() {
  const items = await visitorItems();
  if (!items) notFound();
  return { customer: await currentCustomer(), items };
}
