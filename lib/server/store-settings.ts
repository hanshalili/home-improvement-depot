import { randomUUID } from "node:crypto";
import { z } from "zod";
import { textNumber } from "../ready";
import { LINK_SITES, MAX_HOLD_DAYS, MAX_QUOTE_DAYS, NO_SETTINGS } from "../store-settings";
import type { StoreSettings } from "../store-settings";
import { getDatabase, transaction } from "./db";
import { ApiError } from "./errors";

const wholeDays = (max: number) => z.number().int().min(1).max(max, `Use ${max} days or fewer.`).nullable();
const mobile = z.string().trim().max(40).nullable().default(null).transform((value, context) => {
  if (!value) return null;
  const number = textNumber(value);
  if (!number) context.addIssue({ code: "custom", message: "Enter the full mobile number with its area code." });
  return number;
});
const words = (most: number, name: string) => z.string().max(most, `Use ${most} characters or fewer for ${name}.`).nullable().default(null).transform((value) => value?.replace(/\r/g, "").trim() || null);
/** Only a secure address on the named service is accepted. */
const link = (field: keyof typeof LINK_SITES) => z.string().trim().max(300).nullable().default(null).transform((value, context) => {
  if (!value) return null;
  const { name, hosts } = LINK_SITES[field];
  let url: URL | null = null;
  try { url = new URL(/^https?:\/\//i.test(value) ? value : `https://${value}`); } catch { url = null; }
  const host = url?.hostname.toLowerCase().replace(/^www\./, "") ?? "";
  if (!url || url.username || url.password || url.port || !hosts.some((allowed) => host === allowed || host.endsWith(`.${allowed}`))) { context.addIssue({ code: "custom", message: `Paste the ${name} link, such as https://${hosts[0]}/…` }); return null; }
  url.protocol = "https:";
  return url.toString();
});
const input = z.object({
  quoteDays: wholeDays(MAX_QUOTE_DAYS), holdDays: wholeDays(MAX_HOLD_DAYS), textNumber: mobile,
  hours: words(400, "the hours"), delivery: words(1500, "delivery"), returns: words(1500, "returns"),
  reviewUrl: link("reviewUrl"), instagramUrl: link("instagramUrl"), facebookUrl: link("facebookUrl"), yelpUrl: link("yelpUrl"),
  flooringUnit: words(20, "the unit"), countertopUnit: words(20, "the unit"),
}).strict();

export function getStoreSettings(): StoreSettings {
  const row = getDatabase().prepare("SELECT value FROM shop_settings WHERE key='store'").get() as { value: string } | undefined;
  if (!row) return NO_SETTINGS;
  // An older or newer release may have saved other fields.
  const saved = JSON.parse(row.value) as Partial<StoreSettings>;
  return Object.fromEntries(Object.keys(NO_SETTINGS).map((key) => [key, saved[key as keyof StoreSettings] ?? NO_SETTINGS[key as keyof StoreSettings]])) as unknown as StoreSettings;
}

export function saveStoreSettings(body: unknown, ownerId: string): void {
  const parsed = input.safeParse(body);
  if (!parsed.success) throw new ApiError(422, `Nothing was changed. ${parsed.error.issues[0].message}`);
  transaction((db) => {
    db.prepare("INSERT INTO shop_settings(key,value) VALUES('store',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").run(JSON.stringify(parsed.data));
    db.prepare("INSERT INTO audit_events(id,owner_id,action,entity_id,details,created_at) VALUES(?,?,?,?,?,?)").run(randomUUID(), ownerId, "store.settings", "store", JSON.stringify(parsed.data), Date.now());
  });
}
