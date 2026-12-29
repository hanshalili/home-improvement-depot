import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { findProducts, toSearchItem } from "../../lib/search";
import type { Catalog } from "../../lib/types";

const items = (JSON.parse(readFileSync("data/catalog.json", "utf8")) as Catalog).products.map(toSearchItem);
const count = (query: string) => findProducts(items, query).length;

test("everyday words find products that are named by model number", () => {
  assert.equal(count("sink"), 31);
  assert.equal(count("Sinks"), 31);
  assert.equal(count("shower"), 3);
  assert.equal(count("faucet"), 26);
  assert.equal(count("handles"), 18);
  assert.equal(count("floor"), 16);
  assert.ok(findProducts(items, "black faucet").every(({ note }) => note.startsWith("Black")));
  assert.equal(count("grey cabinet"), count("gray cabinets"));
  assert.equal(findProducts(items, "sm502")[0].name, "F-SM502-16G");
});

test("small typing mistakes and extra words still find something", () => {
  assert.equal(count("cabnets"), count("cabinets"));
  assert.equal(count("fuacet"), count("faucet"));
  assert.equal(count("bathroom sink"), 31);
  for (const query of ["cabinets", "gray cabinets"]) assert.ok(findProducts(items, query).slice(0, 5).every(({ note }) => note === "Cabinets"), query);
  assert.equal(findProducts(items, "white shaker")[0].name, "White Shaker");
  for (const nothing of ["", "   ", "zzzz", "\\"]) assert.equal(count(nothing), 0, nothing);
});
