import { route, ok } from "@/platform/http";
import { resetPasswordSchema } from "@/modules/auth/schemas";
import { confirmPasswordReset } from "@/modules/auth/password-reset";

export const POST = route({ body: resetPasswordSchema, rateLimit: { name: "pw-reset", limit: 10, windowMs: 15 * 60_000 } }, async ({ body, ip }) => {
  await confirmPasswordReset(body.token, body.password, ip);
  return ok({ message: "Password changed. You can sign in now." });
});
