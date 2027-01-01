import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { countRows, findRows, readBrowseState, readFacets, sortRows, sortsFor, summarize, toggleFilter, writeBrowseState } from "../../lib/browse";
import { priceFor } from "../../lib/shop";
import type { ShopItem } from "../../lib/shop";
import type { Catalog } from "../../lib/types";
import { SWATCHES } from "../../components/swatches";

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

test("products have the colors the store shows, and unclear ones have none", () => {
  assert.deepEqual(products.filter(({ colors }) => !colors?.length).map(({ id }) => id).sort(), ["fixtures-f-16g-hwrd33224-bk", "fixtures-ft-n10167-a9-bn"]);
  for (const { name, colors } of products) for (const color of colors ?? []) assert.ok(SWATCHES[color], `${name}: ${color}`);
  assert.equal(namesOf("color=Bronze").length, 16, "a product in several colors is found under each");
  assert.ok(namesOf("color=White").includes("Elegant Glacier"), "white with gold veins is found under white");
  const gray = find("color=Gray", products.filter(({ category }) => category === "cabinets")).map(({ product }) => product.name);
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
  assert.deepEqual(keys("width=12&height=84"), []);
  assert.deepEqual(keys("q=s30t"), ["s30t"]);
  // A product sold in one size, such as a sink, is found by its measurements too.
  const sink = summarize([second], new Map([[second.id, [{ ...size("sink", 32, 9, null, null), option: "", size: { width: 32, length: null, height: null, depth: 19, cabinet: null } }]]]));
  assert.equal(find("width=32&depth=19", sink).length, 1);
  assert.equal(find("height=9", sink).length, 0);
  assert.equal(sink[0].facts[0], '32"W x 19"D');
  // Its filter goes by the whole inch, while its page keeps the exact size.
  const exact = summarize([second], new Map([[second.id, [{ ...size("sink", 32.875, 9, null, null), option: "" }]]]));
  assert.equal(find("width=33", exact).length, 1);
  assert.match(exact[0].facts[0], /^32-7\/8"W/);
});

test("filters offer real values only, with the number of results", () => {
  const facets = readFacets(sized, state("height=34.5"));
  assert.deepEqual(facets.find(({ name }) => name === "width")?.options.map(({ label, count }) => [label, count]), [['12"', 1], ['30"', 1]]);
  assert.deepEqual([...new Set(readFacets(sized, state("")).map(({ name }) => name))], ["color", "style", "width", "height", "depth"], "colors, styles and sizes only");
  assert.ok(!readFacets(products, state("")).some(({ bySize }) => bySize), "no sizes, no size filter");
});

test("price sorting puts products without a price last", () => {
  assert.deepEqual(keys("sort=price-asc&width=30"), ["s30", "s30t"]);
  assert.deepEqual(keys("sort=price-desc&width=30"), ["s30", "s30t"]);
  assert.deepEqual(keys("sort=price-desc"), [second.id, first.id]);
});

test("sorting by price is offered once something has a price", () => {
  assert.deepEqual(sortsFor(sized), ["featured", "price-asc", "price-desc", "name-asc", "name-desc"]);
  const quotes = summarize([first, second], new Map([[first.id, [size("s12", 12, 34.5, null, null), size("s30", 30, 34.5, null, null)]]]));
  assert.deepEqual(sortsFor(quotes), ["featured", "name-asc", "name-desc"]);
  assert.deepEqual(sortsFor(products), ["featured", "name-asc", "name-desc"]);
});

test("a list of sizes is counted as sizes of a product, not as products", () => {
  assert.deepEqual(countRows(find("", sized)), { products: 2, sizes: 0 });
  assert.deepEqual(countRows(find("width=30", sized)), { products: 1, sizes: 2 });
  assert.deepEqual(countRows(find("width=12", sized)), { products: 1, sizes: 0 }, "one line is one product");
  assert.deepEqual(countRows([]), { products: 0, sizes: 0 });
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
  assert.deepEqual(state("width=abc&width=30&height=&depth=1e3&length=-4&color=Gray").filters, { color: ["Gray"], width: ["30"] }, "a size is a number");
});

test("sorting keeps the original list untouched", () => {
  const before = products.map((product) => product.id);
  const sorted = namesOf("sort=name-asc");
  assert.deepEqual(sorted, [...sorted].sort((left, right) => left.localeCompare(right, "en-US", { numeric: true })));
  assert.deepEqual(products.map((product) => product.id), before);
});
