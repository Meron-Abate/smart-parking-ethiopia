import { randomInt, randomUUID } from "node:crypto";
import type { Payment, PaymentPurpose, Prisma, TransactionType } from "@prisma/client";
import { db } from "@/platform/db";
import { env } from "@/platform/env";
import { AppError } from "@/platform/errors";
import { audit } from "@/modules/audit/service";
import { applyReservationAction } from "@/modules/reservations/transitions";
import { notifyBookingConfirmed, notifyExtensionConfirmed, notifyLatePaymentRefunded, notifyPaymentDeclined } from "@/modules/notifications/events";
import { activeProvider, getProvider } from "./registry";

type Tx = Prisma.TransactionClient;
const REF_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const ref = (prefix: string, n = 10) => `${prefix}-${Array.from({ length: n }, () => REF_ALPHABET[randomInt(REF_ALPHABET.length)]).join("")}`;
const LIVE = ["INITIATED", "PENDING"] as const;

export interface Actor {
  id: string;
  role: string;
}

// ─────────────────────────── ledger ───────────────────────────

/** Append-only (enforced by a database trigger). Amounts are integer santim; refunds are negative. */
export async function ledger(tx: Tx, e: { reservationId: string; facilityId: string; type: TransactionType; amountCents: number; paymentId?: string; refundId?: string }) {
  return tx.financialTransaction.create({ data: { reference: ref("TX", 12), ...e } });
}

/** Money currently held for a reservation: succeeded payments minus refunds that are done or in flight. */
export async function paidNet(tx: Tx | typeof db, reservationId: string): Promise<number> {
  const [paid, refunded] = await Promise.all([
    tx.payment.aggregate({ where: { reservationId, status: { in: ["SUCCEEDED", "REFUND_REQUIRED"] } }, _sum: { amountCents: true } }),
    tx.refund.aggregate({ where: { payment: { reservationId }, status: { in: ["PENDING", "SUCCEEDED"] } }, _sum: { amountCents: true } }),
  ]);
  return (paid._sum.amountCents ?? 0) - (refunded._sum.amountCents ?? 0);
}

// ─────────────────────────── initiate ───────────────────────────

export interface InitiateResult {
  payment: Pick<Payment, "id" | "reference" | "status" | "amountCents" | "currency" | "checkoutUrl" | "expiresAt" | "purpose"> | null;
  /** True when nothing needed paying (zero amount) and the booking was confirmed directly. */
  confirmedWithoutPayment: boolean;
}

const view = (p: Payment) => ({ id: p.id, reference: p.reference, status: p.status, amountCents: p.amountCents, currency: p.currency, checkoutUrl: p.checkoutUrl, expiresAt: p.expiresAt, purpose: p.purpose });

/**
 * Starts (or returns the already-running) checkout for a reservation deposit or a pending extension.
 * The AMOUNT IS DECIDED HERE from the reservation, never taken from the client. Safe to call repeatedly:
 * a database unique index allows only one live payment per reservation+purpose+extension.
 */
export async function initiatePayment(
  actor: Actor,
  reservationId: string,
  purpose: Extract<PaymentPurpose, "DEPOSIT" | "EXTENSION">,
  opts: { idempotencyKey?: string } = {},
  now: Date = new Date(),
  ip?: string | null,
): Promise<InitiateResult> {
  const r = await db.reservation.findFirst({
    where: { id: reservationId, userId: actor.id },
    include: { extensions: { where: { status: "PENDING_PAYMENT" }, take: 1 } },
  });
  if (!r) throw new AppError("NOT_FOUND", "Reservation not found.");

  let amountCents: number;
  let expiresAt: Date | null;
  let extensionId: string | null = null;
  if (purpose === "DEPOSIT") {
    if (r.status !== "PENDING_PAYMENT") throw new AppError("CONFLICT", "This reservation is not waiting for a deposit.");
    if (!r.holdExpiresAt || r.holdExpiresAt <= now) throw new AppError("CONFLICT", "Your hold has expired. Please search again.");
    amountCents = r.depositCents;
    expiresAt = r.holdExpiresAt;
  } else {
    const ext = r.extensions[0];
    if (!ext) throw new AppError("CONFLICT", "There is no extension waiting for payment.");
    if (!ext.holdExpiresAt || ext.holdExpiresAt <= now) throw new AppError("CONFLICT", "The extension hold has expired.");
    amountCents = ext.additionalFeeCents;
    expiresAt = ext.holdExpiresAt;
    extensionId = ext.id;
  }

  if (amountCents === 0) {
    await db.$transaction(async (tx) => {
      if (extensionId) await tx.reservationExtension.updateMany({ where: { id: extensionId, status: "PENDING_PAYMENT" }, data: { status: "CONFIRMED", holdExpiresAt: null } });
      else await tx.reservation.update({ where: { id: r.id }, data: { ...applyReservationAction(r.status, "confirm"), holdExpiresAt: null } });
    });
    if (extensionId) await notifyExtensionConfirmed(r.id);
    else await notifyBookingConfirmed(r.id);
    return { payment: null, confirmedWithoutPayment: true };
  }

  const key = opts.idempotencyKey ? `${actor.id}:${opts.idempotencyKey}` : null;
  if (key) {
    const same = await db.payment.findUnique({ where: { idempotencyKey: key } });
    if (same) {
      if (same.reservationId !== r.id || same.purpose !== purpose) throw new AppError("CONFLICT", "This idempotency key was already used for a different payment.");
      return { payment: view(same), confirmedWithoutPayment: false };
    }
  }

  // free the unique slot if an older attempt ran out of time
  await db.payment.updateMany({ where: { reservationId: r.id, purpose, extensionId, status: { in: [...LIVE] }, expiresAt: { lte: now } }, data: { status: "EXPIRED" } });
  const live = await db.payment.findFirst({ where: { reservationId: r.id, purpose, extensionId, status: { in: [...LIVE] } } });
  if (live) return { payment: view(live), confirmedWithoutPayment: false };

  const provider = await activeProvider();
  const reference = ref("PAY");
  let created: Payment;
  try {
    created = await db.payment.create({
      data: { reference, idempotencyKey: key ?? `auto:${reference}`, reservationId: r.id, extensionId, providerId: provider.id, purpose, status: "INITIATED", amountCents, expiresAt, createdAt: now },
    });
  } catch (e) {
    // lost a race with a concurrent identical request: hand back the winner
    const winner = await db.payment.findFirst({ where: { reservationId: r.id, purpose, extensionId, status: { in: [...LIVE] } } });
    if (winner) return { payment: view(winner), confirmedWithoutPayment: false };
    throw e;
  }

  try {
    const checkout = await provider.createCheckout({
      reference, amountCents, currency: created.currency,
      returnUrl: `${env().APP_ORIGIN}/bookings/${r.id}`, description: `Parking ${purpose.toLowerCase()} ${r.reference}`,
    });
    created = await db.payment.update({ where: { id: created.id }, data: { status: "PENDING", providerReference: checkout.providerReference, checkoutUrl: checkout.checkoutUrl } });
  } catch (e) {
    await db.payment.update({ where: { id: created.id }, data: { status: "FAILED", failureReason: "Could not start checkout" } });
    console.error("[payments] createCheckout failed", e);
    throw new AppError("CONFLICT", "We could not start the payment. Please try again.");
  }
  await audit({ action: "payment.initiate", actorId: actor.id, entityType: "Payment", entityId: created.id, ip, metadata: { purpose, amountCents, provider: provider.id } });
  return { payment: view(created), confirmedWithoutPayment: false };
}

// ─────────────────────────── settlement ───────────────────────────

/**
 * Brings one payment to its final state using the PROVIDER's own answer (never a webhook payload or a browser redirect).
 * Idempotent and safe under concurrency: every state change is a guarded update.
 */
export async function settlePayment(paymentId: string, now: Date = new Date()): Promise<Payment> {
  const p = await db.payment.findUnique({ where: { id: paymentId }, include: { reservation: { select: { facilityId: true } } } });
  if (!p) throw new AppError("NOT_FOUND", "Payment not found.");
  if (!(LIVE as readonly string[]).includes(p.status)) return p; // already settled: replays change nothing

  const v = await getProvider(p.providerId).verifyPayment(p.reference);

  if (v.status === "pending" || v.status === "unknown") {
    if (p.expiresAt && p.expiresAt <= now) await db.payment.updateMany({ where: { id: p.id, status: { in: [...LIVE] } }, data: { status: "EXPIRED" } });
    return (await db.payment.findUnique({ where: { id: p.id } }))!;
  }
  if (v.status === "failed") {
    const failed = await db.payment.updateMany({ where: { id: p.id, status: { in: [...LIVE] } }, data: { status: "FAILED", failureReason: "Declined by provider" } });
    if (failed.count > 0) await notifyPaymentDeclined(p.reservationId, p.purpose);
    return (await db.payment.findUnique({ where: { id: p.id } }))!;
  }
  if (v.amountCents !== p.amountCents || v.currency !== p.currency) {
    // The provider says it took a different amount than we asked for: do NOT confirm anything. Needs a human.
    await db.payment.updateMany({ where: { id: p.id, status: { in: [...LIVE] } }, data: { status: "AMOUNT_MISMATCH", failureReason: `expected ${p.amountCents} ${p.currency}, provider reports ${v.amountCents} ${v.currency}` } });
    await audit({ action: "payment.amount_mismatch", entityType: "Payment", entityId: p.id, metadata: { expected: p.amountCents, reported: v.amountCents } });
    return (await db.payment.findUnique({ where: { id: p.id } }))!;
  }

  const outcome = await db.$transaction(async (tx): Promise<"none" | "applied" | "late"> => {
    // Reservation first (same order as cancel/extend), so a concurrent cancel can't be overwritten by a stale "confirm".
    await tx.$executeRaw`SELECT id FROM "Reservation" WHERE id = ${p.reservationId} FOR UPDATE`;
    const claimed = await tx.payment.updateMany({ where: { id: p.id, status: { in: [...LIVE] } }, data: { status: "SUCCEEDED", paidAt: now, providerReference: v.providerReference ?? p.providerReference } });
    if (claimed.count === 0) return "none"; // a concurrent settle won
    await ledger(tx, { reservationId: p.reservationId, facilityId: p.reservation.facilityId, type: p.purpose === "EXTENSION" ? "EXTENSION" : "DEPOSIT", amountCents: p.amountCents, paymentId: p.id });

    let applied = false;
    if (p.purpose === "DEPOSIT") {
      const r = await tx.reservation.findUnique({ where: { id: p.reservationId } });
      if (r && r.status === "PENDING_PAYMENT" && r.holdExpiresAt && r.holdExpiresAt > now) {
        await tx.reservation.update({ where: { id: r.id }, data: { ...applyReservationAction(r.status, "confirm"), holdExpiresAt: null } });
        applied = true;
      }
    } else if (p.extensionId) {
      const ext = await tx.reservationExtension.findUnique({ where: { id: p.extensionId }, include: { reservation: true } });
      if (ext && ext.status === "PENDING_PAYMENT" && ext.holdExpiresAt && ext.holdExpiresAt > now && ["CONFIRMED", "CHECKED_IN", "ACTIVE"].includes(ext.reservation.status) && ext.reservation.endAt.getTime() === ext.newEndAt.getTime()) {
        await tx.reservationExtension.update({ where: { id: ext.id }, data: { status: "CONFIRMED", holdExpiresAt: null } });
        applied = true;
      }
    }
    if (!applied) {
      // Paid too late (hold expired, booking cancelled...). The money is real, the booking is not: refund in full.
      await tx.payment.update({ where: { id: p.id }, data: { status: "REFUND_REQUIRED", failureReason: "Paid after the booking could no longer be honoured" } });
      return "late";
    }
    return "applied";
  });

  if (outcome === "applied") {
    if (p.purpose === "EXTENSION") await notifyExtensionConfirmed(p.reservationId);
    else await notifyBookingConfirmed(p.reservationId);
  }
  if (outcome === "late") {
    await notifyLatePaymentRefunded(p.reservationId, p.amountCents);
    await audit({ action: "payment.late", entityType: "Payment", entityId: p.id, metadata: { amountCents: p.amountCents } });
    await issueRefund(p.id, p.amountCents, "Payment arrived after the booking expired or was cancelled", now);
  }
  return (await db.payment.findUnique({ where: { id: p.id } }))!;
}

export type WebhookOutcome = "processed" | "duplicate" | "ignored" | "rejected";

/** Entry point for provider callbacks. Signature-checked, de-duplicated, then settled via a server-to-server verify. */
export async function handleWebhook(providerId: string, rawBody: string, headers: Headers, now: Date = new Date()): Promise<WebhookOutcome> {
  const provider = getProvider(providerId);
  const ev = provider.parseWebhook(rawBody, headers);
  if (!ev) {
    // keep a trace of rejected deliveries (truncated, no headers) so abuse is visible
    await db.paymentWebhook.create({ data: { provider: providerId, providerEventId: `invalid:${randomUUID()}`, signatureValid: false, payload: { body: rawBody.slice(0, 500) }, error: "invalid signature or malformed body" } });
    return "rejected";
  }

  let row;
  try {
    row = await db.paymentWebhook.create({ data: { provider: providerId, providerEventId: ev.eventId, signatureValid: true, payload: ev.payload as Prisma.InputJsonValue } });
  } catch {
    const existing = await db.paymentWebhook.findUnique({ where: { provider_providerEventId: { provider: providerId, providerEventId: ev.eventId } } });
    if (existing?.processedAt) return "duplicate"; // already handled
    row = existing!; // an earlier delivery crashed mid-way: handle it now
  }

  const payment = await db.payment.findUnique({ where: { reference: ev.reference } });
  if (!payment) {
    await db.paymentWebhook.update({ where: { id: row.id }, data: { processedAt: now, error: "unknown payment reference" } });
    return "ignored";
  }
  await db.paymentWebhook.update({ where: { id: row.id }, data: { paymentId: payment.id } });
  await settlePayment(payment.id, now);
  await db.paymentWebhook.update({ where: { id: row.id }, data: { processedAt: now, error: null } });
  return "processed";
}

/** Safety net for lost webhooks: asks the provider about every payment still waiting. Run from the sweep job. */
export async function reconcilePending(now: Date = new Date(), olderThanMs = 60_000): Promise<number> {
  const stuck = await db.payment.findMany({ where: { status: { in: [...LIVE] }, createdAt: { lt: new Date(now.getTime() - olderThanMs) } }, select: { id: true }, take: 200 });
  let changed = 0;
  for (const s of stuck) {
    const before = (await db.payment.findUnique({ where: { id: s.id }, select: { status: true } }))!.status;
    try {
      const after = await settlePayment(s.id, now);
      if (after.status !== before) changed++;
    } catch (e) {
      console.error("[payments] reconcile failed", s.id, e);
    }
  }
  return changed;
}

// ─────────────────────────── refunds ───────────────────────────

/** Creates a refund record (bounded by what was actually paid) and asks the provider to execute it. */
export async function issueRefund(paymentId: string, amountCents: number, reason: string, now: Date = new Date()) {
  if (!Number.isInteger(amountCents) || amountCents <= 0) throw new AppError("VALIDATION_ERROR", "Refund amount must be positive.");
  const refund = await db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT id FROM "Payment" WHERE id = ${paymentId} FOR UPDATE`; // serialise refunds of one payment
    const p = await tx.payment.findUnique({ where: { id: paymentId } });
    if (!p || !["SUCCEEDED", "REFUND_REQUIRED"].includes(p.status)) throw new AppError("CONFLICT", "Only a paid payment can be refunded.");
    const done = await tx.refund.aggregate({ where: { paymentId, status: { in: ["PENDING", "SUCCEEDED"] } }, _sum: { amountCents: true } });
    const refundable = p.amountCents - (done._sum.amountCents ?? 0);
    if (amountCents > refundable) throw new AppError("CONFLICT", `Only ${refundable} santim of this payment can still be refunded.`);
    return tx.refund.create({ data: { reference: ref("RF"), paymentId, amountCents, reason, status: "PENDING" } });
  });
  return processRefund(refund.id, now);
}

/** Executes a PENDING (or retries a FAILED) refund with the provider. The refund reference is the provider-side idempotency key. */
export async function processRefund(refundId: string, now: Date = new Date()) {
  const claimed = await db.refund.updateMany({ where: { id: refundId, status: { in: ["PENDING", "FAILED"] } }, data: { status: "PENDING" } });
  const refund = await db.refund.findUnique({ where: { id: refundId }, include: { payment: { include: { reservation: { select: { facilityId: true } } } } } });
  if (!refund || claimed.count === 0) return refund;
  const p = refund.payment;
  let result;
  try {
    result = await getProvider(p.providerId).refund({ reference: refund.reference, paymentReference: p.reference, providerPaymentReference: p.providerReference, amountCents: refund.amountCents });
  } catch (e) {
    console.error("[payments] refund call failed", refund.reference, e);
    result = { status: "failed" as const, providerReference: null, failureReason: "Provider unreachable" };
  }
  if (result.status === "succeeded") {
    await db.$transaction(async (tx) => {
      const done = await tx.refund.updateMany({ where: { id: refund.id, status: "PENDING" }, data: { status: "SUCCEEDED", processedAt: now, providerReference: result.providerReference } });
      if (done.count === 0) return;
      await ledger(tx, { reservationId: p.reservationId, facilityId: p.reservation.facilityId, type: "REFUND", amountCents: -refund.amountCents, paymentId: p.id, refundId: refund.id });
      if (p.status === "REFUND_REQUIRED") await tx.payment.update({ where: { id: p.id }, data: { status: "SUCCEEDED" } });
    });
    await audit({ action: "refund.succeeded", entityType: "Refund", entityId: refund.id, metadata: { amountCents: refund.amountCents } });
  } else if (result.status === "failed") {
    await db.refund.updateMany({ where: { id: refund.id, status: "PENDING" }, data: { status: "FAILED", reason: `${refund.reason ?? ""} [failed: ${result.failureReason ?? "unknown"}]`.trim() } });
    await audit({ action: "refund.failed", entityType: "Refund", entityId: refund.id, metadata: { amountCents: refund.amountCents } });
  }
  return db.refund.findUnique({ where: { id: refund.id } });
}

/** Retries refunds that failed at the provider (run from the sweep job). */
export async function retryFailedRefunds(now: Date = new Date()): Promise<number> {
  const failed = await db.refund.findMany({ where: { status: { in: ["FAILED", "PENDING"] }, createdAt: { gt: new Date(now.getTime() - 7 * 86_400_000) } }, select: { id: true }, take: 100 });
  let ok = 0;
  for (const f of failed) if ((await processRefund(f.id, now))?.status === "SUCCEEDED") ok++;
  return ok;
}

/** Refunds up to `wantCents` of what a reservation paid: deposit first, then extension payments. Returns the amount refunded. */
export async function refundReservation(reservationId: string, wantCents: number, reason: string, now: Date = new Date()): Promise<number> {
  if (wantCents <= 0) return 0;
  const payments = await db.payment.findMany({
    where: { reservationId, status: { in: ["SUCCEEDED", "REFUND_REQUIRED"] } },
    include: { refunds: { where: { status: { in: ["PENDING", "SUCCEEDED"] } } } },
    orderBy: { createdAt: "asc" },
  });
  payments.sort((a, b) => Number(b.purpose === "DEPOSIT") - Number(a.purpose === "DEPOSIT"));
  let left = wantCents;
  let refunded = 0;
  for (const p of payments) {
    if (left <= 0) break;
    const room = p.amountCents - p.refunds.reduce((s, r) => s + r.amountCents, 0);
    const take = Math.min(room, left);
    if (take <= 0) continue;
    await issueRefund(p.id, take, reason, now);
    left -= take;
    refunded += take;
  }
  return refunded;
}

// ─────────────────────────── reads ───────────────────────────

export async function paymentsForReservation(actor: Actor, reservationId: string) {
  const r = await db.reservation.findFirst({ where: { id: reservationId, userId: actor.id }, select: { id: true } });
  if (!r) throw new AppError("NOT_FOUND", "Reservation not found.");
  return db.payment.findMany({
    where: { reservationId },
    select: { id: true, reference: true, purpose: true, status: true, amountCents: true, currency: true, paidAt: true, createdAt: true, providerId: true, refunds: { select: { reference: true, amountCents: true, status: true, createdAt: true } } },
    orderBy: { createdAt: "desc" },
  });
}
