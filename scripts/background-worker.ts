import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { setTimeout } from "node:timers/promises";
import { processNotificationOutbox } from "../lib/server/outbox";
import { backupCloud } from "../lib/server/backups";
import { closeDatabases } from "../lib/server/db";
import { getOperationsSnapshot } from "../lib/server/operations";
import { assertRuntimeConfiguration } from "../lib/server/runtime-config";

interface JobState { lastBackupAt: number; nextBackupAttempt: number; backupFailed: boolean; }
const statePath = resolve(process.env.JOB_STATE_PATH || "storage/job-state.json");
const controller = new AbortController();
for (const signal of ["SIGINT", "SIGTERM"] as const) process.on(signal, () => controller.abort());

async function main() {
  assertRuntimeConfiguration();
  let state: JobState = { lastBackupAt: 0, nextBackupAttempt: 0, backupFailed: false };
  if (existsSync(statePath)) {
    try { state = { ...state, ...JSON.parse(readFileSync(statePath, "utf8")) }; } catch { /* Start a new safe schedule after a corrupt state file. */ }
  }
  while (!controller.signal.aborted) {
    try {
      const delivery = await processNotificationOutbox();
      if (delivery.failed || delivery.attentionRequired) console.error("Staff notification queue needs owner attention.");
      const now = Date.now();
      if (process.env.BACKUP_CLOUD_ENABLED === "true" && now >= state.nextBackupAttempt && now - state.lastBackupAt >= 24 * 60 * 60 * 1000) {
        try {
          const result = await backupCloud();
          if (!result.configured || !result.uploaded) throw new Error("Backup configuration is incomplete.");
          state = { lastBackupAt: now, nextBackupAttempt: now + 24 * 60 * 60 * 1000, backupFailed: false };
        } catch {
          state.nextBackupAttempt = now + 60 * 60 * 1000;
          state.backupFailed = true;
          console.error("Off-site backup needs attention; another attempt is scheduled.");
        }
        mkdirSync(dirname(statePath), { recursive: true, mode: 0o700 });
        const temporary = `${statePath}.${process.pid}.tmp`;
        writeFileSync(temporary, JSON.stringify(state), { mode: 0o600 });
        renameSync(temporary, statePath);
      }
      const operations = getOperationsSnapshot();
      console.log(JSON.stringify({ event: "operations", status: operations.status, issues: operations.issues, queue: operations.queue, lastBackupAt: state.lastBackupAt || null, backupFailed: state.backupFailed }));
    } catch { console.error("Scheduled operations failed; check the service configuration and storage."); }
    try { await setTimeout(60_000, undefined, { signal: controller.signal }); } catch { /* Graceful shutdown. */ }
  }
}
main().catch(() => { console.error("Background operations stopped unexpectedly."); process.exitCode = 1; }).finally(closeDatabases);
