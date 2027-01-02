import { randomUUID } from "node:crypto";
import { z } from "zod";
import { dayIn } from "../i18n";
import type { Locale } from "../i18n";
import { codeKey, plainCode } from "../order-list";
import type { Stock } from "../shop";
import { readSourceCatalog } from "./catalog";
import { getDatabase, transaction } from "./db";
import { ApiError } from "./errors";
import { currentPriceListId, getPriceRows, insertPriceList, priceListCells, writePriceList } from "./price-list";

/** What the store last said about one product. `mixed` means its sizes differ. */
export interface StockLine { id: string; name: string; category: string; sizes: number; status: Stock | "unknown" | "mixed"; summary: string; wait: string; checkedAt: number | null }
export interface StockBoard { listId: string; lines: StockLine[] }
const KEY = "stock-checked:";

export const stockChecks = (): Map<string, number> => new Map((getDatabase().prepare("SELECT key,value FROM shop_settings WHERE key LIKE 'stock-checked:%'").all() as { key: string; value: string }[]).map(({ key, value }) => [key.slice(KEY.length), Number(value)]));

/** When the store last confirmed a product's stock, as customers read it. */
export function stockCheckedOn(productId: string, locale: Locale = "en"): string | null {
  const at = stockChecks().get(productId);
  return at ? dayIn(locale, at, "America/Los_Angeles") : null;
}

export function getStockBoard(): StockBoard {
  const checks = stockChecks();
  // A made-up stock status is not something the store said.
  const rows = Map.groupBy(getPriceRows().map((row) => row.sample ? { ...row, stock: null, wait: "" } : row), (row) => row.productId);
  return { listId: currentPriceListId(), lines: readSourceCatalog().products.map(({ id, name, categoryName }) => {
    const own = rows.get(id) ?? [];
    const count = (stock: Stock | null) => own.filter((row) => row.stock === stock).length;
    const kinds = new Set(own.map(({ stock, wait }) => `${stock} ${wait}`));
    const first = own[0];
    const parts = [[count("in-stock"), "in stock"], [count("order-only"), "order only"], [count("out-of-stock"), "out of stock"], [count(null), "not sure"]].filter(([amount]) => amount).map(([amount, label]) => `${amount} ${label}`);
    return { id, name, category: categoryName, sizes: own.filter(({ option }) => option).length, status: kinds.size > 1 ? "mixed" : first?.stock ?? "unknown", summary: kinds.size > 1 ? parts.join(", ") : "", wait: kinds.size > 1 ? "" : first?.wait ?? "", checkedAt: checks.get(id) ?? null };
  }) };
}

const input = z.object({
  listId: z.string().max(60),
  changes: z.array(z.object({
    id: z.string().max(180),
    /** "same" only confirms that what the shop shows is still right. */
    status: z.enum(["in stock", "order only", "out of stock", "", "same"]),
    wait: z.string().trim().max(60).default(""),
    codes: z.string().max(4000).default(""),
  }).strict()).min(1, "Nothing has changed yet.").max(300),
}).strict();

/** Saves every change together as one copy of the price list, so one step undoes them all. */
export function saveStock(body: unknown, ownerId: string, now = Date.now()): string {
  const parsed = input.safeParse(body);
  if (!parsed.success) throw new ApiError(422, `Nothing was changed. ${parsed.error.issues[0].message}`);
  const { listId, changes } = parsed.data;
  const names = new Map(readSourceCatalog().products.map(({ id, name }) => [id, name]));
  const cells = priceListCells();
  let sizes = 0;
  for (const { id, status, wait, codes } of changes) {
    const name = names.get(id);
    if (!name) throw new ApiError(404, "Nothing was changed. One of the products was not found.");
    if (status === "same") continue;
    if (status === "order only" && !wait) throw new ApiError(422, `Nothing was changed. Enter the usual wait for ${name}, such as 2 to 3 weeks.`);
    // Made-up sizes stay marked as samples.
    const own = cells.filter((row) => row.product === id && !(row.sample.toLowerCase() === "yes" && row.option));
    const asked = codes.split(/[\s,;]+/).filter(Boolean);
    const missing = asked.filter((code) => !own.some((row) => [row.code, plainCode(row.code)].some((other) => codeKey(other) === codeKey(code))));
    if (missing.length) throw new ApiError(422, `Nothing was changed. ${name} does not have ${missing.slice(0, 5).join(", ")}.`);
    for (const row of own) {
      if (asked.length && !asked.some((code) => [row.code, plainCode(row.code)].some((other) => codeKey(other) === codeKey(code)))) continue;
      // Customers never see a sample row's stock, so a real status takes its made-up price away.
      if (row.sample.toLowerCase() === "yes") Object.assign(row, { sample: "", price: "", deal: "" });
      Object.assign(row, { stock: status, wait: status === "order only" ? wait : "" });
      sizes++;
    }
    if (!own.length) throw new ApiError(422, `Nothing was changed. ${name} is not in the price list yet.`);
  }
  const csv = writePriceList(cells), changed = csv !== writePriceList(priceListCells());
  transaction((db) => {
    if (currentPriceListId() !== listId) throw new ApiError(409, "The price list changed after you opened it. Reload this page and try again.");
    const subject = changes.length === 1 ? names.get(changes[0].id)! : `${changes.length} products`;
    if (changed) insertPriceList(db, csv, ownerId, `Stock updated for ${subject}`);
    const check = db.prepare("INSERT INTO shop_settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value");
    // A few sizes say nothing about the others, so the day only changes when the whole product was checked.
    for (const { id, codes } of changes) if (!codes) check.run(`${KEY}${id}`, String(now));
    db.prepare("INSERT INTO audit_events(id,owner_id,action,entity_id,details,created_at) VALUES(?,?,?,?,?,?)").run(randomUUID(), ownerId, "stock.checked", changes[0].id, JSON.stringify({ products: changes.map(({ id }) => id) }), now);
  });
  return changed ? `Stock is saved for ${changes.length} ${changes.length === 1 ? "product" : "products"}${sizes > changes.length ? ` (${sizes} sizes)` : ""}. The shop now shows it.` : `Marked as checked today: ${changes.length} ${changes.length === 1 ? "product" : "products"}.`;
}
