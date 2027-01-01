import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { markTyped, meantQuery, type SearchCode, type SearchItem, searchResults, sitePages, suggest, toSearchIndex } from "../../lib/search";
import { askedColors, codesInSpanish, pagesInSpanish, SPANISH } from "../../lib/server/search-es";
import type { Catalog } from "../../lib/types";

const { products } = JSON.parse(readFileSync("data/catalog.json", "utf8")) as Catalog;
const codes = codesInSpanish([
  { code: "W3030", option: 'Wall Cabinet 30" x 30"', image: "/w.jpg" }, { code: "SB36", option: 'Sink Base 36"', image: "/s.jpg" }, { code: "P1884", option: 'Pantry Cabinet 18" x 84"', image: "/p.jpg" },
  { code: "VSD4821D", option: 'Vanity Sink Drawer Cabinet 48"', image: "/v.jpg" },
]);
const index = { ...toSearchIndex(products, SPANISH), codes, pages: pagesInSpanish(sitePages(true, false)) };
const english = toSearchIndex(products);
const findProducts = (items: SearchItem[], query: string) => searchResults({ items, terms: [] }, query).products;
const findNamed = (codes: SearchCode[], query: string) => searchResults({ items: [], terms: [], codes }, query).sizes;
const slugs = (query: string, items = index.items) => findProducts(items, query).map(({ slug }) => slug).sort();
const labels = (query: string) => suggest(index, query, 10).map(({ label }) => label);

test("each Spanish word for a thing finds all of that thing and nothing else", () => {
  const all = (category: string) => products.filter((product) => product.category === category).map(({ slug }) => slug).sort();
  const sinks = slugs("sink", english.items);
  for (const word of ["gabinete", "gabinetes", "gabinetes de cocina", "alacenas", "cocina integral"]) assert.deepEqual(slugs(word), all("cabinets"), word);
  for (const word of ["cubierta", "cubiertas", "cubiertas para cocina", "encimeras"]) assert.deepEqual(slugs(word), all("countertops"), word);
  for (const word of ["piso", "pisos", "piso de vinil", "piso vinílico", "suelos"]) assert.deepEqual(slugs(word), all("flooring"), word);
  for (const word of ["jaladera", "jaladeras", "jaladeras para gabinetes", "manijas", "tiradores", "jaladores", "herrajes"]) assert.deepEqual(slugs(word), all("hardware"), word);
  for (const word of ["muebles de exterior", "muebles de patio", "jardín"]) assert.deepEqual(slugs(word), all("outdoor-living"), word);
  for (const word of ["llave", "llaves", "llaves de agua", "grifo", "grifos", "mezcladora", "llave para lavabo", "llave de cocina"]) assert.deepEqual(slugs(word), slugs("faucet", english.items).filter((slug) => !sinks.includes(slug) && !slugs("shower", english.items).includes(slug)), word);
  for (const word of ["regadera", "regaderas", "ducha"]) assert.deepEqual(slugs(word), slugs("shower", english.items), word);
  for (const word of ["fregadero", "fregaderos", "tarja", "tarjas", "lavaplatos"]) assert.equal(slugs(word).length, 20, word);
  for (const word of ["lavabo", "lavabos", "lavamanos", "ovalín"]) assert.equal(slugs(word).length, 11, word);
  assert.deepEqual([...slugs("fregadero"), ...slugs("lavabo")].sort(), sinks, "every sink is one or the other");
});

test("a color is found in every form, so blanco, blanca, blancos and blancas are all white", () => {
  const colored = (category: string, color: string) => products.filter((product) => product.category === category && product.colors?.some((own) => own === color || own.startsWith(`${color} and `))).map(({ slug }) => slug).sort();
  for (const word of ["gabinete blanco", "gabinetes blancos", "gabinetes de color blanco", "blancos gabinetes"]) assert.deepEqual(slugs(word), colored("cabinets", "White"), word);
  for (const word of ["gabinetes grises", "gabinete gris"]) assert.deepEqual(slugs(word), colored("cabinets", "Gray"), word);
  assert.deepEqual(slugs("gabinetes azules"), colored("cabinets", "Blue"));
  assert.deepEqual(slugs("gabinetes verdes"), colored("cabinets", "Green"));
  assert.deepEqual(slugs("gabinetes cafés"), colored("cabinets", "Brown"));
  assert.deepEqual(slugs("gabinetes de madera"), colored("cabinets", "Wood tones"));
  assert.deepEqual(slugs("cubiertas blancas con dorado"), colored("countertops", "White and gold"));
  assert.deepEqual(slugs("jaladera dorada"), colored("hardware", "Gold"));
  assert.deepEqual(slugs("pisos beige"), colored("flooring", "Beige"));
  const faucets = (color: string) => slugs("llave").filter((slug) => products.find((product) => product.slug === slug)!.colors?.includes(color));
  for (const word of ["llave negra", "llaves negras"]) assert.deepEqual(slugs(word), faucets("Black"), word);
  assert.deepEqual(slugs("llave cromada"), faucets("Chrome"));
  assert.deepEqual(slugs("llave niquel"), faucets("Nickel"));
  // "Gris" is one gray thing. It is not the beginning of "grifo".
  for (const slug of slugs("gris")) assert.ok(products.find((product) => product.slug === slug)!.colors?.includes("Gray"), slug);
  assert.ok(slugs("gris").length > 3);
});

test("accents and small typing mistakes do not matter", () => {
  for (const [typed, word] of [["gavinetes", "gabinetes"], ["gabinetes blncos", "gabinetes blancos"], ["yave", "llave"], ["pizos", "pisos"], ["fregadro", "fregadero"], ["jaladras", "jaladeras"], ["regadra", "regadera"], ["lababo", "lavabo"], ["niquel", "níquel"], ["gabinetes cafes", "gabinetes cafés"]]) assert.deepEqual(slugs(typed), slugs(word), typed);
  assert.equal(meantQuery(index, "gavinetes para cocina"), "gabinete para cocina");
});

test("English words still work for someone who reads Spanish", () => {
  for (const word of ["sink", "faucet", "shower", "cabinets", "white cabinets", "black faucet", "countertops", "flooring", "handles", "a001", "SRZ23", "sm502"]) assert.deepEqual(slugs(word), slugs(word, english.items), word);
});

test("suggestions are in Spanish, and each leads only to what it names", () => {
  for (const { labels: [label, ...more] } of index.terms) {
    assert.deepEqual(more, []);
    assert.doesNotMatch(label, /\b(cabinets?|sinks?|faucets?|handles|in|white|black|gray|gold|style|series)\b/);
    const found = findProducts(index.items, label);
    assert.ok(found.length, label);
    assert.equal(new Set(found.map(({ kind }) => kind)).size, 1, label);
  }
  assert.equal(index.terms.length, english.terms.length + 2, "the same suggestions, with the bathroom sinks and their one color on their own");
  assert.deepEqual(labels("gab").slice(0, 2), ["gabinetes", "gabinetes estilo shaker"]);
  for (const [typed, label] of [["llav", "llaves"], ["llaves n", "llaves negras"], ["gabinetes bl", "gabinetes blancos"], ["cubiertas", "cubiertas"], ["jalad", "jaladeras"], ["jaladera dor", "jaladeras doradas"], ["niquel", "llaves color níquel"], ["lava", "lavabos"], ["muebles", "muebles de exterior"], ["w3030", 'W3030 Gabinete de pared 30" x 30"']]) assert.equal(labels(typed)[0], label, typed);
  const marked = markTyped("llaves color níquel", "niq").map(({ text, added }) => added ? `[${text}]` : text).join("");
  assert.equal(marked, "[llaves][ ][color][ ]níq[uel]");
});

test("products show their Spanish name and what they are", () => {
  const item = (slug: string) => index.items.find((one) => one.slug === slug)!;
  assert.deepEqual([item("fixtures-ft-id-d3541-bl").name, item("fixtures-oval-vessel-basin").note, item("cabinets-white-shaker").name, item("cabinets-white-shaker").note], ["Llave negra", "Lavabo blanco", "White Shaker", "Gabinetes"]);
  assert.deepEqual(index.items.map(({ slug, image, model, colors }) => ({ slug, image, model, colors })), english.items.map(({ slug, image, model, colors }) => ({ slug, image, model, colors })));
});

test("questions find the page that answers them", () => {
  const first = (typed: string, pages = index.pages) => suggest({ ...index, pages }, typed, 8)[0];
  for (const typed of ["horario", "horarios", "abierto", "dirección", "direccion", "ubicación", "teléfono", "entrega", "envío", "devoluciones", "dónde están", "hours"]) assert.equal(first(typed)?.href, "/contact", typed);
  for (const typed of ["entrega", "envios", "devolución", "delivery"]) assert.equal(first(typed, pagesInSpanish(sitePages(true, true)))?.href, "/delivery-returns", typed);
  for (const [typed, href] of [["cotización", "/quote"], ["precios", "/quote"], ["presupuesto", "/quote"], ["cuanto cuesta", "/quote"], ["diseño gratis", "/design-services"], ["cita", "/design-services"], ["dañado", "/report-problem"], ["pedidos guardados", "/orders"], ["pedir por código", "/order"], ["enviar mi lista", "/send-list"], ["quiénes son", "/about"], ["número de teléfono", "/contact"], ["¿a qué hora abren?", "/contact"], ["¿dónde están ubicados?", "/contact"], ["¿abren los domingos?", "/contact"], ["¿hacen entregas?", "/contact"], ["¿cuánto cuesta?", "/quote"], ["isla de cocina", "/design-services"]]) assert.equal(first(typed)?.href, href, typed);
  assert.equal(first("horario")?.label, "Horario y cómo llegar");
});

test("a cabinet size is found by what it is called in either language", () => {
  for (const typed of ["tocador", "vanity", "gabinete de baño para lavabo"]) assert.deepEqual(findNamed(codes, typed).map(({ code }) => code), ["VSD4821D"], typed);
  assert.deepEqual(findNamed(codes, "despensa").map(({ code }) => code), ["P1884"]);
  assert.deepEqual(findNamed(codes, "gabinete para fregadero").map(({ code }) => code), ["SB36"]);
  assert.ok(labels("tocador").includes('VSD4821D Gabinete de baño para lavabo con cajones 48"'));
});

test("a cabinet described in Spanish finds its size first, then the closest products", () => {
  const sizes = codesInSpanish([
    ...[30, 36].map((width) => ({ code: `B${width}`, option: `Base Cabinet ${width}"`, image: "/b.jpg" })), ...[30, 36].map((width) => ({ code: `SB${width}`, option: `Sink Base ${width}"`, image: "/s.jpg" })),
    ...[30, 36].map((width) => ({ code: `VSB${width}`, option: `Vanity Sink Base ${width}"`, image: "/v.jpg" })), ...[18, 30].map((width) => ({ code: `DB${width}-3`, option: `Three-Drawer Base ${width}"`, image: "/d.jpg" })),
    { code: "W3036", option: 'Wall Cabinet 30" x 36"', image: "/w.jpg" }, { code: "WR3015", option: 'Wine Rack 30" x 15"', image: "/r.jpg" }, { code: "BT09", option: 'Full Door Base Cabinet 9"', image: "/t.jpg" },
  ]);
  const found = (typed: string) => searchResults({ ...index, codes: sizes }, typed).sizes.map(({ code }) => code).join(" ");
  for (const typed of ["gabinete base de 36 pulgadas", 'gabinete base 36"', "gabinete base 36x24"]) assert.equal(found(typed).split(" ")[0], "B36", typed);
  for (const typed of ["gabinete de pared 30x36", "gabinete de pared 30 por 36"]) assert.equal(found(typed), "W3036", typed);
  // On this site a vanity is a "gabinete de baño", and many people say "mueble de baño".
  for (const typed of ["gabinete de baño 30", "mueble de baño 30", "tocador 30"]) assert.equal(found(typed), "VSB30", typed);
  assert.equal(found("mueble de baño"), "VSB30 VSB36");
  for (const typed of ["cajones", "gabinete de cajones", "3 cajones", "tres cajones"]) assert.equal(found(typed), "DB18-3 DB30-3", typed);
  for (const typed of ["estante", "porta vinos"]) assert.equal(found(typed), "WR3015", typed);
  for (const typed of ["gabinetes", "fregadero", "jaladeras para cajones", "puerta", "puertas"]) assert.equal(found(typed), "", typed);
  assert.equal(slugs("jaladeras para cajones").length, 18);
});

test("something the store does not sell is never bent into something else", () => {
  for (const typed of ["azulejo", "azulejos", "mármol", "granito", "cuarzo", "ventanas", "lámparas", "espejos", "espejo de baño", "campana de cocina", "inodoro", "pintura", "alfombra", "estufa", "muestra", "muestras", "sol", "piedra", "silla", "zzzz"]) assert.deepEqual(labels(typed), [], typed);
  // One or two letters away from a word the shop uses, and still another thing: "cortina" is a curtain and "cocina" a kitchen.
  const bent = ["ayuda", "bañera", "cama", "campana", "cerca", "cerradura", "clavos", "cobre", "cortinas", "dueño", "estantes", "focos", "horno", "losetas", "macetas", "malla", "morado", "parrilla", "pasto", "pino", "reja", "rojo", "rosa", "sierra", "tablero", "tarjeta", "tina"].filter((typed) => labels(typed).length || slugs(typed).length);
  assert.deepEqual(bent, []);
  assert.deepEqual(slugs("horas"), [], "only the page with the store hours");
});

test("a color in the search opens the product with that color chosen", () => {
  const colors = ["Black", "Gold", "Gray", "Stainless steel"];
  for (const [query, color] of [["jaladera dorada", "Gold"], ["jaladeras doradas", "Gold"], ["jaladera negra", "Black"], ["jaladeras grises", "Gray"], ["jaladera gris", "Gray"], ["gold handle", "Gold"]]) assert.deepEqual(askedColors(colors, query), [color], query);
  assert.deepEqual(askedColors(colors, "jaladera"), []);
});
