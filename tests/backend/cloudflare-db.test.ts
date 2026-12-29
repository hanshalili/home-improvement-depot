import assert from "node:assert/strict";
import { after, test } from "node:test";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes, randomUUID } from "node:crypto";
import { createCloudflareDatabase, type CloudflareDatabaseStorage } from "../../lib/server/db-cloudflare";
import { closeDatabases, getDatabase, getNodeDatabase, initializeDatabase, runWithDatabase, transaction } from "../../lib/server/db";
import { saveInquiry, getInquiry, queryInquiries } from "../../lib/server/inquiries";
import { createSession, getSessionOwner, upsertOwner } from "../../lib/server/auth";

const connections: DatabaseSync[] = [];
const temporary = mkdtempSync(join(tmpdir(), "hidepot-cloudflare-db-"));
after(() => { closeDatabases(); for (const db of connections) db.close(); rmSync(temporary, { recursive: true, force: true }); });

/** Real SQLite with the DO transport's sync cursor/transaction contract, no cloud calls. */
function storage() {
  const db = new DatabaseSync(":memory:");
  connections.push(db);
  db.exec("PRAGMA foreign_keys=ON");
  const queries: string[] = [];
  let transactions = 0;
  let reject: ((query: string) => boolean) | undefined;
  const api: CloudflareDatabaseStorage = {
    sql: {
      exec(query, ...bindings) {
        queries.push(query);
        assert.doesNotMatch(query.trim(), /^(BEGIN|COMMIT|ROLLBACK|SAVEPOINT)\b/i, "DO SQL does not accept transaction statements");
        if (reject?.(query)) throw new Error("Injected migration failure.");
        const trimmed = query.trim().replace(/;\s*$/, "");
        const rows = trimmed.includes(";")
          ? (db.exec(query), [])
          : db.prepare(query).all(...bindings as SQLInputValue[]);
        return { toArray: () => rows, [Symbol.iterator]: () => rows[Symbol.iterator](), rowsWritten: 19 };
      },
    },
    transactionSync(operation) {
      transactions++;
      db.exec("BEGIN IMMEDIATE");
      try { const value = operation(); db.exec("COMMIT"); return value; }
      catch (error) { db.exec("ROLLBACK"); throw error; }
    },
  };
  return { api, raw: db, queries, transactions: () => transactions, failWhen: (predicate: typeof reject) => { reject = predicate; } };
}

test("Durable Object initialization applies every migration once in one transaction", () => {
  const engine = storage();
  const database = createCloudflareDatabase(engine.api);
  runWithDatabase(database, () => {
    assert.equal(getDatabase(), database);
    assert.deepEqual(database.prepare("SELECT version FROM schema_migrations ORDER BY version").all().map(row => row.version), [1, 2, 3, 4, 5, 6, 7, 8]);
    assert.ok(database.prepare("PRAGMA table_info(payment_quotes)").all().some(row => row.name === "checkout_parameters_encrypted"));
    assert.ok(database.prepare("PRAGMA table_info(notification_outbox)").all().some(row => row.name === "lease_token"));
  });
  initializeDatabase(database);
  assert.equal(engine.transactions(), 1);
  assert.ok(engine.queries.every(query => !/PRAGMA (journal_mode|busy_timeout)/i.test(query)));
});

test("migration failure rolls back every schema change and a fresh attempt can recover", () => {
  const engine = storage();
  engine.failWhen(query => query.includes("CREATE TABLE payment_quotes"));
  assert.throws(() => createCloudflareDatabase(engine.api), /Injected migration failure/);
  assert.equal(engine.raw.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE type='table'").get()?.n, 0);
  engine.failWhen(undefined);
  const database = createCloudflareDatabase(engine.api);
  assert.equal(database.prepare("SELECT COUNT(*) AS n FROM schema_migrations").get()?.n, 8);
});

test("unsupported or noncontiguous versions are rejected without modifying stored records", () => {
  for (const versions of [[1, 3], [1, 2, 3, 4, 5, 6, 7, 8, 9]]) {
    const engine = storage();
    engine.raw.exec("CREATE TABLE schema_migrations(version INTEGER PRIMARY KEY,applied_at INTEGER NOT NULL)");
    for (const version of versions) engine.raw.prepare("INSERT INTO schema_migrations VALUES(?,0)").run(version);
    assert.throws(() => createCloudflareDatabase(engine.api), /schema version is not supported/);
    assert.deepEqual(engine.raw.prepare("SELECT version FROM schema_migrations ORDER BY version").all().map(row => row.version), versions);
  }
});

test("prepared reads, snapshots and CAS counts preserve SQLite behavior rather than billed index rows", () => {
  const engine = storage();
  const database = createCloudflareDatabase(engine.api);
  database.prepare("INSERT INTO product_visibility VALUES(?,?,?)").run("cabinet", 1, 10);
  assert.equal(database.prepare("SELECT published FROM product_visibility WHERE product_id=?").get("cabinet")?.published, 1);
  assert.equal(database.prepare("SELECT * FROM product_visibility WHERE product_id=?").get("missing"), undefined);
  assert.equal(database.prepare("UPDATE product_visibility SET published=0 WHERE product_id=? AND published=1").run("cabinet").changes, 1);
  assert.equal(database.prepare("UPDATE product_visibility SET published=0 WHERE product_id=? AND published=1").run("cabinet").changes, 0);
  const snapshot = database.prepare("SELECT * FROM product_visibility").iterate();
  database.prepare("DELETE FROM product_visibility").run();
  assert.equal([...snapshot].length, 1);
  assert.equal(database.prepare("SELECT * FROM product_visibility").all().length, 0);
});

test("business transactions roll back together and foreign-key constraints remain enforced", () => {
  const engine = storage();
  const database = createCloudflareDatabase(engine.api);
  runWithDatabase(database, () => {
    assert.throws(() => transaction(db => {
      db.prepare("INSERT INTO owners(id,email,password_hash,created_at) VALUES(?,?,?,?)").run("owner", "owner@example.test", "fixture-hash", 10);
      db.prepare("INSERT INTO sessions VALUES(?,?,?,?)").run("session", "owner", 100, 10);
      throw new Error("Abort owner operation.");
    }), /Abort owner operation/);
    assert.equal(database.prepare("SELECT COUNT(*) AS n FROM owners").get()?.n, 0);
    assert.equal(database.prepare("SELECT COUNT(*) AS n FROM sessions").get()?.n, 0);
    assert.throws(() => database.prepare("INSERT INTO sessions VALUES(?,?,?,?)").run("orphan", "missing", 100, 10), /FOREIGN KEY/);
    assert.throws(() => transaction(db => {
      db.prepare("INSERT INTO product_visibility VALUES(?,?,?)").run("async", 1, 1);
      return Promise.resolve();
    }), /must complete synchronously/);
    assert.equal(database.prepare("SELECT * FROM product_visibility").all().length, 0);
    assert.throws(() => getNodeDatabase(), /native SQLite file is unavailable/);
  });
});

test("async request contexts isolate simultaneous objects, retain their own database and restore the outer scope", async () => {
  const first = createCloudflareDatabase(storage().api);
  const second = createCloudflareDatabase(storage().api);
  first.prepare("INSERT INTO product_visibility VALUES(?,?,?)").run("first", 1, 1);
  second.prepare("INSERT INTO product_visibility VALUES(?,?,?)").run("second", 1, 1);
  let release!: () => void;
  const barrier = new Promise<void>(resolve => { release = resolve; });
  const waiting = runWithDatabase(first, async () => {
    await barrier;
    assert.equal(getDatabase(), first);
    assert.equal(getDatabase().prepare("SELECT product_id FROM product_visibility").get()?.product_id, "first");
  });
  await runWithDatabase(second, async () => {
    await Promise.resolve();
    assert.equal(getDatabase(), second);
    runWithDatabase(first, () => assert.equal(getDatabase(), first));
    assert.equal(getDatabase(), second);
    release();
  });
  await waiting;
});

test("safe integer and binary bindings work while unsafe bigint values fail explicitly", () => {
  const database = createCloudflareDatabase(storage().api);
  assert.equal(database.prepare("SELECT ? AS value").get(42n)?.value, 42);
  assert.throws(() => database.prepare("SELECT ? AS value").get(BigInt(Number.MAX_SAFE_INTEGER) + 1n), /safe integer range/);
  assert.deepEqual(database.prepare("SELECT ? AS value").get(new Uint8Array([1, 2, 3]))?.value, new Uint8Array([1, 2, 3]));
});

test("existing inquiry, encrypted PII, notification and owner-session logic runs through the DO adapter", () => {
  const previous = process.env.DATA_ENCRYPTION_KEY;
  process.env.DATA_ENCRYPTION_KEY = randomBytes(32).toString("hex");
  const database = createCloudflareDatabase(storage().api);
  try {
    runWithDatabase(database, () => {
      const owner = upsertOwner("do-owner@example.test", "A fixture password for DO storage");
      const token = createSession(owner.id);
      assert.deepEqual(getSessionOwner(token), owner);
      const input = { name: "DO Fixture", email: "do-inquiry@example.test", type: "quote", message: "Please discuss cabinets for our fixture kitchen.", productIds: [], consent: true };
      const key = randomUUID();
      const inquiry = saveInquiry(input, key);
      assert.equal(saveInquiry(input, key).replayed, true);
      assert.equal(getInquiry(inquiry.id)?.email, input.email);
      assert.equal(queryInquiries({ q: input.email }).pagination.totalItems, 1);
      assert.equal(database.prepare("SELECT COUNT(*) AS n FROM notification_outbox").get()?.n, 1);
      assert.equal(database.prepare("SELECT COUNT(*) AS n FROM idempotency_keys").get()?.n, 1);
      assert.ok(!String(database.prepare("SELECT encrypted_payload FROM inquiries").get()?.encrypted_payload).includes(input.email));
    });
  } finally { if (previous === undefined) delete process.env.DATA_ENCRYPTION_KEY; else process.env.DATA_ENCRYPTION_KEY = previous; }
});

test("local Node fallback retains native SQLite and persistence without any installed cloud context", () => {
  const previous = process.env.DATABASE_PATH;
  process.env.DATABASE_PATH = join(temporary, "local.db");
  try {
    const native = getNodeDatabase();
    assert.ok(native instanceof DatabaseSync);
    assert.equal(getDatabase(), native);
    transaction(db => db.prepare("INSERT INTO product_visibility VALUES(?,?,?)").run("local", 1, 1));
    closeDatabases();
    assert.equal(getDatabase().prepare("SELECT product_id FROM product_visibility").get()?.product_id, "local");
  } finally { closeDatabases(); if (previous === undefined) delete process.env.DATABASE_PATH; else process.env.DATABASE_PATH = previous; }
});
