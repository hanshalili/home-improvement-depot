import assert from "node:assert/strict";
import { test } from "node:test";
import { randomBytes } from "node:crypto";
import { build } from "esbuild";
import { convertV4MiniflareOptions, Miniflare } from "miniflare";

test("real workerd SQLite DO supports schema4, rollback/CAS, encrypted records and awaited request context", { timeout: 30_000 }, async () => {
  const bundle = await build({
    stdin: {
      resolveDir: process.cwd(), loader: "ts", sourcefile: "cloudflare-database-smoke.ts",
      contents: `
        import { Buffer } from "node:buffer";
        import { createCloudflareDatabase } from "./lib/server/db-cloudflare";
        import { getDatabase, runWithDatabase, transaction } from "./lib/server/db";
        import { encryptPrivateData, decryptPrivateData } from "./lib/server/privacy";
        import { attachUploads, readUpload, saveUpload } from "./lib/server/uploads";
        globalThis.Buffer = Buffer;
        export class DatabaseObject {
          constructor(ctx, env) {
            this.db = createCloudflareDatabase(ctx.storage);
            this.env = env;
          }
          async fetch(request) {
            return runWithDatabase(this.db, async () => {
              process.env.DATA_ENCRYPTION_KEY = this.env.DATA_ENCRYPTION_KEY;
              await Promise.resolve();
              const db = getDatabase();
              if (db !== this.db) throw new Error("Request lost its Durable Object database context.");
              const name = new URL(request.url).searchParams.get("name");
              db.prepare("INSERT INTO product_visibility VALUES(?,?,?) ON CONFLICT(product_id) DO NOTHING").run(name,1,1);
              const changed = db.prepare("UPDATE product_visibility SET published=0 WHERE product_id=? AND published=1").run(name).changes;
              const replayed = db.prepare("UPDATE product_visibility SET published=0 WHERE product_id=? AND published=1").run(name).changes;
              try {
                transaction(connection => {
                  connection.prepare("INSERT INTO product_visibility VALUES(?,?,?)").run("rollback",1,1);
                  throw new Error("Expected rollback.");
                });
              } catch (error) { if (error.message !== "Expected rollback.") throw error; }
              const encrypted = encryptPrivateData({ name, email: name + "@example.test" });
              transaction(connection => {
                connection.prepare("INSERT INTO inquiries(id,reference,type,encrypted_payload,created_at,updated_at) VALUES(?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET encrypted_payload=excluded.encrypted_payload").run(name,name,"quote",encrypted,1,1);
              });
              const stored = db.prepare("SELECT encrypted_payload FROM inquiries WHERE id=?").get(name).encrypted_payload;
              await Promise.resolve();
              // Larger than Cloudflare allows in one value, so this only works when the file is stored in pieces.
              const pdf = Buffer.alloc(3_500_000, 7); pdf.write("%PDF-");
              const file = saveUpload(pdf, "list.pdf");
              transaction(connection => attachUploads(connection, [file.id], name, Date.now()));
              return Response.json({
                file: Buffer.from(readUpload(file.id).bytes).equals(pdf),
                versions: db.prepare("SELECT version FROM schema_migrations ORDER BY version").all().map(row => row.version),
                columns: db.prepare("PRAGMA table_info(payment_quotes)").all().map(row => row.name),
                changed, replayed,
                rolledBack: !db.prepare("SELECT * FROM product_visibility WHERE product_id='rollback'").get(),
                count: db.prepare("SELECT COUNT(*) AS n FROM inquiries").get().n,
                encrypted: !stored.includes("@example.test"),
                restored: decryptPrivateData(stored),
                binary: [...db.prepare("SELECT ? AS value").get(new Uint8Array([1,2,3])).value],
                scoped: getDatabase() === this.db,
              });
            });
          }
        }
        export default {
          fetch(request, env) {
            const name = new URL(request.url).searchParams.get("name");
            return env.DATABASE.get(env.DATABASE.idFromName(name)).fetch(request);
          }
        };
      `,
    },
    bundle: true, platform: "neutral", format: "esm", target: "es2022", write: false,
    external: ["node:*", "cloudflare:*"],
  });
  const script = bundle.outputFiles[0].text;
  assert.doesNotMatch(script, /(?:import|require)\s*(?:\([^)]*|[^;]*)["']node:sqlite["']/);
  const runtime = new Miniflare({
    ...convertV4MiniflareOptions({
    modules: true, script,
    compatibilityDate: "2026-12-01", compatibilityFlags: ["nodejs_compat"],
    durableObjects: { DATABASE: { className: "DatabaseObject", useSQLite: true } },
    bindings: { DATA_ENCRYPTION_KEY: randomBytes(32).toString("hex") },
    outboundService: () => Promise.reject(new Error("External network disabled for this test.")),
    cf: false,
    }),
    telemetry: { enabled: false },
    enableDevRegistry: false,
  });
  try {
    const responses = await Promise.all(["alpha", "bravo"].map(name => runtime.dispatchFetch(`https://fixture.invalid/?name=${name}`)));
    for (let index = 0; index < responses.length; index++) {
      const response = responses[index];
      assert.equal(response.status, 200, await response.clone().text());
      const result = await response.json() as { file: boolean; versions: number[]; columns: string[]; changed: number; replayed: number; rolledBack: boolean; count: number; encrypted: boolean; restored: { name: string; email: string }; binary: number[]; scoped: boolean };
      const name = index === 0 ? "alpha" : "bravo";
      assert.deepEqual(result.versions, [1, 2, 3, 4, 5, 6, 7, 8]);
      assert.ok(result.columns.includes("checkout_parameters_encrypted"));
      assert.equal(result.file, true);
      assert.equal(result.changed, 1);
      assert.equal(result.replayed, 0);
      assert.equal(result.rolledBack, true);
      assert.equal(result.count, 1, "objects must have independent persistent records");
      assert.equal(result.encrypted, true);
      assert.deepEqual(result.restored, { name, email: `${name}@example.test` });
      assert.deepEqual(result.binary, [1, 2, 3]);
      assert.equal(result.scoped, true);
    }
  } finally { await runtime.dispose(); }
});
