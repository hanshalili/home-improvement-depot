import { existsSync } from "node:fs";
import { backupCloud, BackupError } from "../lib/server/backups";

async function main() {
  if (existsSync(".env.local")) process.loadEnvFile(".env.local");
  const result = await backupCloud();
  console.log(JSON.stringify(result));
  if (!result.configured) console.log("Cloud backup is disabled or incomplete. No data was uploaded.");
}
main().catch((error: unknown) => {
  console.error(error instanceof BackupError ? error.message : "Cloud backup failed. Check backup configuration and storage access.");
  process.exitCode = 1;
});
