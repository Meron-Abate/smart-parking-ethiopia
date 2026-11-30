import Link from "next/link";
import { notFound } from "next/navigation";
import { requirePageRole } from "@/modules/auth/current-user";
import { cancellationRefundCents, getMyReservation } from "@/modules/reservations/service";
import { paidNet, paymentsForReservation } from "@/modules/payments/service";
import { mockPaymentsAllowed } from "@/modules/payments/mock-provider";
import { AppError } from "@/platform/errors";
import { ReservationBadge } from "@/components/booking/reservation-badge";
import { BookingActions } from "@/components/booking/booking-actions";
import { EntryCode } from "@/components/booking/entry-code";
import { earlyCheckInMinutes, overstayGraceMinutes } from "@/modules/checkin/service";
import { fmtAddis } from "@/lib/addis-time";
import { formatETB } from "@/platform/money";
import { db } from "@/platform/db";

export const dynamic = "force-dynamic";

interface Snapshot {
  reservation?: { allowExtensions?: boolean };
  cancellation?: { freeCancelBeforeMinutes: number; refundPercentBefore: number; refundPercentAfter: number };
}

export default async function BookingDetail({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ paid?: string }> }) {
  const { id } = await params;
  const { paid } = await searchParams;
  const user = await requirePageRole("DRIVER");
  let r;
  try {
    r = await getMyReservation(user, id);
  } catch (e) {
    if (e instanceof AppError && e.code === "NOT_FOUND") notFound();
    throw e;
  }
  const [payments, paidCents, early, overstayGrace] = await Promise.all([paymentsForReservation(user, id), paidNet(db, id), earlyCheckInMinutes(), overstayGraceMinutes()]);
  const now = new Date();
  const closesAt = new Date(r.startAt.getTime() + r.graceMinutes * 60_000);
  // the redirect only says WHICH payment to look at; the status shown is what our database settled
  const justPaid = paid ? payments.find((x) => x.reference === paid) : undefined;
  const snap = r.policySnapshot as Snapshot | null;
  const pending = r.extensions.find((e) => e.status === "PENDING_PAYMENT") ?? null;
  const iso = (d: Date | null) => (d ? d.toISOString() : null);
  return (
    <div className="max-w-2xl space-y-5">
      <div>
        <Link href="/bookings" className="text-sm underline">&larr; My bookings</Link>
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-semibold">{r.facility.name}</h1>
          <ReservationBadge status={r.status} />
        </div>
        <p className="text-sm text-muted-foreground">Reference <strong className="text-foreground">{r.reference}</strong></p>
      </div>

      {justPaid && (
        <div role="status" className={`rounded-lg border p-4 text-sm ${justPaid.status === "SUCCEEDED" ? "border-emerald-300 bg-emerald-50 text-emerald-900" : justPaid.status === "FAILED" ? "border-red-300 bg-red-50 text-red-900" : "border-amber-300 bg-amber-50 text-amber-900"}`}>
          {justPaid.status === "SUCCEEDED" && "Payment received. Your booking is confirmed."}
          {justPaid.status === "FAILED" && "The payment was declined. Your space is still held until the timer runs out; you can try again."}
          {justPaid.status === "REFUND_REQUIRED" && "Your payment arrived after the hold ended, so it is being refunded."}
          {["PENDING", "INITIATED"].includes(justPaid.status) && "We are waiting for the payment provider to confirm. This page updates when it does."}
          {["EXPIRED", "AMOUNT_MISMATCH"].includes(justPaid.status) && "We could not confirm this payment. If you were charged, contact support with the reference " + justPaid.reference + "."}
        </div>
      )}

      {r.status === "CONFIRMED" && now < closesAt && (
        <EntryCode
          reservationId={r.id}
          reference={r.reference}
          plateNumber={r.vehicle.plateNumber}
          opensAt={new Date(r.startAt.getTime() - early * 60_000).toISOString()}
          closesAt={closesAt.toISOString()}
        />
      )}

      {r.status === "CHECKED_IN" && r.session && (
        <section className="rounded-lg border border-sky-300 bg-sky-50 p-4 text-sky-950">
          <h2 className="font-semibold">You're parked</h2>
          <p className="mt-1 text-sm">Checked in at {fmtAddis(r.session.checkInAt.toISOString())}{r.space ? `, space ${r.space.label}` : ""}. Leave by <strong>{fmtAddis(r.endAt.toISOString())}</strong>.</p>
          <p className="mt-1 text-sm">Leaving more than {overstayGrace} minutes late is charged as extra time at your booking's price. Need longer? Extend below.</p>
        </section>
      )}

      {r.status === "COMPLETED" && r.session?.finalFeeCents != null && (
        <section className="rounded-lg border border-border bg-card p-4" aria-labelledby="receipt-h">
          <h2 id="receipt-h" className="font-semibold">Receipt {r.session.receiptNumber}</h2>
          <dl className="mt-2 grid gap-2 text-sm sm:grid-cols-2">
            <div><dt className="text-xs text-muted-foreground">In</dt><dd>{fmtAddis(r.session.checkInAt.toISOString())}</dd></div>
            <div><dt className="text-xs text-muted-foreground">Out</dt><dd>{r.session.checkOutAt ? fmtAddis(r.session.checkOutAt.toISOString()) : "-"}</dd></div>
            <div><dt className="text-xs text-muted-foreground">Total</dt><dd className="font-medium">{formatETB(r.session.finalFeeCents)}</dd></div>
            <div><dt className="text-xs text-muted-foreground">Paid in the app / at the gate</dt><dd>{formatETB(paidCents)} / {formatETB(Math.max(0, r.session.finalFeeCents - paidCents))}</dd></div>
          </dl>
        </section>
      )}

      <BookingActions
        id={r.id}
        status={r.status}
        startAt={r.startAt.toISOString()}
        endAt={r.endAt.toISOString()}
        holdExpiresAt={iso(r.holdExpiresAt)}
        depositCents={r.depositCents}
        refundIfCancelledNowCents={cancellationRefundCents({ startAt: r.startAt, paidCents, policySnapshot: r.policySnapshot }, new Date())}
        allowExtensions={snap?.reservation?.allowExtensions ?? true}
        pendingExtension={pending ? { id: pending.id, additionalFeeCents: pending.additionalFeeCents, newEndAt: pending.newEndAt.toISOString(), holdExpiresAt: iso(pending.holdExpiresAt) } : null}
        mockPayments={mockPaymentsAllowed()}
      />

      <section className="rounded-lg border border-border bg-card p-5">
        <h2 className="font-semibold">Details</h2>
        <dl className="mt-3 grid gap-3 sm:grid-cols-2">
          <div><dt className="text-xs text-muted-foreground">Arrive</dt><dd className="font-medium">{fmtAddis(r.startAt.toISOString())}</dd></div>
          <div><dt className="text-xs text-muted-foreground">Leave by</dt><dd className="font-medium">{fmtAddis(r.endAt.toISOString())}</dd></div>
          <div><dt className="text-xs text-muted-foreground">Vehicle</dt><dd className="font-medium">{r.vehicle.plateNumber}</dd></div>
          <div><dt className="text-xs text-muted-foreground">Space</dt><dd className="font-medium">{r.space?.label ?? "Assigned on arrival"}</dd></div>
          <div><dt className="text-xs text-muted-foreground">Estimated fee</dt><dd className="font-medium">{formatETB(r.estimatedFeeCents)}</dd></div>
          <div><dt className="text-xs text-muted-foreground">Deposit</dt><dd className="font-medium">{formatETB(r.depositCents)}</dd></div>
          <div className="sm:col-span-2"><dt className="text-xs text-muted-foreground">Address</dt><dd className="font-medium">{r.facility.address}</dd></div>
          {r.destinationName && <div className="sm:col-span-2"><dt className="text-xs text-muted-foreground">Going to</dt><dd className="font-medium">{r.destinationName}</dd></div>}
        </dl>
        <ul className="mt-4 list-disc space-y-1 pl-5 text-sm text-muted-foreground">
          <li>Arrive within {r.graceMinutes} minutes of your arrival time.</li>
          {snap?.cancellation && <li>Free cancellation until {snap.cancellation.freeCancelBeforeMinutes} minutes before arrival ({snap.cancellation.refundPercentBefore}% of the deposit back), then {snap.cancellation.refundPercentAfter}%.</li>}
        </ul>
        <div className="mt-4">
          <h3 className="text-sm font-medium">Payments</h3>
          {payments.length === 0 ? (
            <p className="text-sm text-muted-foreground">No payments yet.</p>
          ) : (
            <ul className="text-sm text-muted-foreground">
              {payments.map((x) => (
                <li key={x.id}>
                  {x.purpose === "EXTENSION" ? "Extension" : "Deposit"} {formatETB(x.amountCents)} · {x.status.replace(/_/g, " ").toLowerCase()} · {x.reference}
                  {x.refunds.map((f) => <span key={f.reference} className="block pl-4">Refund {formatETB(f.amountCents)} · {f.status.toLowerCase()}</span>)}
                </li>
              ))}
            </ul>
          )}
          {payments.some((x) => x.providerId === "mock") && <p className="mt-1 text-xs text-muted-foreground">Test-mode payments: no real money moved.</p>}
        </div>
        {r.extensions.length > 0 && (
          <div className="mt-4">
            <h3 className="text-sm font-medium">Extensions</h3>
            <ul className="text-sm text-muted-foreground">
              {r.extensions.map((e) => <li key={e.id}>Until {fmtAddis(e.newEndAt.toISOString())} · {formatETB(e.additionalFeeCents)} · {e.status.replace(/_/g, " ").toLowerCase()}</li>)}
            </ul>
          </div>
        )}
      </section>
    </div>
  );
}
