import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { findNamed, findPages, findProducts, markTyped, meantQuery, sitePages, suggest, toSearchIndex } from "../../lib/search";
import type { Catalog } from "../../lib/types";

const catalog = JSON.parse(readFileSync("data/catalog.json", "utf8")) as Catalog;
const index = toSearchIndex(catalog.products);
const { items } = index;
const count = (query: string) => findProducts(items, query).length;

test("everyday words find products that are named by model number", () => {
  assert.equal(count("sink"), 31);
  assert.equal(count("Sinks"), 31);
  assert.equal(count("shower"), 3);
  assert.equal(count("faucet"), 23);
  assert.equal(count("handles"), 18);
  assert.equal(count("floor"), 17);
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
  const marked = (label: string, query: string) => markTyped(label, query).map(({ text, added }) => added ? `[${text}]` : text).join("");
  assert.equal(marked("cabinet handles", "cabin"), "cabin[et][ ][handles]");
  assert.equal(marked("A001+ Luxury", "a001"), "A001[+][ ][Luxury]");
});

test("half-typed and misspelled words are guessed from the words the shop uses", () => {
  const codes = [{ code: "W3030", option: 'Wall cabinet 30" x 30"', image: "/w.jpg" }, { code: "SB36", option: 'Sink base 36"', image: "/s.jpg" }];
  const guessing = { ...toSearchIndex(catalog.products), codes };
  const first = (typed: string) => suggest(guessing, typed, 8)[0]?.label.toLowerCase() ?? "";
  for (const [typed, word] of [["caa", "cabinets"], ["cabnet", "cabinets"], ["kabinet", "cabinets"], ["countr", "countertops"], ["contertop", "countertops"], ["flor", "flooring"], ["snk", "sinks"], ["fuacet", "faucets"], ["whte cabnets", "white cabinets"], ["blck handle", "black cabinet handles"], ["slm shaker", "slim shaker cabinets"], ["nickle", "nickel faucets"]]) assert.equal(first(typed), word, typed);
  assert.equal(meantQuery(guessing, "Whte Cabnets in gray"), "white cabinet in gray");
  // A word the shop does not use is never bent into another one.
  for (const typed of ["marble", "quartz", "navy", "zzzz"]) assert.deepEqual(suggest(guessing, typed, 8), [], typed);
  // A code is never replaced by a guess, and an exact code comes before everything else.
  assert.equal(first("w3030"), 'w3030 wall cabinet 30" x 30"');
  assert.equal(first("sb36"), 'sb36 sink base 36"');
  assert.equal(meantQuery(guessing, "w3031"), "w3031");
  // A size can be found by what it is called, also when misspelled.
  assert.equal(first("sink bse"), 'sb36 sink base 36"');
});

test("a product the store adds later is guessed like any other", () => {
  const [like] = catalog.products;
  const added = { ...like, id: "countertops-calacatta-oro", slug: "countertops-calacatta-oro", name: "Calacatta Oro", category: "countertops", categoryName: "Countertops", style: undefined, colors: ["Espresso"], model: undefined };
  const guessing = toSearchIndex([...catalog.products, added]);
  assert.ok(suggest(guessing, "calacata", 8).some(({ href }) => href === "/products/countertops-calacatta-oro"));
  assert.equal(suggest(guessing, "expresso", 8)[0].label, "espresso countertops");
});

test("questions find the page that answers them, and a size is found by what it is called", () => {
  const codes = [{ code: "VSD4821D", option: 'Vanity sink drawer cabinet 48"', image: "/v.jpg" }];
  const asking = { ...toSearchIndex(catalog.products), codes, pages: sitePages(true, false) };
  const first = (typed: string) => suggest(asking, typed, 8)[0];
  for (const typed of ["hours", "hurs", "open", "directions", "delivery", "delivry", "returns"]) assert.equal(first(typed)?.href, "/contact", typed);
  assert.equal(suggest({ ...asking, pages: sitePages(true, true) }, "delivery", 8)[0].href, "/delivery-returns");
  assert.equal(first("damaged").href, "/report-problem");
  assert.equal(first("vanity").label, 'VSD4821D Vanity sink drawer cabinet 48"');
  assert.deepEqual(findNamed(codes, "vanity sink").map(({ code }) => code), ["VSD4821D"]);
  assert.deepEqual(findPages(sitePages(false, false), "order code"), []);
  // A product search still leads with products and searches, with at most two pages after them.
  assert.equal(first("cabinets").label, "cabinets");
  assert.equal(first("quartz"), undefined);
});

test("flooring is three series with the store's own numbers", () => {
  const floors = catalog.products.filter(({ category }) => category === "flooring");
  const of = (letter: string) => floors.filter(({ id }) => id.startsWith(`flooring-${letter}`));
  for (const [letter, style, thickness, box] of [["a", "A+ Series", "5.5 mm (4 mm plank + 1.5 mm pad)", 30.17], ["c", "C Series", "6.5 mm (5 mm plank + 1.5 mm pad)", 22.63], ["k", "K Series", "8 mm (6 mm plank + 2 mm pad)", 22.63]] as const) {
    assert.ok(of(letter).length >= 5, letter);
    for (const floor of of(letter)) {
      const fact = (label: string) => floor.specifications.find((row) => row.label === label)?.value;
      assert.deepEqual([floor.style, fact("Total thickness"), fact("Wear layer"), fact("One box covers"), floor.boxSquareFeet], [style, thickness, "20 mil", `${box} sq ft`, box], floor.id);
    }
  }
  assert.equal(floors.length, of("a").length + of("c").length + of("k").length);
});

test("the A floors are found however their code is written, in search and in an order by code", async () => {
  const { codeKey } = await import("../../lib/order-list");
  for (const typed of ["A001+", "a001+", "a001", "A001", "A+001", "a+001", "a 001"]) assert.equal(findProducts(items, typed)[0]?.slug, "flooring-a001-luxury-vinyl-plank", typed);
  for (const typed of ["A004+", "A+004"]) assert.deepEqual(findProducts(items, typed).map(({ slug }) => slug), ["flooring-a004-luxury-vinyl-plank"], typed);
  // Half a code is enough while typing, and a plus too many on another floor is forgiven.
  for (const typed of ["a00", "a+00"]) assert.equal(findProducts(items, typed).filter(({ slug }) => slug.startsWith("flooring-a00")).length, 6, typed);
  for (const typed of ["c001", "C001+"]) assert.equal(findProducts(items, typed)[0]?.slug, "flooring-c001-luxury-vinyl-plank", typed);
  for (const typed of ["A+001", "a001"]) assert.equal(codeKey(typed), codeKey("A001+"), typed);
  assert.equal(catalog.products.find(({ id }) => id === "flooring-a001-luxury-vinyl-plank")?.name, "A001+ Luxury Vinyl Plank");
});
