/**
 * Every message the platform sends, in one place: plain words, the booking reference, the place and the time in
 * Addis Ababa time, and where to go next. Callers pass ids; these helpers look up what they need. All best-effort.
 */
import { db } from "@/platform/db";
import { formatETB } from "@/platform/money";
import { formatLocal } from "@/platform/time";
import { notify } from "./service";

const when = (d: Date) => formatLocal(d, { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

async function booking(reservationId: string) {
  return db.reservation.findUnique({ where: { id: reservationId }, select: { id: true, userId: true, reference: true, startAt: true, endAt: true, facility: { select: { name: true } } } });
}

async function safe(fn: () => Promise<void>) {
  try {
    await fn();
  } catch (e) {
    console.error("[notify] event failed", e);
  }
}

export const notifyBookingConfirmed = (reservationId: string) =>
  safe(async () => {
    const r = await booking(reservationId);
    if (!r) return;
    await notify(r.userId, {
      event: "reservation.confirmed",
      title: `Booking confirmed: ${r.facility.name}`,
      body: `Your space is reserved for ${when(r.startAt)}. Show your entry pass (booking ${r.reference}) at the gate.`,
      link: `/bookings/${r.id}`,
    });
  });

export const notifyPaymentDeclined = (reservationId: string, purpose: string) =>
  safe(async () => {
    const r = await booking(reservationId);
    if (!r) return;
    await notify(r.userId, {
      event: "payment.declined",
      title: "Payment declined",
      body: `The ${purpose === "EXTENSION" ? "extension" : "deposit"} payment for booking ${r.reference} was declined. Your space is held until the timer runs out; you can try again.`,
      link: `/bookings/${r.id}`,
    });
  });

export const notifyLatePaymentRefunded = (reservationId: string, amountCents: number) =>
  safe(async () => {
    const r = await booking(reservationId);
    if (!r) return;
    await notify(r.userId, {
      event: "payment.late_refunded",
      title: "Payment arrived too late: refunding",
      body: `Your payment of ${formatETB(amountCents)} for booking ${r.reference} arrived after the hold ended, so it is being refunded in full.`,
      link: `/bookings/${r.id}`,
    });
  });

export const notifyExtensionConfirmed = (reservationId: string) =>
  safe(async () => {
    const r = await booking(reservationId);
    if (!r) return;
    await notify(r.userId, { event: "extension.confirmed", title: "Extra time confirmed", body: `Booking ${r.reference} now runs until ${when(r.endAt)}.`, link: `/bookings/${r.id}` });
  });

export const notifyCancelled = (reservationId: string, refundCents: number) =>
  safe(async () => {
    const r = await booking(reservationId);
    if (!r) return;
    await notify(r.userId, {
      event: "reservation.cancelled",
      title: `Booking ${r.reference} cancelled`,
      body: refundCents > 0 ? `Your booking at ${r.facility.name} is cancelled. ${formatETB(refundCents)} is being refunded.` : `Your booking at ${r.facility.name} is cancelled. Nothing was charged for it.`,
      link: `/bookings/${r.id}`,
    });
  });

export const notifyHoldExpired = (reservationId: string) =>
  safe(async () => {
    const r = await booking(reservationId);
    if (!r) return;
    await notify(r.userId, { event: "reservation.expired", title: "Your hold expired", body: `The space at ${r.facility.name} (booking ${r.reference}) was released because the deposit wasn't paid in time.`, link: `/search` });
  });

export const notifyNoShow = (reservationId: string, forfeit: boolean, paidCents: number) =>
  safe(async () => {
    const r = await booking(reservationId);
    if (!r) return;
    await notify(r.userId, {
      event: "reservation.no_show",
      title: `Missed booking ${r.reference}`,
      body: `You didn't arrive at ${r.facility.name} within the arrival window, so the space was released.` + (paidCents > 0 ? (forfeit ? ` The ${formatETB(paidCents)} deposit is kept under the car park's policy.` : ` Your ${formatETB(paidCents)} is being refunded.`) : ""),
      link: `/bookings/${r.id}`,
    });
  });

export const notifyCheckedIn = (reservationId: string, space: string | null) =>
  safe(async () => {
    const r = await booking(reservationId);
    if (!r) return;
    await notify(r.userId, { event: "session.checked_in", title: `Parked at ${r.facility.name}`, body: `You're checked in${space ? ` at space ${space}` : ""}. Leave by ${when(r.endAt)} to avoid extra charges.`, link: `/bookings/${r.id}`, email: false });
  });

export const notifyCheckedOut = (reservationId: string, receiptNumber: string, totalCents: number, collectedCents: number, refundedCents: number) =>
  safe(async () => {
    const r = await booking(reservationId);
    if (!r) return;
    const extra = collectedCents > 0 ? ` ${formatETB(collectedCents)} was paid at the gate.` : refundedCents > 0 ? ` ${formatETB(refundedCents)} is being refunded.` : "";
    await notify(r.userId, { event: "session.checked_out", title: `Receipt ${receiptNumber}`, body: `Thanks for parking at ${r.facility.name}. Total ${formatETB(totalCents)}.${extra}`, link: `/bookings/${r.id}` });
  });

export const notifyFacilityReviewed = (facilityId: string, action: "approve" | "reject" | "suspend", reason?: string | null) =>
  safe(async () => {
    const f = await db.parkingFacility.findUnique({ where: { id: facilityId }, select: { id: true, name: true, organization: { select: { members: { select: { userId: true } } } } } });
    if (!f) return;
    const text = {
      approve: { title: `${f.name} is approved`, body: "Drivers can now find and book it." },
      reject: { title: `${f.name} needs changes`, body: `It was not approved${reason ? `: ${reason}` : "."} Edit the details and save to send it for review again.` },
      suspend: { title: `${f.name} is suspended`, body: `It no longer appears to drivers${reason ? `: ${reason}` : "."} Contact support to reinstate it.` },
    }[action];
    await notify(f.organization.members.map((m) => m.userId), { event: `facility.${action}`, ...text, link: `/facility/${f.id}` });
  });

export const notifyStaffAdded = (userId: string, facilityName: string) =>
  notify(userId, { event: "staff.added", title: `You can now work the gate at ${facilityName}`, body: "Open the Gate page to check cars in and out.", link: "/attendant", email: false });

export const notifyPasswordChanged = (userId: string) =>
  notify(userId, { event: "auth.password_changed", title: "Your password was changed", body: "If this wasn't you, reset your password straight away and contact support. Other devices have been signed out.", link: "/account" });
