import "server-only";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { CUSTOMER_COOKIE, getSessionCustomer } from "./customers";
import { getShopItems, shopEnabled } from "./shop";

export async function currentCustomer() {
  return getSessionCustomer((await cookies()).get(CUSTOMER_COOKIE)?.value);
}

/** Every shop page starts here: it hides the page when the shop is off and prices it for this visitor. */
export async function openShop() {
  if (!shopEnabled()) notFound();
  const customer = await currentCustomer();
  return { customer, items: getShopItems(customer?.discountPercent) };
}
