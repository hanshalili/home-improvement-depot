import { createHmac, randomBytes, randomUUID } from "node:crypto";
import type { TradeDetails, TradeRequest } from "../trade";
import { hashPassword, passwordMatches, tokenHash } from "./auth";
import { getDatabase, transaction } from "./db";
import type { Database } from "./db";
import { ApiError } from "./errors";
import { dataKey, decryptPrivateData, encryptPrivateData } from "./privacy";

export const CUSTOMER_COOKIE = "hid_customer";
export const CUSTOMER_SESSION_SECONDS = 7 * 24 * 60 * 60;
export const MAX_DISCOUNT_PERCENT = 90;
export interface Customer { id: string; name: string; email: string; discountPercent: number; levelId: string | null; levelName: string | null; createdAt: number; trade: TradeRequest | null }
export interface DiscountLevel { id: string; name: string; percent: number; customers: number }
interface CustomerRecord { id: string; encrypted_profile: string; password_hash: string; discount_percent: number; level_id: string | null; level_name: string | null; created_at: number; trade_status: TradeRequest["status"] | null; trade_details: string | null; trade_at: number | null }
const SELECT_CUSTOMER = "SELECT c.*,l.name AS level_name,t.status AS trade_status,t.encrypted_details AS trade_details,t.created_at AS trade_at FROM customers c LEFT JOIN discount_levels l ON l.id=c.level_id LEFT JOIN trade_requests t ON t.customer_id=c.id";

const normalize = (email: string): string => email.trim().toLowerCase();
/** Lets us find an account by email while the address itself stays encrypted. */
const emailHash = (email: string): string => createHmac("sha256", dataKey()).update(`customer:${normalize(email)}`).digest("hex");

function toCustomer(row: CustomerRecord): Customer {
  const profile = decryptPrivateData<{ name: string; email: string }>(row.encrypted_profile);
  return { id: row.id, name: profile.name, email: profile.email, discountPercent: row.discount_percent, levelId: row.level_id, levelName: row.level_name, createdAt: row.created_at, trade: row.trade_status ? { ...decryptPrivateData<TradeDetails>(row.trade_details!), status: row.trade_status, askedAt: row.trade_at! } : null };
}

/** New accounts always start at the regular price. Only the store can set a discount. */
export function createCustomer(input: { name: string; email: string; password: string }): Customer {
  const email = normalize(input.email);
  const password = hashPassword(input.password);
  return transaction((db) => {
    if (db.prepare("SELECT 1 FROM customers WHERE email_hash=?").get(emailHash(email))) {
      throw new ApiError(409, "An account with this email already exists. Please sign in.");
    }
    const now = Date.now();
    const customer: Customer = { id: randomUUID(), name: input.name.trim(), email, discountPercent: 0, levelId: null, levelName: null, createdAt: now, trade: null };
    db.prepare("INSERT INTO customers(id,email_hash,encrypted_profile,password_hash,created_at,updated_at) VALUES(?,?,?,?,?,?)")
      .run(customer.id, emailHash(email), encryptPrivateData({ name: customer.name, email }), password, now, now);
    return customer;
  });
}

export function authenticateCustomer(email: string, password: string): Customer {
  const row = getDatabase().prepare(`${SELECT_CUSTOMER} WHERE c.email_hash=?`).get(emailHash(email)) as unknown as CustomerRecord | undefined;
  if (!passwordMatches(password, row?.password_hash) || !row) throw new ApiError(401, "The email or password is incorrect.");
  return toCustomer(row);
}

export function createCustomerSession(customerId: string, now = Date.now()): string {
  const token = randomBytes(32).toString("base64url");
  const db = getDatabase();
  db.prepare("DELETE FROM customer_sessions WHERE expires_at<=?").run(now);
  db.prepare("INSERT INTO customer_sessions(token_hash,customer_id,expires_at,created_at) VALUES(?,?,?,?)")
    .run(tokenHash(token), customerId, now + CUSTOMER_SESSION_SECONDS * 1000, now);
  return token;
}

/** Reads the discount fresh on every request, so a change by the store applies right away. */
export function getSessionCustomer(token: string | undefined, now = Date.now()): Customer | null {
  if (!token || !/^[A-Za-z0-9_-]{43}$/.test(token)) return null;
  const row = getDatabase().prepare(`${SELECT_CUSTOMER} JOIN customer_sessions s ON s.customer_id=c.id WHERE s.token_hash=? AND s.expires_at>?`)
    .get(tokenHash(token), now) as unknown as CustomerRecord | undefined;
  return row ? toCustomer(row) : null;
}

export function customerOf(request: Request): Customer | null {
  return getSessionCustomer(new RegExp(`(?:^|;\\s*)${CUSTOMER_COOKIE}=([^;]*)`).exec(request.headers.get("cookie") || "")?.[1]);
}

export function deleteCustomerSession(token: string | undefined): void {
  if (token) getDatabase().prepare("DELETE FROM customer_sessions WHERE token_hash=?").run(tokenHash(token));
}

export function listCustomers(limit = 200): Customer[] {
  return (getDatabase().prepare(`${SELECT_CUSTOMER} ORDER BY COALESCE(t.status='pending',0) DESC,c.created_at DESC LIMIT ?`).all(limit) as unknown as CustomerRecord[]).map(toCustomer);
}

type Discount = { discountPercent: number } | { levelId: string };

/** Either a level's percentage or one set only for this customer. The percentage in use is always stored on the customer. */
export function setCustomerDiscount(customerId: string, discount: Discount, ownerId: string): number {
  return transaction((db) => {
    const now = Date.now();
    const levelId = "levelId" in discount ? discount.levelId : null;
    const percent = "levelId" in discount
      ? (db.prepare("SELECT percent FROM discount_levels WHERE id=?").get(discount.levelId) as { percent: number } | undefined)?.percent
      : discount.discountPercent;
    if (percent === undefined) throw new ApiError(404, "That discount level was not found.");
    const result = db.prepare("UPDATE customers SET discount_percent=?,level_id=?,updated_at=? WHERE id=?").run(percent, levelId, now, customerId);
    if (!Number(result.changes)) throw new ApiError(404, "That customer was not found.");
    // Setting a discount is how the store approves a trade account.
    if (percent > 0) db.prepare("UPDATE trade_requests SET status='approved' WHERE customer_id=?").run(customerId);
    audit(db, ownerId, "customer.discount", customerId, { discountPercent: percent, levelId }, now);
    return percent;
  });
}

export function listLevels(): DiscountLevel[] {
  return getDatabase().prepare("SELECT l.id,l.name,l.percent,COUNT(c.id) AS customers FROM discount_levels l LEFT JOIN customers c ON c.level_id=l.id GROUP BY l.id ORDER BY l.percent,l.name").all().map((row) => ({ ...row })) as unknown as DiscountLevel[];
}

export function saveLevel({ id = randomUUID(), name, percent }: { id?: string; name: string; percent: number }, ownerId: string): void {
  transaction((db) => {
    const now = Date.now();
    if (db.prepare("SELECT 1 FROM discount_levels WHERE name=? AND id!=?").get(name, id)) throw new ApiError(409, "There is already a discount level with this name.");
    db.prepare("INSERT INTO discount_levels(id,name,percent,created_at) VALUES(?,?,?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name,percent=excluded.percent").run(id, name, percent, now);
    db.prepare("UPDATE customers SET discount_percent=?,updated_at=? WHERE level_id=?").run(percent, now, id);
    audit(db, ownerId, "discount-level.saved", id, { name, percent }, now);
  });
}

export function deleteLevel(id: string, ownerId: string): void {
  transaction((db) => {
    if (db.prepare("SELECT 1 FROM customers WHERE level_id=?").get(id)) throw new ApiError(409, "Customers still use this level. Give them another discount first.");
    if (!Number(db.prepare("DELETE FROM discount_levels WHERE id=?").run(id).changes)) throw new ApiError(404, "That discount level was not found.");
    audit(db, ownerId, "discount-level.removed", id, {}, Date.now());
  });
}

function audit(db: Database, ownerId: string, action: string, entityId: string, details: Record<string, unknown>, now: number): void {
  db.prepare("INSERT INTO audit_events(id,owner_id,action,entity_id,details,created_at) VALUES(?,?,?,?,?,?)").run(randomUUID(), ownerId, action, entityId, JSON.stringify(details), now);
}
