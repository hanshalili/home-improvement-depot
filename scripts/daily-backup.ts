import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * Runs every hour from its own folder on the Mac and makes one backup a day. Checking
 * hourly means a Mac that was asleep, off or offline catches up by itself.
 */
const folder = dirname(fileURLToPath(import.meta.url));
const backups = join(folder, "backups");
const reported = join(folder, "last-reported.txt");
const DAY = 23 * 60 * 60 * 1000;

const files = () => existsSync(backups) ? readdirSync(backups).filter(name => name.endsWith(".hidbackup") && existsSync(join(backups, `${name}.json`))).sort() : [];

async function main() {
  let newest = files().at(-1);
  if (process.argv.includes("--now") || !newest || Date.now() - statSync(join(backups, newest)).mtimeMs > DAY) {
    // The backup program exits with an error unless the new file was opened again and every request in it could be read.
    execFileSync(process.execPath, [join(folder, "backup.mjs")], { cwd: folder, stdio: "inherit", env: {
      ...process.env, CF_BIN: join(folder, "node_modules/.bin/cf"), CLOUDFLARE_SECRETS_FILE: join(folder, "private/keys.json"),
      BACKUP_KEY_FILE: join(folder, "private/backup-key.txt"), CLOUDFLARE_BACKUP_DIR: backups,
    } });
    newest = files().at(-1);
  }
  if (!newest || (existsSync(reported) && readFileSync(reported, "utf8") === newest)) return;
  // The website monitor emails a warning when these reports stop arriving.
  const { url, token } = JSON.parse(readFileSync(join(folder, "private/monitor.json"), "utf8")) as { url: string; token: string };
  const response = await fetch(`${url}/backup`, { method: "POST", headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(20_000) });
  if (response.status !== 204) throw new Error("The backup was saved, but the monitor did not accept the report.");
  writeFileSync(reported, newest);
  console.log(`${new Date().toISOString()} reported ${newest}`);
}

main().catch(error => { console.error(`${new Date().toISOString()} ${error instanceof Error ? error.message.split("\n")[0] : "Backup failed."} Trying again in an hour.`); process.exitCode = 1; });
