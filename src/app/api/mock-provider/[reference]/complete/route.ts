import { z } from "zod";
import { route, ok } from "@/platform/http";
import { db } from "@/platform/db";
import { AppError } from "@/platform/errors";
import { mockComplete, mockPaymentsAllowed } from "@/modules/payments/mock-provider";
import { handleWebhook } from "@/modules/payments/service";

/**
 * MOCK PROVIDER, "customer pressed a button on the provider's page". Records the outcome on the (fake) provider side,
 * then delivers a signed webhook to the SAME handler a real provider would call. No real money moves.
 * Only the payer can complete their own payment, and only while the mock provider is allowed.
 */
export const POST = route({ roles: ["DRIVER"], body: z.object({ outcome: z.enum(["succeeded", "failed"]) }) }, async ({ user, params, body }) => {
  if (!mockPaymentsAllowed()) throw new AppError("NOT_FOUND", "Not found.");
  const payment = await db.payment.findFirst({ where: { reference: params.reference!, providerId: "mock", reservation: { userId: user.id } } });
  if (!payment) throw new AppError("NOT_FOUND", "Payment not found.");
  const delivery = await mockComplete(payment.reference, body.outcome, { amountCents: payment.amountCents, currency: payment.currency });
  const outcome = await handleWebhook("mock", delivery.rawBody, delivery.headers);
  return ok({ outcome, reservationId: payment.reservationId });
});
