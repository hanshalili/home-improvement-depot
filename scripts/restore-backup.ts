import { existsSync } from "node:fs";
import { BackupError, restoreBackup } from "../lib/server/backups";

async function main() {
  if (existsSync(".env.local")) process.loadEnvFile(".env.local");
  const [source, destination, ...extra] = process.argv.slice(2);
  if (!source || !destination || extra.length) throw new BackupError("configuration", "Usage: restore-backup <downloaded-backup.hidbackup> <new-database-path>. Supply both encryption keys through the environment.");
  const result = await restoreBackup({ source, destination });
  console.log(JSON.stringify(result));
  console.log("Verified restore created. The live database was not replaced. Rehearse owner sign-in against this file before a separately planned recovery.");
}
main().catch((error: unknown) => {
  console.error(error instanceof BackupError ? error.message : "Restore failed. Check the source file, destination permissions, and matching backup keys.");
  process.exitCode = 1;
});
