import { route, ok } from "@/platform/http";
import { forgotPasswordSchema } from "@/modules/auth/schemas";
import { requestPasswordReset } from "@/modules/auth/password-reset";

// Same answer whatever happened: it must not reveal whether an account exists.
export const POST = route({ body: forgotPasswordSchema, rateLimit: { name: "pw-forgot", limit: 5, windowMs: 15 * 60_000 } }, async ({ body, ip }) => {
  await requestPasswordReset(body.identifier, ip);
  return ok({ message: "If an account with that email exists, we have sent it a link to reset the password. It works for 30 minutes." });
});
