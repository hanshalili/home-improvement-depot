/**
 * Installs the daily backup on this Mac, in a folder of its own. macOS keeps background
 * programs out of Documents, and a separate copy keeps working whichever branch is open.
 * Usage: node scripts/install-daily-backup.mjs <private .local folder> <monitor address>
 */
import { execFileSync } from "node:child_process";
import { chmodSync, copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { build } from "esbuild";

const [source, url] = process.argv.slice(2);
if (!source || !url?.startsWith("https://")) throw new Error("Give the private .local folder and the monitor address.");
const label = "com.homeimprovementdepot.backup";
const folder = join(homedir(), "Library/Application Support/Home Improvement Depot Backup");
const secret = join(folder, "private");
for (const path of [folder, secret, join(folder, "backups")]) { mkdirSync(path, { recursive: true, mode: 0o700 }); chmodSync(path, 0o700); }

const save = (name, value) => writeFileSync(join(secret, name), value, { mode: 0o600 });
const { DATA_ENCRYPTION_KEY } = JSON.parse(readFileSync(resolve(source, "launch/cloudflare-secrets.json"), "utf8"));
const { BACKUP_REPORT_TOKEN } = JSON.parse(readFileSync(resolve(source, "monitor/secrets.json"), "utf8"));
save("keys.json", JSON.stringify({ DATA_ENCRYPTION_KEY }));
save("monitor.json", JSON.stringify({ url: url.replace(/\/$/, ""), token: BACKUP_REPORT_TOKEN }));
copyFileSync(resolve(source, "launch/backup-key.txt"), join(secret, "backup-key.txt"));
chmodSync(join(secret, "backup-key.txt"), 0o600);

for (const [from, to] of [["scripts/backup-cloudflare.ts", "backup.mjs"], ["scripts/daily-backup.ts", "daily.mjs"], ["scripts/restore-backup.ts", "restore.mjs"]]) {
  await build({ entryPoints: [from], outfile: join(folder, to), bundle: true, platform: "node", format: "esm", target: "node24",
    banner: { js: 'import { createRequire } from "node:module"; const require = createRequire(import.meta.url);' } });
}
const { version } = JSON.parse(readFileSync("node_modules/cf/package.json", "utf8"));
writeFileSync(join(folder, "package.json"), JSON.stringify({ private: true, type: "module", dependencies: { cf: version } }, null, 2));
execFileSync("npm", ["install", "--no-audit", "--no-fund", "--silent"], { cwd: folder, stdio: "inherit" });

const escape = value => value.replace(/&/g, "&amp;").replace(/</g, "&lt;");
const plist = join(homedir(), "Library/LaunchAgents", `${label}.plist`);
writeFileSync(plist, `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>${label}</string>
  <key>ProgramArguments</key><array><string>${escape(process.env.BACKUP_NODE || "/opt/homebrew/bin/node")}</string><string>${escape(join(folder, "daily.mjs"))}</string></array>
  <key>WorkingDirectory</key><string>${escape(folder)}</string>
  <key>EnvironmentVariables</key><dict><key>PATH</key><string>/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin</string><key>NODE_NO_WARNINGS</key><string>1</string></dict>
  <key>RunAtLoad</key><true/>
  <!-- Every hour at :20. Unlike StartInterval, a time missed during sleep runs as soon as the Mac wakes. -->
  <key>StartCalendarInterval</key><dict><key>Minute</key><integer>20</integer></dict>
  <key>ProcessType</key><string>Background</string>
  <key>StandardOutPath</key><string>${escape(join(folder, "backup.log"))}</string>
  <key>StandardErrorPath</key><string>${escape(join(folder, "backup.log"))}</string>
</dict></plist>
`);
const domain = `gui/${process.getuid()}`;
try { execFileSync("launchctl", ["bootout", `${domain}/${label}`], { stdio: "ignore" }); } catch { /* Not installed yet. */ }
execFileSync("launchctl", ["bootstrap", domain, plist], { stdio: "inherit" });
console.log(`Daily backup installed in ${folder}`);
