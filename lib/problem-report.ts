/** What a browser may say about a failure. There is no field for a message, so nothing a customer typed can be sent. */
export interface ProblemReport { kind: "crash" | "form"; place: string; error?: string; spot?: string; status?: number }

/** File, line and column of the newest step of an error, or "" when it is not in one of this website's own scripts. */
export function ownSpot(stack: unknown, origin: string): string {
  const first = /https?:\/\/[^\s)]+:\d+:\d+/.exec(typeof stack === "string" ? stack : "")?.[0];
  // Browser extensions run in the same page, and their failures are not ours.
  if (!first?.startsWith(`${origin}/_next/`)) return "";
  return /[\w.-]+\.js:\d+:\d+$/.exec(first)?.[0] ?? "";
}

/** Answers a customer gets in ordinary use, such as a missing field, a changed price or a file that is too big. */
export const expectedStatus = (url: string, status: number): boolean => status < 400 || [401, 409, 422, 429].includes(status) || (url === "/api/uploads" && status === 413);

const told = new Set<string>();
export function reportProblem(report: ProblemReport): void {
  const body = JSON.stringify(report);
  // One page tells about each problem once, and never about more than five.
  if (told.has(body) || told.size >= 5) return;
  told.add(body);
  fetch("/api/problems", { method: "POST", keepalive: true, headers: { "Content-Type": "application/json" }, body }).catch(() => undefined);
}

/** fetch() for the forms customers send: a failure the customer cannot fix is also reported. */
export async function sendForm(url: string, init: RequestInit): Promise<Response> {
  let response: Response;
  try {
    response = await fetch(url, init);
    // The pass that protects the forms lasts a day and comes with any page. A page left open longer gets a new one here, so nothing has to be typed again.
    if (response.status === 428) { await fetch("/privacy", { cache: "no-store" }); response = await fetch(url, init); }
  }
  catch (error) { reportProblem({ kind: "form", place: url, status: 0 }); throw error; }
  // The server records its own failures, which it answers as JSON. Anything else comes from in front of it.
  const recorded = response.status >= 500 && response.headers.get("content-type")?.includes("application/json");
  if (!recorded && !expectedStatus(url, response.status)) reportProblem({ kind: "form", place: url, status: response.status });
  return response;
}
