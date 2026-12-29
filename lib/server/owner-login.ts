import { randomUUID } from "node:crypto";
import { z } from "zod";
import { hashPassword, verifyPassword, type Owner } from "./auth";
import { getDatabase, transaction } from "./db";
import { ApiError } from "./errors";
import { requireCodeWhenOn } from "./second-step";

export const ownerLoginInput = z.object({
  email: z.email("Enter a valid email address.").max(254).transform((value) => value.toLowerCase()),
  currentPassword: z.string().min(1, "Enter your current password.").max(256),
  code: z.string().max(40).optional(),
  newPassword: z.string().min(14, "Use at least 14 characters.").max(256),
}).strict();

/** Replace the owner's email and password together, and sign out every device. */
export function changeOwnerLogin(owner: Owner, input: z.output<typeof ownerLoginInput>, now = Date.now()): Owner {
  const row = getDatabase().prepare("SELECT password_hash FROM owners WHERE id=?").get(owner.id) as { password_hash: string } | undefined;
  if (!row || !verifyPassword(input.currentPassword, row.password_hash)) throw new ApiError(403, "Your current password is incorrect.");
  requireCodeWhenOn(owner.id, input.code, now);
  if (input.newPassword === input.currentPassword) throw new ApiError(422, "Choose a new password that is different from the current one.");
  const nextHash = hashPassword(input.newPassword);
  transaction((db) => {
    if (db.prepare("SELECT 1 FROM owner_invites WHERE email=?").get(input.email) || db.prepare("SELECT 1 FROM owners WHERE email=? AND id<>?").get(input.email, owner.id)) throw new ApiError(409, "That email already has a sign-in or an invitation.");
    // Matching the verified hash stops two simultaneous changes from both succeeding.
    const changed = db.prepare("UPDATE owners SET email=?,password_hash=? WHERE id=? AND password_hash=?").run(input.email, nextHash, owner.id, row.password_hash);
    if (Number(changed.changes) !== 1) throw new ApiError(409, "Your sign-in was just changed somewhere else. Sign in again.");
    db.prepare("DELETE FROM sessions WHERE owner_id=?").run(owner.id);
    // A link already sent to the old address must stop working too.
    db.prepare("DELETE FROM owner_password_resets WHERE owner_id=?").run(owner.id);
    db.prepare("INSERT INTO audit_events(id,owner_id,action,entity_id,details,created_at) VALUES(?,?,?,?,?,?)")
      .run(randomUUID(), owner.id, "owner.login", owner.id, JSON.stringify({ emailChanged: input.email !== owner.email }), now);
  });
  return { ...owner, email: input.email };
}
