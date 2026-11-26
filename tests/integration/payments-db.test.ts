import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/platform/db";
import { addVehicle } from "@/modules/vehicles/service";
import { vehicleSchema } from "@/modules/vehicles/schemas";
import { createReservationSchema } from "@/modules/reservations/schemas";
import { cancelReservation, createReservation, requestExtension, sweep } from "@/modules/reservations/service";
import {
  handleWebhook, initiatePayment, issueRefund, paidNet, paymentsForReservation, reconcilePending, refundReservation, retryFailedRefunds, settlePayment,
} from "@/modules/payments/service";
import { MOCK_SIGNATURE_HEADER, mockComplete, mockRecordCharge } from "@/modules/payments/mock-provider";
import { purgeMoney } from "../helpers/purge";

const tag = `p${Date.now()}`;
const NOW = new Date("2026-11-23T06:00:00Z");
const at = (h: number, m = 0) => new Date(Date.UTC(2026, 10, 23, h, m)).toISOString();
const MIN = 60_000;

let orgId: string;
const facilityIds: string[] = [];
const userIds: string[] = [];

interface Driver { actor: { id: string; role: string }; vehicleId: string }
async function driver(n: string): Promise<Driver> {
  const u = await db.user.create({ data: { email: `${n}.${tag}@test.example`, passwordHash: "x", role: "DRIVER" } });
  userIds.push(u.id);
  const v = await addVehicle(u.id, vehicleSchema.parse({ plateNumber: `P${tag.slice(-5)}${n}`.slice(0, 15) }));
  return { actor: { id: u.id, role: "DRIVER" }, vehicleId: v.id };
}
async function facility(name: string, policy: Record<string, unknown> = {}, cancel: Record<string, unknown> = {}, over: Record<string, unknown> = {}) {
  const f = await db.parkingFacility.create({
    data: {
      organizationId: orgId, name: `${name}-${tag}`, type: "MALL", status: "APPROVED", address: "Test", is24Hours: true,
      latitude: 9.5, longitude: 39.3, totalCapacity: 10, inventoryModel: "CAPACITY_BASED",
      reservationPolicy: { create: { depositPercent: 50, minAdvanceMinutes: 0, ...policy } },
      cancellationPolicy: { create: { freeCancelBeforeMinutes: 60, refundPercentBefore: 100, refundPercentAfter: 0, forfeitDepositOnNoShow: true, ...cancel } },
      pricingRules: { create: { firstUnitCents: 3000, additionalUnitCents: 2000 } },
      ...over,
    },
  });
  facilityIds.push(f.id);
  return f;
}
const hold = (d: Driver, facilityId: string, startH = 12, minutes = 60, now = NOW) =>
  createReservation(d.actor, createReservationSchema.parse({ facilityId, vehicleId: d.vehicleId, startAt: at(startH), durationMinutes: minutes }), now);
const deposit = async (d: Driver, rid: string, now = NOW) => (await initiatePayment(d.actor, rid, "DEPOSIT", {}, now)).payment!;
const deliver = async (reference: string, amountCents: number, outcome: "succeeded" | "failed" = "succeeded", now = NOW, eventId?: string) => {
  const dl = await mockComplete(reference, outcome, { amountCents, eventId });
  return { ...dl, outcome: await handleWebhook("mock", dl.rawBody, dl.headers, now) };
};
const res = (id: string) => db.reservation.findUniqueOrThrow({ where: { id } });
const ledgerOf = (rid: string) => db.financialTransaction.findMany({ where: { reservationId: rid }, orderBy: { createdAt: "asc" } });

beforeAll(async () => {
  orgId = (await db.organization.create({ data: { name: `Org-${tag}`, status: "ACTIVE" } })).id;
  await db.paymentProvider.upsert({ where: { id: "mock" }, update: { enabled: true }, create: { id: "mock", name: "Mock", enabled: true, isLive: false } });
  await db.platformSetting.upsert({ where: { key: "hold.minutes" }, update: {}, create: { key: "hold.minutes", value: 10 } });
});

afterAll(async () => {
  await purgeMoney(facilityIds);
  await db.reservationExtension.deleteMany({ where: { reservation: { facilityId: { in: facilityIds } } } });
  await db.reservation.deleteMany({ where: { facilityId: { in: facilityIds } } });
  await db.auditLog.deleteMany({ where: { actorId: { in: userIds } } });
  await db.parkingFacility.deleteMany({ where: { id: { in: facilityIds } } });
  await db.vehicle.deleteMany({ where: { userId: { in: userIds } } });
  await db.user.deleteMany({ where: { id: { in: userIds } } });
  await db.organization.delete({ where: { id: orgId } });
});

describe("starting a payment", () => {
  it("charges the server-decided deposit and ignores anything the client sends", async () => {
    const f = await facility("amount");
    const d = await driver("a1");
    const r = await hold(d, f.id); // fee 3000, deposit 50% = 1500
    const p = await deposit(d, r.id);
    expect(p).toMatchObject({ amountCents: 1500, status: "PENDING", currency: "ETB", purpose: "DEPOSIT" });
    expect(p.checkoutUrl).toBe(`/pay/mock/${p.reference}`);
    expect(p.expiresAt!.getTime()).toBe(r.holdExpiresAt!.getTime());
  });

  it("is idempotent: repeated and concurrent starts return ONE payment", async () => {
    const f = await facility("idem");
    const d = await driver("b1");
    const r = await hold(d, f.id);
    const results = await Promise.all(Array.from({ length: 6 }, () => initiatePayment(d.actor, r.id, "DEPOSIT", {}, NOW)));
    expect(new Set(results.map((x) => x.payment!.reference)).size).toBe(1);
    expect(await db.payment.count({ where: { reservationId: r.id } })).toBe(1);
    const again = await initiatePayment(d.actor, r.id, "DEPOSIT", { idempotencyKey: "k-1" }, NOW);
    expect(again.payment!.reference).toBe(results[0]!.payment!.reference);
  });

  it("an idempotency key cannot be reused for a different reservation", async () => {
    const f = await facility("idemkey", {}, {}, { totalCapacity: 20 });
    const d = await driver("b2");
    const r1 = await hold(d, f.id, 12);
    const r2 = await hold(d, f.id, 14);
    await initiatePayment(d.actor, r1.id, "DEPOSIT", { idempotencyKey: "same" }, NOW);
    await expect(initiatePayment(d.actor, r2.id, "DEPOSIT", { idempotencyKey: "same" }, NOW)).rejects.toMatchObject({ code: "CONFLICT" });
  });

  it("refuses other people's reservations, expired holds and reservations that are not awaiting payment", async () => {
    const f = await facility("refuse");
    const [a, b] = await Promise.all([driver("c1"), driver("c2")]);
    const r = await hold(a, f.id);
    await expect(initiatePayment(b.actor, r.id, "DEPOSIT", {}, NOW)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(initiatePayment(a.actor, r.id, "DEPOSIT", {}, new Date(NOW.getTime() + 11 * MIN))).rejects.toThrow(/expired/);
    await expect(initiatePayment(a.actor, r.id, "EXTENSION", {}, NOW)).rejects.toThrow(/no extension/i);
    const p = await deposit(a, r.id);
    await deliver(p.reference, p.amountCents);
    await expect(initiatePayment(a.actor, r.id, "DEPOSIT", {}, NOW)).rejects.toThrow(/not waiting/);
  });

  it("confirms directly when there is nothing to pay", async () => {
    const f = await facility("free", { depositPercent: 0 });
    const d = await driver("c3");
    const r = await hold(d, f.id);
    expect(await initiatePayment(d.actor, r.id, "DEPOSIT", {}, NOW)).toEqual({ payment: null, confirmedWithoutPayment: true });
    expect((await res(r.id)).status).toBe("CONFIRMED");
  });
});

describe("settlement via webhook", () => {
  it("success: payment SUCCEEDED, booking CONFIRMED, ledger credited once", async () => {
    const f = await facility("ok");
    const d = await driver("d1");
    const r = await hold(d, f.id);
    const p = await deposit(d, r.id);
    expect((await deliver(p.reference, p.amountCents)).outcome).toBe("processed");
    expect(await db.payment.findUnique({ where: { id: p.id } })).toMatchObject({ status: "SUCCEEDED" });
    expect(await res(r.id)).toMatchObject({ status: "CONFIRMED", holdExpiresAt: null, blocksInventory: true });
    const led = await ledgerOf(r.id);
    expect(led).toHaveLength(1);
    expect(led[0]).toMatchObject({ type: "DEPOSIT", amountCents: 1500, facilityId: f.id });
    expect(await paidNet(db, r.id)).toBe(1500);
  });

  it("a replayed webhook (same event id) changes nothing and is acknowledged as duplicate", async () => {
    const f = await facility("replay");
    const d = await driver("d2");
    const r = await hold(d, f.id);
    const p = await deposit(d, r.id);
    const first = await deliver(p.reference, p.amountCents, "succeeded", NOW, `evt_${tag}_1`);
    expect(first.outcome).toBe("processed");
    expect(await handleWebhook("mock", first.rawBody, first.headers, NOW)).toBe("duplicate");
    expect(await handleWebhook("mock", first.rawBody, first.headers, NOW)).toBe("duplicate");
    expect(await ledgerOf(r.id)).toHaveLength(1);
    expect(await db.paymentWebhook.count({ where: { providerEventId: `evt_${tag}_1` } })).toBe(1);
  });

  it("a DIFFERENT event for an already-settled payment is harmless (no second ledger entry or confirmation)", async () => {
    const f = await facility("replay2");
    const d = await driver("d3");
    const r = await hold(d, f.id);
    const p = await deposit(d, r.id);
    await deliver(p.reference, p.amountCents);
    expect((await deliver(p.reference, p.amountCents)).outcome).toBe("processed"); // new event id, state already final
    expect(await ledgerOf(r.id)).toHaveLength(1);
  });

  it("concurrent deliveries of the same payment settle it exactly once", async () => {
    const f = await facility("race");
    const d = await driver("d4");
    const r = await hold(d, f.id);
    const p = await deposit(d, r.id);
    await mockComplete(p.reference, "succeeded", { amountCents: p.amountCents });
    await Promise.all(Array.from({ length: 6 }, async () => {
      const dl = await mockComplete(p.reference, "succeeded", { amountCents: p.amountCents });
      return handleWebhook("mock", dl.rawBody, dl.headers, NOW);
    }));
    expect(await ledgerOf(r.id)).toHaveLength(1);
    expect((await res(r.id)).status).toBe("CONFIRMED");
  });

  it("rejects a forged or unsigned webhook and changes nothing", async () => {
    const f = await facility("forged");
    const d = await driver("d5");
    const r = await hold(d, f.id);
    const p = await deposit(d, r.id);
    const body = JSON.stringify({ event_id: `evt_${tag}_forged`, tx_ref: p.reference, status: "succeeded" });
    expect(await handleWebhook("mock", body, new Headers({ [MOCK_SIGNATURE_HEADER]: "ab".repeat(32) }), NOW)).toBe("rejected");
    expect(await handleWebhook("mock", body, new Headers(), NOW)).toBe("rejected");
    expect((await res(r.id)).status).toBe("PENDING_PAYMENT");
    expect((await db.payment.findUnique({ where: { id: p.id } }))!.status).toBe("PENDING");
    expect(await ledgerOf(r.id)).toHaveLength(0);
    expect(await db.paymentWebhook.count({ where: { signatureValid: false, payload: { path: ["body"], string_contains: p.reference } } })).toBeGreaterThanOrEqual(2);
  });

  it("a signed webhook CLAIMING success does not confirm anything unless the provider verifies it", async () => {
    const f = await facility("lying");
    const d = await driver("d6");
    const r = await hold(d, f.id);
    const p = await deposit(d, r.id);
    // provider-side nothing happened (no charge recorded) but a correctly signed "succeeded" event arrives
    const { signMock } = await import("@/modules/payments/mock-provider");
    const body = JSON.stringify({ event_id: `evt_${tag}_lie`, tx_ref: p.reference, status: "succeeded" });
    await handleWebhook("mock", body, new Headers({ [MOCK_SIGNATURE_HEADER]: signMock(body) }), NOW);
    expect((await res(r.id)).status).toBe("PENDING_PAYMENT");
    expect((await db.payment.findUnique({ where: { id: p.id } }))!.status).toBe("PENDING");
  });

  it("an amount that differs from what we asked for is flagged and confirms nothing", async () => {
    const f = await facility("mismatch");
    const d = await driver("d7");
    const r = await hold(d, f.id);
    const p = await deposit(d, r.id);
    await deliver(p.reference, p.amountCents - 100);
    expect(await db.payment.findUnique({ where: { id: p.id } })).toMatchObject({ status: "AMOUNT_MISMATCH" });
    expect((await res(r.id)).status).toBe("PENDING_PAYMENT");
    expect(await ledgerOf(r.id)).toHaveLength(0);
  });

  it("a declined payment leaves the hold in place and can be retried", async () => {
    const f = await facility("retry");
    const d = await driver("d8");
    const r = await hold(d, f.id);
    const p1 = await deposit(d, r.id);
    await deliver(p1.reference, p1.amountCents, "failed");
    expect((await db.payment.findUnique({ where: { id: p1.id } }))!.status).toBe("FAILED");
    expect((await res(r.id)).status).toBe("PENDING_PAYMENT");
    const p2 = await deposit(d, r.id);
    expect(p2.reference).not.toBe(p1.reference);
    await deliver(p2.reference, p2.amountCents);
    expect((await res(r.id)).status).toBe("CONFIRMED");
    expect(await ledgerOf(r.id)).toHaveLength(1);
  });

  it("an unknown reference is acknowledged and recorded, not an error", async () => {
    const dl = await mockComplete("PAY-DOESNOTEXIST", "succeeded", { amountCents: 100 });
    expect(await handleWebhook("mock", dl.rawBody, dl.headers, NOW)).toBe("ignored");
    await db.platformSetting.deleteMany({ where: { key: "mock.charge.PAY-DOESNOTEXIST" } });
    await db.paymentWebhook.deleteMany({ where: { error: "unknown payment reference" } });
  });
});

describe("paying too late", () => {
  it("payment after the hold expired is refunded in full and the booking stays expired", async () => {
    const f = await facility("late", {}, {}, { totalCapacity: 1 });
    const [a, b] = await Promise.all([driver("e1"), driver("e2")]);
    const r = await hold(a, f.id);
    const p = await deposit(a, r.id);
    const later = new Date(NOW.getTime() + 12 * MIN);
    await sweep(later);
    await hold(b, f.id, 12, 60, later); // someone else takes the freed unit
    await deliver(p.reference, p.amountCents, "succeeded", later);
    expect((await res(r.id)).status).toBe("EXPIRED");
    const pay = await db.payment.findUniqueOrThrow({ where: { id: p.id }, include: { refunds: true } });
    expect(pay.status).toBe("SUCCEEDED"); // settled; the refund record carries the rest
    expect(pay.refunds).toHaveLength(1);
    expect(pay.refunds[0]).toMatchObject({ amountCents: 1500, status: "SUCCEEDED" });
    const led = await ledgerOf(r.id);
    expect(led.map((l) => [l.type, l.amountCents])).toEqual([["DEPOSIT", 1500], ["REFUND", -1500]]);
    expect(await paidNet(db, r.id)).toBe(0);
  });

  it("payment on a cancelled booking is refunded too", async () => {
    const f = await facility("latecancel");
    const d = await driver("e3");
    const r = await hold(d, f.id);
    const p = await deposit(d, r.id);
    await cancelReservation(d.actor, r.id, NOW);
    await deliver(p.reference, p.amountCents);
    expect((await res(r.id)).status).toBe("CANCELLED");
    expect(await paidNet(db, r.id)).toBe(0);
  });
});

describe("refunds", () => {
  const paid = async (f: { id: string }, d: Driver, startH = 12) => {
    const r = await hold(d, f.id, startH);
    const p = await deposit(d, r.id);
    await deliver(p.reference, p.amountCents);
    return { r, p };
  };

  it("cancelling before the deadline refunds the deposit per policy; ledger nets to zero", async () => {
    const f = await facility("cx1");
    const d = await driver("f1");
    const { r } = await paid(f, d);
    const out = await cancelReservation(d.actor, r.id, NOW);
    expect(out).toMatchObject({ refundDueCents: 1500, refundedCents: 1500 });
    expect((await ledgerOf(r.id)).reduce((s, l) => s + l.amountCents, 0)).toBe(0);
    expect(await paidNet(db, r.id)).toBe(0);
  });

  it("cancelling after the deadline refunds the (smaller) after-deadline percentage", async () => {
    const f = await facility("cx2", {}, { refundPercentAfter: 40 });
    const d = await driver("f2");
    const { r } = await paid(f, d, 8);
    const out = await cancelReservation(d.actor, r.id, new Date(Date.UTC(2026, 10, 23, 7, 30))); // 30 min before 08:00Z
    expect(out).toMatchObject({ refundDueCents: 600, refundedCents: 600 });
    expect(await paidNet(db, r.id)).toBe(900);
  });

  it("a refund can never exceed what was paid, even when asked repeatedly or concurrently", async () => {
    const f = await facility("cx3");
    const d = await driver("f3");
    const { p } = await paid(f, d);
    const attempts = await Promise.allSettled(Array.from({ length: 5 }, () => issueRefund(p.id, 1000, "test", NOW)));
    expect(attempts.filter((x) => x.status === "fulfilled")).toHaveLength(1); // 1000 fits once, the rest exceed the 1500 paid
    const total = (await db.refund.aggregate({ where: { paymentId: p.id }, _sum: { amountCents: true } }))._sum.amountCents;
    expect(total).toBeLessThanOrEqual(1500);
    await expect(issueRefund(p.id, 501, "too much", NOW)).rejects.toMatchObject({ code: "CONFLICT" });
    await expect(issueRefund(p.id, 0, "zero", NOW)).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
  });

  it("cancelling twice (even concurrently) refunds once", async () => {
    const f = await facility("cx4");
    const d = await driver("f4");
    const { r } = await paid(f, d);
    const results = await Promise.allSettled([cancelReservation(d.actor, r.id, NOW), cancelReservation(d.actor, r.id, NOW), cancelReservation(d.actor, r.id, NOW)]);
    expect(results.filter((x) => x.status === "fulfilled")).toHaveLength(1);
    expect(await db.refund.count({ where: { payment: { reservationId: r.id } } })).toBe(1);
  });

  it("a cancellation is never blocked by a provider failure; the refund is retried later", async () => {
    const f = await facility("cx5");
    const d = await driver("f5");
    const { r, p } = await paid(f, d);
    const registry = await import("@/modules/payments/mock-provider");
    const real = registry.mockProvider.refund;
    registry.mockProvider.refund = async () => ({ status: "failed", providerReference: null, failureReason: "outage" });
    try {
      const out = await cancelReservation(d.actor, r.id, NOW);
      expect(out.refundDueCents).toBe(1500);
      expect((await res(r.id)).status).toBe("CANCELLED");
      expect(await db.refund.findFirstOrThrow({ where: { paymentId: p.id } })).toMatchObject({ status: "FAILED" });
      expect(await ledgerOf(r.id)).toHaveLength(1); // nothing refunded yet
    } finally {
      registry.mockProvider.refund = real;
    }
    expect(await retryFailedRefunds(NOW)).toBeGreaterThanOrEqual(1);
    expect(await db.refund.findFirstOrThrow({ where: { paymentId: p.id } })).toMatchObject({ status: "SUCCEEDED" });
    expect((await ledgerOf(r.id)).reduce((s, l) => s + l.amountCents, 0)).toBe(0);
    expect(await retryFailedRefunds(NOW)).toBe(0); // nothing left to do
  });

  it("refundReservation spreads a refund over deposit then extension payments", async () => {
    const f = await facility("cx6");
    const d = await driver("f6");
    const { r } = await paid(f, d);
    const ext = await requestExtension(d.actor, r.id, 60, NOW); // +2000 fee
    const xp = (await initiatePayment(d.actor, r.id, "EXTENSION", {}, NOW)).payment!;
    expect(xp.amountCents).toBe(ext.additionalFeeCents);
    await deliver(xp.reference, xp.amountCents);
    expect(await paidNet(db, r.id)).toBe(1500 + 2000);
    expect(await refundReservation(r.id, 2000, "test", NOW)).toBe(2000);
    const pays = await paymentsForReservation(d.actor, r.id);
    expect(pays.find((x) => x.purpose === "DEPOSIT")!.refunds[0]!.amountCents).toBe(1500);
    expect(pays.find((x) => x.purpose === "EXTENSION")!.refunds[0]!.amountCents).toBe(500);
  });
});

describe("no-show money", () => {
  it("forfeit policy: the deposit is kept and recorded as a FORFEITURE; no refund", async () => {
    const f = await facility("ns1", { graceMinutes: 15 }, { forfeitDepositOnNoShow: true });
    const d = await driver("g1");
    const r = await hold(d, f.id, 8);
    const p = await deposit(d, r.id);
    await deliver(p.reference, p.amountCents);
    await sweep(new Date(Date.UTC(2026, 10, 23, 8, 20)));
    expect((await res(r.id)).status).toBe("NO_SHOW");
    expect((await ledgerOf(r.id)).map((l) => [l.type, l.amountCents])).toEqual([["DEPOSIT", 1500], ["FORFEITURE", 1500]]);
    expect(await db.refund.count({ where: { payment: { reservationId: r.id } } })).toBe(0);
    await sweep(new Date(Date.UTC(2026, 10, 23, 9)));
    expect(await ledgerOf(r.id)).toHaveLength(2); // sweeping again does not double-book it
  });

  it("non-forfeit policy: the deposit is refunded", async () => {
    const f = await facility("ns2", { graceMinutes: 15 }, { forfeitDepositOnNoShow: false });
    const d = await driver("g2");
    const r = await hold(d, f.id, 8);
    const p = await deposit(d, r.id);
    await deliver(p.reference, p.amountCents);
    await sweep(new Date(Date.UTC(2026, 10, 23, 8, 20)));
    expect((await ledgerOf(r.id)).map((l) => [l.type, l.amountCents])).toEqual([["DEPOSIT", 1500], ["REFUND", -1500]]);
  });
});

describe("extensions", () => {
  it("an extension is paid separately; paying confirms it", async () => {
    const f = await facility("ex1", {}, {}, { totalCapacity: 3 });
    const d = await driver("h1");
    const r = await hold(d, f.id);
    const p = await deposit(d, r.id);
    await deliver(p.reference, p.amountCents);
    const ext = await requestExtension(d.actor, r.id, 60, NOW);
    const xp = (await initiatePayment(d.actor, r.id, "EXTENSION", {}, NOW)).payment!;
    expect(xp).toMatchObject({ amountCents: 2000, purpose: "EXTENSION" });
    await deliver(xp.reference, xp.amountCents);
    expect(await db.reservationExtension.findUniqueOrThrow({ where: { id: ext.id } })).toMatchObject({ status: "CONFIRMED", holdExpiresAt: null });
    expect((await ledgerOf(r.id)).map((l) => l.type)).toEqual(["DEPOSIT", "EXTENSION"]);
  });

  it("an extension paid after its hold expired is refunded and the time stays released", async () => {
    const f = await facility("ex2", {}, {}, { totalCapacity: 3 });
    const d = await driver("h2");
    const r = await hold(d, f.id);
    const p = await deposit(d, r.id);
    await deliver(p.reference, p.amountCents);
    await requestExtension(d.actor, r.id, 60, NOW);
    const xp = (await initiatePayment(d.actor, r.id, "EXTENSION", {}, NOW)).payment!;
    const later = new Date(NOW.getTime() + 12 * MIN);
    await sweep(later);
    await deliver(xp.reference, xp.amountCents, "succeeded", later);
    expect((await res(r.id)).endAt.toISOString()).toBe(at(13)); // original end restored
    expect((await ledgerOf(r.id)).map((l) => [l.type, l.amountCents])).toEqual([["DEPOSIT", 1500], ["EXTENSION", 2000], ["REFUND", -2000]]);
  });
});

describe("reconciliation of lost webhooks", () => {
  it("a payment the provider completed but whose webhook never arrived is settled by reconcile", async () => {
    const f = await facility("rec1");
    const d = await driver("i1");
    const r = await hold(d, f.id);
    const p = await deposit(d, r.id);
    await mockRecordCharge(p.reference, { status: "succeeded", amountCents: p.amountCents, currency: "ETB" }); // no webhook sent
    expect((await res(r.id)).status).toBe("PENDING_PAYMENT");
    await reconcilePending(new Date(NOW.getTime() + 2 * MIN));
    expect((await res(r.id)).status).toBe("CONFIRMED");
    expect(await ledgerOf(r.id)).toHaveLength(1);
  });

  it("a payment nobody completed expires with its hold", async () => {
    const f = await facility("rec2");
    const d = await driver("i2");
    const r = await hold(d, f.id);
    const p = await deposit(d, r.id);
    const later = new Date(NOW.getTime() + 11 * MIN);
    await reconcilePending(later);
    expect((await db.payment.findUnique({ where: { id: p.id } }))!.status).toBe("EXPIRED");
    await sweep(later);
    expect((await res(r.id)).status).toBe("EXPIRED");
  });

  it("settling a payment twice is harmless", async () => {
    const f = await facility("rec3");
    const d = await driver("i3");
    const r = await hold(d, f.id);
    const p = await deposit(d, r.id);
    await mockRecordCharge(p.reference, { status: "succeeded", amountCents: p.amountCents, currency: "ETB" });
    await Promise.all([settlePayment(p.id, NOW), settlePayment(p.id, NOW), settlePayment(p.id, NOW)]);
    expect(await ledgerOf(r.id)).toHaveLength(1);
  });
});

describe("ledger protection", () => {
  it("is append-only and sign-checked at the database level", async () => {
    const f = await facility("led");
    const d = await driver("j1");
    const r = await hold(d, f.id);
    const p = await deposit(d, r.id);
    await deliver(p.reference, p.amountCents);
    const [row] = await ledgerOf(r.id);
    await expect(db.financialTransaction.update({ where: { id: row!.id }, data: { amountCents: 1 } })).rejects.toThrow(/append-only/);
    await expect(db.financialTransaction.delete({ where: { id: row!.id } })).rejects.toThrow(/append-only/);
    await expect(db.financialTransaction.create({ data: { reference: `TX-NEG-${tag}`, reservationId: r.id, facilityId: f.id, type: "REFUND", amountCents: 5 } })).rejects.toThrow();
    await expect(db.financialTransaction.create({ data: { reference: `TX-DUP-${tag}`, reservationId: r.id, facilityId: f.id, type: "DEPOSIT", amountCents: 1500, paymentId: p.id } })).rejects.toThrow();
  });

  it("the payments list shows only the owner's own payments", async () => {
    const f = await facility("own");
    const [a, b] = await Promise.all([driver("k1"), driver("k2")]);
    const r = await hold(a, f.id);
    await deposit(a, r.id);
    expect(await paymentsForReservation(a.actor, r.id)).toHaveLength(1);
    await expect(paymentsForReservation(b.actor, r.id)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});
