import { backup } from "node:sqlite";
import { chmodSync, existsSync, mkdirSync } from "node:fs";
import { resolve, dirname, join } from "node:path";
import { getNodeDatabase, closeDatabases } from "../lib/server/db";

async function main() {
  if (existsSync(".env.local")) process.loadEnvFile(".env.local");
  const source = resolve(process.env.DATABASE_PATH || "storage/hidepot.db");
  if (!existsSync(source)) throw new Error("No database exists yet. Run owner setup before taking a backup.");
  const folder = resolve(process.env.BACKUP_DIR || ".local/backups");
  const destination = process.argv[2]
    ? resolve(process.argv[2])
    : join(folder, `hidepot-${new Date().toISOString().replace(/[:.]/g, "-")}.db`);
  if (existsSync(destination)) throw new Error("Choose a new backup filename; existing backups are never overwritten.");
  mkdirSync(dirname(destination), { recursive: true, mode: 0o700 });
  try {
    await backup(getNodeDatabase(), destination);
    chmodSync(destination, 0o600);
    console.log(`Consistent SQLite snapshot saved: ${destination}`);
    console.log("Retain DATA_ENCRYPTION_KEY separately with your secret backups. A database snapshot alone cannot recover encrypted inquiries.");
  } finally {
    closeDatabases();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "Backup failed.");
  process.exitCode = 1;
});
