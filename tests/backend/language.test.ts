import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import es from "../../lib/es";
import { describe, translate, translator } from "../../lib/i18n";
import { availability, unpricedNote } from "../../lib/quote";
import { promiseText } from "../../lib/store-settings";

const names = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((match) => match[1]).sort().join(",");
function sources(folder: string): string[] {
  return readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    const path = join(folder, entry.name);
    if (entry.isDirectory()) return entry.name === "admin" || entry.name === "api" ? [] : sources(path);
    return /\.tsx?$/.test(entry.name) && path !== join("lib", "es.ts") ? [path] : [];
  });
}

test("a sentence without a translation stays in English, and values are filled in either language", () => {
  assert.equal(translate("es", "A sentence nobody translated"), "A sentence nobody translated");
  assert.equal(translate("en", "Add to cart"), "Add to cart");
  assert.equal(translate("es", "Add to cart"), "Agregar al carrito");
  assert.equal(translate("en", "Showing {shown} of {total}", { shown: 4, total: 9 }), "Showing 4 of 9");
  assert.equal(translate("es", "Showing {shown} of {total}", { shown: 4, total: 9 }), "Mostrando 4 de 9");
});

test("every Spanish sentence keeps the same blanks as its English one", () => {
  for (const [english, spanish] of Object.entries(es)) {
    assert.equal(names(spanish), names(english), english);
    assert.ok(spanish.trim(), english);
  }
});

test("every sentence the customer pages ask for has a Spanish version", () => {
  const missing = new Set<string>();
  for (const path of ["app", "components", "lib"].flatMap(sources)) {
    for (const match of readFileSync(path, "utf8").matchAll(/(?<![\w.])t\('((?:[^'\\]|\\.)*)'/g)) {
      const english = match[1].replace(/\\'/g, "'");
      if (!(english in es)) missing.add(`${path}: ${english}`);
    }
  }
  assert.deepEqual([...missing], []);
});

test("stock, prices to come and the store's promises read in Spanish", () => {
  const t = translator("es");
  assert.equal(availability({ stock: "in-stock", wait: "" }, t), "En existencia");
  assert.equal(availability({ stock: null, wait: "" }, t), "Pregunte por disponibilidad");
  assert.equal(availability({ stock: "order-only", wait: "2 to 3 weeks" }, t), "Sobre pedido, normalmente 2 to 3 weeks");
  assert.equal(availability({ stock: "order-only", wait: "2 to 3 weeks" }), "Order only, usually 2 to 3 weeks");
  assert.equal(unpricedNote(2, t), "2 productos aún no tienen precio. Los incluiremos en su cotización.");
  assert.equal(unpricedNote(1), "1 product has no price yet. We will include it in your quote.");
  assert.equal(promiseText({ quoteDays: 1, holdDays: 30 }, t), "Le enviamos su cotización en 1 día hábil. Sus precios se mantienen por 30 días.");
  assert.equal(promiseText({ quoteDays: 0, holdDays: 1 }, t), "Los precios de una cotización se mantienen por 1 día.");
  assert.equal(promiseText({ quoteDays: 2, holdDays: 30 }), "We send your quote within 2 business days. The prices in it are held for 30 days.");
});

test("every product description and collection has a Spanish version that keeps its codes", () => {
  const t = translator("es");
  const { categories, products } = JSON.parse(readFileSync("data/catalog.json", "utf8")) as { categories: { name: string; description: string }[]; products: { slug: string; description: string; specifications: { label: string }[] }[] };
  for (const { name, description } of categories) { assert.notEqual(t(name), "", name); assert.notEqual(t(description), description, name); }
  for (const { slug, description, specifications } of products) {
    const spanish = describe(t, description);
    assert.notEqual(spanish, description, slug);
    for (const code of description.match(/\b[A-Z]+\d+\b/g) ?? []) assert.ok(spanish.includes(code), `${slug} ${code}`);
    for (const { label } of specifications) if (label !== "Source listing") assert.ok(label in es, label);
  }
  assert.equal(describe(translator("en"), products[0].description), products[0].description);
});
