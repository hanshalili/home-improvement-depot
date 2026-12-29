import { createHash, createHmac, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { renderSVG } from "uqr";
import { getDatabase, transaction, type Database } from "./db";
import { ApiError } from "./errors";
import { dataKey, decryptPrivateData, encryptPrivateData } from "./privacy";
import { clearRateLimit, consumeRateLimit } from "./security";

/** Standard authenticator codes (RFC 6238): six digits, a new one every 30 seconds. */
const STEP_MS = 30_000;
const BACKUP_CODES = 10;
const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
type Row = { encrypted_secret: string; active: number; last_counter: number };

export function base32(bytes: Uint8Array): string {
  const bits = [...bytes].map((byte) => byte.toString(2).padStart(8, "0")).join("");
  return (bits.match(/.{1,5}/g) || []).map((part) => ALPHABET[parseInt(part.padEnd(5, "0"), 2)]).join("");
}

export function codeAt(secret: Uint8Array, counter: number): string {
  const message = Buffer.alloc(8);
  message.writeBigUInt64BE(BigInt(counter));
  const hash = createHmac("sha1", secret).update(message).digest();
  const offset = hash[hash.length - 1] & 15;
  return String((hash.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}

const readRow = (ownerId: string) => getDatabase().prepare("SELECT encrypted_secret,active,last_counter FROM owner_second_steps WHERE owner_id=?").get(ownerId) as Row | undefined;
const secretOf = (row: Row) => Buffer.from(decryptPrivateData<string>(row.encrypted_secret), "hex");
// Backup codes are random, so a keyed hash is enough and a stolen database alone cannot reveal them.
const backupHash = (ownerId: string, code: string) => createHmac("sha256", dataKey()).update(`backup-code:${ownerId}:${code}`).digest("hex");

export function secondStepStatus(ownerId: string): { active: boolean; backupCodesLeft: number } {
  const active = readRow(ownerId)?.active === 1;
  const left = getDatabase().prepare("SELECT COUNT(*) AS count FROM owner_backup_codes WHERE owner_id=? AND used_at IS NULL").get(ownerId) as { count: number };
  return { active, backupCodesLeft: active ? Number(left.count) : 0 };
}

function replaceBackupCodes(db: Database, ownerId: string): string[] {
  db.prepare("DELETE FROM owner_backup_codes WHERE owner_id=?").run(ownerId);
  return Array.from({ length: BACKUP_CODES }, () => {
    const code = base32(randomBytes(7)).slice(0, 10);
    db.prepare("INSERT INTO owner_backup_codes(code_hash,owner_id,used_at) VALUES(?,?,NULL)").run(backupHash(ownerId, code), ownerId);
    return `${code.slice(0, 5)}-${code.slice(5)}`;
  });
}

const audit = (db: Database, ownerId: string, action: string, now: number) => {
  db.prepare("INSERT INTO audit_events(id,owner_id,action,entity_id,details,created_at) VALUES(?,?,?,?,?,?)").run(randomUUID(), ownerId, action, ownerId, "{}", now);
};

/** Nothing changes at sign-in until confirmSecondStep proves that the phone really works. */
export function startSecondStep(owner: { id: string; email: string }, now = Date.now()): { image: string; key: string; backupCodes: string[] } {
  if (secondStepStatus(owner.id).active) throw new ApiError(409, "The second step is already on.");
  const secret = randomBytes(20);
  const key = base32(secret);
  const backupCodes = transaction((db) => {
    db.prepare("INSERT INTO owner_second_steps(owner_id,encrypted_secret,active,last_counter,created_at) VALUES(?,?,0,0,?) ON CONFLICT(owner_id) DO UPDATE SET encrypted_secret=excluded.encrypted_secret,last_counter=0,created_at=excluded.created_at").run(owner.id, encryptPrivateData(secret.toString("hex")), now);
    return replaceBackupCodes(db, owner.id);
  });
  const name = "Home Improvement Depot";
  const link = `otpauth://totp/${encodeURIComponent(name)}:${encodeURIComponent(owner.email)}?secret=${key}&issuer=${encodeURIComponent(name)}`;
  return { image: `data:image/svg+xml;base64,${Buffer.from(renderSVG(link, { border: 2 })).toString("base64")}`, key: key.match(/.{4}/g)!.join(" "), backupCodes };
}

/** Accepts the current phone code, or the one just before or after it for a clock that is slightly off. Each works once. */
function spendPhoneCode(ownerId: string, row: Row, code: string, now: number): boolean {
  const secret = secretOf(row);
  const current = Math.floor(now / STEP_MS);
  const counter = [current - 1, current, current + 1].find((value) => value > row.last_counter && timingSafeEqual(Buffer.from(codeAt(secret, value)), Buffer.from(code)));
  if (counter === undefined) return false;
  return Number(getDatabase().prepare("UPDATE owner_second_steps SET last_counter=? WHERE owner_id=? AND last_counter<?").run(counter, ownerId, counter).changes) === 1;
}

/** Checks a phone code or a backup code. Guessing is limited even for someone who knows the password. */
export function checkSecondStep(ownerId: string, input: string, now = Date.now()): "phone" | "backup" {
  const bucket = `owner-code:${createHash("sha256").update(ownerId).digest("hex")}`;
  consumeRateLimit(bucket, 10, 15 * 60 * 1000, now);
  const row = readRow(ownerId);
  const code = input.toUpperCase().replace(/[\s-]/g, "");
  let used: "phone" | "backup" | null = null;
  if (row && /^\d{6}$/.test(code)) used = spendPhoneCode(ownerId, row, code, now) ? "phone" : null;
  else if (row?.active && /^[A-Z2-7]{10}$/.test(code)) {
    used = Number(getDatabase().prepare("UPDATE owner_backup_codes SET used_at=? WHERE code_hash=? AND owner_id=? AND used_at IS NULL").run(now, backupHash(ownerId, code), ownerId).changes) === 1 ? "backup" : null;
  }
  if (!used) throw new ApiError(401, "That code is not right. Codes change every 30 seconds and each one works once, so try the newest one.");
  clearRateLimit(bucket);
  return used;
}

/** Changes that could give someone lasting access need the code as well as the password, when the second step is on. */
export function requireCodeWhenOn(ownerId: string, code: string | undefined, now = Date.now()): void {
  if (!secondStepStatus(ownerId).active) return;
  if (!code) throw new ApiError(422, "Enter the code from your phone, or a backup code.");
  checkSecondStep(ownerId, code, now);
}

/** Turns the second step on and signs out every other device. */
export function confirmSecondStep(ownerId: string, code: string, sessionHash: string, now = Date.now()): void {
  const row = readRow(ownerId);
  if (!row || row.active) throw new ApiError(409, "Start the set-up again.");
  if (checkSecondStep(ownerId, code, now) !== "phone") throw new ApiError(422, "Enter the 6-digit code from your phone.");
  transaction((db) => {
    db.prepare("UPDATE owner_second_steps SET active=1 WHERE owner_id=?").run(ownerId);
    db.prepare("DELETE FROM sessions WHERE owner_id=? AND token_hash<>?").run(ownerId, sessionHash);
    audit(db, ownerId, "owner.second-step.on", now);
  });
}

export function newBackupCodes(ownerId: string, now = Date.now()): string[] {
  return transaction((db) => { audit(db, ownerId, "owner.backup-codes", now); return replaceBackupCodes(db, ownerId); });
}

export function turnOffSecondStep(ownerId: string, now = Date.now(), action = "owner.second-step.off"): void {
  transaction((db) => {
    db.prepare("DELETE FROM owner_second_steps WHERE owner_id=?").run(ownerId);
    db.prepare("DELETE FROM owner_backup_codes WHERE owner_id=?").run(ownerId);
    audit(db, ownerId, action, now);
  });
}
