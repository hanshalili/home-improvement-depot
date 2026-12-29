import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { GET as openFile } from "../../app/api/admin/files/[id]/route";
import { POST as sendInquiry } from "../../app/api/inquiries/route";
import { POST as upload } from "../../app/api/uploads/route";
import { createSession, SESSION_COOKIE, upsertOwner } from "../../lib/server/auth";
import { closeDatabases, getDatabase } from "../../lib/server/db";
import { getInquiry } from "../../lib/server/inquiries";
import { readUpload, saveUpload } from "../../lib/server/uploads";
import { issueVisitorToken, VISITOR_COOKIE } from "../../lib/server/visitor";
import { MAX_FILE_BYTES } from "../../lib/uploads";
import type { SentFile } from "../../lib/uploads";

const origin = "http://127.0.0.1:3000";
let directory = "", ownerCookie = "";
const pdf = (size = 200) => Buffer.concat([Buffer.from("%PDF-1.7\n"), randomBytes(size)]);
const visitor = () => `${VISITOR_COOKIE}=${issueVisitorToken()}`;
const send = (bytes: Buffer, name = "list.pdf", cookie = visitor(), from = origin) => upload(new Request(`${origin}/api/uploads`, { method: "POST", headers: { Origin: from, Cookie: cookie, "X-File-Name": encodeURIComponent(name) }, body: new Uint8Array(bytes) }));
const inquire = (files: string[], key: string = randomUUID()) => sendInquiry(new Request(`${origin}/api/inquiries`, { method: "POST", headers: { Origin: origin, Cookie: visitor(), "Content-Type": "application/json", "Idempotency-Key": key }, body: JSON.stringify({ name: "List Person", email: "list@example.test", message: "Please quote the attached list.", type: "quote", productIds: [], files, consent: true }) }));
const open = (id: string, cookie = "") => openFile(new Request(`${origin}/api/admin/files/${id}`, { headers: { Cookie: cookie } }), { params: Promise.resolve({ id }) });

before(() => {
  directory = mkdtempSync(join(tmpdir(), "hidepot-uploads-"));
  Object.assign(process.env, { DATABASE_PATH: join(directory, "uploads.db"), DATA_ENCRYPTION_KEY: randomBytes(32).toString("hex"), APP_ORIGIN: origin, TRUST_PROXY: "false", SHOP_MODE: "quotes", SHOP_PREVIEW: "false" });
  ownerCookie = `${SESSION_COOKIE}=${createSession(upsertOwner("owner@example.test", randomBytes(12).toString("base64url")).id)}`;
});
after(() => { closeDatabases(); rmSync(directory, { recursive: true, force: true }); });

test("a customer's file arrives whole, encrypted, and only the store can open it", async () => {
  const bytes = pdf(3_000_000), response = await send(bytes, "Kitchen <list> ñ.pdf");
  assert.equal(response.status, 201);
  const file = await response.json() as SentFile;
  assert.deepEqual([file.name, file.type, file.size], ["Kitchen list ñ.pdf", "application/pdf", bytes.length]);
  assert.equal((await open(file.id, ownerCookie)).status, 404, "a file is not shown before its request is sent");
  const key = randomUUID(), saved = await inquire([file.id], key);
  assert.equal(saved.status, 201);
  assert.equal((await inquire([file.id], key)).status, 200, "sending twice saves once");
  const { id } = getDatabase().prepare("SELECT id FROM inquiries WHERE reference=?").get((await saved.json()).reference) as { id: string };
  assert.deepEqual(getInquiry(id)!.files, [file]);
  assert.equal((await open(file.id)).status, 401);
  const opened = await open(file.id, ownerCookie);
  assert.equal(opened.status, 200);
  assert.match(opened.headers.get("content-disposition")!, /^attachment; filename\*=UTF-8''Kitchen%20list%20%C3%B1\.pdf$/);
  assert.ok(Buffer.from(await opened.arrayBuffer()).equals(bytes));
  const stored = getDatabase().prepare("SELECT bytes FROM request_file_parts ORDER BY part").all() as { bytes: Uint8Array }[];
  assert.ok(stored.length > 1 && stored.every((part) => part.bytes.length <= 1024 * 1024 && !Buffer.from(part.bytes).includes("%PDF")));
  assert.ok(!String(getDatabase().prepare("SELECT encrypted_name FROM request_files").get()!.encrypted_name).includes("Kitchen"));
  // A file belongs to one request, and a request with a missing file is not saved at all.
  const before = getDatabase().prepare("SELECT COUNT(*) AS n FROM inquiries").get()!.n;
  assert.equal((await inquire([file.id])).status, 422);
  assert.equal((await inquire([randomUUID()])).status, 422);
  assert.equal(getDatabase().prepare("SELECT COUNT(*) AS n FROM inquiries").get()!.n, before);
});

test("other kinds of files, large files and other websites are refused", async () => {
  assert.equal((await send(Buffer.from("<html><script>alert(1)</script>"), "photo.jpg")).status, 422);
  assert.equal((await send(pdf(MAX_FILE_BYTES))).status, 413);
  assert.equal((await send(pdf(), "a.pdf", visitor(), "https://elsewhere.test")).status, 403);
  assert.equal((await send(pdf(), "a.pdf", "")).status, 428);
  const cookie = visitor();
  for (let count = 0; count < 30; count++) assert.equal((await send(pdf(), "a.pdf", cookie)).status, 201);
  assert.equal((await send(pdf(), "a.pdf", cookie)).status, 429);
});

test("a file nobody sends is removed after a day, and sent files stay", () => {
  const kept = getDatabase().prepare("SELECT id FROM request_files WHERE inquiry_id IS NOT NULL").get() as { id: string };
  saveUpload(pdf(), "later.pdf", Date.now() + 25 * 60 * 60 * 1000);
  assert.equal(getDatabase().prepare("SELECT COUNT(*) AS n FROM request_files WHERE inquiry_id IS NULL").get()!.n, 1);
  assert.equal(getDatabase().prepare("SELECT COUNT(DISTINCT file_id) AS n FROM request_file_parts").get()!.n, 2);
  assert.ok(readUpload(kept.id));
});
