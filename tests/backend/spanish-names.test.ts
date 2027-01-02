import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import startingPriceList from "../../data/starting-price-list";
import { findRows, readFacets, sortRows, summarize } from "../../lib/browse";
import es from "../../lib/es";
import { english, translator } from "../../lib/i18n";
import { factIn, itemName, optionName, productName, sizeIn } from "../../lib/names";
import { availability, orderQuestions } from "../../lib/quote";
import { withRequest } from "../../lib/requested-size";
import { parseCsv } from "../../lib/server/price-list";
import { isPlainSize, kindOf } from "../../lib/shop";
import type { ShopItem } from "../../lib/shop";
import type { Catalog } from "../../lib/types";

const t = translator(es);
const { products } = JSON.parse(readFileSync("data/catalog.json", "utf8")) as Catalog;
/** The named sizes. A countertop's are only numbers, which read the same in both languages. */
const options = [...new Set(parseCsv(startingPriceList).slice(1).map((row) => row[2]).filter((option) => option && !isPlainSize({ option })))];
const item = (productName: string, option = "", more: Partial<ShopItem> = {}) => ({ id: "one", name: option ? `${productName} ${option}` : productName, productName, option, href: "/products/one", size: null, details: [], ...more }) as ShopItem;

test("every product has a Spanish name, and only the cabinet and countertop colors keep their own", () => {
  for (const { name, category } of products) {
    assert.equal(productName(english, name), name);
    // "White Shaker" and "Karatagin" are what the store and the supplier call them, like a brand.
    if (["cabinets", "countertops"].includes(category)) assert.equal(productName(t, name), name);
    else assert.doesNotMatch(productName(t, name), /\b(sink|faucet|basin|shower|set|wide|handle|plank|outdoor|table|gazebo|with|cabinet|luxury)\b/i, name);
  }
  assert.equal(productName(t, "A001+ Luxury Vinyl Plank"), "Piso de vinil de lujo A001+");
  assert.equal(productName(t, "SRZ23 Cabinet Handle"), "Jaladera para gabinete SRZ23");
  assert.equal(productName(t, 'Stainless steel sink, 32-1/4" wide'), 'Fregadero de acero inoxidable, 32-1/4" de ancho');
  assert.equal(productName(t, "Gold faucet"), "Llave dorada");
});

test("a white sink is a fregadero in a kitchen and a lavabo in a bathroom", () => {
  assert.equal(productName(t, 'White sink, 33" wide'), 'Fregadero blanco, 33" de ancho');
  assert.equal(productName(t, 'White sink, 31-7/8" wide'), 'Fregadero blanco, 31-7/8" de ancho');
  for (const width of ["19-1/4", "17-3/4", "20-7/8", "19-5/8", "17-1/8", "18-1/2"]) assert.equal(productName(t, `White sink, ${width}" wide`), `Lavabo blanco, ${width}" de ancho`);
});

test("every kind of cabinet has a Spanish name, with the kind first and the size last", () => {
  assert.ok(options.length > 50, "the real sizes were read");
  for (const option of options) {
    const kind = kindOf({ option });
    assert.ok(kind in es, kind);
    assert.equal(optionName(english, option), option);
    assert.equal(optionName(t, option), `${es[kind]}${option.slice(kind.length)}`);
    assert.equal(itemName(english, item("White Shaker", option)), `White Shaker ${option}`);
    assert.equal(itemName(t, item("White Shaker", option)), `${es[kind]} White Shaker${option.slice(kind.length)}`);
  }
  assert.equal(itemName(t, item("White Shaker", 'Wall Cabinet 12" x 30"')), 'Gabinete de pared White Shaker 12" x 30"');
  assert.equal(itemName(t, item("Elizabeth", '26" x 110"')), 'Elizabeth 26" x 110"');
  // A kind the store made up itself has no Spanish yet, so the name stays as the store wrote it.
  assert.equal(itemName(t, item("White Shaker", 'Glass Hutch 30"')), 'White Shaker Glass Hutch 30"');
});

test("a chosen color and a size that was asked for are part of the Spanish name", () => {
  const handle = item("SRZ23 Cabinet Handle", "", { colors: ["Gold", "Stainless steel"] });
  assert.equal(itemName(t, withRequest(handle, {}, "gold")), "Jaladera para gabinete SRZ23, color dorado");
  assert.equal(itemName(english, withRequest(handle, {}, "gold")), "SRZ23 Cabinet Handle, gold");
  const asked = withRequest(item("White Shaker"), { width: 36, height: 30.5 });
  assert.equal(itemName(english, asked), 'White Shaker, requested size 36"W x 30-1/2"H');
  assert.equal(itemName(t, asked), 'White Shaker, tamaño solicitado: Ancho 36" x Altura 30-1/2"');
});

test("sizes and facts are written in Spanish, not with the English letters W, D and H", () => {
  assert.equal(sizeIn(t, '24"W x 24"D x 34-1/2"H'), 'Ancho 24" x Fondo 24" x Altura 34-1/2"');
  assert.equal(sizeIn(t, '60"L'), 'Largo 60"');
  assert.equal(sizeIn(english, '24"W x 24"D x 34-1/2"H'), '24"W x 24"D x 34-1/2"H');
  for (const { specifications, slug } of products) for (const { label, value } of specifications) {
    if (label === "Source listing" || label === "Model" || value === "Confirm with showroom") continue;
    const fact = `${label}: ${value}`;
    assert.equal(factIn(english, fact), fact);
    assert.doesNotMatch(factIn(t, fact), /\b(and|or|of|with|round|square|pieces|pad|plank|sq ft|covers|thickness|layer|height|spout|reach|head|tub|options|gray|black|iron|finish)\b/i, `${slug}: ${factIn(t, fact)}`);
  }
  assert.equal(factIn(t, "Color options: Beige or gray"), "Opciones de color: Beige o gris");
  // In Spanish "20 mil" is twenty thousand, so the unit is spelled out.
  assert.equal(factIn(t, "Wear layer: 20 mil"), "Capa de desgaste: 20 mil (milésimas de pulgada)");
});

test("the usual wait and the questions about an order are in Spanish too", () => {
  const wait = (text: string) => availability({ stock: "order-only", wait: text }, t);
  assert.equal(wait("2 to 3 weeks"), "Sobre pedido, normalmente de 2 a 3 semanas");
  assert.equal(wait("1 week"), "Sobre pedido, normalmente 1 semana");
  assert.equal(wait("10 days"), "Sobre pedido, normalmente 10 días");
  assert.equal(wait("5 to 7 business days"), "Sobre pedido, normalmente de 5 a 7 días hábiles");
  assert.equal(wait("when the truck comes"), "Sobre pedido, normalmente when the truck comes");
  assert.equal(availability({ stock: "order-only", wait: "2 to 3 weeks" }), "Order only, usually 2 to 3 weeks");
  const line = { category: "cabinets", productId: "a", productName: "White Shaker", option: "" };
  assert.deepEqual(orderQuestions([line], t), ["White Shaker aún no tiene tamaño. Escriba en las notas el tamaño que necesita."]);
});

test("Name: A to Z puts the names in order as the visitor reads them", () => {
  const rows = findRows(summarize(products.filter(({ category }) => category === "fixtures")), { q: "", filters: {} });
  const spanish = sortRows(rows, "name-asc", t).map(({ product }) => productName(t, product.name));
  assert.deepEqual(spanish, spanish.toSorted((left, right) => left.localeCompare(right, "en-US", { numeric: true })));
  assert.match(spanish[0], /^Fregadero/);
  assert.match(sortRows(rows, "name-asc")[0].product.name, /^Black faucet/, "English keeps its own order");
  assert.match(productName(t, sortRows(rows, "name-desc", t)[0].product.name), /^Llave negra/);
});

test("the colors to filter by are in order as the visitor reads them", () => {
  const all = { q: "", filters: {} }, shown = summarize(products);
  const values = (translate?: typeof t) => readFacets(shown, all, translate).find(({ name }) => name === "color")!.options.map(({ value }) => value);
  const spanish = values(t).map((value) => t(value));
  assert.deepEqual(spanish, spanish.toSorted((left, right) => left.localeCompare(right, "es")));
  assert.notDeepEqual(values(t), values());
  assert.deepEqual(values(), values().toSorted(), "English keeps its own order");
  assert.deepEqual(values(t).toSorted(), values());
});
