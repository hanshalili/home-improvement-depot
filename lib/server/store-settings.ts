import { randomUUID } from "node:crypto";
import { z } from "zod";
import { textNumber } from "../ready";
import { MAX_HOLD_DAYS, MAX_QUOTE_DAYS, NO_SETTINGS } from "../store-settings";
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
const input = z.object({ quoteDays: wholeDays(MAX_QUOTE_DAYS), holdDays: wholeDays(MAX_HOLD_DAYS), textNumber: mobile }).strict();

export function getStoreSettings(): StoreSettings {
  const row = getDatabase().prepare("SELECT value FROM shop_settings WHERE key='store'").get() as { value: string } | undefined;
  if (!row) return NO_SETTINGS;
  // An older or newer release may have saved other fields.
  const saved = JSON.parse(row.value) as Partial<StoreSettings>;
  return { quoteDays: saved.quoteDays ?? null, holdDays: saved.holdDays ?? null, textNumber: saved.textNumber ?? null };
}

export function saveStoreSettings(body: unknown, ownerId: string): void {
  const parsed = input.safeParse(body);
  if (!parsed.success) throw new ApiError(422, `Nothing was changed. ${parsed.error.issues[0].message}`);
  transaction((db) => {
    db.prepare("INSERT INTO shop_settings(key,value) VALUES('store',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").run(JSON.stringify(parsed.data));
    db.prepare("INSERT INTO audit_events(id,owner_id,action,entity_id,details,created_at) VALUES(?,?,?,?,?,?)").run(randomUUID(), ownerId, "store.settings", "store", JSON.stringify(parsed.data), Date.now());
  });
}
