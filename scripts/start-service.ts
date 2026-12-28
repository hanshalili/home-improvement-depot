import { spawn, type ChildProcess } from "node:child_process";
import { assertRuntimeConfiguration } from "../lib/server/runtime-config";
import { bootstrapOwner, OwnerBootstrapError } from "../lib/server/bootstrap-owner";
import { closeDatabases } from "../lib/server/db";

let startupFailed = false;
try {
  assertRuntimeConfiguration();
  bootstrapOwner();
} catch (error) {
  startupFailed = true;
  console.error(error instanceof OwnerBootstrapError ? error.message : "Service startup failed. Check runtime security settings and persistent storage.");
} finally { closeDatabases(); }
if (startupFailed) process.exit(1);
const children: ChildProcess[] = [];
let stopping = false;
function stop(signal: NodeJS.Signals = "SIGTERM") {
  if (stopping) return;
  stopping = true;
  for (const child of children) if (child.exitCode === null) child.kill(signal);
}
function start(file: string) {
  const child = spawn(process.execPath, [file], { env: process.env, stdio: "inherit" });
  children.push(child);
  child.on("error", () => { process.exitCode = 1; stop(); });
  child.on("exit", (code) => { if (!stopping) { process.exitCode = code || 1; stop(); } });
}
for (const signal of ["SIGTERM", "SIGINT"] as const) process.on(signal, () => stop(signal));
start("server.js");
if (process.env.SCHEDULED_JOBS_ENABLED === "true") start("operations/background-worker.cjs");
