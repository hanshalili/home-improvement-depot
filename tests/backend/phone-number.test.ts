import assert from "node:assert/strict";
import { test } from "node:test";
import { callLink, validPhone } from "../../lib/phone-number";
import { textNumber } from "../../lib/ready";
import { customerDetails } from "../../lib/server/customer-response";
import { contactFields } from "../../lib/server/inquiries";
import { staffEmailHtml } from "../../lib/server/staff-email";

/** How customers write a number, and what the store's phone should dial. An extension follows after a short pause. */
const WRITTEN: [typed: string, dialed: string][] = [
  ["7605550100", "7605550100"], ["(760) 555-0100", "7605550100"], ["760.555.0100", "7605550100"], ["760/555-0100", "7605550100"], ["760–555–0100", "7605550100"], ["555-0100", "5550100"],
  ["+1 760 555 0100", "+17605550100"], ["+52 686 555 0100", "+526865550100"], ["1-760-555-0100", "17605550100"],
  ["760-555-0100 ext 5", "7605550100,5"], ["760-555-0100 ext. 12", "7605550100,12"], ["760-555-0100, extension 1234", "7605550100,1234"], ["760-555-0100 extensión 7", "7605550100,7"], ["760-555-0100 x5", "7605550100,5"], ["760-555-0100x5", "7605550100,5"],
  // A phone's own keypad has no letters, only signs that make a pause.
  ["7605550100,5", "7605550100,5"], ["7605550100;5", "7605550100,5"], ["7605550100#5", "7605550100,5"], ["7605550100*5", "7605550100,5"], ["+1 (760) 555-0100 ext 12345", "+17605550100,12345"],
  ["760-555-0100 cell", "7605550100"], ["Cell: 760-555-0100", "7605550100"], ["760-555-0100 (call after 5)", "7605550100"], ["760-555-0100 or 760-555-0199", "7605550100"], ["760-555-0100/760-555-0199", "7605550100"],
];

test("a phone number is taken the way people write it, with or without an extension", () => {
  for (const [typed] of WRITTEN) {
    assert.ok(validPhone(typed), typed);
    for (const rule of [contactFields.phone, customerDetails.phone]) assert.ok(rule.safeParse(typed).success, typed);
  }
});

test("a number that is too short is refused, in the form and by the server, in words that say what to do", () => {
  for (const typed of ["5", "555-01", "760 555", "call me", "x5"]) {
    assert.equal(validPhone(typed), false, typed);
    for (const rule of [contactFields.phone, customerDetails.phone]) assert.equal(rule.safeParse(typed).error?.issues[0].message, "Enter a full phone number, or leave it empty.", typed);
  }
  for (const rule of [contactFields.phone, customerDetails.phone]) assert.ok(rule.safeParse("").success, "the number is optional");
});

test("one tap in the store's email or dashboard calls the number, then the extension", () => {
  for (const [typed, dialed] of WRITTEN) assert.equal(callLink(typed), `tel:${dialed}`, typed);
  const email = staffEmailHtml({ title: "New quote request", reference: "HID-1", link: "https://example.test/admin", items: [], contact: { name: "Test Customer", phone: "760-555-0100 ext 5" } });
  assert.match(email, /<a href="tel:7605550100,5"[^>]*>760-555-0100 ext 5<\/a>/);
});

test("a text message never goes to a number made longer by an extension", () => {
  assert.deepEqual(["760-555-0100 cell", "760-555-0100 ext 5", "+1 760 555 0100 x12", "555-0100 ext 123", "1-760-555-010 x5"].map(textNumber), ["+17605550100", null, null, null, null]);
});
