import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { db } from "@/platform/db";
import { env } from "@/platform/env";
import type { CheckoutRequest, CheckoutResult, ParsedWebhook, PaymentProvider, ProviderPayment, RefundRequest, RefundResult } from "./provider";

/**
 * MOCK PAYMENT PROVIDER: development and staging only. NO REAL MONEY MOVES.
 *
 * It behaves like a hosted-checkout provider so the real flow can be exercised end to end:
 *   createCheckout  -> returns a checkout URL on OUR app (/pay/mock/:reference)
 *   customer clicks -> the mock "provider side" records the outcome (mockCharge) and delivers a SIGNED webhook
 *   webhook         -> verified (HMAC), de-duplicated, then settlement re-verifies via verifyPayment()
 *
 * To go live: write a provider implementing PaymentProvider for Chapa/Telebirr (verify their current API docs first),
 * register it in registry.ts, and keep this one disabled in production (see mockPaymentsAllowed()).
 */

export const MOCK_SIGNATURE_HEADER = "x-mock-signature";

/** The mock is available outside production, or in production only when explicitly allowed (e.g. a staging site). */
export const mockPaymentsAllowed = (): boolean => env().NODE_ENV !== "production" || process.env.ALLOW_MOCK_PAYMENTS === "true";

const secret = () => `mock-webhook:${env().AUTH_SECRET}`;
export const signMock = (rawBody: string): string => createHmac("sha256", secret()).update(rawBody).digest("hex");

function safeEqualHex(a: string, b: string): boolean {
  const x = Buffer.from(a, "hex");
  const y = Buffer.from(b, "hex");
  return x.length === y.length && x.length > 0 && timingSafeEqual(x, y);
}

// ── the mock "provider side" state, kept in platform settings so it survives restarts ──
type MockCharge = { status: "succeeded" | "failed"; amountCents: number; currency: string };
const chargeKey = (reference: string) => `mock.charge.${reference}`;

export async function mockRecordCharge(reference: string, charge: MockCharge): Promise<void> {
  await db.platformSetting.upsert({ where: { key: chargeKey(reference) }, update: { value: charge }, create: { key: chargeKey(reference), value: charge } });
}

/**
 * What the customer "did" on the mock checkout page. Returns the signed webhook delivery the real provider would send.
 * `claimedAmountCents` lets tests simulate a tampered amount.
 */
export async function mockComplete(reference: string, outcome: "succeeded" | "failed", opts: { amountCents: number; currency?: string; eventId?: string }) {
  await mockRecordCharge(reference, { status: outcome, amountCents: opts.amountCents, currency: opts.currency ?? "ETB" });
  const rawBody = JSON.stringify({ event_id: opts.eventId ?? `evt_${randomUUID()}`, tx_ref: reference, status: outcome });
  return { rawBody, headers: new Headers({ [MOCK_SIGNATURE_HEADER]: signMock(rawBody), "content-type": "application/json" }) };
}

export const mockProvider: PaymentProvider = {
  id: "mock",
  isLive: false,

  async createCheckout(req: CheckoutRequest): Promise<CheckoutResult> {
    return { providerReference: `mock_${req.reference}`, checkoutUrl: `/pay/mock/${encodeURIComponent(req.reference)}` };
  },

  parseWebhook(rawBody, headers): ParsedWebhook | null {
    const sig = headers.get(MOCK_SIGNATURE_HEADER);
    if (!sig || !safeEqualHex(sig, signMock(rawBody))) return null;
    try {
      const j = JSON.parse(rawBody) as { event_id?: string; tx_ref?: string; status?: string };
      if (!j.event_id || !j.tx_ref) return null;
      return { eventId: j.event_id, reference: j.tx_ref, claimedStatus: String(j.status), payload: j };
    } catch {
      return null;
    }
  },

  async verifyPayment(reference): Promise<ProviderPayment> {
    const row = await db.platformSetting.findUnique({ where: { key: chargeKey(reference) } });
    const c = row?.value as MockCharge | null | undefined;
    if (!c) return { status: "pending", amountCents: 0, currency: "ETB", providerReference: `mock_${reference}` };
    return { status: c.status, amountCents: c.amountCents, currency: c.currency, providerReference: `mock_${reference}` };
  },

  async refund(req: RefundRequest): Promise<RefundResult> {
    return { status: "succeeded", providerReference: `mock_refund_${req.reference}` };
  },
};
