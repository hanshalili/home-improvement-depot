import { createHash, randomBytes, randomUUID } from "node:crypto";
import { hashPassword, tokenHash, upsertOwner } from "./auth";
import { getDatabase, transaction } from "./db";
import { ApiError } from "./errors";
import { sendOwnerEmail } from "./notification-transport";
import { turnOffSecondStep } from "./second-step";

const RESET_MINUTES = 30;

/** Tells the owner about a change to their sign-in. A mail problem never undoes the change itself. */
export async function tellOwner(email: string, subject: string, text: string): Promise<boolean> {
  try { await sendOwnerEmail({ id: randomUUID(), to: email, subject, text }); return true; }
  catch { console.warn("An owner sign-in email could not be sent."); return false; }
}

/** Emails a link that works once. The caller gives the same answer whether or not the address is an owner's. */
export async function requestPasswordReset(email: string, origin: string, now = Date.now()): Promise<void> {
  const owner = getDatabase().prepare("SELECT id,email FROM owners WHERE email=? AND removed_at IS NULL").get(email.trim().toLowerCase()) as { id: string; email: string } | undefined;
  if (!owner) return;
  const token = randomBytes(32).toString("base64url");
  transaction((db) => {
    // Earlier links stay valid until they expire, so a stranger who keeps asking cannot break the one the owner just received.
    db.prepare("DELETE FROM owner_password_resets WHERE expires_at<=?").run(now);
    db.prepare("INSERT INTO owner_password_resets(token_hash,owner_id,expires_at,created_at) VALUES(?,?,?,?)").run(tokenHash(token), owner.id, now + RESET_MINUTES * 60_000, now);
  });
  // The part after # never reaches a server log.
  await tellOwner(owner.email, "Choose a new dashboard password", `Someone asked for a new password for the Home Improvement Depot dashboard.\n\nOpen this link within ${RESET_MINUTES} minutes to choose one:\n${origin}/admin/reset#${token}\n\nThe link works once. If you did not ask for this, ignore this email. Your password stays the same.`);
}

export async function completePasswordReset(token: string, password: string, now = Date.now()): Promise<void> {
  const find = () => (/^[A-Za-z0-9_-]{43}$/.test(token) ? getDatabase().prepare("SELECT r.owner_id,o.email FROM owner_password_resets r JOIN owners o ON o.id=r.owner_id WHERE r.token_hash=? AND r.expires_at>? AND o.removed_at IS NULL").get(tokenHash(token), now) : undefined) as { owner_id: string; email: string } | undefined;
  // Hashing a password is slow on purpose, so strangers without a link never get that far.
  const nextHash = find() ? hashPassword(password) : "";
  const email = transaction((db) => {
    const row = find();
    if (!row || !nextHash) throw new ApiError(410, "This link has expired or was already used. Ask for a new one on the sign-in page.");
    db.prepare("UPDATE owners SET password_hash=? WHERE id=?").run(nextHash, row.owner_id);
    db.prepare("DELETE FROM owner_password_resets WHERE owner_id=?").run(row.owner_id);
    db.prepare("DELETE FROM sessions WHERE owner_id=?").run(row.owner_id);
    db.prepare("INSERT INTO audit_events(id,owner_id,action,entity_id,details,created_at) VALUES(?,?,?,?,?,?)").run(randomUUID(), row.owner_id, "owner.password-reset", row.owner_id, "{}", now);
    return row.email;
  });
  await tellOwner(email, "Your dashboard password was changed", "The password for the Home Improvement Depot dashboard was just changed with an emailed link, and every device was signed out.\n\nIf this was not you, ask for a new password on the sign-in page right away.");
}

/**
 * The last way back in, for someone who controls the hosting account: publish with a new OWNER_RECOVERY value.
 * It turns the second step off once. With ADMIN_EMAIL and ADMIN_PASSWORD_BASE64 it also sets that password.
 */
export function recoverOwner(environment: Readonly<Record<string, string | undefined>>, now = Date.now()): boolean {
  const value = environment.OWNER_RECOVERY || "";
  if (value.length < 16) return false;
  const used = createHash("sha256").update(value).digest("hex");
  const db = getDatabase();
  if ((db.prepare("SELECT value FROM shop_settings WHERE key='owner-recovery'").get() as { value: string } | undefined)?.value === used) return false;
  if (environment.ADMIN_EMAIL && environment.ADMIN_PASSWORD_BASE64) upsertOwner(environment.ADMIN_EMAIL, Buffer.from(environment.ADMIN_PASSWORD_BASE64, "base64").toString("utf8"));
  for (const { id } of db.prepare("SELECT id FROM owners WHERE role='owner'").all() as { id: string }[]) turnOffSecondStep(id, now, "owner.second-step.recovered");
  for (const table of ["sessions", "owner_password_resets", "owner_invites"]) db.prepare(`DELETE FROM ${table}`).run();
  // Remembered last, so an interrupted recovery runs again.
  db.prepare("INSERT INTO shop_settings(key,value) VALUES('owner-recovery',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").run(used);
  return true;
}
