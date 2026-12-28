import { existsSync } from "node:fs";
import { closeDatabases } from "../lib/server/db";
import { getOperationsSnapshot } from "../lib/server/operations";

try {
  if (existsSync(".env.local")) process.loadEnvFile(".env.local");
  const snapshot = getOperationsSnapshot();
  console.log(JSON.stringify(snapshot));
  process.exitCode = snapshot.status === "ok" ? 0 : 2;
} catch {
  console.error("Operational checks failed. Verify runtime configuration and database access.");
  process.exitCode = 1;
} finally {
  closeDatabases();
}
