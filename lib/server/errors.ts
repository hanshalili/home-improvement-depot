import { noteError } from "./problems";

export class ApiError extends Error {
  constructor(public status: number, message: string, public fieldErrors?: Record<string, string[]>) { super(message); this.name = "ApiError"; }
}

export function errorResponse(error: unknown): Response {
  noteError(error);
  if (error instanceof ApiError) {
    return Response.json({ error: error.message, ...(error.fieldErrors ? { fieldErrors: error.fieldErrors } : {}) }, {
      status: error.status,
      headers: { "Cache-Control": "no-store", ...(error.status === 429 ? { "Retry-After": "900" } : {}) },
    });
  }
  // Deliberately omit exception text and request bodies: both can contain customer data.
  console.error("A backend operation failed. Check server configuration and database availability.");
  return Response.json({ error: "We could not complete that request. Please try again or call the showroom." }, { status: 500, headers: { "Cache-Control": "no-store" } });
}
