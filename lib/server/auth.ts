import { createHash, randomBytes, randomUUID, scryptSync, timingSafeEqual } from "node:crypto";
import { getDatabase, transaction } from "./db";
import { ApiError } from "./errors";

export const SESSION_COOKIE = "hid_owner";
export const SESSION_DURATION_SECONDS = 12 * 60 * 60;
/** Anyone who can open the dashboard. A member is a person the owner invited. */
export interface Owner {id:string;email:string;role:"owner"|"member";name:string}
type OwnerRecord = Owner & {password_hash:string};
const FIELDS = "o.id,o.email,o.role,o.name";
// SQLite returns null-prototype rows; normalize values crossing the React server boundary.
const ownerFrom = ({id,email,role,name}: Owner): Owner => ({id,email,role,name});

export function hashPassword(password: string): string {
  const salt = randomBytes(16);
  const hash = scryptSync(password,salt,64,{N:32768,r:8,p:1,maxmem:64*1024*1024});
  return `scrypt$32768$8$1$${salt.toString("hex")}$${hash.toString("hex")}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [algorithm,n,r,p,salt,expected] = stored.split("$");
  if (algorithm !== "scrypt" || n !== "32768" || r !== "8" || p !== "1" || !/^[a-f0-9]{32}$/.test(salt || "") || !/^[a-f0-9]{128}$/.test(expected || "")) return false;
  const hash = scryptSync(password,Buffer.from(salt,"hex"),64,{N:32768,r:8,p:1,maxmem:64*1024*1024});
  return timingSafeEqual(hash,Buffer.from(expected,"hex"));
}

export function upsertOwner(email: string, password: string): Owner {
  const normalized = email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized) || normalized.length > 254) throw new Error("Enter a valid ADMIN_EMAIL.");
  if (password.length < 14 || password.length > 256) throw new Error("ADMIN_PASSWORD must contain between 14 and 256 characters.");
  return transaction((db) => {
    const existing = db.prepare(`SELECT ${FIELDS} FROM owners o WHERE email=?`).get(normalized) as Owner | undefined;
    const owner: Owner = {id:existing?.id || randomUUID(),email:normalized,role:"owner",name:existing?.name || ""};
    db.prepare("INSERT INTO owners(id,email,password_hash,created_at) VALUES(?,?,?,?) ON CONFLICT(email) DO UPDATE SET password_hash=excluded.password_hash,role='owner',removed_at=NULL").run(owner.id,normalized,hashPassword(password),Date.now());
    db.prepare("DELETE FROM sessions WHERE owner_id=?").run(owner.id);
    return owner;
  });
}

let dummyHash: string | undefined;
/** Checks a password in the same time whether or not the account exists. */
export function passwordMatches(password: string, stored: string | undefined): boolean {
  dummyHash ||= hashPassword(randomBytes(24).toString("hex"));
  return verifyPassword(password,stored || dummyHash) && stored !== undefined;
}

export function authenticateOwner(email: string, password: string): Owner {
  const row = getDatabase().prepare(`SELECT ${FIELDS},o.password_hash FROM owners o WHERE email=? AND removed_at IS NULL`).get(email.trim().toLowerCase()) as OwnerRecord | undefined;
  if (!passwordMatches(password,row?.password_hash) || !row) throw new ApiError(401,"The email or password is incorrect.");
  return ownerFrom(row);
}

export const tokenHash = (token: string): string => createHash("sha256").update(token).digest("hex");

export function createSession(ownerId: string, now = Date.now()): string {
  const token = randomBytes(32).toString("base64url");
  const db = getDatabase();
  db.prepare("DELETE FROM sessions WHERE expires_at<=?").run(now);
  db.prepare("INSERT INTO sessions(token_hash,owner_id,expires_at,created_at) VALUES(?,?,?,?)").run(tokenHash(token),ownerId,now+SESSION_DURATION_SECONDS*1000,now);
  return token;
}

export function getSessionOwner(token: string | undefined, now = Date.now()): Owner | null {
  if (!token || !/^[A-Za-z0-9_-]{43}$/.test(token)) return null;
  const row = getDatabase().prepare(`SELECT ${FIELDS} FROM sessions s JOIN owners o ON o.id=s.owner_id WHERE s.token_hash=? AND s.expires_at>? AND o.removed_at IS NULL`).get(tokenHash(token),now) as Owner | undefined;
  return row ? ownerFrom(row) : null;
}

export function tokenFromRequest(request: Request, name = SESSION_COOKIE): string | undefined {
  return request.headers.get("cookie")?.split(";").map((part) => part.trim()).find((part) => part.startsWith(`${name}=`))?.slice(name.length+1);
}

export function requireOwner(request: Request): Owner {
  const owner = getSessionOwner(tokenFromRequest(request));
  if (!owner) throw new ApiError(401,"Please sign in to the owner workspace.");
  return owner;
}

/** For settings that an invited person must not change. */
export function requireStoreOwner(request: Request): Owner {
  const owner = requireOwner(request);
  if (owner.role !== "owner") throw new ApiError(403,"Only the owner can change this.");
  return owner;
}

export function deleteSession(token: string | undefined): void {
  if (token) getDatabase().prepare("DELETE FROM sessions WHERE token_hash=?").run(tokenHash(token));
}
