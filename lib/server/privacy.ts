import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";

export function dataKey(): Buffer {
  const configured = process.env.DATA_ENCRYPTION_KEY;
  if (configured) {
    if (!/^[a-fA-F0-9]{64}$/.test(configured)) throw new Error("DATA_ENCRYPTION_KEY must be 64 hexadecimal characters.");
    return Buffer.from(configured, "hex");
  }
  if (process.env.NODE_ENV === "production") throw new Error("Set DATA_ENCRYPTION_KEY before accepting customer inquiries.");
  const keyPath = resolve(/* turbopackIgnore: true */ process.env.LOCAL_KEY_PATH || ".local/data-key");
  mkdirSync(dirname(keyPath), { recursive: true, mode: 0o700 });
  if (!existsSync(/* turbopackIgnore: true */ keyPath)) {
    try { writeFileSync(keyPath, randomBytes(32), { mode: 0o600, flag: "wx" }); }
    catch (error) { if (!existsSync(/* turbopackIgnore: true */ keyPath)) throw error; }
  }
  const key = readFileSync(/* turbopackIgnore: true */ keyPath);
  if (key.length !== 32) throw new Error("Invalid local encryption key.");
  return key;
}

export function encryptPrivateData(value: unknown): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", dataKey(), iv);
  const encrypted = Buffer.concat([cipher.update(JSON.stringify(value), "utf8"), cipher.final()]);
  return ["v1", iv.toString("base64url"), cipher.getAuthTag().toString("base64url"), encrypted.toString("base64url")].join(".");
}

export function decryptPrivateData<T>(value: string): T {
  const [version, iv, tag, encrypted] = value.split(".");
  if (version !== "v1" || !iv || !tag || !encrypted) throw new Error("Invalid encrypted data.");
  const decipher = createDecipheriv("aes-256-gcm", dataKey(), Buffer.from(iv, "base64url"));
  decipher.setAuthTag(Buffer.from(tag, "base64url"));
  return JSON.parse(Buffer.concat([decipher.update(Buffer.from(encrypted, "base64url")), decipher.final()]).toString("utf8")) as T;
}

/** The same protection for a file: 12 random bytes, a 16-byte seal, then the encrypted content. */
export function encryptBytes(value: Uint8Array): Buffer {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", dataKey(), iv);
  const encrypted = Buffer.concat([cipher.update(value), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), encrypted]);
}
export function decryptBytes(value: Buffer): Buffer {
  const decipher = createDecipheriv("aes-256-gcm", dataKey(), value.subarray(0, 12));
  decipher.setAuthTag(value.subarray(12, 28));
  return Buffer.concat([decipher.update(value.subarray(28)), decipher.final()]);
}
