import { randomUUID } from "node:crypto";
import startingPriceList from "../../data/starting-price-list";
import { FRONT_KINDS, SHOP_GROUPS } from "../shop";
import type { FrontRow, ItemSize, Stock } from "../shop";
import { readSourceCatalog } from "./catalog";
import { getDatabase, transaction } from "./db";
import { ApiError } from "./errors";

export const MAX_PRICE_LIST_BYTES = 1_000_000;
const MAX_ROWS = 5000;
const SAVED_LISTS = 20;
const COLUMNS = ["product", "code", "option", "type", "width", "length", "height", "depth", "details", "drawing", "price", "stock", "wait", "sample"] as const;
type Cells = Record<(typeof COLUMNS)[number], string>;
export interface PriceRow { productId: string; code: string; option: string; size: ItemSize | null; details: string[]; listCents: number | null; stock: Stock | null; wait: string; sample: boolean }
export interface PriceListSummary { rows: number; withoutPrice: number; withoutStock: number; withoutCode: number; withoutSize: number; samples: number; savedAt: number | null }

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

/** Good rows are returned even when others have problems; saving a list refuses any problem. */
export function readPriceList(csv: string, productIds: Set<string>): { rows: PriceRow[]; problems: string[] } {
  const [header = [], ...lines] = parseCsv(csv.replace(/^\uFEFF/, ""));
  const names = header.map((name) => name.trim().toLowerCase());
  const missing = COLUMNS.filter((name) => !names.includes(name));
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
    const stock = ({ "in stock": "in-stock", "order only": "order-only", "": null } as Record<string, Stock | null>)[cells.stock.toLowerCase()];
    if (stock === undefined) problem('needs "in stock", "order only" or nothing under stock');
    if (cells.wait && stock !== "order-only") problem('has a wait time, which only belongs with "order only"');
    if (!["", "no", "yes"].includes(cells.sample.toLowerCase())) problem('needs "yes" or nothing under sample');
    const size = readSize(cells, problem);
    if (valid) rows.push({ productId: cells.product, code: cells.code, option: cells.option, size, details: cells.details.split(";").map((detail) => detail.trim()).filter(Boolean), listCents, stock: stock!, wait: cells.wait, sample: cells.sample.toLowerCase() === "yes" });
  });
  return { rows, problems };
}

const catalogIds = () => new Set(readSourceCatalog().products.map((product) => product.id));
const currentList = () => getDatabase().prepare("SELECT id,csv,created_at FROM price_lists ORDER BY created_at DESC,id DESC LIMIT 1").get() as { id: string; csv: string; created_at: number } | undefined;
const latest = () => getDatabase().prepare("SELECT id FROM price_lists ORDER BY created_at DESC,id DESC LIMIT 1").get() as { id: string } | undefined;
let cache: { id: string; rows: PriceRow[] } | undefined;

export function currentPriceListCsv(): string { return currentList()?.csv ?? startingPriceList; }

/** The list is read again only after the store saves a new one. */
export function getPriceRows(): PriceRow[] {
  const id = latest()?.id ?? `starting:${process.env.CATALOG_PATH || ""}`;
  if (cache?.id !== id) cache = { id, rows: readPriceList(currentPriceListCsv(), catalogIds()).rows };
  return cache.rows;
}

export function priceListSummary(): PriceListSummary {
  const rows = getPriceRows();
  return {
    rows: rows.length,
    withoutPrice: rows.filter((row) => row.listCents === null).length,
    withoutStock: rows.filter((row) => !row.stock).length,
    withoutCode: rows.filter((row) => !row.code).length,
    withoutSize: rows.filter((row) => !row.size).length,
    samples: rows.filter((row) => row.sample).length,
    savedAt: currentList()?.created_at ?? null,
  };
}

export function savePriceList(csv: string, ownerId: string): PriceListSummary {
  const { rows, problems } = readPriceList(csv, catalogIds());
  if (!rows.length && !problems.length) problems.push("The spreadsheet has no products.");
  if (problems.length) throw new ApiError(422, `Nothing was changed. ${problems.slice(0, 5).join(" ")}${problems.length > 5 ? ` There are ${problems.length - 5} more.` : ""}`);
  transaction((db) => {
    // Never earlier than the last list, so the newest upload always wins.
    const now = Math.max(Date.now(), (currentList()?.created_at ?? 0) + 1);
    const id = randomUUID();
    db.prepare("INSERT INTO price_lists(id,csv,owner_id,created_at) VALUES(?,?,?,?)").run(id, csv, ownerId, now);
    db.prepare("DELETE FROM price_lists WHERE id NOT IN (SELECT id FROM price_lists ORDER BY created_at DESC,id DESC LIMIT ?)").run(SAVED_LISTS);
    db.prepare("INSERT INTO audit_events(id,owner_id,action,entity_id,details,created_at) VALUES(?,?,?,?,?,?)").run(randomUUID(), ownerId, "price-list.saved", id, JSON.stringify({ rows: rows.length }), now);
  });
  return priceListSummary();
}
