export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs" && process.env.NEXT_PHASE !== "phase-production-build") {
    const { assertRuntimeConfiguration } = await import("./lib/server/runtime-config");
    assertRuntimeConfiguration();
  }
}

/** Pages that fail while they are being made. */
export async function onRequestError(error: unknown, request: { path: string }) {
  if (process.env.NEXT_RUNTIME === "edge") return;
  const { recordPageError } = await import("./lib/server/problems");
  recordPageError(error, request.path);
}
