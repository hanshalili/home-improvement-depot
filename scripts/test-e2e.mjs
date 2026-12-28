import { mkdtempSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { randomBytes } from "node:crypto";
import { spawnSync, spawn } from "node:child_process";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const directory = mkdtempSync(join(tmpdir(), "hidepot-browser-"));
const port = process.env.E2E_PORT || "3001";
const origin = `http://127.0.0.1:${port}`;
const env = {
  ...process.env,
  NODE_ENV: "production",
  PORT: port,
  APP_ORIGIN: origin,
  SITE_URL: origin,
  INDEX_SITE: "false",
  DATABASE_PATH: join(directory, "inquiries.db"),
  CATALOG_PATH: resolve("data/catalog.json"),
  DATA_ENCRYPTION_KEY: randomBytes(32).toString("hex"),
  ADMIN_EMAIL: "browser-owner@example.test",
  ADMIN_PASSWORD: randomBytes(24).toString("base64url"),
  ADMIN_PASSWORD_BASE64: "",
  SETUP_ENV_PATH: join(directory, ".env.setup"),
  SETUP_CREDENTIALS_PATH: join(directory, "admin-credentials.txt"),
  LOCAL_KEY_PATH: join(directory, "data-key"),
  TRUST_PROXY: "false",
  TRUSTED_IP_HEADER: "",
  RESEND_API_KEY: "",
  NOTIFICATION_FROM: "",
  NOTIFICATION_EMAIL: "",
  SHOP_PREVIEW: process.env.SHOP_PREVIEW || "true",
  SHOP_MODE: process.env.SHOP_MODE || "",
  PAYMENTS_ENABLED: "false",
  PAYMENTS_LIVE_APPROVED: "false",
  STRIPE_MODE: "test",
  STRIPE_SECRET_KEY: "",
  STRIPE_WEBHOOK_SECRET: "",
  BACKUP_CLOUD_ENABLED: "false",
  SCHEDULED_JOBS_ENABLED: "false",
  GA_MEASUREMENT_ID: "",
  NEXT_PUBLIC_GA_MEASUREMENT_ID: "",
  E2E_BASE_URL: origin,
  E2E_ISOLATED: "true",
  E2E_CREDENTIALS_PATH: join(directory, "admin-credentials.txt"),
  E2E_FIXTURE_PATH: join(directory, "fixtures.json"),
};

const setup = spawnSync(process.execPath, ["--import", "tsx", "scripts/setup-e2e.ts"], { env, stdio: "inherit" });
if (setup.status !== 0) {
  rmSync(directory, { recursive: true, force: true });
  process.exit(setup.status || 1);
}

const child = spawn(process.execPath, [require.resolve("@playwright/test/cli"), ...process.argv.slice(2)], { env, stdio: "inherit" });
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => child.kill(signal));
child.on("error", () => { rmSync(directory, { recursive: true, force: true }); process.exitCode = 1; });
child.on("exit", (code) => { rmSync(directory, { recursive: true, force: true }); process.exitCode = code === null ? 1 : code; });
