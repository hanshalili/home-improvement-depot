import { createHash, randomUUID } from "node:crypto";
import { z } from "zod";
import { TRADE_KINDS } from "../trade";
import type { Customer } from "./customers";
import { getDatabase, transaction } from "./db";
import { ApiError } from "./errors";
import { storeRequest } from "./inquiries";
import { encryptPrivateData } from "./privacy";

const input = z.object({
  company: z.string().trim().min(2, "Enter the company name.").max(120),
  kind: z.enum(TRADE_KINDS, { error: "Choose what you do." }),
  phone: z.string().trim().min(7, "Enter a phone number.").max(40),
  license: z.string().trim().max(60).default(""),
}).strict();

/** Asks the store for trade prices. Nothing changes for the customer until the store sets their discount. */
export function requestTrade(body: unknown, idempotencyKey: string, customer: Customer): { message: string } {
  const parsed = input.safeParse(body);
  if (!parsed.success) throw new ApiError(422, "Please check the highlighted fields.", z.flattenError(parsed.error).fieldErrors as Record<string, string[]>);
  const details = parsed.data;
  const fingerprint = createHash("sha256").update(JSON.stringify(["trade", details, customer.id])).digest("hex");
  storeRequest(idempotencyKey, fingerprint, false, () => {
    const db = getDatabase(), now = Date.now();
    const status = (db.prepare("SELECT status FROM trade_requests WHERE customer_id=?").get(customer.id) as { status: string } | undefined)?.status;
    if (status && status !== "declined") throw new ApiError(409, "You already asked for a trade account.");
    db.prepare("INSERT INTO trade_requests(customer_id,status,encrypted_details,created_at) VALUES(?,'pending',?,?) ON CONFLICT(customer_id) DO UPDATE SET status='pending',encrypted_details=excluded.encrypted_details,created_at=excluded.created_at").run(customer.id, encryptPrivateData(details), now);
    // It also becomes a normal request, so the team gets the usual alert and can answer from the inbox.
    return {
      type: "general", items: [], message: "",
      payload: { name: customer.name, email: customer.email, phone: details.phone, message: [`Trade account request from ${details.company} (${details.kind}).`, details.license && `License number: ${details.license}`, "To approve it, open Customers in the dashboard and set this customer's discount."].filter(Boolean).join("\n") },
    };
  });
  return { message: "Your request is with our team. Your own prices appear here as soon as they approve it." };
}

export function declineTrade(customerId: string, ownerId: string): void {
  transaction((db) => {
    if (!Number(db.prepare("UPDATE trade_requests SET status='declined' WHERE customer_id=? AND status='pending'").run(customerId).changes)) throw new ApiError(409, "This request was already answered. Reload this page.");
    db.prepare("INSERT INTO audit_events(id,owner_id,action,entity_id,details,created_at) VALUES(?,?,?,?,?,?)").run(randomUUID(), ownerId, "trade.declined", customerId, "{}", Date.now());
  });
}
