import { callLink } from "../phone-number";
import { packed, quoteSteps, RECEIVE_OPTIONS, storeStock } from "../quote";
import type { QuoteOrder } from "../quote";
import { cartTotals, formatMoney } from "../shop";

export interface StaffEmailContent { title: string; reference: string; received?: string; dueBy?: string; /** The day a customer asked an appointment for. */ asked?: string; contact?: { name: string; phone?: string }; link: string; order?: QuoteOrder; items: string[] }

export const STAFF_FOOTER = "The customer's email, delivery address and notes are kept in the dashboard. Sign in to see them.";

const INK = "#273825", MUTED = "#5a6456", LINE = "#d4d6cb", IVORY = "#f3f0ea";
const safe = (text: string) => text.replace(/[&<>"']/g, (sign) => `&#${sign.charCodeAt(0)};`);
const cell = `padding:12px 14px 12px 0;border-bottom:1px solid ${LINE};vertical-align:top;font-size:15px;line-height:1.5`;
const heading = (text: string) => `<h2 style="margin:28px 0 8px;font-size:16px;line-height:1.4;color:${INK}">${text}</h2>`;
const list = (items: string[]) => `<ul style="margin:0;padding:0 0 0 20px;font-size:15px;line-height:1.7">${items.map((item) => `<li>${safe(item)}</li>`).join("")}</ul>`;
const fact = (label: string, value: string) => `<tr><td style="padding:4px 18px 4px 0;font-size:15px;line-height:1.5;color:${MUTED};vertical-align:top">${label}</td><td style="padding:4px 0;font-size:15px;line-height:1.5;font-weight:bold">${safe(value)}</td></tr>`;

function orderHtml(order: QuoteOrder): string {
  const totals = cartTotals(order.lines);
  const head = `padding:0 14px 8px 0;border-bottom:2px solid ${INK};font-size:13px;text-align:left;color:${MUTED}`;
  const rows = order.lines.map((line) => {
    const { count, size, covers, code } = packed(line);
    const notes = [code && `Code ${code}`, size && `Size ${size}`, covers && `Covers ${covers}`, storeStock(line)].filter(Boolean).map((note) => safe(note as string));
    const price = line.price
      ? `<strong>${formatMoney(line.price.priceCents * line.quantity)}</strong><br><span style="font-size:13px;color:${MUTED}">${formatMoney(line.price.priceCents)} each${line.sample ? ", sample price" : ""}</span>`
      : "Needs a price";
    return `<tr><td style="${cell};font-weight:bold;white-space:nowrap">${count}</td><td style="${cell}"><strong>${safe(line.name)}</strong><br><span style="font-size:13px;color:${MUTED}">${notes.join("<br>")}</span></td><td style="${cell};padding-right:0">${price}</td></tr>`;
  });
  const facts = [
    totals.saveCents > 0 && fact("List price", formatMoney(totals.listCents)),
    totals.dealCents > 0 && fact("Deals", `-${formatMoney(totals.dealCents)}`),
    totals.ownCents > 0 && fact("Discount", `${order.discountName ? `${order.discountName}, ` : ""}${order.discountPercent}%, -${formatMoney(totals.ownCents)}`),
    fact("Total before tax and delivery", totals.unpriced === order.lines.length ? "To be quoted" : `${formatMoney(totals.totalCents)}${totals.unpriced ? `, not counting ${totals.unpriced} without a price` : ""}`),
    fact("How they get it", RECEIVE_OPTIONS[order.receive]),
    order.job && fact("Job name or PO", order.job),
    order.company && fact("Trade account", order.company),
    order.extras?.length && fact("Also wants a price for", order.extras.join(", ")),
  ].filter(Boolean);
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse"><tr><td style="${head}">Quantity</td><td style="${head}">Product</td><td style="${head};padding-right:0">Price</td></tr>${rows.join("")}</table>
<table role="presentation" cellpadding="0" cellspacing="0" style="margin-top:16px;border-collapse:collapse">${facts.join("")}</table>
${heading("Before you send the quote")}${list(quoteSteps(order))}`;
}

/** The same facts as the plain text version, laid out to be read at a glance. No pictures, so nothing has to load. */
export function staffEmailHtml({ title, reference, received, dueBy, asked, contact, link, order, items }: StaffEmailContent): string {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="color-scheme" content="light"><title>${safe(title)}</title></head>
<body style="margin:0;padding:0;background:${IVORY}"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${IVORY}"><tr><td align="center" style="padding:20px 10px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;color:${INK};font-family:Arial,Helvetica,sans-serif;text-align:left"><tr><td style="padding:14px 24px;background:${INK};color:#ffffff;font-size:14px;font-weight:bold">Home Improvement Depot</td></tr>
<tr><td style="padding:26px 24px">
<h1 style="margin:0 0 6px;font-size:26px;line-height:1.25;font-weight:normal;color:${INK}">${safe(title)}</h1>
<p style="margin:0;font-size:14px;line-height:1.6;color:${MUTED}">${safe(reference)}${received ? `<br>Received ${safe(received)}` : ""}</p>
${[dueBy && `Quote promised by ${dueBy}`, asked && `Requested date: ${asked}`].map((line) => line ? `<p style="margin:12px 0 0;font-size:15px;line-height:1.5;font-weight:bold">${safe(line)}</p>` : "").join("")}
${contact ? `<p style="margin:18px 0 0;font-size:18px;line-height:1.5"><strong>${safe(contact.name)}</strong><br>${contact.phone ? `<a href="${callLink(contact.phone)}" style="color:${INK}">${safe(contact.phone)}</a>` : `<span style="font-size:15px;color:${MUTED}">No phone number given</span>`}</p>` : ""}
<p style="margin:20px 0 26px"><a href="${safe(link)}" style="display:inline-block;padding:14px 22px;background:${INK};color:#ffffff;font-size:16px;font-weight:bold;text-decoration:none;border-radius:8px">Open this request</a></p>
${order ? orderHtml(order) : items.length ? `${heading("What they chose")}${list(items)}` : ""}
<p style="margin:28px 0 0;padding-top:16px;border-top:1px solid ${LINE};font-size:13px;line-height:1.6;color:${MUTED}">${safe(STAFF_FOOTER)}</p>
</td></tr></table></td></tr></table></body></html>`;
}
