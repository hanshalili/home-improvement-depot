import assert from "node:assert/strict";
import { after, beforeEach, test } from "node:test";
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes, randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";
import { bootstrapOwner, OwnerBootstrapError } from "../../lib/server/bootstrap-owner";
import { closeDatabases, getDatabase } from "../../lib/server/db";
import { authenticateOwner, createSession, getSessionOwner, upsertOwner } from "../../lib/server/auth";
import { getInquiry, saveInquiry } from "../../lib/server/inquiries";

const temporary = mkdtempSync(join(tmpdir(), "hidepot-bootstrap-"));
const password = "Synthetic first owner passphrase #42";
const settings = { BOOTSTRAP_OWNER: "true", ADMIN_EMAIL: " First-Owner@Example.test ", ADMIN_PASSWORD_BASE64: Buffer.from(password).toString("base64") };
let fixture = 0;

beforeEach(() => {
  closeDatabases();
  Object.assign(process.env, {
    NODE_ENV: "test", DATABASE_PATH: join(temporary, `${++fixture}.db`),
    DATA_ENCRYPTION_KEY: randomBytes(32).toString("hex"), CATALOG_PATH: join(temporary, "catalog.json"),
  });
  writeFileSync(process.env.CATALOG_PATH!, JSON.stringify({ categories: [], products: [], collectedAt: new Date().toISOString(), sourceSite: "https://www.hidepot.net" }));
});
after(() => { closeDatabases(); rmSync(temporary, { recursive: true, force: true }); });

test("an empty owner table fails closed without explicit bootstrap and credentials", () => {
  for (const environment of [{}, { ...settings, BOOTSTRAP_OWNER: "false" }, { ...settings, ADMIN_EMAIL: "" }, { ...settings, ADMIN_PASSWORD_BASE64: "" }]) {
    assert.throws(() => bootstrapOwner(environment), OwnerBootstrapError);
    assert.equal(getDatabase().prepare("SELECT COUNT(*) AS n FROM owners").get()?.n, 0);
  }
});

test("first startup creates one normalized owner without exporting private files", () => {
  const filesBefore = readdirSync(temporary).sort();
  assert.deepEqual(bootstrapOwner(settings), { created: true });
  assert.equal(authenticateOwner("first-owner@example.test", password).email, "first-owner@example.test");
  assert.equal(getDatabase().prepare("SELECT COUNT(*) AS n FROM owners").get()?.n, 1);
  assert.ok(!JSON.stringify(getDatabase().prepare("SELECT * FROM owners").all()).includes(password));
  assert.deepEqual(readdirSync(temporary).filter((name) => !/\d+\.db(?:-wal|-shm)?$/.test(name)).sort(), filesBefore.filter((name) => !/\d+\.db(?:-wal|-shm)?$/.test(name)));
});

test("restarts never rotate an existing owner's password or invalidate sessions", () => {
  const owner = upsertOwner("existing@example.test", password);
  const token = createSession(owner.id);
  const originalHash = getDatabase().prepare("SELECT password_hash FROM owners WHERE id=?").get(owner.id)?.password_hash;
  closeDatabases();
  assert.deepEqual(bootstrapOwner({ BOOTSTRAP_OWNER: "false" }), { created: false });
  assert.deepEqual(bootstrapOwner({ ...settings, ADMIN_EMAIL: "existing@example.test", ADMIN_PASSWORD_BASE64: Buffer.from("Different synthetic password #99").toString("base64") }), { created: false });
  assert.equal(getDatabase().prepare("SELECT password_hash FROM owners WHERE id=?").get(owner.id)?.password_hash, originalHash);
  assert.equal(authenticateOwner("existing@example.test", password).id, owner.id);
  assert.equal(getSessionOwner(token)?.id, owner.id);
});

test("malformed base64, invalid UTF-8, and out-of-range passwords are rejected without an owner", () => {
  for (const encoded of ["not!base64", "YQ=", Buffer.from([0xff, ...Buffer.from(password)]).toString("base64"), Buffer.from("too short").toString("base64"), Buffer.from("x".repeat(257)).toString("base64"), "A".repeat(1401)]) {
    assert.throws(() => bootstrapOwner({ ...settings, ADMIN_PASSWORD_BASE64: encoded }), OwnerBootstrapError);
    assert.equal(getDatabase().prepare("SELECT COUNT(*) AS n FROM owners").get()?.n, 0);
  }
});

test("successful bootstrap preserves existing inquiry ciphertext and encryption key", () => {
  const saved = saveInquiry({ name: "Synthetic Customer", email: "customer@example.test", message: "Existing inquiry must survive first owner setup.", type: "quote", productIds: [], consent: true }, randomUUID());
  const ciphertext = getDatabase().prepare("SELECT encrypted_payload FROM inquiries WHERE id=?").get(saved.id)?.encrypted_payload;
  const key = process.env.DATA_ENCRYPTION_KEY;
  bootstrapOwner(settings);
  assert.equal(process.env.DATA_ENCRYPTION_KEY, key);
  assert.equal(getDatabase().prepare("SELECT encrypted_payload FROM inquiries WHERE id=?").get(saved.id)?.encrypted_payload, ciphertext);
  assert.equal(getInquiry(saved.id)?.email, "customer@example.test");
  assert.equal(getDatabase().prepare("SELECT COUNT(*) AS n FROM notification_outbox WHERE inquiry_id=?").get(saved.id)?.n, 1);
});

test("wrong inquiry encryption key stops bootstrap without changing existing data", () => {
  const saved = saveInquiry({ name: "Synthetic Customer", email: "customer@example.test", message: "Existing encrypted inquiry must remain unchanged.", type: "quote", productIds: [], consent: true }, randomUUID());
  const ciphertext = getDatabase().prepare("SELECT encrypted_payload FROM inquiries WHERE id=?").get(saved.id)?.encrypted_payload;
  const originalKey = process.env.DATA_ENCRYPTION_KEY;
  process.env.DATA_ENCRYPTION_KEY = randomBytes(32).toString("hex");
  assert.throws(() => bootstrapOwner(settings), /original inquiry encryption key/);
  assert.equal(getDatabase().prepare("SELECT COUNT(*) AS n FROM owners").get()?.n, 0);
  assert.equal(getDatabase().prepare("SELECT encrypted_payload FROM inquiries WHERE id=?").get(saved.id)?.encrypted_payload, ciphertext);
  process.env.DATA_ENCRYPTION_KEY = originalKey;
  assert.equal(getInquiry(saved.id)?.email, "customer@example.test");
});

test("service refuses to start on a fresh disk without owner bootstrap", () => {
  closeDatabases();
  const result = spawnSync(process.execPath, ["--import", "tsx", "scripts/start-service.ts"], {
    env: { ...process.env, NODE_ENV: "production", APP_ORIGIN: "http://127.0.0.1:3000", TRUST_PROXY: "false", TRUSTED_IP_HEADER: "", BOOTSTRAP_OWNER: "false", ADMIN_EMAIL: "", ADMIN_PASSWORD_BASE64: "" },
    encoding: "utf8",
    timeout: 10_000,
  });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /No owner exists/);
  assert.ok(!result.stderr.includes("Cannot find module"));
  assert.equal(getDatabase().prepare("SELECT COUNT(*) AS n FROM owners").get()?.n, 0);
});
