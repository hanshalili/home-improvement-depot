import { createHash, randomUUID } from "node:crypto";
import { z } from "zod";
import type { InquiryInput } from "../types";
import type { QuoteOrder } from "../quote";
import { validPhone } from "../phone-number";
import { ROOMS, TIMELINES } from "../project-options";
import { readPublishedProducts } from "./catalog";
import { getDatabase, transaction } from "./db";
import { ApiError } from "./errors";
import { MAX_FILES } from "../uploads";
import type { SentFile } from "../uploads";
import type { ReadyNotice } from "../ready";
import { getReady } from "./ready";
import { quoteDueAt } from "../store-settings";
import { getStoreSettings } from "./store-settings";
import { attachUploads, listUploads } from "./uploads";
import { decryptPrivateData, encryptPrivateData } from "./privacy";
import { getNotificationForInquiry, getNotificationQueueStats, MAX_NOTIFICATION_ATTEMPTS } from "./notification-state";
import { customerEmailAvailable } from "./notification-transport";
import type { NotificationDetails, NotificationQueueStats } from "./notification-state";

const inputSchema = z.object({
  name: z.string().trim().min(2,"Enter your full name.").max(120),
  email: z.email("Enter a valid email address.").max(254).transform((value) => value.toLowerCase()),
  phone: z.string().trim().max(40).refine((value) => !value || validPhone(value), "Enter a full phone number, or leave it empty.").optional(),
  message: z.string().trim().min(10,"Tell us a little more about your project (at least 10 characters).").max(5000),
  type: z.enum(["quote","appointment","general"]),
  productIds: z.array(z.string().min(1).max(180)).max(30).default([]).transform((ids) => [...new Set(ids)]),
  quantities: z.record(z.string().max(180),z.number().int().min(1).max(999)).refine((value) => Object.keys(value).length <= 30,"Choose up to 30 products.").optional(),
  project: z.object({
    room: z.enum(ROOMS).optional(),
    size: z.string().trim().max(200).optional(),
    timeline: z.enum(TIMELINES).optional(),
  }).strict().optional(),
  preferredDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a valid date.").refine((value) => {
    const date = new Date(`${value}T12:00:00Z`);
    const today = new Date(); today.setUTCHours(0,0,0,0);
    return !Number.isNaN(date.getTime()) && date.toISOString().slice(0,10) === value && date >= today && date.getTime() < today.getTime()+366*86_400_000;
  },"Choose a future date within the next year.").optional(),
  consent: z.literal(true, { error: "Please agree to be contacted about your request." }),
  files: z.array(z.uuid()).max(MAX_FILES).transform((ids) => [...new Set(ids)]).optional(),
  website: z.string().max(1000).optional(),
}).strict();

export type InquiryStatus = "new" | "contacted" | "in-progress" | "completed" | "archived";
export const inquiryStatuses: InquiryStatus[] = ["new","contacted","in-progress","completed","archived"];
type PrivatePayload = Pick<InquiryInput,"name"|"email"|"phone"|"message"|"preferredDate"|"quantities"|"project"> & {consentAt:string;order?:QuoteOrder;promise?:{dueAt:number;holdDays:number|null}};
type InquiryRow = {id:string;reference:string;type:InquiryInput["type"];status:InquiryStatus;encrypted_payload:string;created_at:number;updated_at:number};
export type InquiryDetails = Omit<InquiryRow,"encrypted_payload"> & Omit<PrivatePayload,"quantities"> & {items:{id:string;name:string;quantity:number}[];notificationState:string;notification:NotificationDetails|null;confirmationState:string|null;overdue:boolean;ready:ReadyNotice|null;files:SentFile[]};

/** Contact rules shared by the request form and the cart. */
export const contactFields = {name:inputSchema.shape.name,email:inputSchema.shape.email,phone:inputSchema.shape.phone,consent:inputSchema.shape.consent,website:inputSchema.shape.website};

export function validateInquiry(input: unknown): z.infer<typeof inputSchema> {
  const parsed = inputSchema.safeParse(input);
  if (!parsed.success) throw new ApiError(422,"Please check the highlighted fields.",z.flattenError(parsed.error).fieldErrors as Record<string,string[]>);
  return parsed.data;
}

export function saveInquiry(input: unknown, idempotencyKey: string): {id:string;reference:string;message:string;replayed:boolean} {
  const data = validateInquiry(input);
  const fingerprint = createHash("sha256").update(JSON.stringify({...data,productIds:[...data.productIds].sort()})).digest("hex");
  return storeRequest(idempotencyKey,fingerprint,Boolean(data.website),() => {
    const products = new Map(readPublishedProducts().map((product) => [product.id,product]));
    if (data.productIds.some((id) => !products.has(id))) throw new ApiError(422,"One of your selected products is no longer available. Refresh your selection.",{productIds:["Remove unavailable products and try again."]});
    return {
      type:data.type,
      payload:{name:data.name,email:data.email,phone:data.phone,message:data.message,preferredDate:data.preferredDate,quantities:data.quantities && Object.fromEntries(data.productIds.map((productId) => [productId,data.quantities![productId] ?? 1])),project:data.project},
      items:data.productIds.map((id) => ({id,name:products.get(id)!.name})),
      files:data.files,
      message:data.type === "appointment" ? "Your design appointment request is saved. Our team will contact you to confirm a time." : "Your request is saved. Our team will contact you to discuss the next steps.",
      confirmCustomer:customerEmailAvailable(),
    };
  });
}

type SavedRequest = {id:string;reference:string;message:string;replayed:boolean};
interface NewRequest { type:InquiryInput["type"]; payload:Omit<PrivatePayload,"consentAt">; items:{id:string;name:string}[]; message:string; files?:string[]; confirmCustomer?:boolean }

/** Saves one request and its emails together. Sending the same request twice returns the first one. */
export function storeRequest(idempotencyKey: string, fingerprint: string, trapped: boolean, prepare: () => NewRequest): SavedRequest {
  if (!/^[A-Za-z0-9_-]{16,100}$/.test(idempotencyKey)) throw new ApiError(400,"A valid Idempotency-Key is required. Please reload the form.");
  // Only programs fill in the hidden field; they get an ordinary-looking answer and nothing is saved.
  if (trapped) return {id:randomUUID(),reference:"HID-RECEIVED",message:"Your request has been received.",replayed:false};
  return transaction((db) => {
  const existing = db.prepare("SELECT k.body_hash,i.id,i.reference FROM idempotency_keys k JOIN inquiries i ON i.id=k.inquiry_id WHERE k.key=?").get(idempotencyKey) as {body_hash:string;id:string;reference:string} | undefined;
  if (existing) {
    if (existing.body_hash !== fingerprint) throw new ApiError(409,"This submission key was already used for a different request. Start a new request.");
    return {id:existing.id,reference:existing.reference,message:"Your request is saved. Our team will contact you to discuss the next steps.",replayed:true};
  }
  const {type,payload,items,message,files,confirmCustomer} = prepare();
  const now = Date.now();
  const id = randomUUID();
  const reference = `HID-${new Date(now).toISOString().slice(0,10).replaceAll("-","")}-${id.slice(0,8).toUpperCase()}`;
  // The promise the customer saw, so changing it later never moves a date already given.
  const {quoteDays,holdDays} = getStoreSettings();
  const promise = type === "quote" && quoteDays ? {promise:{dueAt:quoteDueAt(now,quoteDays),holdDays}} : {};
  const privatePayload: PrivatePayload = {...payload,...promise,consentAt:new Date(now).toISOString()};
  db.prepare("INSERT INTO inquiries(id,reference,type,encrypted_payload,created_at,updated_at) VALUES(?,?,?,?,?,?)").run(id,reference,type,encryptPrivateData(privatePayload),now,now);
  const insert = db.prepare("INSERT INTO inquiry_items(inquiry_id,product_id,product_name) VALUES(?,?,?)");
  for (const item of items) insert.run(id,item.id,item.name);
  if (files) attachUploads(db,files,id,now);
  db.prepare("INSERT INTO idempotency_keys(key,body_hash,inquiry_id,created_at) VALUES(?,?,?,?)").run(idempotencyKey,fingerprint,id,now);
  db.prepare("INSERT INTO notification_outbox(id,inquiry_id,next_attempt_at,created_at) VALUES(?,?,?,?)").run(randomUUID(),id,now,now);
  if (confirmCustomer) db.prepare("INSERT INTO customer_outbox(id,inquiry_id,next_attempt_at,created_at) VALUES(?,?,?,?)").run(randomUUID(),id,now,now);
  return {id,reference,message,replayed:false};
  });
}

export function getInquiry(id: string): InquiryDetails | null {
  const row = getDatabase().prepare("SELECT * FROM inquiries WHERE id=?").get(id) as InquiryRow | undefined;
  return row ? hydrateInquiry(row) : null;
}

function hydrateInquiry(row: InquiryRow): InquiryDetails {
  const {encrypted_payload,...safe} = row;
  const itemRows = getDatabase().prepare("SELECT product_id AS id,product_name AS name FROM inquiry_items WHERE inquiry_id=?").all(row.id) as {id:string;name:string}[];
  const {quantities,...contact} = decryptPrivateData<PrivatePayload>(encrypted_payload);
  const items = itemRows.map(({id,name}) => ({id,name,quantity:quantities?.[id] ?? 1}));
  const notification = getNotificationForInquiry(row.id);
  const confirmation = getDatabase().prepare("SELECT state FROM customer_outbox WHERE inquiry_id=?").get(row.id) as {state:string} | undefined;
  return {...safe,...contact,items,notificationState:notification?.state || "pending",notification,confirmationState:confirmation?.state ?? null,files:listUploads(row.id),ready:getReady(row.id),overdue:row.status === "new" && Boolean(contact.promise) && contact.promise!.dueAt < Date.now()};
}

/**
 * @deprecated Bounded compatibility helper for legacy internal callers/tests.
 * Owner-facing code must use queryInquiries() or getInquiry() so older leads stay reachable.
 */
export function listInquiries(status?: InquiryStatus): InquiryDetails[] {
  const rows = (status
    ? getDatabase().prepare("SELECT * FROM inquiries WHERE status=? ORDER BY created_at DESC LIMIT 300").all(status)
    : getDatabase().prepare("SELECT * FROM inquiries ORDER BY created_at DESC LIMIT 300").all()) as InquiryRow[];
  return rows.map(hydrateInquiry);
}

const inquiryQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(1_000_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
  status: z.enum(["all", ...inquiryStatuses]).default("all"),
  delivery: z.enum(["all", "needs-attention"]).default("all"),
  q: z.string().trim().max(200).default(""),
}).strict();

export type InquiryQuery = z.infer<typeof inquiryQuerySchema>;
export interface InquiryOverview {
  total: number;
  new: number;
  open: number;
  designRequests: number;
}
export interface InquiryPage {
  inquiries: InquiryDetails[];
  pagination: {
    page: number;
    pageSize: number;
    totalItems: number;
    totalPages: number;
    hasPrevious: boolean;
    hasNext: boolean;
  };
  stats: InquiryOverview;
  notifications: NotificationQueueStats;
}

export function validateInquiryQuery(input: unknown): InquiryQuery {
  const parsed = inquiryQuerySchema.safeParse(input);
  if (!parsed.success) {
    throw new ApiError(422, "Choose a valid inquiry page, page size, status, and search.", z.flattenError(parsed.error).fieldErrors as Record<string, string[]>);
  }
  return parsed.data;
}

export function getInquiryOverview(): InquiryOverview {
  const row = getDatabase().prepare(`SELECT
    COUNT(*) AS total,
    COALESCE(SUM(status='new'),0) AS new,
    COALESCE(SUM(status IN ('contacted','in-progress')),0) AS open,
    COALESCE(SUM(type='appointment' AND status!='archived'),0) AS designRequests
    FROM inquiries`).get();
  return { total: Number(row?.total || 0), new: Number(row?.new || 0), open: Number(row?.open || 0), designRequests: Number(row?.designRequests || 0) };
}

/** Search encrypted contact fields on the server; only the requested page crosses the client boundary. */
export function queryInquiries(input: unknown = {}): InquiryPage {
  const query = validateInquiryQuery(input);
  const db = getDatabase();
  const conditions: string[] = [];
  const bindings: (string | number)[] = [];
  if (query.status !== "all") { conditions.push("status=?"); bindings.push(query.status); }
  if (query.delivery === "needs-attention") {
    conditions.push(`EXISTS (SELECT 1 FROM notification_outbox n WHERE n.inquiry_id=inquiries.id
      AND n.state!='sent' AND (n.state='dead-letter'
      OR (n.state='sending' AND COALESCE(n.lease_expires_at,n.next_attempt_at)<=?)
      OR (n.state!='sending' AND n.attempts>=?)))`);
    bindings.push(Date.now(), MAX_NOTIFICATION_ATTEMPTS);
  }
  const where = conditions.length ? ` WHERE ${conditions.join(" AND ")}` : "";
  let totalItems = 0;
  let page = query.page;
  let rows: InquiryRow[] = [];

  if (!query.q) {
    totalItems = (db.prepare(`SELECT COUNT(*) AS count FROM inquiries${where}`).get(...bindings) as { count: number }).count;
    page = Math.min(page, Math.max(1, Math.ceil(totalItems / query.pageSize)));
    rows = db.prepare(`SELECT * FROM inquiries${where} ORDER BY created_at DESC,id DESC LIMIT ? OFFSET ?`)
      .all(...bindings, query.pageSize, (page - 1) * query.pageSize) as InquiryRow[];
  } else {
    const needle = query.q.normalize("NFKC").toLocaleLowerCase("en-US");
    const offset = (page - 1) * query.pageSize;
    let finalPage: InquiryRow[] = [];
    // The SQLite iterator holds one source row at a time. Retain at most two pages,
    // rather than loading every decrypted customer record into memory or the browser.
    const candidates = db.prepare(`SELECT * FROM inquiries${where} ORDER BY created_at DESC,id DESC`).iterate(...bindings);
    for (const candidate of candidates) {
      const row = candidate as InquiryRow;
      const contact = decryptPrivateData<PrivatePayload>(row.encrypted_payload);
      const searchable = `${row.reference} ${contact.name} ${contact.email}`.normalize("NFKC").toLocaleLowerCase("en-US");
      if (!searchable.includes(needle)) continue;
      if (totalItems % query.pageSize === 0) finalPage = [];
      finalPage.push(row);
      if (totalItems >= offset && rows.length < query.pageSize) rows.push(row);
      totalItems++;
    }
    const totalPages = Math.max(1, Math.ceil(totalItems / query.pageSize));
    if (page > totalPages) { page = totalPages; rows = finalPage; }
  }

  const totalPages = Math.max(1, Math.ceil(totalItems / query.pageSize));
  return {
    inquiries: rows.map(hydrateInquiry),
    pagination: { page, pageSize: query.pageSize, totalItems, totalPages, hasPrevious: page > 1, hasNext: page < totalPages },
    stats: getInquiryOverview(),
    notifications: getNotificationQueueStats(),
  };
}

export function updateInquiryStatus(id: string, status: InquiryStatus, ownerId: string): void {
  if (!inquiryStatuses.includes(status)) throw new ApiError(422,"Choose a valid inquiry status.");
  transaction((db) => {
    const result = db.prepare("UPDATE inquiries SET status=?,updated_at=? WHERE id=?").run(status,Date.now(),id);
    if (result.changes !== 1) throw new ApiError(404,"That inquiry was not found.");
    db.prepare("INSERT INTO audit_events(id,owner_id,action,entity_id,details,created_at) VALUES(?,?,?,?,?,?)").run(randomUUID(),ownerId,"inquiry.status",id,JSON.stringify({status}),Date.now());
  });
}
