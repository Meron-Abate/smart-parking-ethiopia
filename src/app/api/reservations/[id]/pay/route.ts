import { z } from "zod";
import { route, ok } from "@/platform/http";
import { initiatePayment } from "@/modules/payments/service";

// The client chooses WHAT to pay for (deposit or a pending extension). The amount is always decided on the server.
const body = z.object({ purpose: z.enum(["DEPOSIT", "EXTENSION"]).default("DEPOSIT") });

export const POST = route({ roles: ["DRIVER"], body, rateLimit: { name: "pay", limit: 20, windowMs: 60_000 } }, async ({ user, params, body, req, ip }) => {
  const key = req.headers.get("idempotency-key")?.slice(0, 80) || undefined;
  return ok(await initiatePayment(user, params.id!, body.purpose, { idempotencyKey: key }, new Date(), ip), { status: 201 });
});
