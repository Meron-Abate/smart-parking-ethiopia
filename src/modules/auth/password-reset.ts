/**
 * Phase 8: forgotten passwords and password changes.
 *
 *  request  → a one-time link (32 random bytes; only the SHA-256 hash is stored) valid 30 minutes, emailed to the
 *             account's address. The answer is the same whether or not the account exists (no account fishing), and
 *             at most 3 links per account per hour are sent.
 *  confirm  → link used once; new password; every other reset link for the account is voided; all existing
 *             sessions are signed out (passwordChangedAt); lockout cleared.
 *  change   → signed-in user with their current password; same session sign-out except the device that changed it.
 */
import { createHash, randomBytes } from "node:crypto";
import { db } from "@/platform/db";
import { AppError } from "@/platform/errors";
import { audit } from "@/modules/audit/service";
import { emailProvider } from "@/modules/notifications/email";
import { notify } from "@/modules/notifications/service";
import { notifyPasswordChanged } from "@/modules/notifications/events";
import { hashPassword, verifyPassword } from "./password";
import { normalizePhone } from "./schemas";

const TTL_MS = 30 * 60_000;
const MAX_PER_HOUR = 3;
const hash = (t: string) => createHash("sha256").update(t).digest("hex");

export type ResetRequestOutcome = "sent" | "no_account" | "throttled" | "undeliverable";

/** Never reveals the outcome to the caller's client; the route answers the same text for all of them. */
export async function requestPasswordReset(identifier: string, ip?: string | null, now: Date = new Date()): Promise<ResetRequestOutcome> {
  const id = identifier.trim();
  const phone = normalizePhone(id);
  const user = await db.user.findFirst({ where: phone ? { phone } : { email: id.toLowerCase() }, select: { id: true, email: true, status: true } });
  if (!user || user.status !== "ACTIVE") return "no_account";

  const recent = await db.authToken.count({ where: { userId: user.id, purpose: "PASSWORD_RESET", createdAt: { gt: new Date(now.getTime() - 3_600_000) } } });
  if (recent >= MAX_PER_HOUR) {
    await audit({ action: "auth.reset_throttled", actorId: user.id, entityType: "User", entityId: user.id, ip });
    return "throttled";
  }
  // No SMS provider yet: an account with only a phone number can't receive the link.
  if (!user.email || !emailProvider()) {
    await audit({ action: "auth.reset_undeliverable", actorId: user.id, entityType: "User", entityId: user.id, ip });
    return "undeliverable";
  }

  const token = randomBytes(32).toString("base64url");
  await db.authToken.create({ data: { userId: user.id, purpose: "PASSWORD_RESET", tokenHash: hash(token), expiresAt: new Date(now.getTime() + TTL_MS) } });
  await notify(user.id, {
    event: "auth.password_reset",
    title: "Reset your password",
    body: "Someone (hopefully you) asked to reset the password of your Smart Parking Ethiopia account. The link works once, for 30 minutes. If it wasn't you, ignore this email: your password stays the same.",
    link: `/reset-password?token=${token}`,
    inApp: false,
    secret: true,
  });
  await audit({ action: "auth.reset_requested", actorId: user.id, entityType: "User", entityId: user.id, ip });
  return "sent";
}

async function setPassword(userId: string, newPassword: string, now: Date) {
  await db.user.update({
    where: { id: userId },
    data: { passwordHash: await hashPassword(newPassword), passwordChangedAt: now, mustChangePassword: false, failedLoginCount: 0, lockedUntil: null },
  });
}

export async function confirmPasswordReset(token: string, newPassword: string, ip?: string | null, now: Date = new Date()) {
  const row = await db.authToken.findUnique({ where: { tokenHash: hash(token) } });
  const invalid = () => new AppError("VALIDATION_ERROR", "This reset link is invalid or has expired. Ask for a new one.");
  if (!row || row.purpose !== "PASSWORD_RESET" || row.usedAt || row.expiresAt <= now) throw invalid();
  // claim it: two clicks on the same link can't both succeed
  const claimed = await db.authToken.updateMany({ where: { id: row.id, usedAt: null }, data: { usedAt: now } });
  if (claimed.count === 0) throw invalid();
  const user = await db.user.findUnique({ where: { id: row.userId }, select: { status: true } });
  if (!user || user.status !== "ACTIVE") throw invalid();
  await setPassword(row.userId, newPassword, now);
  await db.authToken.updateMany({ where: { userId: row.userId, purpose: "PASSWORD_RESET", usedAt: null }, data: { usedAt: now } });
  await audit({ action: "auth.password_reset", actorId: row.userId, entityType: "User", entityId: row.userId, ip });
  await notifyPasswordChanged(row.userId);
}

export async function changePassword(userId: string, currentPassword: string, newPassword: string, ip?: string | null, now: Date = new Date()) {
  const u = await db.user.findUnique({ where: { id: userId }, select: { passwordHash: true } });
  if (!u || !(await verifyPassword(currentPassword, u.passwordHash))) {
    throw new AppError("VALIDATION_ERROR", "Your current password is not correct.", { fieldErrors: { currentPassword: ["Your current password is not correct."] } });
  }
  if (await verifyPassword(newPassword, u.passwordHash)) {
    throw new AppError("VALIDATION_ERROR", "Choose a password different from the current one.", { fieldErrors: { newPassword: ["Choose a different password."] } });
  }
  await setPassword(userId, newPassword, now);
  await audit({ action: "auth.password_changed", actorId: userId, entityType: "User", entityId: userId, ip });
  await notifyPasswordChanged(userId);
}

/** Housekeeping: forget used or long-expired one-time tokens. */
export const purgeAuthTokens = (now: Date = new Date()) =>
  db.authToken.deleteMany({ where: { OR: [{ usedAt: { not: null } }, { expiresAt: { lt: now } }], createdAt: { lt: new Date(now.getTime() - 7 * 86_400_000) } } });
