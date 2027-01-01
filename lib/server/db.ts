import { AsyncLocalStorage } from "node:async_hooks";
import type { DatabaseSync as NativeDatabase, SQLInputValue, SQLOutputValue } from "node:sqlite";

export type DatabaseRow = Record<string, SQLOutputValue>;
export interface DatabaseStatement {
  get(...bindings: SQLInputValue[]): DatabaseRow | undefined;
  all(...bindings: SQLInputValue[]): DatabaseRow[];
  iterate(...bindings: SQLInputValue[]): IterableIterator<DatabaseRow>;
  run(...bindings: SQLInputValue[]): { changes: number | bigint; lastInsertRowid: number | bigint };
}
/** Synchronous SQL boundary shared by the local driver and Durable Object storage. */
export interface Database {
  prepare(sql: string): DatabaseStatement;
  exec(sql: string): void;
  close(): void;
  transactionSync?<T>(operation: () => T): T;
}

const databaseContext = new AsyncLocalStorage<Database>();
const databases = new Map<string, NativeDatabase>();
const initialized = new WeakSet<Database>();
let startupPause: Int32Array | undefined;

function synchronous<T>(operation: () => T): T {
  const result = operation();
  if (result !== null && (typeof result === "object" || typeof result === "function") && "then" in result && typeof result.then === "function") {
    throw new Error("Database transaction callbacks must complete synchronously.");
  }
  return result;
}

function atomic<T>(db: Database, operation: () => T): T {
  if (db.transactionSync) return db.transactionSync(() => synchronous(operation));
  db.exec("BEGIN IMMEDIATE");
  try { const result = synchronous(operation); db.exec("COMMIT"); return result; }
  catch (error) {
    try { db.exec("ROLLBACK"); } catch { /* Preserve the original transaction error. */ }
    throw error;
  }
}

function configureJournalMode(db: NativeDatabase): void {
  const deadline = Date.now() + 5000;
  for (;;) {
    try { db.exec("PRAGMA journal_mode=WAL"); return; }
    catch (error) {
      const code = typeof error === "object" && error !== null && "errcode" in error ? Number(error.errcode) & 0xff : 0;
      if ((code !== 5 && code !== 6) || Date.now() >= deadline) throw error;
      // Only local startup uses blocking waits; no shared-memory API is used at cloud import.
      startupPause ||= new Int32Array(new SharedArrayBuffer(4));
      Atomics.wait(startupPause, 0, 0, 25);
    }
  }
}

/** Node-only escape hatch for SQLite's native online-backup API. */
export function getNodeDatabase(): NativeDatabase {
  if (databaseContext.getStore()) throw new Error("A native SQLite file is unavailable in a Durable Object database context.");
  // No node:sqlite import is evaluated when a Cloudflare request supplies its database.
  const sqlite = process.getBuiltinModule?.("node:sqlite") as typeof import("node:sqlite") | undefined;
  if (!sqlite?.DatabaseSync) throw new Error("Node SQLite is unavailable. Supply a Durable Object database context before handling requests.");
  const { chmodSync, mkdirSync } = process.getBuiltinModule("node:fs");
  const { dirname, resolve } = process.getBuiltinModule("node:path");
  const filename = resolve(/* turbopackIgnore: true */ process.env.DATABASE_PATH || "storage/hidepot.db");
  const existing = databases.get(filename);
  if (existing) return existing;
  mkdirSync(dirname(filename), { recursive: true, mode: 0o700 });
  const db = new sqlite.DatabaseSync(filename);
  chmodSync(filename, 0o600);
  try {
    db.exec("PRAGMA busy_timeout=5000; PRAGMA foreign_keys=ON;");
    configureJournalMode(db);
    initializeDatabase(db);
  } catch (error) { db.close(); throw error; }
  databases.set(filename, db);
  return db;
}

export function getDatabase(): Database {
  return databaseContext.getStore() || getNodeDatabase();
}

/** Initialize once per adapter. All migration statements and version checks are atomic. */
export function initializeDatabase(db: Database): void {
  if (initialized.has(db)) return;
  atomic(db, () => {
    db.exec("CREATE TABLE IF NOT EXISTS schema_migrations (version INTEGER PRIMARY KEY, applied_at INTEGER NOT NULL)");
    const applied = db.prepare("SELECT version FROM schema_migrations ORDER BY version").all() as {version:number}[];
    if (applied.some((row, index) => row.version !== index + 1) || (applied.at(-1)?.version || 0) > 8) {
      throw new Error("The database schema version is not supported by this application.");
    }
    const version = applied.at(-1)?.version || 0;
    if (version < 1) db.exec(`
      CREATE TABLE owners (id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE COLLATE NOCASE, password_hash TEXT NOT NULL, created_at INTEGER NOT NULL);
      CREATE TABLE sessions (token_hash TEXT PRIMARY KEY, owner_id TEXT NOT NULL REFERENCES owners(id) ON DELETE CASCADE, expires_at INTEGER NOT NULL, created_at INTEGER NOT NULL);
      CREATE INDEX sessions_expiry_idx ON sessions(expires_at);
      CREATE TABLE inquiries (id TEXT PRIMARY KEY, reference TEXT NOT NULL UNIQUE, type TEXT NOT NULL CHECK(type IN ('quote','appointment','general')), status TEXT NOT NULL DEFAULT 'new' CHECK(status IN ('new','contacted','in-progress','completed','archived')), encrypted_payload TEXT NOT NULL, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
      CREATE INDEX inquiries_created_idx ON inquiries(created_at DESC);
      CREATE INDEX inquiries_status_idx ON inquiries(status,created_at DESC);
      CREATE TABLE inquiry_items (inquiry_id TEXT NOT NULL REFERENCES inquiries(id) ON DELETE CASCADE, product_id TEXT NOT NULL, product_name TEXT NOT NULL, PRIMARY KEY(inquiry_id,product_id));
      CREATE TABLE product_visibility (product_id TEXT PRIMARY KEY, published INTEGER NOT NULL CHECK(published IN (0,1)), updated_at INTEGER NOT NULL);
      CREATE TABLE rate_limits (bucket TEXT PRIMARY KEY, count INTEGER NOT NULL, resets_at INTEGER NOT NULL);
      CREATE INDEX rate_limits_expiry_idx ON rate_limits(resets_at);
      CREATE TABLE idempotency_keys (key TEXT PRIMARY KEY, body_hash TEXT NOT NULL, inquiry_id TEXT NOT NULL REFERENCES inquiries(id) ON DELETE CASCADE, created_at INTEGER NOT NULL);
      CREATE TABLE notification_outbox (id TEXT PRIMARY KEY, inquiry_id TEXT NOT NULL REFERENCES inquiries(id) ON DELETE CASCADE, state TEXT NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','sending','sent','failed')), attempts INTEGER NOT NULL DEFAULT 0, next_attempt_at INTEGER NOT NULL, last_error TEXT, created_at INTEGER NOT NULL, sent_at INTEGER);
      CREATE INDEX outbox_pending_idx ON notification_outbox(state,next_attempt_at);
      CREATE TABLE audit_events (id TEXT PRIMARY KEY, owner_id TEXT REFERENCES owners(id), action TEXT NOT NULL, entity_id TEXT NOT NULL, details TEXT NOT NULL, created_at INTEGER NOT NULL);
      INSERT INTO schema_migrations(version,applied_at) VALUES (1,unixepoch()*1000);`);
    if (version < 2) db.exec(`
      CREATE TABLE notification_outbox_v2 (
        id TEXT PRIMARY KEY,
        inquiry_id TEXT NOT NULL REFERENCES inquiries(id) ON DELETE CASCADE,
        state TEXT NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','sending','sent','failed','dead-letter')),
        attempts INTEGER NOT NULL DEFAULT 0 CHECK(attempts>=0),
        total_attempts INTEGER NOT NULL DEFAULT 0 CHECK(total_attempts>=0),
        retry_cycle INTEGER NOT NULL DEFAULT 0 CHECK(retry_cycle>=0),
        next_attempt_at INTEGER NOT NULL,
        lease_token TEXT,
        lease_expires_at INTEGER,
        last_error TEXT,
        created_at INTEGER NOT NULL,
        sent_at INTEGER
      );
      INSERT INTO notification_outbox_v2(id,inquiry_id,state,attempts,total_attempts,retry_cycle,next_attempt_at,lease_token,lease_expires_at,last_error,created_at,sent_at)
      SELECT id,inquiry_id,
        CASE WHEN state IN ('pending','failed') AND attempts>=5 THEN 'dead-letter'
             WHEN state='sending' AND attempts>=5 AND next_attempt_at<=unixepoch()*1000 THEN 'dead-letter'
             ELSE state END,
        attempts,attempts,0,next_attempt_at,
        CASE WHEN state='sending' AND NOT(attempts>=5 AND next_attempt_at<=unixepoch()*1000) THEN lower(hex(randomblob(16))) ELSE NULL END,
        CASE WHEN state='sending' AND NOT(attempts>=5 AND next_attempt_at<=unixepoch()*1000) THEN next_attempt_at ELSE NULL END,
        CASE WHEN state IN ('pending','failed','sending') AND attempts>=5 AND (state!='sending' OR next_attempt_at<=unixepoch()*1000)
          THEN 'Automatic delivery attempts exhausted. An owner must review and retry.' ELSE last_error END,
        created_at,sent_at
      FROM notification_outbox;
      DROP TABLE notification_outbox;
      ALTER TABLE notification_outbox_v2 RENAME TO notification_outbox;
      CREATE INDEX outbox_pending_idx ON notification_outbox(state,next_attempt_at);
      CREATE INDEX outbox_inquiry_idx ON notification_outbox(inquiry_id,created_at DESC,id DESC);
      CREATE TABLE notification_retry_requests (
        key TEXT PRIMARY KEY,
        notification_id TEXT NOT NULL REFERENCES notification_outbox(id) ON DELETE CASCADE,
        owner_id TEXT NOT NULL REFERENCES owners(id),
        retry_cycle INTEGER NOT NULL,
        created_at INTEGER NOT NULL
      );
      CREATE INDEX notification_retry_window_idx ON notification_retry_requests(notification_id,created_at);
      INSERT INTO schema_migrations(version,applied_at) VALUES (2,unixepoch()*1000);`);
    if (version < 3) db.exec(`
      CREATE TABLE payment_quotes (
        id TEXT PRIMARY KEY,
        inquiry_id TEXT NOT NULL REFERENCES inquiries(id),
        owner_id TEXT NOT NULL REFERENCES owners(id),
        token_hash TEXT NOT NULL UNIQUE,
        token_encrypted TEXT NOT NULL,
        amount_cents INTEGER NOT NULL CHECK(amount_cents>=50 AND amount_cents<=99999999),
        currency TEXT NOT NULL DEFAULT 'usd' CHECK(currency='usd'),
        purpose TEXT NOT NULL CHECK(purpose IN ('deposit','full')),
        description TEXT NOT NULL,
        mode TEXT NOT NULL CHECK(mode IN ('test','live')),
        status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open','checkout','paid','revoked')),
        expires_at INTEGER NOT NULL,
        created_at INTEGER NOT NULL,
        paid_at INTEGER,
        stripe_session_id TEXT UNIQUE,
        stripe_payment_id TEXT,
        session_expires_at INTEGER,
        checkout_url_encrypted TEXT,
        checkout_claim TEXT,
        checkout_claim_at INTEGER
      );
      CREATE INDEX payment_quotes_inquiry_idx ON payment_quotes(inquiry_id,created_at DESC,id DESC);
      CREATE TABLE payment_quote_requests (
        key TEXT PRIMARY KEY,
        owner_id TEXT NOT NULL REFERENCES owners(id),
        quote_id TEXT NOT NULL REFERENCES payment_quotes(id),
        body_hash TEXT NOT NULL,
        created_at INTEGER NOT NULL
      );
      CREATE TABLE payment_events (
        event_id TEXT PRIMARY KEY,
        payload_hash TEXT NOT NULL,
        event_type TEXT NOT NULL,
        quote_id TEXT REFERENCES payment_quotes(id),
        applied INTEGER NOT NULL,
        created_at INTEGER NOT NULL
      );
      INSERT INTO schema_migrations(version,applied_at) VALUES (3,unixepoch()*1000);`);
    if (version < 4) db.exec(`
      ALTER TABLE payment_quotes ADD COLUMN checkout_parameters_encrypted TEXT;
      ALTER TABLE payment_quotes ADD COLUMN checkout_started_at INTEGER;
      UPDATE payment_quotes SET checkout_started_at=COALESCE(checkout_claim_at,created_at)
        WHERE stripe_session_id IS NOT NULL OR checkout_claim IS NOT NULL;
      INSERT INTO schema_migrations(version,applied_at) VALUES (4,unixepoch()*1000);`);
    if (version < 5) db.exec(`
      CREATE TABLE customers (
        id TEXT PRIMARY KEY,
        email_hash TEXT NOT NULL UNIQUE,
        encrypted_profile TEXT NOT NULL,
        password_hash TEXT NOT NULL,
        discount_percent INTEGER NOT NULL DEFAULT 0 CHECK(discount_percent BETWEEN 0 AND 90),
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );
      CREATE INDEX customers_created_idx ON customers(created_at DESC);
      CREATE TABLE customer_sessions (token_hash TEXT PRIMARY KEY, customer_id TEXT NOT NULL REFERENCES customers(id) ON DELETE CASCADE, expires_at INTEGER NOT NULL, created_at INTEGER NOT NULL);
      CREATE INDEX customer_sessions_expiry_idx ON customer_sessions(expires_at);
      INSERT INTO schema_migrations(version,applied_at) VALUES (5,unixepoch()*1000);`);
    // customers.discount_percent always holds the percentage in use, so older code keeps charging the right price.
    if (version < 6) db.exec(`
      CREATE TABLE price_lists (id TEXT PRIMARY KEY, csv TEXT NOT NULL, owner_id TEXT NOT NULL REFERENCES owners(id), created_at INTEGER NOT NULL);
      CREATE TABLE discount_levels (id TEXT PRIMARY KEY, name TEXT NOT NULL UNIQUE COLLATE NOCASE, percent INTEGER NOT NULL CHECK(percent BETWEEN 1 AND 90), created_at INTEGER NOT NULL);
      ALTER TABLE customers ADD COLUMN level_id TEXT REFERENCES discount_levels(id);
      CREATE TABLE customer_outbox (
        id TEXT PRIMARY KEY,
        inquiry_id TEXT NOT NULL REFERENCES inquiries(id) ON DELETE CASCADE,
        state TEXT NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','sending','sent','failed','dead-letter')),
        attempts INTEGER NOT NULL DEFAULT 0 CHECK(attempts>=0),
        total_attempts INTEGER NOT NULL DEFAULT 0 CHECK(total_attempts>=0),
        next_attempt_at INTEGER NOT NULL,
        lease_token TEXT,
        lease_expires_at INTEGER,
        last_error TEXT,
        created_at INTEGER NOT NULL,
        sent_at INTEGER
      );
      CREATE INDEX customer_outbox_pending_idx ON customer_outbox(state,next_attempt_at);
      CREATE INDEX customer_outbox_inquiry_idx ON customer_outbox(inquiry_id);
      INSERT INTO schema_migrations(version,applied_at) VALUES (6,unixepoch()*1000);`);
    if (version < 7) db.exec(`
      CREATE TABLE product_edits (product_id TEXT PRIMARY KEY, name TEXT NOT NULL, description TEXT NOT NULL, images TEXT NOT NULL, updated_at INTEGER NOT NULL);
      CREATE TABLE product_photos (id TEXT PRIMARY KEY, type TEXT NOT NULL, bytes BLOB NOT NULL, created_at INTEGER NOT NULL);
      CREATE TABLE shop_settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
      ALTER TABLE price_lists ADD COLUMN note TEXT NOT NULL DEFAULT '';
      INSERT INTO schema_migrations(version,applied_at) VALUES (7,unixepoch()*1000);`);
    if (version < 8) db.exec(`
      CREATE TABLE owner_second_steps (owner_id TEXT PRIMARY KEY REFERENCES owners(id) ON DELETE CASCADE, encrypted_secret TEXT NOT NULL, active INTEGER NOT NULL CHECK(active IN (0,1)), last_counter INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL);
      CREATE TABLE owner_backup_codes (code_hash TEXT PRIMARY KEY, owner_id TEXT NOT NULL REFERENCES owners(id) ON DELETE CASCADE, used_at INTEGER);
      CREATE TABLE owner_password_resets (token_hash TEXT PRIMARY KEY, owner_id TEXT NOT NULL REFERENCES owners(id) ON DELETE CASCADE, expires_at INTEGER NOT NULL, created_at INTEGER NOT NULL);
      ALTER TABLE owners ADD COLUMN role TEXT NOT NULL DEFAULT 'owner' CHECK(role IN ('owner','member'));
      ALTER TABLE owners ADD COLUMN name TEXT NOT NULL DEFAULT '';
      ALTER TABLE owners ADD COLUMN removed_at INTEGER;
      CREATE TABLE owner_invites (id TEXT PRIMARY KEY, token_hash TEXT NOT NULL UNIQUE, name TEXT NOT NULL, email TEXT NOT NULL UNIQUE COLLATE NOCASE, invited_by TEXT NOT NULL REFERENCES owners(id), expires_at INTEGER NOT NULL);
      INSERT INTO schema_migrations(version,applied_at) VALUES (8,unixepoch()*1000);`);
    // New tables only. They keep the version number, so an older release still opens this database and undo stays easy.
    db.exec(`
      CREATE TABLE IF NOT EXISTS request_files (id TEXT PRIMARY KEY, inquiry_id TEXT REFERENCES inquiries(id) ON DELETE CASCADE, encrypted_name TEXT NOT NULL, type TEXT NOT NULL, size INTEGER NOT NULL, created_at INTEGER NOT NULL);
      CREATE INDEX IF NOT EXISTS request_files_inquiry_idx ON request_files(inquiry_id);
      CREATE TABLE IF NOT EXISTS request_file_parts (file_id TEXT NOT NULL REFERENCES request_files(id) ON DELETE CASCADE, part INTEGER NOT NULL, bytes BLOB NOT NULL, PRIMARY KEY(file_id,part));
      CREATE TABLE IF NOT EXISTS trade_requests (customer_id TEXT PRIMARY KEY REFERENCES customers(id) ON DELETE CASCADE, status TEXT NOT NULL CHECK(status IN ('pending','approved','declined')), encrypted_details TEXT NOT NULL, created_at INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS customer_signups (token_hash TEXT PRIMARY KEY, email_hash TEXT NOT NULL, encrypted_profile TEXT NOT NULL, password_hash TEXT NOT NULL, visitor_hash TEXT NOT NULL, expires_at INTEGER NOT NULL, created_at INTEGER NOT NULL);
      CREATE INDEX IF NOT EXISTS customer_signups_email_idx ON customer_signups(email_hash,created_at DESC);
      CREATE TABLE IF NOT EXISTS customer_links (token_hash TEXT PRIMARY KEY, customer_id TEXT NOT NULL REFERENCES customers(id) ON DELETE CASCADE, purpose TEXT NOT NULL CHECK(purpose IN ('password','email')), encrypted_email TEXT, expires_at INTEGER NOT NULL, created_at INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS ready_notices (inquiry_id TEXT PRIMARY KEY REFERENCES inquiries(id) ON DELETE CASCADE, details TEXT NOT NULL, created_at INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS added_products (id TEXT PRIMARY KEY, category TEXT NOT NULL, name TEXT NOT NULL, description TEXT NOT NULL, images TEXT NOT NULL, created_at INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS product_extras (product_id TEXT PRIMARY KEY, colors TEXT NOT NULL, style TEXT NOT NULL, updated_at INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS site_problems (id TEXT PRIMARY KEY, kind TEXT NOT NULL, place TEXT NOT NULL, detail TEXT NOT NULL, count INTEGER NOT NULL, first_at INTEGER NOT NULL, last_at INTEGER NOT NULL, tried_at INTEGER, emailed_at INTEGER);
      CREATE TABLE IF NOT EXISTS product_sheets (id TEXT PRIMARY KEY, csv TEXT NOT NULL, note TEXT NOT NULL, owner_id TEXT NOT NULL, created_at INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS shopify_links (id TEXT PRIMARY KEY, inquiry_id TEXT NOT NULL REFERENCES inquiries(id) ON DELETE CASCADE, draft_id TEXT NOT NULL UNIQUE, encrypted_url TEXT NOT NULL, total_cents INTEGER NOT NULL, created_at INTEGER NOT NULL);`);
  });
  initialized.add(db);
}

/** Scope all work (including awaits) to one object's storage, without a global driver switch. */
export function runWithDatabase<T>(db: Database, operation: () => T): T {
  return databaseContext.run(db, () => {
    initializeDatabase(db);
    return operation();
  });
}

export function transaction<T>(operation: (db: Database) => T): T {
  const db = getDatabase();
  return atomic(db, () => operation(db));
}

export function closeDatabases(): void {
  for (const db of databases.values()) db.close();
  databases.clear();
}
