import { route, ok } from "@/platform/http";
import { changePasswordSchema } from "@/modules/auth/schemas";
import { changePassword } from "@/modules/auth/password-reset";
import { attachSession } from "@/modules/auth/cookie";

// Signs out every OTHER device (passwordChangedAt) and re-issues this device's session so it stays signed in.
export const POST = route({ roles: [], body: changePasswordSchema, rateLimit: { name: "pw-change", limit: 10, windowMs: 15 * 60_000 } }, async ({ user, body, ip }) => {
  await changePassword(user.id, body.currentPassword, body.newPassword, ip);
  return attachSession(ok({ message: "Password changed." }), user.id);
});
