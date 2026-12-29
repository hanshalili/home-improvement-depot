import { randomUUID } from "node:crypto";
import { fileSize, MAX_FILE_BYTES } from "../uploads";
import type { SentFile } from "../uploads";
import { getDatabase, transaction, type Database } from "./db";
import { ApiError } from "./errors";
import { decryptBytes, decryptPrivateData, encryptBytes, encryptPrivateData } from "./privacy";

const DAY = 24 * 60 * 60 * 1000;
// Cloudflare keeps at most 2 MB in one value, so a file is stored in pieces.
const PART_BYTES = 1024 * 1024;
/** Every daily backup holds all files, so together they may not grow without end. */
const MAX_WAITING_BYTES = 100 * 1024 * 1024, MAX_TOTAL_BYTES = 500 * 1024 * 1024;
const FULL = "We cannot take files right now. Please email them to hello@thehomeimprovementdepot.com or call (760) 688-4868.";

/** Trusts the file's own first bytes, never the name or type the browser gives. */
export function imageType(bytes: Buffer): string | null {
  if (bytes.subarray(0, 3).toString("hex") === "ffd8ff") return "image/jpeg";
  if (bytes.subarray(0, 8).toString("hex") === "89504e470d0a1a0a") return "image/png";
  if (bytes.subarray(0, 4).toString("latin1") === "RIFF" && bytes.subarray(8, 12).toString("latin1") === "WEBP") return "image/webp";
  return null;
}
const safeName = (name: string, type: string): string => name.replace(/[\p{C}/\\:*?"<>|]/gu, " ").replace(/\s+/g, " ").trim().slice(0, 120) || `file.${type.split("/")[1]}`;

/** Keeps one file, encrypted, until the request it belongs to is sent. A file nobody sends is removed after a day. */
export function saveUpload(bytes: Buffer, name: string, now = Date.now()): SentFile {
  if (bytes.length > MAX_FILE_BYTES) throw new ApiError(413, `This file is too large. The limit is ${fileSize(MAX_FILE_BYTES)}.`);
  const type = imageType(bytes) ?? (bytes.subarray(0, 5).toString("latin1") === "%PDF-" ? "application/pdf" : null);
  if (!type) throw new ApiError(422, "Choose a photo or a PDF.");
  const file = { id: randomUUID(), name: safeName(name, type), type, size: bytes.length };
  const sealed = encryptBytes(bytes);
  transaction((db) => {
    db.prepare("DELETE FROM request_files WHERE inquiry_id IS NULL AND created_at<?").run(now - DAY);
    const { waiting, total } = db.prepare("SELECT COALESCE(SUM(CASE WHEN inquiry_id IS NULL THEN size END),0) AS waiting,COALESCE(SUM(size),0) AS total FROM request_files").get() as { waiting: number; total: number };
    if (waiting + file.size > MAX_WAITING_BYTES || total + file.size > MAX_TOTAL_BYTES) throw new ApiError(503, FULL);
    db.prepare("INSERT INTO request_files(id,inquiry_id,encrypted_name,type,size,created_at) VALUES(?,NULL,?,?,?,?)").run(file.id, encryptPrivateData({ name: file.name }), type, file.size, now);
    const insert = db.prepare("INSERT INTO request_file_parts(file_id,part,bytes) VALUES(?,?,?)");
    for (let part = 0; part * PART_BYTES < sealed.length; part++) insert.run(file.id, part, sealed.subarray(part * PART_BYTES, (part + 1) * PART_BYTES));
  });
  return file;
}

/** Runs inside the transaction that saves the request. A file can belong to one request only. */
export function attachUploads(db: Database, ids: string[], inquiryId: string, now: number): void {
  const attach = db.prepare("UPDATE request_files SET inquiry_id=? WHERE id=? AND inquiry_id IS NULL AND created_at>=?");
  for (const id of ids) if (attach.run(inquiryId, id, now - DAY).changes !== 1) throw new ApiError(422, "One of your files is no longer available. Please remove it and add it again.");
}

export function listUploads(inquiryId: string): SentFile[] {
  const rows = getDatabase().prepare("SELECT id,encrypted_name,type,size FROM request_files WHERE inquiry_id=? ORDER BY created_at,rowid").all(inquiryId) as { id: string; encrypted_name: string; type: string; size: number }[];
  return rows.map(({ encrypted_name, ...file }) => ({ ...file, name: decryptPrivateData<{ name: string }>(encrypted_name).name }));
}

/** Only files that were sent with a request can be opened. */
export function readUpload(id: string): (SentFile & { bytes: Uint8Array<ArrayBuffer> }) | null {
  const row = getDatabase().prepare("SELECT inquiry_id FROM request_files WHERE id=? AND inquiry_id IS NOT NULL").get(id) as { inquiry_id: string } | undefined;
  const file = row && listUploads(row.inquiry_id).find((one) => one.id === id);
  if (!file) return null;
  const parts = getDatabase().prepare("SELECT bytes FROM request_file_parts WHERE file_id=? ORDER BY part").all(id) as { bytes: Uint8Array }[];
  return { ...file, bytes: new Uint8Array(decryptBytes(Buffer.concat(parts.map(({ bytes }) => new Uint8Array(bytes))))) };
}
