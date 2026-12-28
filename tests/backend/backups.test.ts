import assert from "node:assert/strict";
import { after, beforeEach, test } from "node:test";
import { existsSync, mkdtempSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes, randomUUID } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import type { Readable } from "node:stream";
import { PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { closeDatabases, getDatabase } from "../../lib/server/db";
import { decryptPrivateData } from "../../lib/server/privacy";
import { saveInquiry } from "../../lib/server/inquiries";
import { backupCloud, BackupError, cloudBackupConfigured, encryptBackupFile, restoreBackup } from "../../lib/server/backups";
import type { BackupUpload } from "../../lib/server/backups";

const temporary = mkdtempSync(join(tmpdir(), "hidepot-backups-"));
const names = ["DATABASE_PATH", "DATA_ENCRYPTION_KEY", "CATALOG_PATH", "BACKUP_CLOUD_ENABLED", "BACKUP_S3_ENDPOINT", "BACKUP_S3_REGION", "BACKUP_S3_BUCKET", "BACKUP_S3_ACCESS_KEY_ID", "BACKUP_S3_SECRET_ACCESS_KEY", "BACKUP_S3_PREFIX", "BACKUP_ENCRYPTION_KEY"];
const original = Object.fromEntries(names.map((name) => [name, process.env[name]]));
let fixture = 0;
let directory = "";
let scratch = "";
let backupKey = "";
let applicationKey = "";

beforeEach(() => {
  closeDatabases();
  directory = join(temporary, String(++fixture));
  scratch = join(directory, "scratch");
  mkdirSync(scratch, { recursive: true, mode: 0o700 });
  for (const name of names) delete process.env[name];
  backupKey = randomBytes(32).toString("hex");
  applicationKey = randomBytes(32).toString("hex");
  process.env.DATABASE_PATH = join(directory, "live.db");
  process.env.DATA_ENCRYPTION_KEY = applicationKey;
  process.env.BACKUP_ENCRYPTION_KEY = backupKey;
  process.env.CATALOG_PATH = join(directory, "catalog.json");
  writeFileSync(process.env.CATALOG_PATH, JSON.stringify({ products: [], categories: [], sourceSite: "https://www.hidepot.net", collectedAt: new Date().toISOString() }));
});

after(() => {
  closeDatabases();
  for (const [name, value] of Object.entries(original)) { if (value === undefined) delete process.env[name]; else process.env[name] = value; }
  rmSync(temporary, { recursive: true, force: true });
});

function inquiry(name = "Backup Fixture") {
  return saveInquiry({ name, email: "synthetic-backup@example.test", message: "Synthetic private backup recovery fixture.", type: "quote", productIds: [], consent: true }, randomUUID());
}

function configureCloud() {
  process.env.BACKUP_CLOUD_ENABLED = "true";
  process.env.BACKUP_S3_ENDPOINT = "https://synthetic-account.r2.cloudflarestorage.com";
  process.env.BACKUP_S3_BUCKET = "synthetic-private-backups";
  process.env.BACKUP_S3_ACCESS_KEY_ID = "synthetic-access-id";
  process.env.BACKUP_S3_SECRET_ACCESS_KEY = "synthetic-secret-not-a-real-credential";
}

async function consume(object: BackupUpload): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of object.body) chunks.push(Buffer.from(chunk));
  const bytes = Buffer.concat(chunks);
  assert.equal(bytes.length, object.contentLength);
  return bytes;
}

async function encryptedFixture(): Promise<string> {
  inquiry();
  let bytes: Buffer | undefined;
  configureCloud();
  const result = await backupCloud({ temporaryRoot: scratch, upload: async (object) => { bytes = await consume(object); } });
  assert.equal(result.uploaded, true);
  const filename = join(directory, "download.hidbackup");
  writeFileSync(filename, bytes!, { mode: 0o600 });
  return filename;
}

test("disabled and incomplete cloud configuration produces no upload or temporary snapshot", async () => {
  let uploads = 0;
  const options = { temporaryRoot: scratch, upload: async () => { uploads++; } };
  assert.equal(cloudBackupConfigured(), false);
  assert.deepEqual(await backupCloud(options), { configured: false, uploaded: false, key: null, bytes: 0 });
  process.env.BACKUP_CLOUD_ENABLED = "true";
  assert.deepEqual(await backupCloud(options), { configured: false, uploaded: false, key: null, bytes: 0 });
  assert.equal(uploads, 0);
  assert.deepEqual(readdirSync(scratch), []);
  assert.equal(existsSync(process.env.DATABASE_PATH!), false);
});

test("backup configuration requires separate keys and HTTPS storage without embedded credentials", async () => {
  configureCloud();
  process.env.BACKUP_ENCRYPTION_KEY = applicationKey.toUpperCase();
  await assert.rejects(() => backupCloud({ upload: async () => { throw new Error("should not upload"); } }), (error) => error instanceof BackupError && error.code === "configuration");
  process.env.BACKUP_ENCRYPTION_KEY = backupKey;
  process.env.BACKUP_S3_ENDPOINT = "http://storage.example.test";
  assert.throws(() => cloudBackupConfigured(), /HTTPS/);
  process.env.BACKUP_S3_ENDPOINT = "https://user:secret@storage.example.test";
  assert.throws(() => cloudBackupConfigured(), /embedded credentials/);
});

test("a WAL-backed consistent snapshot is encrypted before its upload and restores every committed inquiry", async () => {
  const first = inquiry("First Private Fixture");
  inquiry("Second Private Fixture");
  assert.ok(statSync(`${process.env.DATABASE_PATH}-wal`).size > 0);
  configureCloud();
  let encrypted: Buffer | undefined;
  const result = await backupCloud({ temporaryRoot: scratch, now: () => new Date("2026-12-27T12:00:00Z"), upload: async (object) => {
    const folders = readdirSync(scratch);
    assert.equal(folders.length, 1);
    const privateDirectory = join(scratch, folders[0]);
    assert.equal(statSync(privateDirectory).mode & 0o777, 0o700);
    assert.equal(statSync(join(privateDirectory, "snapshot.db")).mode & 0o777, 0o600);
    assert.equal(statSync(join(privateDirectory, "snapshot.hidbackup")).mode & 0o777, 0o600);
    assert.equal(object.bucket, "synthetic-private-backups");
    assert.equal(object.contentType, "application/octet-stream");
    encrypted = await consume(object);
    assert.equal(encrypted.subarray(0, 8).toString("ascii"), "HIDBKP01");
    assert.equal(encrypted.includes(Buffer.from("SQLite format 3")), false);
    inquiry("Created After Snapshot");
  } });
  assert.equal(result.configured, true);
  assert.equal(result.uploaded, true);
  assert.match(result.key!, /^hidepot\/2026-12-27\/hidepot-2026-12-27T12-00-00-000Z-[a-f0-9-]+\.hidbackup$/);
  assert.equal(result.bytes, encrypted!.length);
  assert.deepEqual(readdirSync(scratch), []);
  const source = join(directory, "download.hidbackup");
  writeFileSync(source, encrypted!, { mode: 0o600 });
  const destination = join(directory, "restored.db");
  const restored = await restoreBackup({ source, destination });
  assert.deepEqual(restored, { destination, inquiries: 2, integrity: "ok" });
  assert.equal(statSync(destination).mode & 0o777, 0o600);
  const check = new DatabaseSync(destination, { readOnly: true });
  try {
    assert.equal(check.prepare("PRAGMA integrity_check").get()?.integrity_check, "ok");
    assert.equal(check.prepare("SELECT COUNT(*) AS n FROM inquiries").get()?.n, 2);
    assert.equal(check.prepare("SELECT COUNT(*) AS n FROM notification_outbox").get()?.n, 2);
    const row = check.prepare("SELECT encrypted_payload FROM inquiries WHERE id=?").get(first.id);
    assert.equal(decryptPrivateData<{ name: string }>(String(row?.encrypted_payload)).name, "First Private Fixture");
  } finally { check.close(); }
  assert.equal(getDatabase().prepare("SELECT COUNT(*) AS n FROM inquiries").get()?.n, 3);
});

test("cloud backups use unique object names even when generated at the same time", async () => {
  inquiry(); configureCloud();
  const keys: string[] = [];
  const options = { temporaryRoot: scratch, now: () => new Date("2026-12-27T12:00:00Z"), upload: async (object: BackupUpload) => { keys.push(object.key); await consume(object); } };
  await backupCloud(options); await backupCloud(options);
  assert.equal(keys.length, 2);
  assert.notEqual(keys[0], keys[1]);
  assert.deepEqual(readdirSync(scratch), []);
});

test("the S3 transport receives only an encrypted stream and a bounded request lifetime", async () => {
  inquiry(); configureCloud();
  const descriptor = Object.getOwnPropertyDescriptor(S3Client.prototype, "send");
  let calls = 0;
  Object.defineProperty(S3Client.prototype, "send", { configurable: true, writable: true, value: async (command: PutObjectCommand, options: { abortSignal?: AbortSignal }) => {
    calls++;
    assert.ok(command instanceof PutObjectCommand);
    assert.equal(command.input.Bucket, "synthetic-private-backups");
    assert.equal(command.input.Metadata?.["backup-format"], "HIDBKP01");
    assert.ok(options.abortSignal instanceof AbortSignal);
    const bytes = await consume({ bucket: command.input.Bucket!, key: command.input.Key!, body: command.input.Body as Readable, contentLength: command.input.ContentLength!, contentType: "application/octet-stream" });
    assert.equal(bytes.subarray(0, 8).toString("ascii"), "HIDBKP01");
    assert.equal(bytes.includes(Buffer.from("SQLite format 3")), false);
    return {};
  } });
  try {
    const result = await backupCloud({ temporaryRoot: scratch });
    assert.equal(result.uploaded, true);
    assert.equal(calls, 1);
  } finally {
    if (descriptor) Object.defineProperty(S3Client.prototype, "send", descriptor);
    else Reflect.deleteProperty(S3Client.prototype, "send");
  }
});

test("upload errors clean private temporary files and do not expose provider secrets", async () => {
  inquiry(); configureCloud();
  const secret = process.env.BACKUP_S3_SECRET_ACCESS_KEY!;
  await assert.rejects(() => backupCloud({ temporaryRoot: scratch, upload: async () => { throw new Error(`Synthetic provider failure containing ${secret}`); } }), (error) => error instanceof BackupError && error.code === "upload" && !error.message.includes(secret));
  assert.deepEqual(readdirSync(scratch), []);
});

test("ciphertext tampering or a wrong backup key never publishes a restore", async () => {
  const source = await encryptedFixture();
  const corrupted = readFileSync(source);
  corrupted[corrupted.length - 1] ^= 1;
  const tampered = join(directory, "tampered.hidbackup");
  writeFileSync(tampered, corrupted);
  const destination = join(directory, "should-not-exist.db");
  await assert.rejects(() => restoreBackup({ source: tampered, destination }), (error) => error instanceof BackupError && error.code === "authentication");
  assert.equal(existsSync(destination), false);
  await assert.rejects(() => restoreBackup({ source, destination, backupEncryptionKey: randomBytes(32).toString("hex") }), (error) => error instanceof BackupError && error.code === "authentication");
  assert.equal(existsSync(destination), false);
  assert.equal(readdirSync(directory).some((name) => name.startsWith(".hidepot-restore-")), false);
});

test("restoration requires the original application data key as well as the outer backup key", async () => {
  const source = await encryptedFixture();
  const destination = join(directory, "wrong-data-key.db");
  await assert.rejects(() => restoreBackup({ source, destination, dataEncryptionKey: randomBytes(32).toString("hex") }), (error) => error instanceof BackupError && error.code === "data-key");
  assert.equal(existsSync(destination), false);
  delete process.env.BACKUP_ENCRYPTION_KEY;
  await assert.rejects(() => restoreBackup({ source, destination }), (error) => error instanceof BackupError && error.code === "configuration");
  process.env.BACKUP_ENCRYPTION_KEY = backupKey;
  delete process.env.DATA_ENCRYPTION_KEY;
  await assert.rejects(() => restoreBackup({ source, destination }), (error) => error instanceof BackupError && error.code === "configuration");
});

test("restore refuses an existing destination or the live database without changing either", async () => {
  const source = await encryptedFixture();
  const destination = join(directory, "existing.db");
  const existing = Buffer.from("existing destination must survive");
  writeFileSync(destination, existing);
  await assert.rejects(() => restoreBackup({ source, destination }), (error) => error instanceof BackupError && error.code === "destination-exists");
  assert.deepEqual(readFileSync(destination), existing);
  await assert.rejects(() => restoreBackup({ source, destination: process.env.DATABASE_PATH! }), (error) => error instanceof BackupError && error.code === "unsafe-destination");
  assert.equal(getDatabase().prepare("SELECT COUNT(*) AS n FROM inquiries").get()?.n, 1);
});

test("unsupported, truncated, or authenticated non-database content is rejected", async () => {
  const source = join(directory, "invalid.hidbackup");
  writeFileSync(source, "not the backup envelope");
  const destination = join(directory, "invalid.db");
  await assert.rejects(() => restoreBackup({ source, destination }), (error) => error instanceof BackupError && error.code === "invalid-backup");
  const plaintext = join(directory, "not-a-database.txt");
  writeFileSync(plaintext, "Authenticated content still needs database integrity validation.");
  const encrypted = join(directory, "authenticated.hidbackup");
  await encryptBackupFile(plaintext, encrypted);
  await assert.rejects(() => restoreBackup({ source: encrypted, destination }), (error) => error instanceof BackupError && error.code === "invalid-database");
  assert.equal(existsSync(destination), false);
});

test("encryption refuses to overwrite an existing output and protects new files", async () => {
  const source = join(directory, "source.txt");
  const encrypted = join(directory, "encrypted.hidbackup");
  writeFileSync(source, "A synthetic private backup fixture.");
  const result = await encryptBackupFile(source, encrypted);
  assert.equal(statSync(encrypted).mode & 0o777, 0o600);
  assert.ok(result.bytes > 36);
  const original = readFileSync(encrypted);
  await assert.rejects(() => encryptBackupFile(source, encrypted), (error) => error instanceof BackupError && error.code === "destination-exists");
  assert.deepEqual(readFileSync(encrypted), original);
});
