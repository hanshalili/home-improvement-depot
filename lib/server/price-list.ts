import { randomUUID } from "node:crypto";
import startingPriceList from "../../data/starting-price-list";
import { FRONT_KINDS, formatMoney, SHOP_GROUPS, sizeOf, STOCK_LABELS } from "../shop";
import type { FrontRow, ItemSize, Stock } from "../shop";
import { readSourceCatalog } from "./catalog";
import { getDatabase, transaction } from "./db";
import type { Database } from "./db";
import { ApiError } from "./errors";

export const MAX_PRICE_LIST_BYTES = 1_000_000;
const MAX_ROWS = 5000;
const SAVED_LISTS = 50;
export const COLUMNS = ["product", "code", "option", "type", "width", "length", "height", "depth", "details", "drawing", "price", "stock", "wait", "sample", "show", "deal"] as const;
/** Columns that came later. A list saved before them still loads. */
const LATER_COLUMNS: string[] = ["show", "deal"];
export type Cells = Record<(typeof COLUMNS)[number], string>;
export interface PriceRow { productId: string; code: string; option: string; size: ItemSize | null; details: string[]; listCents: number | null; /** Percent off the list price for everyone. 0 is no deal. */ dealPercent: number; stock: Stock | null; wait: string; sample: boolean; hidden: boolean }
export interface PriceListSummary { rows: number; withoutPrice: number; withoutStock: number; withoutCode: number; withoutSize: number; samples: number; hidden: number; showHidden: boolean; listId: string; copies: SavedList[] }
export interface SavedList { id: string; note: string; savedAt: number | null }
export interface PriceListChanges { added: string[]; removed: string[]; changed: { name: string; changes: string[] }[] }

/** Reads comma-separated text the way Excel and Google Sheets write it, with quoted cells. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], cell = "", quoted = false;
  for (let index = 0; index < text.length; index++) {
    const character = text[index];
    if (quoted) {
      if (character !== '"') cell += character;
      else if (text[index + 1] === '"') { cell += '"'; index++; }
      else quoted = false;
    } else if (character === '"' && !cell) quoted = true;
    else if (character === ",") { row.push(cell); cell = ""; }
    else if (character === "\n") { row.push(cell); rows.push(row); row = []; cell = ""; }
    else if (character !== "\r") cell += character;
  }
  if (quoted) throw new ApiError(422, "The spreadsheet has a quotation mark that is never closed.");
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

function readSize(cells: Cells, problem: (text: string) => void): ItemSize | null {
  const measures = [cells.width, cells.length, cells.height, cells.depth];
  if (!cells.type && measures.every((value) => !value)) return null;
  const [width, length, height, depth] = measures.map((value) => value ? Number(value) : null);
  if ([width, length, height, depth].some((value) => value !== null && !(value > 0 && value <= 300))) {
    problem("needs measurements in inches, such as 34.5");
    return null;
  }
  if (!cells.type) return { width, length, height, depth, cabinet: null };
  const group = SHOP_GROUPS.find((name) => name.toLowerCase() === cells.type.toLowerCase());
  if (!group || !width || !height || !depth) {
    problem("needs a type (Base, Wall, Tall or Vanity) with a width, height and depth");
    return null;
  }
  const front = cells.drawing.split(/\s+/).filter(Boolean).map((part) => part.split(":"));
  if (front.some(([kind, count]) => !FRONT_KINDS.some((known) => known === kind) || !/^[1-4]$/.test(count || ""))) {
    problem('has a drawing the website cannot read. Copy one from a similar row, such as "drawer:1 door:2"');
    return null;
  }
  return { width, length, height, depth, cabinet: { group, front: front.map(([kind, count]) => [kind, Number(count)] as FrontRow) } };
}

/** A cabinet sold as a door and a box has both codes, such as "DOOR-36 + BOX-36". */
export const codeId = (code: string): string => code.toLowerCase().replaceAll(" + ", "-");

/** The store writes its A floors as A001+. A list that still says A001 or A+001 is read as if it said A001+. */
const withFloorCodes = (csv: string): string => csv.replace(/^.*\bflooring-a\d{3}-.*$/gm, (row) => row.replace(/(?<![^,"])A\+?(\d{3})\+?(?![^,"])/i, "A$1+"));

/** Good rows are returned even when others have problems; saving a list refuses any problem. */
export function readPriceList(csv: string, productIds: Set<string>): { rows: PriceRow[]; problems: string[] } {
  const [header = [], ...lines] = parseCsv(withFloorCodes(csv).replace(/^\uFEFF/, ""));
  const names = header.map((name) => name.trim().toLowerCase());
  const missing = COLUMNS.filter((name) => !LATER_COLUMNS.includes(name) && !names.includes(name));
  if (missing.length) return { rows: [], problems: [`The first row must have these column names too: ${missing.join(", ")}.`] };
  if (lines.length > MAX_ROWS) return { rows: [], problems: [`Use ${MAX_ROWS} rows or fewer.`] };
  const rows: PriceRow[] = [], problems: string[] = [];
  const codes = new Set<string>();
  const perProduct = new Map<string, number>();
  const cellsOf = (line: string[]) => Object.fromEntries(COLUMNS.map((name) => [name, (line[names.indexOf(name)] || "").trim()])) as Cells;
  for (const line of lines) { const { product } = cellsOf(line); perProduct.set(product, (perProduct.get(product) || 0) + 1); }
  lines.forEach((line, index) => {
    if (line.every((cell) => !cell.trim())) return;
    const cells = cellsOf(line);
    let valid = true;
    const problem = (text: string) => { valid = false; problems.push(`Row ${index + 2} ${text}.`); };
    if (Object.values(cells).some((value) => value.length > 500)) problem("has a cell that is too long");
    if (cells.product.includes("\uFFFD") || line.some((cell) => cell.includes("\uFFFD"))) problem("has letters that were damaged when saving. Save the file as CSV UTF-8");
    if (!productIds.has(cells.product)) problem(`names a product the website does not have: "${cells.product.slice(0, 80)}"`);
    else if (perProduct.get(cells.product)! > 1 && !(cells.code && cells.option)) problem("needs a code and an option, because this product has several rows");
    const code = codeId(cells.code), key = `${cells.product} ${code}`;
    if (code && codes.has(key)) problem(`repeats the code ${cells.code}`);
    if (cells.option && !/^[a-z0-9-]{1,80}$/.test(code)) problem("needs a code with only letters, numbers and dashes, or two such codes joined by " + "");
    codes.add(key);
    const amount = cells.price.replace(/^\$/, "").replace(/,(?=\d{3}(\D|$))/g, "");
    const listCents = amount ? Math.round(Number(amount) * 100) : null;
    if (listCents !== null && !(/^\d+(\.\d{1,2})?$/.test(amount) && listCents > 0 && listCents <= 100_000_000)) problem('needs a price such as 189.00, or an empty price to show "Request price"');
    const dealPercent = cells.deal ? Number(cells.deal.replace(/\s*%$/, "")) : 0;
    if (cells.deal && !(Number.isInteger(dealPercent) && dealPercent >= 1 && dealPercent <= 90)) problem("needs a whole percentage from 1 to 90 under deal, such as 15, or nothing");
    else if (cells.deal && !amount) problem("has a deal, which needs a price");
    const stock = ({ "in stock": "in-stock", "order only": "order-only", "out of stock": "out-of-stock", "": null } as Record<string, Stock | null>)[cells.stock.toLowerCase()];
    if (stock === undefined) problem('needs "in stock", "order only", "out of stock" or nothing under stock');
    if (cells.wait && stock !== "order-only") problem('has a wait time, which only belongs with "order only"');
    if (!["", "no", "yes"].includes(cells.sample.toLowerCase())) problem('needs "yes" or nothing under sample');
    if (!["", "no", "yes"].includes(cells.show.toLowerCase())) problem('needs "no" or nothing under show');
    if (cells.show.toLowerCase() === "no" && !cells.option) problem("cannot be hidden here, because it is a whole product. Hide it under Products");
    const size = readSize(cells, problem);
    if (valid) rows.push({ productId: cells.product, code: cells.code, option: cells.option, size, details: cells.details.split(";").map((detail) => detail.trim()).filter(Boolean), listCents, dealPercent, stock: stock!, wait: cells.wait, sample: cells.sample.toLowerCase() === "yes", hidden: cells.show.toLowerCase() === "no" });
  });
  return { rows, problems };
}

/** The list as a table with every column in the usual order, whatever order the spreadsheet had. */
export function priceListCells(csv = currentPriceListCsv()): Cells[] {
  const [header = [], ...lines] = parseCsv(withFloorCodes(csv).replace(/^\uFEFF/, ""));
  const names = header.map((name) => name.trim().toLowerCase());
  return lines.filter((line) => line.some((cell) => cell.trim())).map((line) => Object.fromEntries(COLUMNS.map((name) => [name, (line[names.indexOf(name)] || "").trim()])) as Cells);
}
export function writePriceList(rows: Cells[]): string {
  const cell = (value: string) => /[",\r\n]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value;
  return [COLUMNS.join(","), ...rows.map((row) => COLUMNS.map((name) => cell(row[name])).join(","))].join("\n") + "\n";
}

const STARTING_LIST = "starting-list";
const catalogIds = () => new Set(readSourceCatalog().products.map((product) => product.id));
const newestFirst = "ORDER BY created_at DESC,id DESC LIMIT 1";
export function currentPriceListId(): string { return (getDatabase().prepare(`SELECT id FROM price_lists ${newestFirst}`).get() as { id: string } | undefined)?.id ?? STARTING_LIST; }
function readList(id: string): string {
  if (id === STARTING_LIST) return startingPriceList;
  const row = getDatabase().prepare("SELECT csv FROM price_lists WHERE id=?").get(id) as { csv: string } | undefined;
  if (!row) throw new ApiError(404, "That saved copy was not found.");
  return row.csv;
}
export function currentPriceListCsv(): string { return withFloorCodes(readList(currentPriceListId())); }
let cache: { key: string; rows: PriceRow[] } | undefined;

/** The list is read again only after the store saves a new one. */
export function getPriceRows(): PriceRow[] {
  const id = currentPriceListId();
  const key = `${id}:${process.env.CATALOG_PATH || ""}`;
  if (cache?.key !== key) cache = { key, rows: readPriceList(readList(id), catalogIds()).rows };
  return cache.rows;
}

/** Lets the store look at sizes it has not agreed to sell. Only the preview on this computer obeys it, so customers never see them. */
export function showsHiddenSizes(): boolean {
  return (getDatabase().prepare("SELECT value FROM shop_settings WHERE key='show-hidden-sizes'").get() as { value: string } | undefined)?.value === "yes";
}
export function setShowsHiddenSizes(show: boolean): void {
  getDatabase().prepare("INSERT INTO shop_settings(key,value) VALUES('show-hidden-sizes',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").run(show ? "yes" : "no");
}

export function priceListSummary(): PriceListSummary {
  const rows = getPriceRows();
  const copies = getDatabase().prepare("SELECT id,note,created_at FROM price_lists ORDER BY created_at DESC,id DESC").all() as { id: string; note: string; created_at: number }[];
  return {
    rows: rows.length,
    withoutPrice: rows.filter((row) => row.listCents === null).length,
    withoutStock: rows.filter((row) => !row.stock).length,
    withoutCode: rows.filter((row) => !row.code).length,
    withoutSize: rows.filter((row) => !row.size).length,
    samples: rows.filter((row) => row.sample).length,
    hidden: rows.filter((row) => row.hidden).length,
    showHidden: showsHiddenSizes(),
    listId: currentPriceListId(),
    copies: [...copies.map(({ id, note, created_at }) => ({ id, note: note || "Spreadsheet uploaded", savedAt: created_at })), { id: STARTING_LIST, note: "Starting list", savedAt: null }],
  };
}

/** Refuses a list with any mistake, so a bad file can never change the shop. */
function checkedRows(csv: string): PriceRow[] {
  if (Buffer.byteLength(csv) > MAX_PRICE_LIST_BYTES) throw new ApiError(413, "This price list is too large.");
  const { rows, problems } = readPriceList(csv, catalogIds());
  if (!rows.length && !problems.length) problems.push("The spreadsheet has no products.");
  if (problems.length) throw new ApiError(422, `Nothing was changed. ${problems.slice(0, 5).join(" ")}${problems.length > 5 ? ` There are ${problems.length - 5} more.` : ""}`);
  return rows;
}
/** Two people, or two tabs, can never overwrite each other's changes without noticing. */
function assertCurrent(listId: string | undefined): void {
  if (listId !== undefined && listId !== currentPriceListId()) throw new ApiError(409, "The price list changed after you opened it. Reload this page and try again.");
}

const FIELDS: [string, (row: PriceRow) => string][] = [
  ["code", (row) => row.code], ["name", (row) => row.option], ["type", (row) => row.size?.cabinet?.group ?? ""], ["size", (row) => row.size ? sizeOf(row.size) : ""],
  ["price", (row) => row.listCents === null ? "" : formatMoney(row.listCents)], ["deal", (row) => row.dealPercent ? `${row.dealPercent}% off` : ""], ["stock", (row) => row.stock ? STOCK_LABELS[row.stock] : ""], ["wait", (row) => row.wait],
  ["details", (row) => row.details.join("; ")], ["drawing", (row) => row.size?.cabinet?.front.map((part) => part.join(":")).join(" ") ?? ""], ["sample", (row) => row.sample ? "yes" : "no"], ["shown to customers", (row) => row.hidden ? "no" : "yes"],
];
/** What a new list would change, for the store to read before saving it. */
export function comparePriceList(csv: string, listId?: string): PriceListChanges {
  assertCurrent(listId);
  const names = new Map(readSourceCatalog().products.map(({ id, name }) => [id, name]));
  const keyed = (rows: PriceRow[]) => new Map(rows.map((row) => [`${row.productId} ${row.option ? codeId(row.code) : ""}`, row]));
  const label = (row: PriceRow) => `${names.get(row.productId)}${row.option ? ` ${row.option}` : ""}`;
  const before = keyed(getPriceRows()), after = keyed(checkedRows(csv));
  return {
    added: [...after].filter(([key]) => !before.has(key)).map(([, row]) => label(row)),
    removed: [...before].filter(([key]) => !after.has(key)).map(([, row]) => label(row)),
    changed: [...after].flatMap(([key, row]) => {
      const old = before.get(key);
      const changes = old ? FIELDS.filter(([, read]) => read(old) !== read(row)).map(([name, read]) => `${name}: ${read(old) || "empty"} to ${read(row) || "empty"}`) : [];
      return changes.length ? [{ name: label(row), changes }] : [];
    }),
  };
}

/** The day a product's stock was checked no longer counts once another list says something else about it. */
function forgetStockChecks(db: Database, csv: string): void {
  const stockOf = (cells: Cells[]) => new Map([...Map.groupBy(cells, (row) => row.product)].map(([id, rows]) => [id, rows.map(({ code, stock, wait }) => `${code}|${stock}|${wait}`.toLowerCase()).join("\n")]));
  const before = stockOf(priceListCells()), after = stockOf(priceListCells(csv));
  const forget = db.prepare("DELETE FROM shop_settings WHERE key=?");
  for (const [id, stock] of before) if (after.get(id) !== stock) forget.run(`stock-checked:${id}`);
}

/** For use inside a transaction. Older lists stay saved, so any change can be undone. */
export function insertPriceList(db: Database, csv: string, ownerId: string, note: string): void {
  const newest = db.prepare(`SELECT created_at FROM price_lists ${newestFirst}`).get() as { created_at: number } | undefined;
  // Never earlier than the last list, so the newest one always wins.
  const now = Math.max(Date.now(), (newest?.created_at ?? 0) + 1);
  const id = randomUUID();
  forgetStockChecks(db, csv);
  db.prepare("INSERT INTO price_lists(id,csv,owner_id,created_at,note) VALUES(?,?,?,?,?)").run(id, csv, ownerId, now, note);
  db.prepare("DELETE FROM price_lists WHERE id NOT IN (SELECT id FROM price_lists ORDER BY created_at DESC,id DESC LIMIT ?)").run(SAVED_LISTS);
  db.prepare("INSERT INTO audit_events(id,owner_id,action,entity_id,details,created_at) VALUES(?,?,?,?,?,?)").run(randomUUID(), ownerId, "price-list.saved", id, JSON.stringify({ note }), now);
}
export function savePriceList(csv: string, ownerId: string, { listId, note = "Spreadsheet uploaded" }: { listId?: string; note?: string } = {}): PriceListSummary {
  checkedRows(csv);
  transaction((db) => { assertCurrent(listId); insertPriceList(db, csv, ownerId, note); });
  return priceListSummary();
}
export function restorePriceList(id: string, ownerId: string, listId?: string): PriceListSummary {
  const copy = priceListSummary().copies.find((item) => item.id === id);
  if (!copy) throw new ApiError(404, "That saved copy was not found.");
  const from = copy.savedAt ? new Date(copy.savedAt).toLocaleString("en-US", { timeZone: "America/Los_Angeles", dateStyle: "medium", timeStyle: "short" }) : "the start";
  return savePriceList(readList(id), ownerId, { listId, note: `Went back to the list from ${from}` });
}
/** The whole list with one product's rows replaced, checked but not saved. Null when nothing changed. */
export function replaceProductRows(productId: string, rows: Omit<Cells, "product">[], listId: string): string | null {
  assertCurrent(listId);
  const current = priceListCells();
  const own = rows.map((row): Cells => ({ ...row, product: productId }));
  const first = current.findIndex((row) => row.product === productId);
  const others = current.filter((row) => row.product !== productId);
  const next = writePriceList(others.toSpliced(first < 0 ? others.length : first, 0, ...own));
  if (next === writePriceList(current)) return null;
  checkedRows(next);
  return next;
}
