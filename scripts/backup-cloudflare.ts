import { execFile } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { createReadStream } from "node:fs";
import { chmod, link, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { promisify } from "node:util";
import { encryptBackupFile, restoreBackup } from "../lib/server/backups";

const execute = promisify(execFile);

async function main() {
  const settings = JSON.parse(await readFile(process.env.CLOUDFLARE_SECRETS_FILE || ".local/launch/cloudflare-secrets.json", "utf8")) as Record<string, string>;
  if (!/^[a-fA-F0-9]{64}$/.test(settings.DATA_ENCRYPTION_KEY || "")) throw new Error("Provide the deployed application's data key in the private configuration file.");
  const keyPath = resolve(process.env.BACKUP_KEY_FILE || ".local/launch/backup-key.txt");
  await mkdir(resolve(keyPath, ".."), { recursive: true, mode: 0o700 });
  let backupKey: string;
  try { backupKey = (await readFile(keyPath, "utf8")).trim(); }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    backupKey = randomBytes(32).toString("hex");
    await writeFile(keyPath, backupKey + "\n", { flag: "wx", mode: 0o600 });
  }
  if (!/^[a-fA-F0-9]{64}$/.test(backupKey)) throw new Error("The separate backup key must contain 64 hexadecimal characters.");
  await chmod(keyPath, 0o600);
  const folder = resolve(process.env.CLOUDFLARE_BACKUP_DIR || ".local/backups/cloudflare");
  await mkdir(folder, { recursive: true, mode: 0o700 });
  const temporary = await mkdtemp(join(folder, ".pending-"));
  await chmod(temporary, 0o700);
  const timestamp = new Date().toISOString();
  const destination = join(folder, `hidepot-${timestamp.replace(/[:.]/g, "-")}.hidbackup`);
  try {
    const snapshot = join(temporary, "snapshot.sqlite");
    const { stdout } = await execute(resolve(process.env.CF_BIN || "node_modules/.bin/cf"), [
      "durable-objects", "export", "--worker", "home-improvement-depot", "--class", "Store", "--name", "primary", "--output", snapshot,
    ], { timeout: 180_000, maxBuffer: 1024 * 1024, env: { ...process.env, NODE_NO_WARNINGS: "1" } });
    const exported = JSON.parse(stdout) as { incomplete: boolean; bookmark: string };
    if (exported.incomplete || !exported.bookmark) throw new Error("Cloudflare did not return a complete recovery snapshot.");
    await chmod(snapshot, 0o600);
    const encrypted = join(temporary, "snapshot.hidbackup");
    const { bytes } = await encryptBackupFile(snapshot, encrypted, backupKey);
    const restored = await restoreBackup({ source: encrypted, destination: join(temporary, "restore-check.sqlite"), backupEncryptionKey: backupKey, dataEncryptionKey: settings.DATA_ENCRYPTION_KEY });
    const hash = createHash("sha256");
    for await (const chunk of createReadStream(encrypted)) hash.update(chunk);
    const sha256 = hash.digest("hex");
    const manifest = join(temporary, "manifest.json");
    await writeFile(manifest, JSON.stringify({ timestamp, bookmark: exported.bookmark, bytes, sha256, integrity: restored.integrity, inquiries: restored.inquiries }, null, 2), { flag: "wx", mode: 0o600 });
    // Publish only verified artifacts. Hard links are atomic and never replace
    // an existing backup; staging on this filesystem avoids cross-device links.
    await link(encrypted, destination);
    try { await link(manifest, `${destination}.json`); }
    catch (error) { await rm(destination); throw error; }
    console.log(JSON.stringify({ backup: destination, bytes, integrity: restored.integrity, inquiries: restored.inquiries, recoveryBookmark: exported.bookmark, encrypted: true, restoreVerified: true }));
  } finally { await rm(temporary, { recursive: true, force: true }); }
}

main().catch(() => { console.error("Cloudflare backup failed. Check account access, the private deployment configuration and backup key. Credentials were not printed."); process.exitCode = 1; });
