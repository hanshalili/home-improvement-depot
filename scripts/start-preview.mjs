import { cpSync, existsSync, mkdirSync } from "node:fs";
import { resolve, join } from "node:path";
import { pathToFileURL } from "node:url";

const project = process.cwd();
const standalone = join(project, ".next/standalone");
const server = join(standalone, "server.js");
if (!existsSync(server)) throw new Error("Run npm run build before starting the production preview.");
if (existsSync(join(project, ".env.local"))) process.loadEnvFile(join(project, ".env.local"));

// Standalone output deliberately excludes public assets and private runtime storage.
mkdirSync(join(standalone, ".next"), { recursive: true });
cpSync(join(project, ".next/static"), join(standalone, ".next/static"), { recursive: true });
cpSync(join(project, "public"), join(standalone, "public"), { recursive: true });
mkdirSync(join(standalone, "data"), { recursive: true });
for (const filename of ["catalog.json", "site-content.json"]) {
  cpSync(join(project, "data", filename), join(standalone, "data", filename));
}

process.env.NODE_ENV = "production";
process.env.HOSTNAME = "127.0.0.1";
process.env.PORT ||= "3000";
process.env.DATABASE_PATH = resolve(project, process.env.DATABASE_PATH || "storage/hidepot.db");
if (process.env.CATALOG_PATH) process.env.CATALOG_PATH = resolve(project, process.env.CATALOG_PATH);
if (process.env.LOCAL_KEY_PATH) process.env.LOCAL_KEY_PATH = resolve(project, process.env.LOCAL_KEY_PATH);
await import(pathToFileURL(server).href);
