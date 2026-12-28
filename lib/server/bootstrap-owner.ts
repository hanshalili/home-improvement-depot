import { randomUUID } from "node:crypto";
import { hashPassword } from "./auth";
import { transaction } from "./db";
import { decryptPrivateData } from "./privacy";

export class OwnerBootstrapError extends Error {
  constructor(message: string) { super(message); this.name = "OwnerBootstrapError"; }
}

/** Create the first owner only. Runtime secrets are never exported to files or logs. */
export function bootstrapOwner(environment: Readonly<Record<string, string | undefined>> = process.env): { created: boolean } {
  return transaction((db) => {
    // Recheck under the write lock: another startup cannot rotate the first owner.
    if (db.prepare("SELECT 1 FROM owners LIMIT 1").get()) return { created: false };
    if (environment.BOOTSTRAP_OWNER !== "true") {
      throw new OwnerBootstrapError("No owner exists. Explicit first-owner setup requires BOOTSTRAP_OWNER=true, ADMIN_EMAIL, and ADMIN_PASSWORD_BASE64.");
    }
    const email = environment.ADMIN_EMAIL?.trim().toLowerCase() || "";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
      throw new OwnerBootstrapError("First-owner setup requires a valid operator-supplied ADMIN_EMAIL.");
    }
    const encoded = environment.ADMIN_PASSWORD_BASE64 || "";
    if (!encoded || encoded.length > 1400 || !/^[A-Za-z0-9+/]+={0,2}$/.test(encoded)) {
      throw new OwnerBootstrapError("First-owner setup requires a valid base64-encoded ADMIN_PASSWORD_BASE64.");
    }
    const decoded = Buffer.from(encoded, "base64");
    const password = decoded.toString("utf8");
    if (decoded.toString("base64") !== encoded || !Buffer.from(password, "utf8").equals(decoded) || password.length < 14 || password.length > 256) {
      throw new OwnerBootstrapError("First-owner setup requires a valid UTF-8 password containing between 14 and 256 characters.");
    }
    const existing = db.prepare("SELECT encrypted_payload FROM inquiries LIMIT 1").get() as { encrypted_payload: string } | undefined;
    if (existing) {
      try { decryptPrivateData(existing.encrypted_payload); }
      catch { throw new OwnerBootstrapError("First-owner setup stopped: restore the original inquiry encryption key before continuing."); }
    }
    db.prepare("INSERT INTO owners(id,email,password_hash,created_at) VALUES(?,?,?,?)").run(randomUUID(), email, hashPassword(password), Date.now());
    return { created: true };
  });
}
