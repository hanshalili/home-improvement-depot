import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { markTyped, meantQuery, type SearchItem, searchResults, sitePages, suggest, toSearchIndex } from "../../lib/search";
import type { Catalog } from "../../lib/types";

const catalog = JSON.parse(readFileSync("data/catalog.json", "utf8")) as Catalog;
const index = toSearchIndex(catalog.products);
const { items } = index;
const findProducts = (items: SearchItem[], query: string) => searchResults({ items, terms: [] }, query).products;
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
  assert.deepEqual(searchResults({ items: [], terms: [], codes }, "vanity sink").sizes.map(({ code }) => code), ["VSD4821D"]);
  assert.deepEqual(searchResults({ items: [], terms: [], pages: sitePages(false, false) }, "order code").pages, []);
  // A product search still leads with products and searches, with at most two pages after them.
  assert.equal(first("cabinets").label, "cabinets");
  assert.equal(first("quartz"), undefined);
});

// Sizes named as the store's own list names them.
const cabinet = (code: string, option: string) => ({ code, option, image: `/${code}.jpg` });
const sizes = [
  ...[9, 12, 30, 33, 36].map((width) => cabinet(`B${String(width).padStart(2, "0")}`, `Base Cabinet ${width}"`)), cabinet("BT09", 'Full Door Base Cabinet 9"'), cabinet("BBC36", 'Blind Corner Base 36"'),
  ...[18, 30, 36].map((width) => cabinet(`DB${width}-3`, `Three-Drawer Base ${width}"`)), cabinet("2DB30", 'Two-Drawer Base 30"'), cabinet("LSB36", 'Lazy Susan Base 36"'),
  ...[9, 12, 15, 18, 21, 24, 27, 30, 33, 36].flatMap((width) => [30, 36, 42].map((height) => cabinet(`W${String(width).padStart(2, "0")}${height}`, `Wall Cabinet ${width}" x ${height}"`))), cabinet("WDC2430", 'Diagonal Corner Wall Cabinet 24" x 30"'),
  cabinet("WR3015", 'Wine Rack 30" x 15"'), cabinet("PC188424", 'Pantry Cabinet 18" x 84"'), cabinet("PC189024", 'Pantry Cabinet 18" x 90"'), cabinet("BWB18", 'Waste Bin Base 18"'),
  cabinet("FSB36", 'Farm Sink Base 36"'), cabinet("SB33", 'Sink Base 33"'), cabinet("SB36", 'Sink Base 36"'), cabinet("VSB30", 'Vanity Sink Base 30"'), cabinet("VSB36", 'Vanity Sink Base 36"'), cabinet("VSD4821D", 'Vanity Sink Drawer Cabinet 48" (VSD4821D)'),
];
const shop = { ...index, codes: sizes, pages: sitePages(true, false) };
/** What the results page shows: the codes of the sizes, then how many products of each kind. */
function results(query: string) {
  const { sizes, products } = searchResults(shop, query);
  return [sizes.map(({ code }) => code).join(" "), [...Map.groupBy(products, ({ kind }) => kind)].map(([kind, all]) => `${all.length} ${kind}`).join(", ")];
}

test("a cabinet described in words finds its size first, then the closest products", () => {
  for (const typed of ["30 inch base cabinet", '30" base cabinet', "30-inch base cabinets", "base cabinet 30in"]) assert.deepEqual(results(typed), ["B30 DB30-3 2DB30 VSB30", "22 Cabinets"], typed);
  assert.deepEqual(results("base cabinet 36"), ["B36 SB36 BBC36 DB36-3 LSB36 FSB36 VSB36", "22 Cabinets"]);
  for (const typed of ["sink base 36", "36 sink base", "sink base cabinet 36", "sink bse 36"]) assert.equal(results(typed)[0], "SB36 FSB36 VSB36", typed);
  for (const typed of ["vanity", "bathroom vanity", "bath vanity", "vanities"]) assert.deepEqual(results(typed), ["VSB30 VSB36 VSD4821D", ""], typed);
  assert.deepEqual(results("vanity 30"), ["VSB30", ""]);
  // A lazy Susan goes in a corner too.
  for (const typed of ["corner cabinet", "corner cabinets"]) assert.deepEqual(results(typed), ["BBC36 LSB36 WDC2430", "22 Cabinets"], typed);
  // The width comes first, as in the codes.
  for (const typed of ["wall cabinet 30x36", "30 x 36 wall cabinet", 'wall cabinet 30" x 36"', "30 by 36 wall cabinet", "upper cabinet 30x36"]) assert.deepEqual(results(typed), ["W3036", "22 Cabinets"], typed);
  assert.deepEqual(results("36x30 wall cabinet"), ["W3630", "22 Cabinets"]);
  // A depth, or the height of a base, is not in its name. The width and what comes after it still are.
  for (const typed of ["36 x 24 base cabinet", "base cabinet 36 x 34.5"]) assert.deepEqual(results(typed), results("base cabinet 36"), typed);
  assert.deepEqual(results("wall cabinet 30 x 36 x 12"), ["W3036", "22 Cabinets"]);
  // When both the width and the height are in a name, only those sizes are shown.
  assert.equal(results("30x36")[0], "W3036");
  assert.equal(results("18 x 90 cabinet")[0], "PC189024");
  assert.deepEqual(results("wall cabinet 30"), ["W3030 W3036 W3042", "22 Cabinets"]);
  assert.deepEqual(results("pantry 84"), ["PC188424", ""]);
  for (const typed of ["3 drawer base", "three drawer base", "3-drawer base"]) assert.deepEqual(results(typed), ["DB18-3 DB30-3 DB36-3", ""], typed);
  // There is no four-drawer base, so the drawer bases are the closest. It is not a base that is 4 inches wide, or 42.
  assert.deepEqual(results("4 drawer base"), ["DB18-3 DB30-3 DB36-3 2DB30", ""]);
  for (const typed of ["double vanity", "vanity 32", "vanity mirror"]) assert.deepEqual(results(typed), ["VSB30 VSB36 VSD4821D", ""], typed);
  for (const typed of ["tall pantry", "tall cabinet"]) assert.equal(results(typed)[0], "PC188424 PC189024", typed);
  assert.deepEqual(results("wine rack"), ["WR3015", ""]);
  assert.deepEqual(results("trash can"), ["BWB18", ""]);
  for (const typed of ["pull out trash", "pull-out trash can", "pullout garbage"]) assert.equal(results(typed)[0], "BWB18", typed);
  assert.deepEqual(results("bathroom cabinet 30"), ["VSB30", "22 Cabinets"]);
  assert.deepEqual(results("33 inch"), ["B33 SB33 W3330 W3336 W3342", "3 sink"]);
  assert.deepEqual(results("farmhouse sink"), ["FSB36", "31 sink"]);
  assert.deepEqual(results("36 inch sink"), ["SB36 FSB36 VSB36", "31 sink"]);
});

test("the beginning of a code lists the sizes that start with it", () => {
  assert.deepEqual(results("w30"), ["W3030 W3036 W3042", ""]);
  assert.deepEqual(results("W 30"), ["W3030 W3036 W3042", ""]);
  for (const [typed, codes] of [["db", "DB18-3 DB30-3 DB36-3"], ["vsb", "VSB30 VSB36"], ["lsb", "LSB36"], ["pc", "PC188424 PC189024"]]) assert.deepEqual(results(typed), [codes, ""], typed);
  // "B36" is a cabinet, not a part of the faucet FT-ZYB3603-BL.
  assert.deepEqual(results("b36"), ["B36", ""]);
});

test("the dropdown offers the same sizes and products as the results page", () => {
  const offered = (typed: string) => suggest(shop, typed, 8).map(({ href }) => href);
  for (const typed of ["base cabinet 36", "sink base 36", "wine rack", "wall cabinet", "33 inch sink", "vanity 30", "w30", "vsb", "double vanity", "wall"]) {
    const { sizes, products } = searchResults(shop, typed);
    assert.deepEqual(offered(typed), [...sizes.map(({ code }) => `/search?q=${code}`), ...products.map(({ slug }) => `/products/${slug}`)].slice(0, 8), typed);
  }
  // A width that is still being typed already narrows the sizes down.
  assert.deepEqual(offered("vanity sink base 3").slice(0, 2), ["/search?q=VSB30", "/search?q=VSB36"]);
});

test("sizes stay out of the way when the products say it all, or when there are too many to choose from", () => {
  for (const typed of ["sink", "kitchen sink", "bathroom sink"]) assert.deepEqual(results(typed), ["", "31 sink"], typed);
  for (const typed of ["pulls", "cabinet pulls", "drawer pulls", "drawer handles"]) assert.deepEqual(results(typed), ["", "18 Handles & Hardware"], typed);
  for (const typed of ["cabinet", "kitchen cabinets", "bathroom cabinets", "wall cabinet", "upper cabinets", "wall", "upper"]) assert.deepEqual(results(typed), ["", "22 Cabinets"], typed);
  for (const typed of ["countertop", "counter top", "counter tops", "slab", "vanity top"]) assert.deepEqual(results(typed), ["", "9 Countertops"], typed);
  assert.deepEqual(results("white cabinets"), ["", "4 Cabinets"]);
  // A width is a whole number, never a part of a model number.
  assert.ok(searchResults(shop, "33 inch sink").products.every(({ name }) => name.includes('33"')));
  for (const typed of ["33 inch sink", '33" sink', "33in sink", "sink 33 x 22"]) assert.deepEqual(results(typed), ["", "3 sink"], typed);
  assert.ok(!searchResults(shop, "18 inch cabinet").products.some(({ slug }) => slug.includes("srz18")));
});

test("words are matched from their first letter, and codes with or without dashes and spaces", () => {
  const names = (typed: string) => findProducts(items, typed).map(({ name, model }) => model ?? name);
  for (const typed of ["SRZ12", "SRZ-12", "srz 12"]) assert.deepEqual(names(typed), ["SRZ12 Cabinet Handle"], typed);
  for (const typed of ["F-SM502-16G", "FSM502-16G", "sm502-16g", "sm502"]) assert.deepEqual(names(typed), ["F-SM502-16G"], typed);
  // Commas, question marks and the like are not part of a word. The ones inside a measure are.
  for (const [typed, same] of [["sink, faucet", "sink faucet"], ["sinks & faucets", "sink faucet"], ["white/gray cabinets", "white gray cabinets"], ["(cabinets).", "cabinets"]]) { assert.ok(names(typed).length, typed); assert.deepEqual(names(typed), names(same), typed); }
  assert.deepEqual(names('32-1/4" sink'), names("sm502"));
  // "Door" is not "outdoor", and "key" is not "Smokey".
  for (const typed of ["door", "doors", "key", "keys"]) assert.deepEqual(names(typed), [], typed);
});

test("everyday words for other things are not taken for a typing mistake", () => {
  const asked = (typed: string) => { const { pages, sizes, products } = searchResults(shop, typed); return [...pages.map(({ label }) => label), ...sizes.map(({ code }) => code), ...products.map(({ name }) => name)]; };
  for (const typed of "tile tiles paint door doors window stove oven fan hood closet glass red bed tub pool spa brick stone chair chairs bench carpet rug wire pipe trim cork caulk glue wax tape saw lock maple pine iron copper brass blinds candle career dealer storage filler tax bar pot block mirror toilet hinge garage satin floating tan tin gas rock rod pole toe spc vase mat mop clay coat hall tree shell big long good".split(" ")) {
    assert.deepEqual(asked(typed), [], typed);
    assert.deepEqual(suggest(shop, typed, 8), [], typed);
  }
  for (const typed of ["wall paint", "barn door", "screen doors", "window blinds", "toe kick", "satin"]) assert.deepEqual(asked(typed), [], typed);
  // A page that answers the question is enough. "Price" is not a six-piece couch set, and "map" is not a tap.
  assert.deepEqual(asked("price"), ["Request a quote"]);
  for (const typed of ["map", "phone number", "hours?", "open?", "do you deliver", "do you deliver?", "where are you located", "what time do you open", "what are your hours?", "are you open on Sunday"]) assert.deepEqual(asked(typed), ["Store hours and directions"], typed);
  assert.deepEqual(asked("kitchen island"), ["Free design services"]);
  // Real typing mistakes are still forgiven: a letter left out, doubled or swapped, the key next to it, or a letter that sounds the same.
  for (const [typed, word] of [["snk", "sink"], ["sinkk", "sink"], ["sonk", "sink"], ["snik", "sink"], ["fauset", "faucet"], ["blavk cabinet", "black cabinet"], ["vanty", "vanity"], ["cabinates", "cabinets"], ["snik, fauset", "sink faucet"]]) { assert.ok(asked(word).length, word); assert.deepEqual(asked(typed), asked(word), typed); }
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
