import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/platform/db";
import { addVehicle } from "@/modules/vehicles/service";
import { vehicleSchema } from "@/modules/vehicles/schemas";
import { createReservationSchema } from "@/modules/reservations/schemas";
import { cancelReservation, createReservation, requestExtension, sweep } from "@/modules/reservations/service";
import { handleWebhook, initiatePayment } from "@/modules/payments/service";
import { mockComplete } from "@/modules/payments/mock-provider";
import { checkIn, checkOut, checkOutPreview, gateOverview, issueEntryCode, localDayStart, lookup, previewArrival } from "@/modules/checkin/service";
import { purgeMoney } from "../helpers/purge";

const tag = `c${Date.now()}`;
const NOW = new Date("2026-11-23T06:00:00Z");
const at = (h: number, m = 0) => new Date(Date.UTC(2026, 10, 23, h, m));
const MIN = 60_000;

let orgId: string;
const facilityIds: string[] = [];
const userIds: string[] = [];

interface Driver { actor: { id: string; role: string }; vehicleId: string; plate: string }
async function driver(n: string): Promise<Driver> {
  const u = await db.user.create({ data: { email: `${n}.${tag}@test.example`, passwordHash: "x", role: "DRIVER" } });
  userIds.push(u.id);
  const plate = `AA${tag.slice(-5)}${n}`.slice(0, 15).toUpperCase();
  const v = await addVehicle(u.id, vehicleSchema.parse({ plateNumber: plate }));
  return { actor: { id: u.id, role: "DRIVER" }, vehicleId: v.id, plate };
}
async function staffOf(facilityId: string, n: string) {
  const u = await db.user.create({ data: { email: `${n}.${tag}@test.example`, passwordHash: "x", role: "ATTENDANT" } });
  userIds.push(u.id);
  await db.facilityStaff.create({ data: { facilityId, userId: u.id, role: "ATTENDANT" } });
  return { id: u.id, role: "ATTENDANT" };
}
async function facility(name: string) {
  const f = await db.parkingFacility.create({
    data: {
      organizationId: orgId, name: `${name}-${tag}`, type: "MALL", status: "APPROVED", address: "Test", is24Hours: true,
      latitude: 9.5, longitude: 39.3, totalCapacity: 10, inventoryModel: "CAPACITY_BASED",
      reservationPolicy: { create: { depositPercent: 50, minAdvanceMinutes: 0, graceMinutes: 15 } },
      cancellationPolicy: { create: { freeCancelBeforeMinutes: 60, refundPercentBefore: 100, refundPercentAfter: 0, forfeitDepositOnNoShow: true } },
      pricingRules: { create: { firstUnitCents: 3000, additionalUnitCents: 2000 } },
    },
  });
  facilityIds.push(f.id);
  return f;
}
const deliver = async (reference: string, amountCents: number, now = NOW) => {
  const dl = await mockComplete(reference, "succeeded", { amountCents });
  return handleWebhook("mock", dl.rawBody, dl.headers, now);
};
/** A confirmed booking 12:00–13:00 UTC: fee 3000, deposit 1500 paid. */
async function confirmed(f: { id: string }, d: Driver, startH = 12, minutes = 60) {
  const r = await createReservation(d.actor, createReservationSchema.parse({ facilityId: f.id, vehicleId: d.vehicleId, startAt: at(startH).toISOString(), durationMinutes: minutes }), NOW);
  const p = (await initiatePayment(d.actor, r.id, "DEPOSIT", {}, NOW)).payment!;
  await deliver(p.reference, p.amountCents);
  return r;
}
const res = (id: string) => db.reservation.findUniqueOrThrow({ where: { id } });
const scans = (facilityId: string) => db.qRScanEvent.findMany({ where: { facilityId }, orderBy: { createdAt: "asc" } });

beforeAll(async () => {
  orgId = (await db.organization.create({ data: { name: `Org-${tag}`, status: "ACTIVE" } })).id;
  await db.paymentProvider.upsert({ where: { id: "mock" }, update: { enabled: true }, create: { id: "mock", name: "Mock", enabled: true, isLive: false } });
});

afterAll(async () => {
  await db.qRScanEvent.deleteMany({ where: { facilityId: { in: facilityIds } } });
  await db.parkingSession.deleteMany({ where: { facilityId: { in: facilityIds } } });
  await purgeMoney(facilityIds);
  await db.reservationExtension.deleteMany({ where: { reservation: { facilityId: { in: facilityIds } } } });
  await db.reservation.deleteMany({ where: { facilityId: { in: facilityIds } } }); // cascades QR tokens
  await db.auditLog.deleteMany({ where: { actorId: { in: userIds } } });
  await db.parkingFacility.deleteMany({ where: { id: { in: facilityIds } } });
  await db.vehicle.deleteMany({ where: { userId: { in: userIds } } });
  await db.user.deleteMany({ where: { id: { in: userIds } } });
  await db.organization.delete({ where: { id: orgId } });
});

describe("entry codes", () => {
  it("are only issued for a confirmed booking, and a new code replaces the old one", async () => {
    const f = await facility("code");
    const d = await driver("a1");
    const unpaid = await createReservation(d.actor, createReservationSchema.parse({ facilityId: f.id, vehicleId: d.vehicleId, startAt: at(15).toISOString(), durationMinutes: 60 }), NOW);
    await expect(issueEntryCode(d.actor, unpaid.id, NOW)).rejects.toMatchObject({ code: "CONFLICT" });

    const r = await confirmed(f, d);
    const first = await issueEntryCode(d.actor, r.id, NOW);
    const second = await issueEntryCode(d.actor, r.id, NOW);
    expect(first.code).not.toBe(second.code);
    expect(await db.qRCodeToken.count({ where: { reservationId: r.id, status: "ACTIVE" } })).toBe(1);
    // only the hash is stored
    expect(await db.qRCodeToken.count({ where: { tokenHash: second.code } })).toBe(0);

    const staff = await staffOf(f.id, "s1");
    const old = await previewArrival(staff, { facilityId: f.id, code: first.code }, at(11, 50));
    expect(old.canCheckIn).toBe(false);
    expect(old.problem).toMatch(/replaced/);
    expect((await previewArrival(staff, { facilityId: f.id, code: second.code }, at(11, 50))).canCheckIn).toBe(true);
  });

  it("another driver cannot get a code for someone else's booking", async () => {
    const f = await facility("code2");
    const [d, other] = [await driver("a2"), await driver("a3")];
    const r = await confirmed(f, d);
    await expect(issueEntryCode(other.actor, r.id, NOW)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});

describe("check-in", () => {
  it("preview identifies the booking by code or reference and changes nothing", async () => {
    const f = await facility("prev");
    const d = await driver("b1");
    const staff = await staffOf(f.id, "s2");
    const r = await confirmed(f, d);
    const { code } = await issueEntryCode(d.actor, r.id, NOW);
    const byCode = await previewArrival(staff, { facilityId: f.id, code }, at(11, 45));
    const byRef = await previewArrival(staff, { facilityId: f.id, code: r.reference.toLowerCase().replace("sp-", "") }, at(11, 45));
    for (const p of [byCode, byRef]) {
      expect(p).toMatchObject({ canCheckIn: true, problem: null, booking: { reference: r.reference, plateNumber: d.plate } });
    }
    expect((await res(r.id)).status).toBe("CONFIRMED");
    expect((await scans(f.id)).map((s) => s.outcome)).toEqual(["OK", "OK"]);
  });

  it("is only possible inside the arrival window (30 min before to the end of the grace period)", async () => {
    const f = await facility("window");
    const d = await driver("b2");
    const staff = await staffOf(f.id, "s3");
    const r = await confirmed(f, d);
    const tooEarly = await previewArrival(staff, { facilityId: f.id, code: r.reference }, at(11, 29));
    expect(tooEarly).toMatchObject({ canCheckIn: false, problem: expect.stringMatching(/Too early/) });
    const tooLate = await previewArrival(staff, { facilityId: f.id, code: r.reference }, at(12, 16));
    expect(tooLate).toMatchObject({ canCheckIn: false, problem: expect.stringMatching(/Too late/) });
    await expect(checkIn(staff, { facilityId: f.id, code: r.reference, plateNumber: d.plate }, at(11, 29))).rejects.toMatchObject({ code: "CONFLICT" });
    expect((await previewArrival(staff, { facilityId: f.id, code: r.reference }, at(12, 15))).canCheckIn).toBe(true);
  });

  it("staff only see and act on their own facility", async () => {
    const [a, b] = [await facility("iso-a"), await facility("iso-b")];
    const d = await driver("b3");
    const staffA = await staffOf(a.id, "s4");
    const r = await confirmed(b, d);
    // booking at B scanned at A: no details leak
    expect(await previewArrival(staffA, { facilityId: a.id, code: r.reference }, at(11, 50))).toMatchObject({ canCheckIn: false, booking: null, problem: expect.stringMatching(/different car park/) });
    // A's attendant cannot open B's gate
    await expect(previewArrival(staffA, { facilityId: b.id, code: r.reference }, at(11, 50))).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(gateOverview(staffA, b.id, at(11, 50))).rejects.toMatchObject({ code: "FORBIDDEN" });
    // a driver is never staff
    await expect(gateOverview(d.actor, a.id, at(11, 50))).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("refuses a car whose plate doesn't match, then checks in the right one", async () => {
    const f = await facility("plate");
    const d = await driver("b4");
    const staff = await staffOf(f.id, "s5");
    const r = await confirmed(f, d);
    const { code } = await issueEntryCode(d.actor, r.id, NOW);

    await expect(checkIn(staff, { facilityId: f.id, code, plateNumber: "XX99999" }, at(11, 50))).rejects.toMatchObject({ code: "CONFLICT" });
    expect((await res(r.id)).status).toBe("CONFIRMED");
    expect(await db.parkingSession.count({ where: { reservationId: r.id } })).toBe(0);

    // plates are compared ignoring case and spaces
    const spaced = d.plate.toLowerCase().replace(/(.{2})/, "$1 ");
    const s = await checkIn(staff, { facilityId: f.id, code, plateNumber: spaced }, at(11, 50));
    const row = await res(r.id);
    expect(row).toMatchObject({ status: "CHECKED_IN", blocksInventory: true });
    expect(await db.parkingSession.findUniqueOrThrow({ where: { id: s.sessionId } })).toMatchObject({ status: "ACTIVE", plateNumber: d.plate, checkedInById: staff.id });
    expect(await db.qRCodeToken.findFirstOrThrow({ where: { reservationId: r.id } })).toMatchObject({ status: "USED" });
    expect((await scans(f.id)).map((x) => x.outcome)).toEqual(["PLATE_MISMATCH", "OK"]);

    // the code can't be used again, and the booking can't be cancelled any more
    expect(await previewArrival(staff, { facilityId: f.id, code }, at(11, 51))).toMatchObject({ canCheckIn: false, problem: expect.stringMatching(/already used/) });
    await expect(cancelReservation(d.actor, r.id, at(11, 52))).rejects.toMatchObject({ code: "CONFLICT" });
  });

  it("three attendants checking the same car in at once: exactly one session", async () => {
    const f = await facility("race-in");
    const d = await driver("b5");
    const staff = await Promise.all([staffOf(f.id, "s6"), staffOf(f.id, "s7"), staffOf(f.id, "s8")]);
    const r = await confirmed(f, d);
    const out = await Promise.allSettled(staff.map((s) => checkIn(s, { facilityId: f.id, code: r.reference, plateNumber: d.plate }, at(11, 55))));
    expect(out.filter((x) => x.status === "fulfilled")).toHaveLength(1);
    expect(await db.parkingSession.count({ where: { reservationId: r.id } })).toBe(1);
  });

  it("a checked-in car is never swept as a no-show", async () => {
    const f = await facility("noshow");
    const d = await driver("b6");
    const staff = await staffOf(f.id, "s9");
    const r = await confirmed(f, d);
    await checkIn(staff, { facilityId: f.id, code: r.reference, plateNumber: d.plate }, at(12, 5));
    await sweep(at(12, 40));
    expect((await res(r.id)).status).toBe("CHECKED_IN");
  });
});

describe("check-out", () => {
  async function parked(name: string, startH = 12, minutes = 60) {
    const f = await facility(name);
    const d = await driver(name.slice(0, 3));
    const staff = await staffOf(f.id, `st-${name}`.slice(0, 12));
    const r = await confirmed(f, d, startH, minutes);
    const s = await checkIn(staff, { facilityId: f.id, code: r.reference, plateNumber: d.plate }, at(startH - 1, 50));
    return { f, d, staff, r, s };
  }
  const finalLedger = (rid: string) => db.financialTransaction.findMany({ where: { reservationId: rid, type: "FINAL_BALANCE" } });

  it("on time: bills the booked time, collects the balance after the deposit, frees the space", async () => {
    const { f, staff, r, s } = await parked("ontime");
    const q = await checkOutPreview(staff, { facilityId: f.id, sessionId: s.sessionId }, at(12, 58));
    expect(q).toMatchObject({ billedMinutes: 60, overstayMinutes: 0, finalFeeCents: 3000, paidCents: 1500, balanceDueCents: 1500, refundDueCents: 0 });

    // an amount other than the one shown is refused
    await expect(checkOut(staff, { facilityId: f.id, sessionId: s.sessionId, collectedCents: 1000 }, at(12, 58))).rejects.toMatchObject({ code: "CONFLICT" });

    const done = await checkOut(staff, { facilityId: f.id, sessionId: s.sessionId, collectedCents: 1500 }, at(12, 58));
    expect(done.receiptNumber).toMatch(/^RC-[A-Z2-9]{8}$/);
    expect(await res(r.id)).toMatchObject({ status: "COMPLETED", blocksInventory: false, finalFeeCents: 3000 });
    expect(await db.parkingSession.findUniqueOrThrow({ where: { id: s.sessionId } })).toMatchObject({ status: "COMPLETED", finalFeeCents: 3000, receiptNumber: done.receiptNumber });
    expect((await finalLedger(r.id)).map((l) => l.amountCents)).toEqual([1500]);
  });

  it("leaving early still pays for the booked time", async () => {
    const { f, staff, s } = await parked("early");
    expect(await checkOutPreview(staff, { facilityId: f.id, sessionId: s.sessionId }, at(12, 10))).toMatchObject({ billedMinutes: 60, finalFeeCents: 3000 });
  });

  it("a few minutes late is forgiven; beyond the grace period the extra time is charged", async () => {
    const { f, staff, s } = await parked("late");
    expect(await checkOutPreview(staff, { facilityId: f.id, sessionId: s.sessionId }, at(13, 9))).toMatchObject({ overstayMinutes: 0, finalFeeCents: 3000 });
    // 30 min over: 90 min, which the default rule (UP_TO_HOUR) bills as 2 h: 3000 + 2000 => 5000
    expect(await checkOutPreview(staff, { facilityId: f.id, sessionId: s.sessionId }, at(13, 30))).toMatchObject({ overstayMinutes: 30, billedMinutes: 90, finalFeeCents: 5000, balanceDueCents: 3500 });
  });

  it("a paid extension is part of the booked time", async () => {
    const { f, d, staff, r, s } = await parked("ext");
    await requestExtension(d.actor, r.id, 60, at(12, 30));
    const xp = (await initiatePayment(d.actor, r.id, "EXTENSION", {}, at(12, 30))).payment!;
    await deliver(xp.reference, xp.amountCents, at(12, 31));
    // 120 min = 5000; paid 1500 + 2000
    expect(await checkOutPreview(staff, { facilityId: f.id, sessionId: s.sessionId }, at(13, 50))).toMatchObject({ billedMinutes: 120, overstayMinutes: 0, finalFeeCents: 5000, paidCents: 3500, balanceDueCents: 1500 });
  });

  it("an unpaid extension is not billed as booked time, and is void after check-out", async () => {
    const { f, d, staff, r, s } = await parked("unpaid-ext");
    await requestExtension(d.actor, r.id, 60, at(12, 30));
    const q = await checkOutPreview(staff, { facilityId: f.id, sessionId: s.sessionId }, at(12, 40));
    expect(q).toMatchObject({ billedMinutes: 60, finalFeeCents: 3000 });
    await checkOut(staff, { facilityId: f.id, sessionId: s.sessionId, collectedCents: q.balanceDueCents }, at(12, 40));
    expect(await db.reservationExtension.findFirstOrThrow({ where: { reservationId: r.id } })).toMatchObject({ status: "REJECTED" });
  });

  it("two attendants checking the same car out at once: one receipt, one ledger entry", async () => {
    const { f, staff, r, s } = await parked("race-out");
    const other = await staffOf(f.id, "s-race2");
    const out = await Promise.allSettled([staff, other, staff].map((a) => checkOut(a, { facilityId: f.id, sessionId: s.sessionId, collectedCents: 1500 }, at(12, 59))));
    expect(out.filter((x) => x.status === "fulfilled")).toHaveLength(1);
    expect(await finalLedger(r.id)).toHaveLength(1);
  });
});

describe("gate lists", () => {
  it("today's arrivals, parked cars, and lookup by plate or reference", async () => {
    const f = await facility("lists");
    const staff = await staffOf(f.id, "s-list");
    const [d1, d2] = [await driver("l1"), await driver("l2")];
    const r1 = await confirmed(f, d1, 12);
    const r2 = await confirmed(f, d2, 14);
    await checkIn(staff, { facilityId: f.id, code: r1.reference, plateNumber: d1.plate }, at(11, 50));

    const o = await gateOverview(staff, f.id, at(12, 0));
    expect(o.arrivals.map((a) => a.reference)).toEqual([r2.reference]);
    expect(o.sessions.map((x) => x.reference)).toEqual([r1.reference]);

    const byPlate = await lookup(staff, f.id, d2.plate.slice(-6).toLowerCase(), at(12, 0));
    expect(byPlate.map((x) => x.reference)).toContain(r2.reference);
    const byRef = await lookup(staff, f.id, r1.reference.slice(3), at(12, 0));
    expect(byRef[0]).toMatchObject({ reference: r1.reference, status: "CHECKED_IN", sessionId: expect.any(String) });
  });

  it("'today' is the Addis Ababa day", () => {
    // 22:30 UTC on the 23rd is 01:30 on the 24th in Addis
    expect(localDayStart(new Date("2026-11-23T22:30:00Z")).toISOString()).toBe("2026-11-23T21:00:00.000Z");
    expect(localDayStart(new Date("2026-11-23T20:59:00Z")).toISOString()).toBe("2026-11-22T21:00:00.000Z");
    expect(MIN).toBe(60_000);
  });
});
