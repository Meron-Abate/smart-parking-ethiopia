/**
 * Phase 6: arrival (check-in) and departure (check-out) at the gate.
 *
 *  driver  : issueEntryCode     -> one live QR code per confirmed booking (only its hash is stored)
 *  staff   : previewArrival     -> "who is this?" for a scanned code or typed booking reference (never changes anything)
 *            checkIn            -> plate verified, ParkingSession opened, reservation CHECKED_IN, code used up
 *            checkOutPreview    -> final fee (overstay charged), what was paid, balance to collect or refund due
 *            checkOut           -> session closed with a receipt, reservation COMPLETED, inventory released,
 *                                  collected balance written to the ledger, any overpayment refunded
 *
 * Every state change row-locks the reservation first (same lock as cancel / extend / payment settlement), so a
 * check-in can't race a cancellation, and two attendants can't check the same car in or out twice.
 */
import { randomInt } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { db } from "@/platform/db";
import { AppError } from "@/platform/errors";
import { formatETB } from "@/platform/money";
import { ADDIS_OFFSET_MIN, formatLocal } from "@/platform/time";
import { audit } from "@/modules/audit/service";
import { assertFacilityAccess } from "@/modules/rbac/scope";
import { getNumberSetting } from "@/modules/settings/service";
import { estimateFeeCents, type PricingRuleLike } from "@/modules/pricing/calculate";
import { normalizePlate } from "@/modules/vehicles/schemas";
import { lockReservation } from "@/modules/reservations/service";
import { applyReservationAction } from "@/modules/reservations/transitions";
import { ledger, paidNet, refundReservation } from "@/modules/payments/service";
import { hashEntryCode, looksLikeEntryCode, newEntryCode } from "./token";
import { notifyCheckedIn, notifyCheckedOut } from "@/modules/notifications/events";

type Tx = Prisma.TransactionClient;
export interface StaffActor { id: string; role: string }

const MIN = 60_000;
const RECEIPT_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const earlyCheckInMinutes = () => getNumberSetting("checkin.earlyMinutes", 30);
export const overstayGraceMinutes = () => getNumberSetting("checkout.overstayGraceMinutes", 10);

const dayTime = (d: Date) => formatLocal(d, { dateStyle: "medium", timeStyle: "short" });
const access = (actor: StaffActor, facilityId: string) => assertFacilityAccess(db, actor as Parameters<typeof assertFacilityAccess>[1], facilityId);

// ────────────────────────── driver: entry code ──────────────────────────

/**
 * Issues a fresh entry code for a confirmed booking and revokes any earlier one, so only the most recently shown QR
 * works. The plain code is returned once and never stored. It stops working when the arrival window closes.
 */
export async function issueEntryCode(actor: { id: string }, reservationId: string, now: Date = new Date()) {
  const early = await earlyCheckInMinutes();
  return db.$transaction(async (tx) => {
    await lockReservation(tx, reservationId);
    const r = await tx.reservation.findFirst({ where: { id: reservationId, userId: actor.id } });
    if (!r) throw new AppError("NOT_FOUND", "Reservation not found.");
    if (r.status !== "CONFIRMED") throw new AppError("CONFLICT", "An entry code is only available for a confirmed booking.");
    const closesAt = new Date(r.startAt.getTime() + r.graceMinutes * MIN);
    if (now >= closesAt) throw new AppError("CONFLICT", "The arrival window for this booking has closed.");
    await tx.qRCodeToken.updateMany({ where: { reservationId, status: "ACTIVE" }, data: { status: "REVOKED" } });
    const code = newEntryCode();
    await tx.qRCodeToken.create({ data: { reservationId, tokenHash: hashEntryCode(code), expiresAt: closesAt } });
    return { code, reference: r.reference, opensAt: new Date(r.startAt.getTime() - early * MIN), closesAt };
  });
}

// ────────────────────────── staff: identify an arrival ──────────────────────────

export type ScanOutcome = "OK" | "INVALID" | "EXPIRED" | "USED" | "WRONG_FACILITY" | "BAD_STATUS" | "TOO_EARLY" | "TOO_LATE" | "PLATE_MISMATCH";

const arrivalInclude = {
  vehicle: { select: { plateNumber: true, type: true, make: true, model: true, color: true } },
  space: { select: { label: true } },
  user: { select: { profile: { select: { fullName: true } } } },
} satisfies Prisma.ReservationInclude;
type ArrivalRow = Prisma.ReservationGetPayload<{ include: typeof arrivalInclude }>;

interface Resolved {
  reservation: ArrivalRow | null;
  tokenId: string | null;
  outcome: ScanOutcome;
  problem: string | null;
}

const normalizeReference = (s: string) => {
  const v = s.trim().toUpperCase().replace(/\s+/g, "");
  return v.startsWith("SP-") ? v : `SP-${v.replace(/^SP/, "")}`;
};

/** Finds the booking behind a scanned code / typed reference and says whether it may check in now. Read-only. */
async function resolveArrival(reader: Tx | typeof db, facilityId: string, code: string, now: Date, early: number): Promise<Resolved> {
  let tokenId: string | null = null;
  let r: ArrivalRow | null;
  if (looksLikeEntryCode(code)) {
    const token = await reader.qRCodeToken.findUnique({ where: { tokenHash: hashEntryCode(code) }, include: { reservation: { include: arrivalInclude } } });
    if (!token) return { reservation: null, tokenId: null, outcome: "INVALID", problem: "This code is not one of ours, or it was replaced by a newer one." };
    tokenId = token.id;
    r = token.reservation;
    if (token.status === "USED") return { reservation: r, tokenId, outcome: "USED", problem: "This code was already used to check in." };
    if (token.status === "REVOKED") return { reservation: r, tokenId, outcome: "INVALID", problem: "This code was replaced by a newer one. Ask the driver to open the booking again." };
    if (token.status === "EXPIRED" || token.expiresAt <= now) return { reservation: r, tokenId, outcome: "EXPIRED", problem: "This code has expired." };
  } else {
    r = await reader.reservation.findUnique({ where: { reference: normalizeReference(code) }, include: arrivalInclude });
    if (!r) return { reservation: null, tokenId: null, outcome: "INVALID", problem: "No booking found for that code or reference." };
  }
  // Don't reveal anything about another facility's booking.
  if (r.facilityId !== facilityId) return { reservation: null, tokenId, outcome: "WRONG_FACILITY", problem: "This booking is for a different car park." };

  const opensAt = new Date(r.startAt.getTime() - early * MIN);
  const closesAt = new Date(r.startAt.getTime() + r.graceMinutes * MIN);
  const statusProblem: Partial<Record<string, string>> = {
    PENDING_PAYMENT: "This booking has not been paid, so it is not confirmed.",
    CHECKED_IN: "This car is already checked in.",
    COMPLETED: "This booking is finished; the car already left.",
    CANCELLED: "This booking was cancelled.",
    EXPIRED: "This booking expired before it was paid.",
    NO_SHOW: "This booking was marked as a no-show.",
  };
  if (r.status !== "CONFIRMED") return { reservation: r, tokenId, outcome: "BAD_STATUS", problem: statusProblem[r.status] ?? `This booking is ${r.status.toLowerCase()}.` };
  if (now < opensAt) return { reservation: r, tokenId, outcome: "TOO_EARLY", problem: `Too early: check-in opens at ${dayTime(opensAt)}.` };
  if (now > closesAt) return { reservation: r, tokenId, outcome: "TOO_LATE", problem: `Too late: the arrival window closed at ${dayTime(closesAt)}.` };
  return { reservation: r, tokenId, outcome: "OK", problem: null };
}

const recordScan = (actor: StaffActor, facilityId: string, tokenId: string | null, outcome: ScanOutcome) =>
  db.qRScanEvent.create({ data: { tokenId, scannedById: actor.id, facilityId, outcome } });

export function arrivalView(r: ArrivalRow, early: number) {
  return {
    reservationId: r.id,
    reference: r.reference,
    status: r.status,
    driverName: r.user.profile?.fullName ?? null,
    plateNumber: r.vehicle.plateNumber,
    vehicle: { type: r.vehicle.type, make: r.vehicle.make, model: r.vehicle.model, color: r.vehicle.color },
    space: r.space?.label ?? null,
    startAt: r.startAt.toISOString(),
    endAt: r.endAt.toISOString(),
    opensAt: new Date(r.startAt.getTime() - early * MIN).toISOString(),
    closesAt: new Date(r.startAt.getTime() + r.graceMinutes * MIN).toISOString(),
  };
}

export async function previewArrival(actor: StaffActor, input: { facilityId: string; code: string }, now: Date = new Date()) {
  await access(actor, input.facilityId);
  const early = await earlyCheckInMinutes();
  const res = await resolveArrival(db, input.facilityId, input.code, now, early);
  await recordScan(actor, input.facilityId, res.tokenId, res.outcome);
  return { canCheckIn: res.outcome === "OK", problem: res.problem, booking: res.reservation ? arrivalView(res.reservation, early) : null };
}

const newReceipt = () => "RC-" + Array.from({ length: 8 }, () => RECEIPT_ALPHABET[randomInt(RECEIPT_ALPHABET.length)]).join("");

export async function checkIn(actor: StaffActor, input: { facilityId: string; code: string; plateNumber: string }, now: Date = new Date()) {
  await access(actor, input.facilityId);
  const early = await earlyCheckInMinutes();
  const first = await resolveArrival(db, input.facilityId, input.code, now, early);
  if (!first.reservation || first.outcome !== "OK") {
    await recordScan(actor, input.facilityId, first.tokenId, first.outcome);
    throw new AppError(first.reservation ? "CONFLICT" : "NOT_FOUND", first.problem ?? "Cannot check in.");
  }
  const reservationId = first.reservation.id;

  const failed: { outcome: ScanOutcome | null } = { outcome: null };
  try {
    const session = await db.$transaction(async (tx) => {
      await lockReservation(tx, reservationId);
      // re-check under the lock: a cancel or another attendant may have got there first
      const again = await resolveArrival(tx, input.facilityId, input.code, now, early);
      if (!again.reservation || again.outcome !== "OK") {
        failed.outcome = again.outcome;
        throw new AppError("CONFLICT", again.problem ?? "Cannot check in.");
      }
      const r = again.reservation;
      if (normalizePlate(input.plateNumber) !== r.vehicle.plateNumber) {
        failed.outcome = "PLATE_MISMATCH";
        throw new AppError("CONFLICT", `The plate does not match the booked vehicle (${r.vehicle.plateNumber}). Do not check this car in.`);
      }
      await tx.reservation.update({ where: { id: r.id }, data: applyReservationAction(r.status, "checkIn") });
      await tx.qRCodeToken.updateMany({ where: { reservationId: r.id, status: "ACTIVE" }, data: { status: "USED", usedAt: now } });
      return tx.parkingSession.create({
        data: { reservationId: r.id, facilityId: r.facilityId, spaceId: r.spaceId, plateNumber: r.vehicle.plateNumber, checkInAt: now, checkedInById: actor.id },
      });
    });
    await recordScan(actor, input.facilityId, first.tokenId, "OK");
    await audit({ action: "session.check_in", actorId: actor.id, entityType: "Reservation", entityId: reservationId, metadata: { sessionId: session.id, via: first.tokenId ? "qr" : "reference" } });
    await notifyCheckedIn(reservationId, first.reservation.space?.label ?? null);
    return { sessionId: session.id, reservationId, reference: first.reservation.reference, checkInAt: session.checkInAt.toISOString(), space: first.reservation.space?.label ?? null };
  } catch (e) {
    if (failed.outcome) await recordScan(actor, input.facilityId, first.tokenId, failed.outcome);
    throw e;
  }
}

// ────────────────────────── staff: departure ──────────────────────────

const sessionInclude = {
  reservation: { include: { vehicle: { select: { plateNumber: true, type: true } }, extensions: { where: { status: "PENDING_PAYMENT" as const } } } },
  space: { select: { label: true } },
} satisfies Prisma.ParkingSessionInclude;
type SessionRow = Prisma.ParkingSessionGetPayload<{ include: typeof sessionInclude }>;

export interface CheckoutQuote {
  sessionId: string;
  reference: string;
  plateNumber: string;
  checkInAt: string;
  bookedEndAt: string;
  actualMinutes: number;
  overstayMinutes: number;
  billedMinutes: number;
  finalFeeCents: number;
  paidCents: number;
  balanceDueCents: number;
  refundDueCents: number;
}

/**
 * The bill. The driver pays for the time they BOOKED (confirmed extensions included; an unpaid pending extension is not),
 * whatever time they actually leave. Leaving more than `checkout.overstayGraceMinutes` after the booked end is charged
 * as extra time at the booking's snapshotted price. Arriving early inside the check-in window is not charged.
 */
async function quote(reader: Tx | typeof db, s: SessionRow, now: Date, grace: number): Promise<CheckoutQuote> {
  const r = s.reservation;
  const pending = r.extensions[0];
  const bookedEnd = pending ? pending.previousEndAt : r.endAt;
  const bookedMinutes = Math.max(0, Math.round((bookedEnd.getTime() - r.startAt.getTime()) / MIN));
  const lateMinutes = Math.max(0, Math.ceil((now.getTime() - bookedEnd.getTime()) / MIN));
  const overstayMinutes = lateMinutes > grace ? lateMinutes : 0;
  const billedMinutes = bookedMinutes + overstayMinutes;
  const rule = (r.policySnapshot as { pricingRule?: PricingRuleLike } | null)?.pricingRule;
  const finalFeeCents = rule
    ? estimateFeeCents(rule, billedMinutes)
    : r.estimatedFeeCents - (pending?.additionalFeeCents ?? 0); // no snapshot (very old booking): bill what was quoted
  const paidCents = await paidNet(reader, r.id);
  const diff = finalFeeCents - paidCents;
  return {
    sessionId: s.id,
    reference: r.reference,
    plateNumber: s.plateNumber,
    checkInAt: s.checkInAt.toISOString(),
    bookedEndAt: bookedEnd.toISOString(),
    actualMinutes: Math.max(1, Math.ceil((now.getTime() - s.checkInAt.getTime()) / MIN)),
    overstayMinutes,
    billedMinutes,
    finalFeeCents,
    paidCents,
    balanceDueCents: Math.max(0, diff),
    refundDueCents: Math.max(0, -diff),
  };
}

async function activeSession(reader: Tx | typeof db, facilityId: string, sessionId: string): Promise<SessionRow> {
  const s = await reader.parkingSession.findUnique({ where: { id: sessionId }, include: sessionInclude });
  if (!s || s.facilityId !== facilityId) throw new AppError("NOT_FOUND", "Parking session not found.");
  if (s.status !== "ACTIVE") throw new AppError("CONFLICT", "This car has already been checked out.");
  return s;
}

export async function checkOutPreview(actor: StaffActor, input: { facilityId: string; sessionId: string }, now: Date = new Date()) {
  await access(actor, input.facilityId);
  return quote(db, await activeSession(db, input.facilityId, input.sessionId), now, await overstayGraceMinutes());
}

export async function checkOut(actor: StaffActor, input: { facilityId: string; sessionId: string; collectedCents: number }, now: Date = new Date()) {
  await access(actor, input.facilityId);
  const grace = await overstayGraceMinutes();
  const { reservationId } = await activeSession(db, input.facilityId, input.sessionId);

  const result = await db.$transaction(async (tx) => {
    await lockReservation(tx, reservationId);
    const s = await activeSession(tx, input.facilityId, input.sessionId);
    const q = await quote(tx, s, now, grace);
    if (input.collectedCents !== q.balanceDueCents) {
      throw new AppError("CONFLICT", `The amount due is now ${formatETB(q.balanceDueCents)} (it was shown as ${formatETB(input.collectedCents)}). Check again before collecting.`);
    }
    const receiptNumber = newReceipt();
    await tx.parkingSession.update({
      where: { id: s.id },
      data: { status: "COMPLETED", checkOutAt: now, checkedOutById: actor.id, actualMinutes: q.actualMinutes, finalFeeCents: q.finalFeeCents, receiptNumber },
    });
    await tx.reservation.update({ where: { id: reservationId }, data: { ...applyReservationAction(s.reservation.status, "checkOut"), finalFeeCents: q.finalFeeCents } });
    // an extension still waiting for payment is void once the car has left
    await tx.reservationExtension.updateMany({ where: { reservationId, status: "PENDING_PAYMENT" }, data: { status: "REJECTED" } });
    if (q.balanceDueCents > 0) {
      await ledger(tx, { reservationId, facilityId: s.facilityId, type: "FINAL_BALANCE", amountCents: q.balanceDueCents });
    }
    return { ...q, receiptNumber, checkOutAt: now.toISOString() };
  });

  // after the commit, like a cancellation: a provider outage leaves the refund FAILED for the sweep job to retry
  const refundedCents = result.refundDueCents > 0 ? await refundReservation(reservationId, result.refundDueCents, "Paid more than the final fee", now) : 0;
  await audit({
    action: "session.check_out", actorId: actor.id, entityType: "Reservation", entityId: reservationId,
    metadata: { sessionId: result.sessionId, receiptNumber: result.receiptNumber, finalFeeCents: result.finalFeeCents, collectedCents: result.balanceDueCents, refundedCents, overstayMinutes: result.overstayMinutes },
  });
  await notifyCheckedOut(reservationId, result.receiptNumber, result.finalFeeCents, result.balanceDueCents, refundedCents);
  return { ...result, refundedCents };
}

// ────────────────────────── staff: lists ──────────────────────────

/** Facilities this staff member works at (approved ones only: nobody parks at the others). */
export function staffFacilities(actor: StaffActor) {
  const where: Prisma.ParkingFacilityWhereInput =
    actor.role === "SUPER_ADMIN" ? {}
    : actor.role === "FACILITY_ADMIN" ? { organization: { members: { some: { userId: actor.id } } } }
    : actor.role === "ATTENDANT" ? { staff: { some: { userId: actor.id, active: true } } }
    : { id: "__none__" };
  return db.parkingFacility.findMany({ where: { ...where, status: "APPROVED" }, select: { id: true, name: true, address: true }, orderBy: { name: "asc" }, take: 200 });
}

/** Start of the local (Addis) day containing `now`, as a UTC instant. */
export function localDayStart(now: Date): Date {
  const offset = ADDIS_OFFSET_MIN * MIN;
  const local = new Date(now.getTime() + offset);
  return new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()) - offset);
}

export async function gateOverview(actor: StaffActor, facilityId: string, now: Date = new Date()) {
  await access(actor, facilityId);
  const early = await earlyCheckInMinutes();
  const dayStart = localDayStart(now);
  const dayEnd = new Date(dayStart.getTime() + 24 * 60 * MIN);
  const [arrivals, sessions] = await Promise.all([
    db.reservation.findMany({ where: { facilityId, status: "CONFIRMED", startAt: { gte: dayStart, lt: dayEnd } }, include: arrivalInclude, orderBy: { startAt: "asc" }, take: 300 }),
    db.parkingSession.findMany({ where: { facilityId, status: "ACTIVE" }, include: sessionInclude, orderBy: { checkInAt: "asc" }, take: 300 }),
  ]);
  return {
    now: now.toISOString(),
    arrivals: arrivals.map((r) => ({ ...arrivalView(r, early), late: now.getTime() > r.startAt.getTime() + r.graceMinutes * MIN })),
    sessions: sessions.map((s) => {
      const bookedEnd = s.reservation.extensions[0]?.previousEndAt ?? s.reservation.endAt;
      return {
        sessionId: s.id, reference: s.reservation.reference, plateNumber: s.plateNumber, vehicleType: s.reservation.vehicle.type,
        space: s.space?.label ?? null, checkInAt: s.checkInAt.toISOString(), bookedEndAt: bookedEnd.toISOString(), overdue: now > bookedEnd,
      };
    }),
  };
}

/** Find a booking or parked car at this facility by part of its reference or plate (around today). */
export async function lookup(actor: StaffActor, facilityId: string, q: string, now: Date = new Date()) {
  await access(actor, facilityId);
  const early = await earlyCheckInMinutes();
  const needle = normalizePlate(q);
  const rows = await db.reservation.findMany({
    where: {
      facilityId,
      status: { in: ["CONFIRMED", "CHECKED_IN"] },
      startAt: { gte: new Date(now.getTime() - 36 * 60 * MIN), lt: new Date(now.getTime() + 36 * 60 * MIN) },
      OR: [{ reference: { contains: needle, mode: "insensitive" } }, { vehicle: { plateNumber: { contains: needle } } }],
    },
    include: { ...arrivalInclude, session: { select: { id: true, status: true } } },
    orderBy: { startAt: "asc" },
    take: 10,
  });
  return rows.map((r) => ({ ...arrivalView(r, early), sessionId: r.session?.status === "ACTIVE" ? r.session.id : null }));
}
