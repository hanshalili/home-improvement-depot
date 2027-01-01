import assert from "node:assert/strict";
import { globSync, readFileSync } from "node:fs";
import { test } from "node:test";
import es from "../../lib/es";
import { MAX_ORDER_ROWS } from "../../lib/order-list";
import { MAX_CART_LINES, MAX_JOB } from "../../lib/quote";
import { TRADE_KINDS } from "../../lib/trade";
import { fileSize, MAX_FILE_BYTES, MAX_FILES } from "../../lib/uploads";

/** Every file that answers a customer's form, cart, list, photo or account. */
const ANSWERS = ["errors", "security", "shop", "inquiries", "quotes", "uploads", "trade", "customer-accounts", "password-check", "bot-check"].map((name) => `lib/server/${name}.ts`);
/** In the same files, but a customer never reads them on a page: they go to the store, to a log, or into an email, and customer emails are off. */
const NOT_ON_A_PAGE = [
  "Choose a valid inquiry page, page size, status, and search.", "Choose a valid inquiry status.", "That inquiry was not found.", "This request was already answered. Reload this page.",
  "A backend operation failed. Check server configuration and database availability.", "A customer account email could not be sent.", "Signed out.", "No notes were added.",
  "To approve it, open Customers in the dashboard and set this customer's discount.", "Questions? Reply to this email or call (760) 688-4868.",
];
const sentences = (path: string) => [...readFileSync(path, "utf8").matchAll(/"([A-Z][a-z'-]* [^"\n]*[.?])"/g)].map(([, text]) => text);

test("everything the server can answer a customer has Spanish words", () => {
  const files = [...ANSWERS, ...globSync("app/api/{account,cart,inquiries,order-list,quotes,uploads}/**/route.ts")];
  assert.ok(files.length >= 20, `${files.length} files`);
  const missing = files.flatMap((path) => sentences(path).filter((text) => !(text in es) && !NOT_ON_A_PAGE.includes(text)).map((text) => `${path}: ${text}`));
  assert.deepEqual(missing, []);
});

test("what the browser itself says about a file has Spanish words", () => {
  const missing = ["components/send-list.tsx", "lib/photo-canvas.ts"].flatMap((path) => [...readFileSync(path, "utf8").matchAll(/(?:new Error\(|: )(["'])([A-Z][^"'\n]*\.)\1/g)].map(([, , text]) => text).filter((text) => !(text in es)).map((text) => `${path}: ${text}`));
  assert.deepEqual(missing, []);
});

test("answers with a number in them have Spanish words for the number we use", () => {
  for (const text of [
    `This file is too large. The limit is ${fileSize(MAX_FILE_BYTES)}.`, `Use up to ${MAX_JOB} characters.`, `Choose up to ${MAX_CART_LINES} different products.`, `Please check up to ${MAX_ORDER_ROWS} lines at a time.`,
  ]) assert.ok(text in es, text);
  assert.ok(MAX_FILES > 0);
});

test("the kinds of trade business have Spanish words", () => {
  for (const kind of TRADE_KINDS) assert.ok(kind in es, kind);
});
