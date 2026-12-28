import { createHmac, randomBytes, randomUUID } from "node:crypto";
import { hashPassword, passwordMatches, tokenHash } from "./auth";
import { getDatabase, transaction } from "./db";
import { ApiError } from "./errors";
import { dataKey, decryptPrivateData, encryptPrivateData } from "./privacy";

export const CUSTOMER_COOKIE = "hid_customer";
export const CUSTOMER_SESSION_SECONDS = 7 * 24 * 60 * 60;
export const MAX_DISCOUNT_PERCENT = 90;
export interface Customer { id: string; name: string; email: string; discountPercent: number; createdAt: number }
interface CustomerRecord { id: string; encrypted_profile: string; password_hash: string; discount_percent: number; created_at: number }

const normalize = (email: string): string => email.trim().toLowerCase();
/** Lets us find an account by email while the address itself stays encrypted. */
const emailHash = (email: string): string => createHmac("sha256", dataKey()).update(`customer:${normalize(email)}`).digest("hex");

function toCustomer(row: CustomerRecord): Customer {
  const profile = decryptPrivateData<{ name: string; email: string }>(row.encrypted_profile);
  return { id: row.id, name: profile.name, email: profile.email, discountPercent: row.discount_percent, createdAt: row.created_at };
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
    const customer: Customer = { id: randomUUID(), name: input.name.trim(), email, discountPercent: 0, createdAt: now };
    db.prepare("INSERT INTO customers(id,email_hash,encrypted_profile,password_hash,created_at,updated_at) VALUES(?,?,?,?,?,?)")
      .run(customer.id, emailHash(email), encryptPrivateData({ name: customer.name, email }), password, now, now);
    return customer;
  });
}

export function authenticateCustomer(email: string, password: string): Customer {
  const row = getDatabase().prepare("SELECT * FROM customers WHERE email_hash=?").get(emailHash(email)) as unknown as CustomerRecord | undefined;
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
  const row = getDatabase().prepare("SELECT c.* FROM customer_sessions s JOIN customers c ON c.id=s.customer_id WHERE s.token_hash=? AND s.expires_at>?")
    .get(tokenHash(token), now) as unknown as CustomerRecord | undefined;
  return row ? toCustomer(row) : null;
}

export function deleteCustomerSession(token: string | undefined): void {
  if (token) getDatabase().prepare("DELETE FROM customer_sessions WHERE token_hash=?").run(tokenHash(token));
}

export function listCustomers(limit = 200): Customer[] {
  return (getDatabase().prepare("SELECT * FROM customers ORDER BY created_at DESC LIMIT ?").all(limit) as unknown as CustomerRecord[]).map(toCustomer);
}

export function setCustomerDiscount(customerId: string, discountPercent: number, ownerId: string): void {
  transaction((db) => {
    const now = Date.now();
    const result = db.prepare("UPDATE customers SET discount_percent=?,updated_at=? WHERE id=?").run(discountPercent, now, customerId);
    if (!Number(result.changes)) throw new ApiError(404, "That customer was not found.");
    db.prepare("INSERT INTO audit_events(id,owner_id,action,entity_id,details,created_at) VALUES(?,?,?,?,?,?)")
      .run(randomUUID(), ownerId, "customer.discount", customerId, JSON.stringify({ discountPercent }), now);
  });
}
