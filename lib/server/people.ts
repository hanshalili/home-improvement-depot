import { randomBytes, randomUUID } from "node:crypto";
import { z } from "zod";
import { hashPassword, tokenHash, type Owner } from "./auth";
import { readSourceCatalog } from "./catalog";
import { getDatabase, transaction, type Database } from "./db";
import { ApiError } from "./errors";

/** People the owner lets into the dashboard. They manage products and requests, never the owner's settings or other people. */
const INVITE_DAYS = 7;
export const inviteInput = z.object({
  name: z.string().trim().min(2, "Enter the person's name.").max(80),
  email: z.email("Enter a valid email address.").max(254).transform((value) => value.toLowerCase()),
  password: z.string().min(1, "Enter your own password.").max(256),
  code: z.string().max(40).optional(),
}).strict();

export interface Person { id: string; name: string; email: string; owner: boolean; secondStep: boolean }
export interface PeopleSummary { people: Person[]; waiting: { id: string; name: string; email: string; expiresAt: number }[]; changes: { id: string; who: string; what: string; at: number }[] }

const audit = (db: Database, by: string, action: string, entity: string, details: object, now: number) => {
  db.prepare("INSERT INTO audit_events(id,owner_id,action,entity_id,details,created_at) VALUES(?,?,?,?,?,?)").run(randomUUID(), by, action, entity, JSON.stringify(details), now);
};

/** Returns a private link for the owner to pass on. A new link for the same address replaces the earlier one. */
export function invitePerson(owner: Owner, input: { name: string; email: string }, now = Date.now()): string {
  const token = randomBytes(32).toString("base64url");
  const id = randomUUID();
  transaction((db) => {
    if (db.prepare("SELECT 1 FROM owners WHERE email=? AND role='owner'").get(input.email)) throw new ApiError(409, "That email already belongs to an owner.");
    db.prepare("DELETE FROM owner_invites WHERE email=? OR expires_at<=?").run(input.email, now);
    db.prepare("INSERT INTO owner_invites(id,token_hash,name,email,invited_by,expires_at) VALUES(?,?,?,?,?,?)").run(id, tokenHash(token), input.name, input.email, owner.id, now + INVITE_DAYS * 86_400_000);
    audit(db, owner.id, "person.invited", id, { name: input.name }, now);
  });
  return token;
}

/** The person chooses a password that nobody else sees. For someone who already has access, this is also the way back in after a lost phone. */
export function acceptInvite(token: string, password: string, now = Date.now()): { email: string } {
  const find = () => (/^[A-Za-z0-9_-]{43}$/.test(token) ? getDatabase().prepare("SELECT id,name,email FROM owner_invites WHERE token_hash=? AND expires_at>?").get(tokenHash(token), now) : undefined) as { id: string; name: string; email: string } | undefined;
  // Hashing a password is slow on purpose, so strangers without a link never get that far.
  const hash = find() ? hashPassword(password) : "";
  return transaction((db) => {
    const invite = find();
    if (!invite || !hash) throw new ApiError(410, "This invitation has expired or was already used. Ask the owner for a new link.");
    const existing = db.prepare("SELECT id,role FROM owners WHERE email=?").get(invite.email) as { id: string; role: string } | undefined;
    if (existing?.role === "owner") throw new ApiError(409, "That email already belongs to an owner.");
    const id = existing?.id || randomUUID();
    db.prepare("INSERT INTO owners(id,email,password_hash,created_at,role,name) VALUES(?,?,?,?,'member',?) ON CONFLICT(email) DO UPDATE SET password_hash=excluded.password_hash,name=excluded.name,removed_at=NULL").run(id, invite.email, hash, now, invite.name);
    signOutEverywhere(db, id);
    db.prepare("DELETE FROM owner_invites WHERE id=?").run(invite.id);
    audit(db, id, "person.joined", id, { name: invite.name }, now);
    return { email: invite.email };
  });
}

function signOutEverywhere(db: Database, id: string): void {
  for (const table of ["sessions", "owner_second_steps", "owner_backup_codes", "owner_password_resets"]) db.prepare(`DELETE FROM ${table} WHERE owner_id=?`).run(id);
}

/** Ends access at once. The name stays on earlier changes. The id may also be a waiting invitation. */
export function removePerson(owner: Owner, id: string, now = Date.now()): void {
  transaction((db) => {
    const invite = db.prepare("SELECT name FROM owner_invites WHERE id=?").get(id) as { name: string } | undefined;
    const person = db.prepare("SELECT name,email FROM owners WHERE id=? AND role='member' AND removed_at IS NULL").get(id) as { name: string; email: string } | undefined;
    if (!invite && !person) throw new ApiError(404, "That person was not found.");
    if (invite) db.prepare("DELETE FROM owner_invites WHERE id=?").run(id);
    if (person) {
      db.prepare("UPDATE owners SET removed_at=? WHERE id=?").run(now, id);
      db.prepare("DELETE FROM owner_invites WHERE email=?").run(person.email);
      signOutEverywhere(db, id);
    }
    audit(db, owner.id, "person.removed", id, { name: (person || invite)!.name }, now);
  });
}

const PHRASES: Record<string, string> = {
  "product.edited": "edited", "product.added": "added the product", "product.removed": "removed the product", "products.sheet": "uploaded a product spreadsheet", "products.sheet-undone": "undid a product spreadsheet upload", "product.visibility": "changed the visibility of", "price-list.saved": "saved the price list", "store.settings": "changed what the store promises customers", "stock.checked": "checked the stock of", "trade.declined": "declined a trade account",
  "inquiry.status": "changed the status of", "inquiry.ready": "set the pickup or delivery time of", "inquiry.ready-cleared": "removed the pickup or delivery time of", "notification.retry": "sent the alert again for",
  "person.invited": "invited", "person.joined": "joined the dashboard", "person.removed": "removed",
  "owner.login": "changed their own sign-in", "owner.password-reset": "chose a new password by email",
  "owner.second-step.on": "turned on their second sign-in step", "owner.second-step.off": "turned off their second sign-in step",
  "owner.second-step.recovered": "had their second sign-in step reset by the website manager", "owner.backup-codes": "made new backup codes",
};

export function peopleSummary(now = Date.now()): PeopleSummary {
  const db = getDatabase();
  const people = (db.prepare(`SELECT o.id,o.name,o.email,o.role,COALESCE(s.active,0) AS active FROM owners o LEFT JOIN owner_second_steps s ON s.owner_id=o.id
    WHERE o.removed_at IS NULL ORDER BY o.role DESC,o.created_at`).all() as { id: string; name: string; email: string; role: string; active: number }[])
    .map(({ id, name, email, role, active }) => ({ id, name: name || "Owner", email, owner: role === "owner", secondStep: active === 1 }));
  const waiting = (db.prepare("SELECT id,name,email,expires_at FROM owner_invites WHERE expires_at>? ORDER BY expires_at").all(now) as { id: string; name: string; email: string; expires_at: number }[]).map(({ id, name, email, expires_at }) => ({ id, name, email, expiresAt: expires_at }));
  const products = new Map(readSourceCatalog().products.map(({ id, name }) => [id, name]));
  const changes = (db.prepare(`SELECT a.id,a.action,a.entity_id,a.details,a.created_at,COALESCE(NULLIF(o.name,''),'Owner') AS who,i.reference FROM audit_events a
    LEFT JOIN owners o ON o.id=a.owner_id LEFT JOIN inquiries i ON i.id=a.entity_id ORDER BY a.created_at DESC,a.rowid DESC LIMIT 50`).all() as { id: string; action: string; entity_id: string; details: string; created_at: number; who: string; reference: string | null }[])
    .map(({ id, action, entity_id, details, created_at, who, reference }) => {
      const subject = (action.startsWith("person.") && action !== "person.joined") || action === "product.removed" ? (JSON.parse(details) as { name?: string }).name : products.get(entity_id) || reference;
      return { id, who, what: [PHRASES[action] || action.replace(/[.-]/g, " "), subject].filter(Boolean).join(" "), at: created_at };
    });
  return { people, waiting, changes };
}
