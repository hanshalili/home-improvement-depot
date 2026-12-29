import { createHash } from "node:crypto";
import { PASSWORD_MAX, PASSWORD_MIN } from "../password";
import { ApiError } from "./errors";

const refuse = (message: string) => new ApiError(422, message, { password: [message] });

/**
 * Length matters, not symbols. A password known from a data leak is refused: only the first 5 of the 40 characters
 * of its fingerprint leave this website, which is not enough to tell which password was checked.
 */
export async function assertGoodPassword(password: string, email: string, send: typeof fetch = globalThis.fetch): Promise<void> {
  if ([...password].length < PASSWORD_MIN || password.length > PASSWORD_MAX) throw refuse("Use at least 15 characters. Three or four words work well.");
  const plain = password.toLowerCase().replace(/[^\p{L}\p{N}]/gu, ""), [mailbox] = email.toLowerCase().split("@");
  const expected = [email.toLowerCase().replace(/[^\p{L}\p{N}]/gu, ""), mailbox.replace(/[^\p{L}\p{N}]/gu, ""), "homeimprovementdepot", "thehomeimprovementdepot", "thehomeimprovementdepotcom"];
  if (expected.includes(plain) || new Set(plain).size < 5) throw refuse("This password is too easy to guess. Please choose another one.");
  const fingerprint = createHash("sha1").update(password).digest("hex").toUpperCase();
  let list: string;
  try {
    const response = await send(`https://api.pwnedpasswords.com/range/${fingerprint.slice(0, 5)}`, { headers: { "Add-Padding": "true" }, signal: AbortSignal.timeout(2500) });
    if (!response.ok) return;
    list = await response.text();
  } catch { return; } // The list being away must not stop anyone from getting in.
  const found = list.split(/\r?\n/).find((line) => line.startsWith(`${fingerprint.slice(5)}:`));
  if (found && Number(found.split(":")[1]) > 0) throw refuse("This password is known from a data leak on another website. Please choose another one.");
}
