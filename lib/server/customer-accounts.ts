import { createHmac, randomBytes } from "node:crypto";
import { hashPassword, passwordMatches, tokenHash } from "./auth";
import { addCustomer, emailHash, encryptProfile, findCustomer, normalizeEmail, toCustomer } from "./customers";
import type { Customer, CustomerProfile } from "./customers";
import { getDatabase, transaction } from "./db";
import type { Database } from "./db";
import { ApiError } from "./errors";
import { sendAccountEmail } from "./notification-transport";
import type { CustomerMail } from "./notification-transport";
import { assertGoodPassword } from "./password-check";
import { dataKey, decryptPrivateData, encryptPrivateData } from "./privacy";
import { runtimeConfiguration } from "./runtime-config";
import { consumeRateLimit, loginAccountBucket } from "./security";

const HOUR = 60 * 60 * 1000, SIGNUP_HOURS = 24, RESET_MINUTES = 30;
const STORE = "Home Improvement Depot";
const CONTACT = "Questions? Reply to this email or call (760) 688-4868.";
const newToken = () => randomBytes(32).toString("base64url");
const validToken = (token: string) => /^[A-Za-z0-9_-]{43}$/.test(token);
const sameVisitor = (visitor: string) => createHmac("sha256", dataKey()).update(`signup-visitor:${visitor}`).digest("hex");
const expired = () => new ApiError(410, "This link has expired or was already used. Please ask for a new one.");
interface Signup { token_hash: string; email_hash: string; encrypted_profile: string; password_hash: string; visitor_hash: string }

/**
 * One address gets only a few of our emails an hour. Each kind counts by itself and mostly by who asks (`from`), so a
 * stranger who keeps asking does not use up what the customer needs.
 */
function limitMail(email: string, kind: "signup" | "reset" | "change", from: string): void {
  const address = `mail-${kind}:${loginAccountBucket(email, "customer")}`;
  consumeRateLimit(`${address}:${from}`, 4, HOUR);
  consumeRateLimit(address, 12, HOUR);
}
/** Checking a password is slow on purpose, and the whole website shares one computer. Dashboard sign-in is not counted here. */
const limitHashing = () => consumeRateLimit("customer-passwords", 90, 60_000);

async function mail(to: string, subject: string, text: string): Promise<CustomerMail | undefined> {
  try { return await sendAccountEmail({ to, subject, text: `${text}\n\n${CONTACT}` }); }
  catch {
    console.warn("A customer account email could not be sent.");
    throw new ApiError(503, "We could not send the email. Please try again in a few minutes.");
  }
}
/** Tells the customer about a change that is already saved, so a mail problem never undoes it. */
async function notice(to: string, subject: string, text: string): Promise<void> { try { await mail(to, subject, text); } catch { /* Already logged. */ } }

const confirmMail = (email: string, token: string) => mail(email, "Confirm your email", `Please confirm this email address to finish your ${STORE} account.\n\nOpen this link within ${SIGNUP_HOURS} hours:\n${runtimeConfiguration().origin}/account/confirm#${token}\n\nIf you did not ask for an account, ignore this email. Nothing is created without this link.`);

/**
 * Nothing becomes an account until the link in the email is used. An address that already has an account gets a
 * different email but the same answer on the page, so the form never tells a stranger who has an account.
 */
export async function startSignup(input: CustomerProfile & { password: string }, visitor: string, from: string, now = Date.now()): Promise<CustomerMail | undefined> {
  const email = normalizeEmail(input.email);
  limitMail(email, "signup", from);
  limitHashing();
  await assertGoodPassword(input.password, email);
  const password = hashPassword(input.password), token = newToken();
  if (findCustomer("email", email)) {
    const { origin } = runtimeConfiguration();
    return mail(email, "You already have an account", `Someone tried to create a ${STORE} account with this email address, but you already have one.\n\nSign in: ${origin}/account\nForgot your password? ${origin}/account/forgot\n\nIf this was not you, ignore this email. Nothing changed.`);
  }
  transaction((db) => {
    db.prepare("DELETE FROM customer_signups WHERE expires_at<=?").run(now);
    db.prepare("INSERT INTO customer_signups(token_hash,email_hash,encrypted_profile,password_hash,visitor_hash,expires_at,created_at) VALUES(?,?,?,?,?,?,?)")
      .run(tokenHash(token), emailHash(email), encryptProfile({ ...input, email }), password, sameVisitor(visitor), now + SIGNUP_HOURS * HOUR, now);
  });
  return confirmMail(email, token);
}

/**
 * The browser that filled in the form only needs the link. Any other browser also needs the password, so nobody can
 * get an account ready under someone else's address and wait for that person to open the link.
 */
export function confirmSignup(token: string, visitor: string, password: string | undefined, now = Date.now()): string {
  const find = () => validToken(token) ? getDatabase().prepare("SELECT * FROM customer_signups WHERE token_hash=? AND expires_at>?").get(tokenHash(token), now) as unknown as Signup | undefined : undefined;
  const signup = find();
  if (!signup) throw expired();
  if (signup.visitor_hash !== sameVisitor(visitor)) {
    if (!password) throw new ApiError(403, "Enter the password you chose to finish.", { password: ["Enter the password you chose to finish."] });
    consumeRateLimit(`confirm:${signup.token_hash}`, 10, HOUR);
    limitHashing();
    if (!passwordMatches(password, signup.password_hash)) throw new ApiError(403, "That is not the password you chose. Try again, or create the account again.", { password: ["That is not the password you chose. Try again, or create the account again."] });
  }
  return transaction((db) => {
    if (!find()) throw expired();
    if (db.prepare("SELECT 1 FROM customers WHERE email_hash=?").get(signup.email_hash)) throw new ApiError(409, "This email is already confirmed. Please sign in.");
    db.prepare("DELETE FROM customer_signups WHERE email_hash=?").run(signup.email_hash);
    return addCustomer(db, decryptPrivateData<CustomerProfile>(signup.encrypted_profile), signup.password_hash, now);
  });
}

/** An address that was never confirmed gets the same answer as a wrong password, so nobody can find out which emails have an account. */
export function signInCustomer(email: string, password: string): Customer {
  limitHashing();
  const row = findCustomer("email", email);
  if (!passwordMatches(password, row?.password_hash) || !row) throw new ApiError(401, "The email or password is incorrect. If you just registered, open the link in our email first.");
  return toCustomer(row);
}

function addLink(customerId: string, purpose: "password" | "email", minutes: number, email: string | null, now: number): string {
  const token = newToken();
  transaction((db) => {
    db.prepare("DELETE FROM customer_links WHERE expires_at<=?").run(now);
    db.prepare("INSERT INTO customer_links(token_hash,customer_id,purpose,encrypted_email,expires_at,created_at) VALUES(?,?,?,?,?,?)").run(tokenHash(token), customerId, purpose, email && encryptPrivateData(email), now + minutes * 60_000, now);
  });
  return token;
}
function findLink(token: string, purpose: "password" | "email", now: number) {
  return validToken(token) ? getDatabase().prepare("SELECT customer_id,encrypted_email FROM customer_links WHERE token_hash=? AND purpose=? AND expires_at>?").get(tokenHash(token), purpose, now) as { customer_id: string; encrypted_email: string | null } | undefined : undefined;
}
const emailOf = (customerId: string): string => toCustomer(findCustomer("id", customerId)!).email;

/** The caller gives the same answer whether or not the address has an account. */
export async function requestCustomerReset(email: string, from: string, now = Date.now()): Promise<CustomerMail | undefined> {
  limitMail(email, "reset", from);
  const row = findCustomer("email", email);
  if (!row) return;
  const token = addLink(row.id, "password", RESET_MINUTES, null, now);
  try {
    return await mail(normalizeEmail(email), "Choose a new password", `Someone asked for a new password for your ${STORE} account.\n\nOpen this link within ${RESET_MINUTES} minutes to choose one:\n${runtimeConfiguration().origin}/account/reset#${token}\n\nThe link works once. If you did not ask for this, ignore this email. Your password stays the same.`);
  } catch { /* An error here would show that the address has an account. */ }
}

function savePassword(db: Database, customerId: string, hash: string, keepSession: string | null, now: number): void {
  db.prepare("UPDATE customers SET password_hash=?,updated_at=? WHERE id=?").run(hash, now, customerId);
  db.prepare("DELETE FROM customer_links WHERE customer_id=?").run(customerId);
  db.prepare("DELETE FROM customer_sessions WHERE customer_id=? AND token_hash!=?").run(customerId, keepSession ?? "");
}
const passwordNotice = (email: string) => notice(email, "Your password was changed", `The password for your ${STORE} account was just changed, and other devices were signed out.\n\nIf this was not you, choose a new password right away: ${runtimeConfiguration().origin}/account/forgot`);

export async function completeCustomerReset(token: string, password: string, now = Date.now()): Promise<void> {
  const link = findLink(token, "password", now);
  if (!link) throw expired();
  const email = emailOf(link.customer_id);
  await assertGoodPassword(password, email);
  const hash = hashPassword(password);
  transaction((db) => {
    if (!findLink(token, "password", now)) throw expired();
    savePassword(db, link.customer_id, hash, null, now);
  });
  await passwordNotice(email);
}

/** Every change that could lock the customer out asks for the password again. */
function assertOwnPassword(customer: Customer, password: string): void {
  consumeRateLimit(`customer-check:${customer.id}`, 10, 15 * 60 * 1000);
  limitHashing();
  if (!passwordMatches(password, findCustomer("id", customer.id)?.password_hash)) throw new ApiError(403, "Your current password is not correct.", { currentPassword: ["Your current password is not correct."] });
}

export function changeDetails(customer: Customer, { name, phone }: { name: string; phone: string }): void {
  transaction((db) => {
    // Read again here, so an email that was confirmed a moment ago is not put back.
    const row = findCustomer("id", customer.id);
    if (row) db.prepare("UPDATE customers SET encrypted_profile=?,updated_at=? WHERE id=?").run(encryptProfile({ name, phone, email: toCustomer(row).email }), Date.now(), customer.id);
  });
}

export async function changeCustomerPassword(customer: Customer, current: string, next: string, session: string): Promise<void> {
  assertOwnPassword(customer, current);
  const before = findCustomer("id", customer.id)!.password_hash;
  await assertGoodPassword(next, customer.email);
  const hash = hashPassword(next);
  transaction((db) => {
    // The leak check takes a moment. A password that was reset meanwhile must win.
    if (findCustomer("id", customer.id)?.password_hash !== before) throw new ApiError(409, "Your password was changed a moment ago. Please sign in again.");
    savePassword(db, customer.id, hash, tokenHash(session), Date.now());
  });
  await passwordNotice(customer.email);
}

/** The old address stays in use until the new one is confirmed. */
export async function requestEmailChange(customer: Customer, email: string, password: string, from: string, now = Date.now()): Promise<CustomerMail | undefined> {
  assertOwnPassword(customer, password);
  const next = normalizeEmail(email);
  if (next === customer.email) throw new ApiError(422, "This is already your email address.", { email: ["This is already your email address."] });
  limitMail(next, "change", from);
  if (findCustomer("email", next)) return mail(next, "This email already has an account", `Someone tried to move another ${STORE} account to this email address, but it already has an account of its own. Nothing changed.`);
  const token = addLink(customer.id, "email", SIGNUP_HOURS * 60, next, now);
  return mail(next, "Confirm your new email", `Please confirm this address as the new email for your ${STORE} account.\n\nOpen this link within ${SIGNUP_HOURS} hours:\n${runtimeConfiguration().origin}/account/email#${token}\n\nIf you did not ask for this, ignore this email. Nothing changes without this link.`);
}

/** Only the account's owner can finish: signed in, or with the password. A stranger's click cannot tie their address to someone's account. */
export async function completeEmailChange(token: string, signedIn: Customer | null, password: string | undefined, now = Date.now()): Promise<void> {
  const link = findLink(token, "email", now);
  if (!link) throw expired();
  if (signedIn?.id !== link.customer_id) {
    if (!password) throw new ApiError(403, "Enter your password to finish.", { password: ["Enter your password to finish."] });
    consumeRateLimit(`customer-check:${link.customer_id}`, 10, 15 * 60 * 1000);
    limitHashing();
    if (!passwordMatches(password, findCustomer("id", link.customer_id)?.password_hash)) throw new ApiError(403, "Your current password is not correct.", { password: ["Your current password is not correct."] });
  }
  const before = transaction((db) => {
    const link = findLink(token, "email", now);
    if (!link) throw expired();
    const next = decryptPrivateData<string>(link.encrypted_email!), customer = toCustomer(findCustomer("id", link.customer_id)!);
    if (findCustomer("email", next)) throw new ApiError(409, "This email already has an account of its own. Your account keeps its old email.");
    db.prepare("UPDATE customers SET email_hash=?,encrypted_profile=?,updated_at=? WHERE id=?").run(emailHash(next), encryptProfile({ name: customer.name, phone: customer.phone, email: next }), now, customer.id);
    db.prepare("DELETE FROM customer_links WHERE customer_id=?").run(customer.id);
    return customer.email;
  });
  await notice(before, "Your email address was changed", `The email address of your ${STORE} account was just changed, so this address no longer signs in.\n\nIf this was not you, please call us right away.`);
}

/** Removes the account with its discount, trade request and sign-ins. Requests already sent to the store stay with the store. */
export async function deleteCustomer(customer: Customer, password: string): Promise<void> {
  assertOwnPassword(customer, password);
  getDatabase().prepare("DELETE FROM customers WHERE id=?").run(customer.id);
  await notice(customer.email, "Your account was deleted", `Your ${STORE} account was deleted, as you asked.`);
}
