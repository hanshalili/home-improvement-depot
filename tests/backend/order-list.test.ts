import assert from "node:assert/strict";
import { test } from "node:test";
import { findByCode, matchOrder, plainCode, readOrderText } from "../../lib/order-list";
import { extrasFor, orderQuestions, orderSummary, orderText, packed, quoteReply, quoteSteps } from "../../lib/quote";
import type { ShopItem } from "../../lib/shop";

const item = (id: string, productId: string, code: string | null, category = "cabinets"): ShopItem => ({ id, productId, code, category, name: id, option: category === "cabinets" ? "Cabinet" : "", productName: productId, categoryName: category, href: `/products/${productId}`, image: "", size: null, details: [], stock: null, wait: "", sample: false, hidden: false, price: null });
const items = [
  item("white-b36", "white", "B36"), item("gray-b36", "gray", "B36"), item("white-w3030", "white", "W3030"), item("green-w3030", "green", "SG-W3030-F + W3030-B"),
  item("white-db", "white", "DB15-3"), item("green-3db15", "green", "SG-3DB15-F + 3DB15-B"), item("white-w3618", "white", "W3618"), item("white-w361824", "white", "W361824"), item("handle", "handle", "SRZ25", "hardware"),
];
const read = (text: string, finish = "white") => matchOrder(readOrderText(text), items, finish).map((row) => [row.status, row.item?.id ?? null, row.quantity]);

test("a quantity is read however it is written", () => {
  for (const text of ["B36 x2", "B36 x 2", "b36 × 2", "2 x B36", "2x B36", "2 B36", "B36 2", "B36, 2", "2, B36", "B36 (2)", "B36: 2", "B36 = 2", "B36 - 2", "B36 qty 2", "B36 2 pcs", "2 ea B36", "B36\t2", "2\tB36", "1. B36 x2", "• B36 x2", "b 36 x2", "B36x2"]) assert.deepEqual(read(text), [["found", "white-b36", 2]], text);
  assert.deepEqual(read("B36"), [["found", "white-b36", 1]]);
});

test("a floor's code ends with a plus, and its older ways to write it still work", () => {
  const floors = [item("a-floor", "a-floor", "A001+", "flooring"), item("c-floor", "c-floor", "C001", "flooring"), ...items];
  const read = (text: string) => matchOrder(readOrderText(text), floors, "").map((row) => [row.status, row.item?.id ?? null, row.quantity]);
  for (const code of ["A001+", "a001+", "A+001", "A001"]) {
    for (const text of [`${code} x3`, `${code}x3`, `${code} 3`, `3 x ${code}`, `3 ${code}`, `${code}, 3`, `${code} (3)`, `${code}: 3`, `${code}\t3`]) assert.deepEqual(read(text), [["found", "a-floor", 3]], text);
    assert.deepEqual(read(code), [["found", "a-floor", 1]], code);
  }
  assert.deepEqual(read("A001+ x3, C001 x2"), [["found", "a-floor", 3], ["found", "c-floor", 2]]);
});

const withFloor = [item("a-floor", "a-floor", "A001+", "flooring"), ...items];
const choices = (text: string) => { const [row] = matchOrder(readOrderText(text), withFloor, "white"); return [row.status, row.choices.map(({ item, quantity }) => [item.id, quantity])]; };

test("floors are ordered in boxes, in English and in Spanish", () => {
  for (const text of ["A001+ 12 boxes", "A001+ x12 boxes", "A001+ x 12 box", "12 boxes A001+", "12 boxes of A001+", "A001+, 12 boxes", "A001+ (12 boxes)", "A001+\t12 boxes", "A001+ 12 cajas", "12 cajas de A001+", "A001+: 12 cajas"]) {
    assert.deepEqual(matchOrder(readOrderText(text), withFloor, "").map((row) => [row.status, row.item?.id, row.quantity]), [["found", "a-floor", 12]], text);
  }
});

test("a quantity in front of the code, in brackets or after an at sign is read, and so is a size written with an x", () => {
  for (const text of ["2xB36", "2XB36", "2×B36", "2*B36", "(2) B36", "(2)B36", "(2x) B36", "2 @ B36", "2@B36", "x2 B36", "qty 2 B36", "qty: 2 B36", "B36 (2 pcs)"]) assert.deepEqual(read(text), [["found", "white-b36", 2]], text);
  for (const text of ["W30x30 x4", "W30x30x4", "W30 x 30 x4", "4 x W30x30", "W30X30, 4"]) assert.deepEqual(read(text), [["found", "white-w3030", 4]], text);
  assert.deepEqual(read("W30x30"), [["found", "white-w3030", 1]]);
  assert.deepEqual(choices("W30 x 30"), ["unclear", [["white-w3030", 1]]]);
  // 24 of a cabinet, or the same cabinet made 24 inches deep.
  assert.deepEqual(choices("W3618x24"), ["unclear", [["white-w3618", 24], ["white-w361824", 1]]]);
});

test("a number after a dash is asked about with that number, unless the dash is part of a code", () => {
  assert.deepEqual(choices("W3030-4"), ["unclear", [["white-w3030", 4]]]);
  assert.deepEqual(choices("B36-2"), ["unclear", [["white-b36", 2]]]);
  assert.deepEqual(read("DB15-3-2"), [["unclear", null, 2]]);
  assert.deepEqual(read("SRZ-25 x2"), [["found", "handle", 2]]);
});

test("when the quantity cannot be read, it is asked for and never becomes one", () => {
  for (const text of ["A001+ 250 sq ft", "250 sq ft A001+", "A001+ 250sqft", "250 sf of A001+", "A001+ 250 pies cuadrados", "A001+\t250 sq ft", "A001+ x 1000", "A001+ x3 for the hall", "A001+ @ 3", "A001+@3", "A001+/3", "A001+ @ $3", "A001+ 250 sq ft of A001+"]) assert.deepEqual(choices(text), ["unclear", [["a-floor", null]]], text);
  // The last digits can be the quantity, typed without a space.
  assert.deepEqual(choices("B362"), ["missing", [["white-b36", null]]]);
  // The store's own list can have a third column with a description.
  assert.deepEqual(read("B36\tBase cabinet"), [["found", "white-b36", 1]]);
  assert.deepEqual(read("B36\t2\tBase cabinet 36 in"), [["found", "white-b36", 2]]);
  assert.deepEqual(choices("B36\tBase cabinet 36 in"), ["unclear", [["white-b36", null]]]);
  // A misspelled code alone is still one of them, and a number that was read stays.
  assert.deepEqual(choices("W3003"), ["missing", [["white-w3030", 1]]]);
  assert.deepEqual(choices("White Shaker B36 x3"), ["missing", [["white-b36", 3]]]);
});

test("a list can be on one line, on many, or copied from a spreadsheet", () => {
  const expected = [["found", "white-b36", 2], ["found", "white-w3030", 4], ["found", "handle", 20]];
  assert.deepEqual(read("B36 x2, W3030 x4, SRZ25 x20"), expected);
  assert.deepEqual(read("Code\tQty\r\nB36\t2\r\n\r\nW3030\t4\r\nSRZ25\t20"), expected);
  assert.deepEqual(read("Code, Qty\nB36, 2\nW3030; 4\nSRZ25 20"), expected);
});

test("a list written in Spanish is read the same way", () => {
  for (const text of ["B36 2 pzas", "B36 2 pza.", "2 pzas B36", "2 piezas B36", "2 piezas de B36", "2 de B36", "B36, 2 pz", "B36 cant. 2", "B36 cantidad: 2", "B36\t2 pzas", "B36 2 c/u"]) assert.deepEqual(read(text), [["found", "white-b36", 2]], text);
  const expected = [["found", "white-b36", 2], ["found", "white-w3030", 4]];
  assert.deepEqual(read("Código\tCantidad\nB36\t2\nW3030\t4"), expected);
  assert.deepEqual(read("Artículo, Cant.\nB36, 2\nW3030, 4"), expected);
});

test("dashes belong to the code, not the quantity", () => {
  assert.deepEqual(read("DB15-3"), [["found", "white-db", 1]]);
  assert.deepEqual(read("DB15-3 x2"), [["found", "white-db", 2]]);
  const [row] = matchOrder(readOrderText("DB15 3"), items, "white");
  assert.deepEqual([row.status, row.choices.map(({ item, quantity }) => [item.id, quantity])], ["unclear", [["white-db", 1]]]);
});

test("a line that can mean two things is asked about, never guessed", () => {
  const [row] = matchOrder(readOrderText("W3618 24"), items, "white");
  assert.equal(row.status, "unclear");
  assert.deepEqual(row.choices.map(({ item, quantity }) => [item.id, quantity]), [["white-w3618", 24], ["white-w361824", 1]]);
  // "3 DB15" can be three of DB15, or the code 3DB15 typed with a space.
  assert.deepEqual(readOrderText("3 DB15")[0].guesses, [{ code: "DB15", quantity: 3, sure: true }, { code: "3 DB15", quantity: 1, sure: false }]);
});

test("a cabinet needs a color, and another color is never swapped in", () => {
  assert.deepEqual(read("B36 x2", ""), [["color", null, 2]]);
  assert.deepEqual(read("W3030 x2", "green"), [["found", "green-w3030", 2]]);
  assert.deepEqual(read("SG-W3030 x2", ""), [["found", "green-w3030", 2]]);
  assert.deepEqual(read("B36", "green"), [["other", null, 1]]);
  assert.deepEqual(read("SRZ25 x3", ""), [["found", "handle", 3]]);
});

test("an unknown code is reported with the closest ones", () => {
  const [typo] = matchOrder(readOrderText("W3003 x5"), items, "white");
  assert.equal(typo.status, "missing");
  assert.deepEqual(typo.choices.map(({ item, quantity }) => [item.id, quantity]), [["white-w3030", 5]]);
  assert.deepEqual(matchOrder(readOrderText("ZZZ999"), items, "white")[0].choices, []);
  assert.deepEqual(readOrderText("\n  \n"), []);
});

test("a code finds the cabinet in every color", () => {
  assert.equal(plainCode("SG-W3030-F + W3030-B"), "W3030");
  assert.deepEqual(findByCode(items, "w3030").map(({ id }) => id), ["white-w3030", "green-w3030"]);
  assert.deepEqual(findByCode(items, "white"), []);
});

test("the order check asks about forgotten parts, mixed colors and missing sizes", () => {
  const [white, gray, , , , , , , handle] = items;
  assert.deepEqual(extrasFor([handle]), []);
  assert.ok(extrasFor([white]).includes("Cabinet handles"));
  assert.ok(!extrasFor([white, handle]).includes("Cabinet handles"));
  assert.deepEqual(orderQuestions([white, handle]), []);
  assert.match(orderQuestions([white, gray]).join(), /2 colors: white, gray/);
  assert.match(orderQuestions([{ ...white, option: "" }]).join(), /has no size yet/);
  const line = { id: "a", code: "B36", name: "White", quantity: 2, price: null, stock: null, wait: "", sample: false };
  assert.match(orderText({ lines: [line], discountPercent: 0, discountName: "", receive: "pickup", extras: ["Fillers", "Toe kick"] }), /Also asked us to quote: Fillers, Toe kick/);
});

const floor = { id: "f", code: "A001+", name: "A001+ Luxury Vinyl Plank", size: '9"W x 60"L, 9 boxes cover 271.53 sq ft', quantity: 9, price: null, stock: null, wait: "", sample: false };
const base = { id: "b", code: "B36", name: 'White Base Cabinet 36"', size: '36"W', quantity: 2, price: { listCents: 10000, priceCents: 10000, saveCents: 0, percent: 0 }, stock: "in-stock" as const, wait: "", sample: false };
const order = { lines: [floor, base], discountPercent: 0, discountName: "", receive: "pickup" as const };

test("the store reads boxes, what they cover, and each code once", () => {
  assert.deepEqual(packed(floor), { count: "9 boxes", title: "9 boxes of A001+ Luxury Vinyl Plank", size: '9"W x 60"L', covers: "271.53 sq ft", code: "" });
  assert.equal(packed({ ...floor, quantity: 1, size: "1 box covers 30.17 sq ft" }).title, "1 box of A001+ Luxury Vinyl Plank");
  // A request from before the code was written this way stays as it was sent, and still says it once.
  assert.deepEqual(packed({ ...floor, code: "A+001", name: "A+001 Luxury Vinyl Plank" }), { ...packed(floor), title: "9 boxes of A+001 Luxury Vinyl Plank" });
  assert.deepEqual(packed(base), { count: "2", title: '2 x White Base Cabinet 36"', size: '36"W', covers: "", code: "B36" });
  assert.equal(orderSummary(order), "9 boxes of A001+ Luxury Vinyl Plank + 1 more");
});

test("the steps before a quote name only what is really missing", () => {
  assert.deepEqual(quoteSteps(order), ["Set the price for 1 of 2 products", "Check the stock for 1 of 2 products", "Agree on a pickup day"]);
  assert.deepEqual(quoteSteps({ ...order, lines: [base], receive: "delivery", extras: ["Toe kick"] }), ["Add the extras they asked for: Toe kick", "Confirm the delivery and what it costs"]);
});

test("a started quote leaves blanks, never a made-up number, and stays short enough for an email link", () => {
  const reply = quoteReply("Alex", "HID-1", order);
  for (const part of ["Hi Alex,", "HID-1", "Price: ____", "Availability: ____", "$100.00 each, $200.00 together", "Total before tax and delivery: ____"]) assert.ok(reply.includes(part), part);
  assert.doesNotMatch(reply, /to be quoted|Price requested/);
  assert.ok(quoteReply("Alex", "HID-1", { ...order, lines: Array(80).fill(floor) }).length < 300);
});
