import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { findRows, readBrowseState, readFacets, sortRows, summarize, toggleFilter, writeBrowseState } from "../../lib/browse";
import { priceFor } from "../../lib/shop";
import type { ShopItem } from "../../lib/shop";
import type { Catalog } from "../../lib/types";

const catalog = JSON.parse(readFileSync("data/catalog.json", "utf8")) as Catalog;
const products = summarize(catalog.products);
const state = (query: string) => readBrowseState(new URLSearchParams(query), "list");
const find = (query: string, from = products) => sortRows(findRows(from, state(query)), state(query).sort);
const namesOf = (query: string) => find(query).map(({ product }) => product.name);

test("search matches every word in any order", () => {
  const names = namesOf("q=shaker+white");
  assert.ok(names.includes("White Shaker"));
  assert.ok(names.includes("Slim Shaker White"));
  assert.ok(!names.includes("Black Shaker"));
});

test("every cabinet has a color and model-code collections have none", () => {
  for (const product of products) assert.equal(Boolean(product.color), product.category === "cabinets", product.name);
  const gray = namesOf("color=Gray");
  assert.deepEqual(gray.sort(), ["Dark Gray Shaker", "Gray Shaker", "Light Gray Shaker", "Sky Gray Shaker", "Smokey Grey"]);
});

test("addresses round-trip, with several values for one filter", () => {
  for (const query of ["", "q=oak&sort=name-desc&pages=3", "color=Gray&color=Blue&width=34.5&view=grid"]) assert.equal(writeBrowseState(state(query), "list"), query);
});

const size = (id: string, width: number, height: number, listCents: number | null, stock: ShopItem["stock"]): ShopItem => ({
  id, code: id.toUpperCase(), name: id, option: `Base ${width}`, productId: "a", productName: "", category: "", categoryName: "", href: "", image: "", details: ["1 door"],
  size: { width, length: null, height, depth: 24, cabinet: { group: "Base", front: [] } }, stock, wait: "", sample: false, hidden: false, price: listCents ? priceFor(listCents, 0) : null,
});
const [first, second] = catalog.products;
const sized = summarize([first, second], new Map([
  [first.id, [size("s12", 12, 34.5, 20000, "in-stock"), size("s30", 30, 34.5, 10000, "order-only"), size("s30t", 30, 84, null, null)]],
  [second.id, [{ ...size("plain", 1, 1, 15000, "in-stock"), option: "", size: null }]],
]));
const keys = (query: string) => find(query, sized).map(({ key }) => key);

test("size filters show the matching sizes, and only those", () => {
  assert.deepEqual(keys(""), [first.id, second.id]);
  assert.deepEqual(keys("width=30"), ["s30", "s30t"]);
  assert.deepEqual(keys("width=30&height=34.5"), ["s30"]);
  assert.deepEqual(keys("width=12&stock=order-only"), []);
  assert.deepEqual(keys("stock=order-only"), [first.id]);
  assert.deepEqual(keys("q=s30t"), ["s30t"]);
  // A product sold in one size, such as a sink, is found by its measurements too.
  const sink = summarize([second], new Map([[second.id, [{ ...size("sink", 32, 9, null, null), option: "", size: { width: 32, length: null, height: null, depth: 19, cabinet: null } }]]]));
  assert.equal(find("width=32&depth=19", sink).length, 1);
  assert.equal(find("height=9", sink).length, 0);
  assert.equal(sink[0].facts[0], '32"W x 19"D');
});

test("filters offer real values only, with the number of results", () => {
  const facets = readFacets(sized, state("height=34.5"));
  assert.deepEqual(facets.find(({ name }) => name === "width")?.options.map(({ label, count }) => [label, count]), [['12"', 1], ['30"', 1]]);
  assert.ok(facets.some(({ name }) => name === "depth"), "one value narrows the list when other products have none");
  assert.ok(!readFacets(sized.slice(0, 1), state("")).some(({ name }) => name === "depth"), "one value for everything cannot narrow the list");
  assert.ok(!readFacets(products, state("")).some(({ bySize }) => bySize), "no sizes, no size filter");
});

test("price sorting puts products without a price last", () => {
  assert.deepEqual(keys("sort=price-asc&width=30"), ["s30", "s30t"]);
  assert.deepEqual(keys("sort=price-desc&width=30"), ["s30", "s30t"]);
  assert.deepEqual(keys("sort=price-desc"), [second.id, first.id]);
});

test("a filter can be switched on and off again", () => {
  const on = toggleFilter({}, "color", "Gray");
  assert.deepEqual(on, { color: ["Gray"] });
  assert.deepEqual(toggleFilter(on, "color", "Gray"), {});
});

test("unusual address values fall back safely", () => {
  const parsed = state("sort=toString&pages=-4");
  assert.equal(parsed.sort, "featured");
  assert.equal(parsed.pages, 1);
  assert.equal(state("pages=1e9").pages, 100);
});

test("sorting keeps the original list untouched", () => {
  const before = products.map((product) => product.id);
  const sorted = namesOf("sort=name-asc");
  assert.deepEqual(sorted, [...sorted].sort((left, right) => left.localeCompare(right, "en-US", { numeric: true })));
  assert.deepEqual(products.map((product) => product.id), before);
});
