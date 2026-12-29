import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { findProducts, markTyped, suggest, toSearchIndex } from "../../lib/search";
import type { Catalog } from "../../lib/types";

const index = toSearchIndex((JSON.parse(readFileSync("data/catalog.json", "utf8")) as Catalog).products);
const { items } = index;
const count = (query: string) => findProducts(items, query).length;

test("everyday words find products that are named by model number", () => {
  assert.equal(count("sink"), 31);
  assert.equal(count("Sinks"), 31);
  assert.equal(count("shower"), 3);
  assert.equal(count("faucet"), 23);
  assert.equal(count("handles"), 18);
  assert.equal(count("floor"), 16);
  assert.ok(findProducts(items, "black faucet").every(({ note }) => note.startsWith("Black")));
  assert.equal(count("grey cabinet"), count("gray cabinets"));
  assert.equal(findProducts(items, "sm502")[0].model, "F-SM502-16G");
  assert.equal(findProducts(items, "sm502")[0].name, 'Stainless steel sink, 32-1/4" wide');
});

test("small typing mistakes and extra words still find something", () => {
  assert.equal(count("cabnets"), count("cabinets"));
  assert.equal(count("fuacet"), count("faucet"));
  assert.equal(count("snik"), count("sink"));
  assert.equal(count("wite cabnets"), count("white cabinets"));
  assert.equal(count("bathroom sink"), 31);
  for (const query of ["cabinets", "gray cabinets"]) assert.ok(findProducts(items, query).slice(0, 5).every(({ note }) => note === "Cabinets"), query);
  assert.equal(findProducts(items, "white shaker")[0].name, "White Shaker");
  for (const nothing of ["", "   ", "zzzz", "\\"]) assert.equal(count(nothing), 0, nothing);
});

test("every suggestion leads only to the products it names", () => {
  for (const { labels } of index.terms) for (const label of labels) {
    const found = findProducts(items, label);
    assert.ok(found.length, label);
    assert.equal(new Set(found.map(({ kind }) => kind)).size, 1, label);
  }
  assert.equal(count("cabinets in white"), 4);
  assert.equal(count("black cabinets"), 2);
  assert.equal(count("cabinet handles"), 18);
});

test("suggestions finish what was typed, and the added part is marked", () => {
  const labels = (query: string) => suggest(index, query, 10).map(({ label }) => label);
  assert.ok(labels("cabin").every((label) => label.startsWith("cabinet") || label.endsWith("cabinets")), labels("cabin").join());
  assert.deepEqual(labels("cabin").slice(0, 2), ["cabinets", "cabinet handles"]);
  assert.ok(labels("white").includes("white cabinets"));
  assert.ok(labels("sm502").includes('Stainless steel sink, 32-1/4" wide F-SM502-16G'));
  assert.ok(labels("cabnets").length > 0);
  assert.deepEqual(suggest(index, "  ", 10), []);
  assert.deepEqual(markTyped("cabinet handles", "cabin").map(({ text, added }) => added ? `[${text}]` : text).join(""), "cabin[et][ ][handles]");
});
