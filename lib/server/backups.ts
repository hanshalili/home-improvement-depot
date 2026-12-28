import { createCipheriv, createDecipheriv, randomBytes, randomUUID } from "node:crypto";
import { createReadStream, createWriteStream, existsSync } from "node:fs";
import { chmod, link, mkdir, mkdtemp, open, rm, stat } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { backup, DatabaseSync } from "node:sqlite";
import { finished, pipeline } from "node:stream/promises";
import type { Readable } from "node:stream";
import { PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { getNodeDatabase } from "./db";

const MAGIC = Buffer.from("HIDBKP01", "ascii");
const IV_BYTES = 12;
const TAG_BYTES = 16;
const HEADER_BYTES = MAGIC.length + IV_BYTES + TAG_BYTES;

export class BackupError extends Error {
  constructor(public code: "configuration" | "destination-exists" | "unsafe-destination" | "invalid-backup" | "authentication" | "invalid-database" | "data-key" | "upload", message: string) {
    super(message); this.name = "BackupError";
  }
}

interface CloudConfiguration {
  endpoint: string;
  region: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  prefix: string;
  encryptionKey: Buffer;
}

export interface BackupUpload {
  bucket: string;
  key: string;
  body: Readable;
  contentLength: number;
  contentType: "application/octet-stream";
}
export type BackupUploader = (object: BackupUpload) => Promise<void>;
export interface CloudBackupResult { configured: boolean; uploaded: boolean; key: string | null; bytes: number }
export interface CloudBackupOptions { upload?: BackupUploader; now?: () => Date; temporaryRoot?: string }
export interface RestoreBackupOptions { source: string; destination: string; backupEncryptionKey?: string; dataEncryptionKey?: string }
export interface RestoreBackupResult { destination: string; inquiries: number; integrity: "ok" }

function encryptionKey(value: string | undefined, name: string): Buffer {
  if (!value || !/^[a-fA-F0-9]{64}$/.test(value)) throw new BackupError("configuration", `${name} must contain 64 hexadecimal characters.`);
  return Buffer.from(value, "hex");
}

function cloudConfiguration(): CloudConfiguration | null {
  if (process.env.BACKUP_CLOUD_ENABLED !== "true") return null;
  const { BACKUP_S3_ENDPOINT: endpoint, BACKUP_S3_BUCKET: bucket, BACKUP_S3_ACCESS_KEY_ID: accessKeyId, BACKUP_S3_SECRET_ACCESS_KEY: secretAccessKey, BACKUP_ENCRYPTION_KEY: key, DATA_ENCRYPTION_KEY: dataKey } = process.env;
  if (!endpoint || !bucket || !accessKeyId || !secretAccessKey || !key || !dataKey) return null;
  let url: URL;
  try { url = new URL(endpoint); } catch { throw new BackupError("configuration", "Set a valid HTTPS BACKUP_S3_ENDPOINT."); }
  if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash) throw new BackupError("configuration", "The backup endpoint must use HTTPS without embedded credentials or query parameters.");
  if (!/^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/.test(bucket)) throw new BackupError("configuration", "Set a valid BACKUP_S3_BUCKET name.");
  const prefix = (process.env.BACKUP_S3_PREFIX || "hidepot").replace(/^\/+|\/+$/g, "");
  if (!/^[A-Za-z0-9_/-]{1,120}$/.test(prefix) || prefix.includes("//")) throw new BackupError("configuration", "Set a simple backup object prefix using letters, numbers, slashes, underscores, or hyphens.");
  const keyBytes = encryptionKey(key, "BACKUP_ENCRYPTION_KEY");
  if (keyBytes.equals(encryptionKey(dataKey, "DATA_ENCRYPTION_KEY"))) throw new BackupError("configuration", "BACKUP_ENCRYPTION_KEY must be different from DATA_ENCRYPTION_KEY.");
  return { endpoint: url.href, region: process.env.BACKUP_S3_REGION || "auto", bucket, accessKeyId, secretAccessKey, prefix, encryptionKey: keyBytes };
}

export function cloudBackupConfigured(): boolean { return cloudConfiguration() !== null; }

async function assertNewFile(filename: string): Promise<void> {
  try {
    const handle = await open(filename, "wx", 0o600);
    await handle.close();
  } catch (error) {
    if (typeof error === "object" && error !== null && "code" in error && error.code === "EEXIST") throw new BackupError("destination-exists", "Choose a new destination; existing files are never overwritten.");
    throw error;
  }
}

/** Stream a versioned, authenticated encrypted envelope without loading the database into memory. */
export async function encryptBackupFile(source: string, destination: string, key = process.env.BACKUP_ENCRYPTION_KEY): Promise<{ bytes: number }> {
  const keyBytes = encryptionKey(key, "BACKUP_ENCRYPTION_KEY");
  const iv = randomBytes(IV_BYTES);
  const authenticatedHeader = Buffer.concat([MAGIC, iv]);
  const cipher = createCipheriv("aes-256-gcm", keyBytes, iv);
  cipher.setAAD(authenticatedHeader);
  await assertNewFile(destination);
  try {
    const header = await open(destination, "r+");
    try { await header.write(Buffer.concat([authenticatedHeader, Buffer.alloc(TAG_BYTES)]), 0, HEADER_BYTES, 0); }
    finally { await header.close(); }
    await pipeline(createReadStream(source), cipher, createWriteStream(destination, { flags: "r+", start: HEADER_BYTES, mode: 0o600 }));
    const output = await open(destination, "r+");
    try { await output.write(cipher.getAuthTag(), 0, TAG_BYTES, MAGIC.length + IV_BYTES); }
    finally { await output.close(); }
    await chmod(destination, 0o600);
    return { bytes: (await stat(destination)).size };
  } catch (error) {
    await rm(destination, { force: true });
    throw error;
  }
}

function verifyInquiryPayload(payload: string, key: Buffer): void {
  try {
    const [version, iv, tag, encrypted] = payload.split(".");
    if (version !== "v1" || !iv || !tag || !encrypted) throw new Error("format");
    const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(iv, "base64url"));
    decipher.setAuthTag(Buffer.from(tag, "base64url"));
    JSON.parse(Buffer.concat([decipher.update(Buffer.from(encrypted, "base64url")), decipher.final()]).toString("utf8"));
  } catch { throw new BackupError("data-key", "The application data key cannot decrypt all restored inquiries. Restore the matching DATA_ENCRYPTION_KEY."); }
}

function verifyDatabase(filename: string, applicationKey?: Buffer): number {
  let database: DatabaseSync | undefined;
  try {
    database = new DatabaseSync(filename, { readOnly: true });
    const results = database.prepare("PRAGMA integrity_check").all();
    if (!results.length || results.some((row) => row.integrity_check !== "ok")) throw new Error("integrity");
    const count = Number(database.prepare("SELECT COUNT(*) AS count FROM inquiries").get()?.count || 0);
    if (applicationKey) {
      for (const row of database.prepare("SELECT encrypted_payload FROM inquiries").iterate()) verifyInquiryPayload(String(row.encrypted_payload), applicationKey);
    }
    return count;
  } catch (error) {
    if (error instanceof BackupError) throw error;
    throw new BackupError("invalid-database", "The backup is not an intact application database.");
  } finally { database?.close(); }
}

async function uploadToStorage(object: BackupUpload, config: CloudConfiguration): Promise<void> {
  const client = new S3Client({
    endpoint: config.endpoint, region: config.region,
    credentials: { accessKeyId: config.accessKeyId, secretAccessKey: config.secretAccessKey },
    forcePathStyle: true, maxAttempts: 3,
    requestChecksumCalculation: "WHEN_REQUIRED", responseChecksumValidation: "WHEN_REQUIRED",
  });
  try {
    await client.send(new PutObjectCommand({ Bucket: object.bucket, Key: object.key, Body: object.body, ContentLength: object.contentLength, ContentType: object.contentType, Metadata: { "backup-format": MAGIC.toString("ascii") } }), { abortSignal: AbortSignal.timeout(10 * 60 * 1000) });
  } finally { client.destroy(); }
}

/** Disabled/incomplete configuration causes no file creation, SDK client, or external request. */
export async function backupCloud(options: CloudBackupOptions = {}): Promise<CloudBackupResult> {
  const config = cloudConfiguration();
  if (!config) return { configured: false, uploaded: false, key: null, bytes: 0 };
  const source = resolve(/* turbopackIgnore: true */ process.env.DATABASE_PATH || "storage/hidepot.db");
  if (!existsSync(/* turbopackIgnore: true */ source)) throw new BackupError("configuration", "Create the application database before scheduling cloud backups.");
  const temporary = await mkdtemp(join(options.temporaryRoot || tmpdir(), "hidepot-cloud-backup-"));
  await chmod(temporary, 0o700);
  const snapshot = join(temporary, "snapshot.db");
  const encrypted = join(temporary, "snapshot.hidbackup");
  try {
    await assertNewFile(snapshot);
    await backup(getNodeDatabase(), snapshot);
    await chmod(snapshot, 0o600);
    verifyDatabase(snapshot);
    const { bytes } = await encryptBackupFile(snapshot, encrypted, config.encryptionKey.toString("hex"));
    const now = (options.now || (() => new Date()))();
    if (!Number.isFinite(now.getTime())) throw new BackupError("configuration", "The backup timestamp is invalid.");
    const timestamp = now.toISOString();
    const key = `${config.prefix}/${timestamp.slice(0, 10)}/hidepot-${timestamp.replace(/[:.]/g, "-")}-${randomUUID()}.hidbackup`;
    const body = createReadStream(encrypted);
    try {
      const object: BackupUpload = { bucket: config.bucket, key, body, contentLength: bytes, contentType: "application/octet-stream" };
      if (options.upload) await options.upload(object); else await uploadToStorage(object, config);
    } finally { body.destroy(); await finished(body).catch(() => undefined); }
    return { configured: true, uploaded: true, key, bytes };
  } catch (error) {
    if (error instanceof BackupError) throw error;
    throw new BackupError("upload", "Cloud backup failed. Check storage access, available disk space, and backup configuration.");
  } finally { await rm(temporary, { recursive: true, force: true }); }
}

async function decryptBackupFile(source: string, destination: string, key: Buffer): Promise<void> {
  const handle = await open(source, "r");
  const header = Buffer.alloc(HEADER_BYTES);
  try {
    const result = await handle.read(header, 0, HEADER_BYTES, 0);
    if (result.bytesRead !== HEADER_BYTES || !header.subarray(0, MAGIC.length).equals(MAGIC)) throw new BackupError("invalid-backup", "Unsupported or incomplete backup file.");
  } finally { await handle.close(); }
  const iv = header.subarray(MAGIC.length, MAGIC.length + IV_BYTES);
  const tag = header.subarray(MAGIC.length + IV_BYTES, HEADER_BYTES);
  const decipher = createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAAD(header.subarray(0, MAGIC.length + IV_BYTES));
  decipher.setAuthTag(tag);
  try {
    await pipeline(createReadStream(source, { start: HEADER_BYTES }), decipher, createWriteStream(destination, { flags: "wx", mode: 0o600 }));
  } catch { throw new BackupError("authentication", "Backup authentication failed. Check the backup key and use an intact backup file."); }
}

/** Authenticate and verify privately, then atomically publish a new file without replacing live data. */
export async function restoreBackup(options: RestoreBackupOptions): Promise<RestoreBackupResult> {
  const key = encryptionKey(options.backupEncryptionKey || process.env.BACKUP_ENCRYPTION_KEY, "BACKUP_ENCRYPTION_KEY");
  const applicationKey = encryptionKey(options.dataEncryptionKey || process.env.DATA_ENCRYPTION_KEY, "DATA_ENCRYPTION_KEY");
  if (key.equals(applicationKey)) throw new BackupError("configuration", "Use separate backup and application encryption keys.");
  if (!options.source || !options.destination) throw new BackupError("configuration", "Provide the backup file and an explicit new restore destination.");
  const source = resolve(options.source);
  const destination = resolve(options.destination);
  const liveDatabase = resolve(process.env.DATABASE_PATH || "storage/hidepot.db");
  if (destination === liveDatabase) throw new BackupError("unsafe-destination", "Restore to a new database file; the live database cannot be replaced by this command.");
  if (existsSync(destination)) throw new BackupError("destination-exists", "Choose a new restore destination; existing files are never overwritten.");
  await mkdir(dirname(destination), { recursive: true, mode: 0o700 });
  const temporary = await mkdtemp(join(dirname(destination), ".hidepot-restore-"));
  await chmod(temporary, 0o700);
  const decoded = join(temporary, "verified.db");
  try {
    await decryptBackupFile(source, decoded, key);
    const inquiries = verifyDatabase(decoded, applicationKey);
    await chmod(decoded, 0o600);
    try { await link(decoded, destination); }
    catch (error) {
      if (typeof error === "object" && error !== null && "code" in error && error.code === "EEXIST") throw new BackupError("destination-exists", "The restore destination already exists; it was not changed.");
      throw error;
    }
    return { destination, inquiries, integrity: "ok" };
  } finally { await rm(temporary, { recursive: true, force: true }); }
}
