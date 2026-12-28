import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { filterProducts, readBrowseState, summarize, writeBrowseState } from "../../lib/browse";
import type { Catalog } from "../../lib/types";

const catalog = JSON.parse(readFileSync("data/catalog.json", "utf8")) as Catalog;
const products = summarize(catalog.products);
const state = (query: string, category = "") => readBrowseState(new URLSearchParams(query), category);

test("search matches every word in any order", () => {
  const names = filterProducts(products, state("q=shaker+white")).map((product) => product.name);
  assert.ok(names.includes("White Shaker"));
  assert.ok(names.includes("Slim Shaker White"));
  assert.ok(!names.includes("Black Shaker"));
});

test("every cabinet has a color and model-code collections have none", () => {
  for (const product of products) assert.equal(Boolean(product.color), product.category === "cabinets", product.name);
  const gray = filterProducts(products, state("category=cabinets&color=Gray")).map((product) => product.name);
  assert.deepEqual(gray.sort(), ["Dark Gray Shaker", "Gray Shaker", "Light Gray Shaker", "Sky Gray Shaker", "Smokey Grey"]);
});

test("addresses round-trip, including all collections on a collection page", () => {
  for (const query of ["", "q=oak&sort=name-desc&pages=3", "category=all", "category=flooring&style=Shaker"]) {
    assert.equal(writeBrowseState(state(query, "cabinets"), "cabinets"), query);
  }
});

test("unusual address values fall back safely", () => {
  const parsed = state("sort=toString&pages=-4");
  assert.equal(parsed.sort, "featured");
  assert.equal(parsed.pages, 1);
  assert.equal(state("pages=1e9").pages, 100);
});

test("sorting keeps the original list untouched", () => {
  const before = products.map((product) => product.id);
  const sorted = filterProducts(products, state("sort=name-asc")).map((product) => product.name);
  assert.deepEqual(sorted, [...sorted].sort((left, right) => left.localeCompare(right, "en-US", { numeric: true })));
  assert.deepEqual(products.map((product) => product.id), before);
});
