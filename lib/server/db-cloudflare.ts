import type { SQLInputValue } from "node:sqlite";
import { initializeDatabase, type Database, type DatabaseRow } from "./db";

/** Structural types keep the Node test suite independent of Cloudflare ambient types. */
type CloudflareRow = Record<string, DatabaseRow[string] | ArrayBuffer>;
export interface CloudflareSqlCursor extends Iterable<CloudflareRow> {
  toArray(): CloudflareRow[];
}
export interface CloudflareSqlStorage {
  exec(query: string, ...bindings: (string | number | null | ArrayBuffer | ArrayBufferView)[]): CloudflareSqlCursor;
}
export interface CloudflareDatabaseStorage {
  readonly sql: CloudflareSqlStorage;
  transactionSync<T>(operation: () => T): T;
}

function binding(value: SQLInputValue): string | number | null | ArrayBuffer | ArrayBufferView {
  // DO SQL numbers use JavaScript precision; silently rounding a large integer is unsafe.
  if (typeof value === "bigint") {
    if (value > BigInt(Number.MAX_SAFE_INTEGER) || value < BigInt(Number.MIN_SAFE_INTEGER)) throw new RangeError("Cloudflare SQL integers must fit JavaScript's safe integer range.");
    return Number(value);
  }
  return value;
}

/**
 * Cloudflare owns persistence, foreign keys, and connection lifecycle. Migrations and
 * application transactions use transactionSync: DO SQL forbids BEGIN/COMMIT statements.
 * https://developers.cloudflare.com/durable-objects/api/sqlite-storage-api/
 */
export function createCloudflareDatabase(storage: CloudflareDatabaseStorage): Database {
  const all = (query: string, bindings: SQLInputValue[]): DatabaseRow[] => storage.sql.exec(query, ...bindings.map(binding)).toArray().map(row =>
    Object.fromEntries(Object.entries(row).map(([key, value]) => [key, value instanceof ArrayBuffer ? new Uint8Array(value) : value])));
  const database: Database = {
    exec(query) { storage.sql.exec(query).toArray(); },
    prepare(query) {
      return {
        all(...bindings) { return all(query, bindings); },
        get(...bindings) { return all(query, bindings)[0]; },
        // Eagerly drain cursors: Cloudflare cursors held across awaits lack snapshot isolation.
        iterate(...bindings) { return all(query, bindings)[Symbol.iterator](); },
        run(...bindings) {
          all(query, bindings);
          // rowsWritten includes index updates. It is NOT SQLite's affected-row/CAS count.
          const row = all("SELECT changes() AS changes,last_insert_rowid() AS lastInsertRowid", [])[0];
          return { changes: Number(row.changes), lastInsertRowid: Number(row.lastInsertRowid) };
        },
      };
    },
    transactionSync(operation) { return storage.transactionSync(operation); },
    close() { /* The Durable Object runtime owns its storage connection. */ },
  };
  initializeDatabase(database);
  return database;
}
