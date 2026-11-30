import { notFound } from "next/navigation";
import { Car, Clock, CreditCard, Info, MapPin, ParkingSquare, ReceiptText, Timer } from "lucide-react";
import { requirePageRole } from "@/modules/auth/current-user";
import { cancellationRefundCents, getMyReservation } from "@/modules/reservations/service";
import { paidNet, paymentsForReservation } from "@/modules/payments/service";
import { mockPaymentsAllowed } from "@/modules/payments/mock-provider";
import { AppError } from "@/platform/errors";
import { ReservationBadge } from "@/components/booking/reservation-badge";
import { BookingActions } from "@/components/booking/booking-actions";
import { EntryCode } from "@/components/booking/entry-code";
import { PageHeader, Pill } from "@/components/ui/misc";
import { earlyCheckInMinutes, overstayGraceMinutes } from "@/modules/checkin/service";
import { fmtAddis } from "@/lib/addis-time";
import { cn } from "@/lib/utils";
import { formatETB } from "@/platform/money";
import { db } from "@/platform/db";

export const dynamic = "force-dynamic";

interface Snapshot {
  reservation?: { allowExtensions?: boolean };
  cancellation?: { freeCancelBeforeMinutes: number; refundPercentBefore: number; refundPercentAfter: number };
}

const PAY_STATUS: Record<string, string> = {
  SUCCEEDED: "bg-emerald-50 text-emerald-800 ring-emerald-600/20",
  FAILED: "bg-red-50 text-red-800 ring-red-600/20",
  REFUND_REQUIRED: "bg-amber-50 text-amber-800 ring-amber-600/20",
};

function Row({ icon, label, children }: { icon: React.ReactNode; label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start gap-3 py-3">
      <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-muted text-muted-foreground [&_svg]:size-4">{icon}</span>
      <div className="min-w-0">
        <dt className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{label}</dt>
        <dd className="font-semibold">{children}</dd>
      </div>
    </div>
  );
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
  const hours = Math.round(((r.endAt.getTime() - r.startAt.getTime()) / 3_600_000) * 10) / 10;

  return (
    <div className="space-y-6">
      <PageHeader
        back={{ href: "/bookings", label: "My bookings" }}
        title={r.facility.name}
        badge={<ReservationBadge status={r.status} />}
        description={<>Booking <span className="font-mono font-semibold text-foreground">{r.reference}</span> · {fmtAddis(r.startAt.toISOString())}</>}
      />

      {justPaid && (
        <div
          role="status"
          className={cn(
            "rounded-2xl border p-4 text-sm font-medium",
            justPaid.status === "SUCCEEDED" ? "border-emerald-200 bg-emerald-50 text-emerald-900" : justPaid.status === "FAILED" ? "border-red-200 bg-red-50 text-red-900" : "border-amber-200 bg-amber-50 text-amber-900",
          )}
        >
          {justPaid.status === "SUCCEEDED" && "Payment received. Your booking is confirmed."}
          {justPaid.status === "FAILED" && "The payment was declined. Your space is still held until the timer runs out; you can try again."}
          {justPaid.status === "REFUND_REQUIRED" && "Your payment arrived after the hold ended, so it is being refunded."}
          {["PENDING", "INITIATED"].includes(justPaid.status) && "We are waiting for the payment provider to confirm. This page updates when it does."}
          {["EXPIRED", "AMOUNT_MISMATCH"].includes(justPaid.status) && "We could not confirm this payment. If you were charged, contact support with the reference " + justPaid.reference + "."}
        </div>
      )}

      <div className="grid items-start gap-6 lg:grid-cols-[1fr_22rem]">
        <div className="space-y-5">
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
            <section className="overflow-hidden rounded-2xl border border-sky-200 bg-gradient-to-br from-sky-50 to-white p-5 shadow-[var(--shadow-card)]">
              <div className="flex items-center gap-3">
                <span className="grid size-11 place-items-center rounded-xl bg-sky-600 text-white"><ParkingSquare aria-hidden className="size-6" /></span>
                <div>
                  <h2 className="text-lg font-bold text-sky-950">You're parked</h2>
                  <p className="text-sm text-sky-900">Checked in {fmtAddis(r.session.checkInAt.toISOString())}{r.space ? ` · space ${r.space.label}` : ""}</p>
                </div>
              </div>
              <p className="mt-4 rounded-xl bg-white/80 p-3 text-sm text-sky-950 ring-1 ring-sky-100">
                Leave by <strong>{fmtAddis(r.endAt.toISOString())}</strong>. More than {overstayGrace} minutes late is charged as extra time at your booking's price. Need longer? Extend below.
              </p>
            </section>
          )}

          {r.status === "COMPLETED" && r.session?.finalFeeCents != null && (
            <section aria-labelledby="receipt-h" className="rounded-2xl border border-border/80 bg-card shadow-[var(--shadow-card)]">
              <div className="flex items-center justify-between gap-3 border-b border-dashed border-border px-5 py-4">
                <h2 id="receipt-h" className="flex items-center gap-2 font-bold"><ReceiptText aria-hidden className="size-5 text-primary" /> Receipt</h2>
                <span className="font-mono text-sm text-muted-foreground">{r.session.receiptNumber}</span>
              </div>
              <dl className="grid gap-4 p-5 text-sm sm:grid-cols-2">
                <div><dt className="text-muted-foreground">In</dt><dd className="font-semibold">{fmtAddis(r.session.checkInAt.toISOString())}</dd></div>
                <div><dt className="text-muted-foreground">Out</dt><dd className="font-semibold">{r.session.checkOutAt ? fmtAddis(r.session.checkOutAt.toISOString()) : "-"}</dd></div>
                <div><dt className="text-muted-foreground">Paid in the app</dt><dd className="font-semibold">{formatETB(paidCents)}</dd></div>
                <div><dt className="text-muted-foreground">Paid at the gate</dt><dd className="font-semibold">{formatETB(Math.max(0, r.session.finalFeeCents - paidCents))}</dd></div>
              </dl>
              <div className="flex items-center justify-between border-t border-border/70 bg-muted/50 px-5 py-4">
                <span className="font-semibold">Total</span>
                <span className="text-2xl font-bold tracking-tight">{formatETB(r.session.finalFeeCents)}</span>
              </div>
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

          <section className="rounded-2xl border border-border/80 bg-card p-5 shadow-[var(--shadow-card)]">
            <h2 className="flex items-center gap-2 font-semibold"><Info aria-hidden className="size-4 text-primary" /> Good to know</h2>
            <ul className="mt-3 space-y-2 text-sm text-muted-foreground">
              <li>Arrive within {r.graceMinutes} minutes of your arrival time, or the booking becomes a no-show.</li>
              {snap?.cancellation && (
                <li>Free cancellation until {snap.cancellation.freeCancelBeforeMinutes} minutes before arrival ({snap.cancellation.refundPercentBefore}% of what you paid back), then {snap.cancellation.refundPercentAfter}%.</li>
              )}
              <li>The rest of the fee is paid at the gate when you leave.</li>
            </ul>
          </section>
        </div>

        <aside className="space-y-5 lg:sticky lg:top-24">
          <section className="rounded-2xl border border-border/80 bg-card p-5 shadow-[var(--shadow-card)]">
            <h2 className="text-sm font-bold uppercase tracking-[0.12em] text-muted-foreground">Your booking</h2>
            <dl className="mt-1 divide-y divide-border/70">
              <Row icon={<Clock />} label="Arrive">{fmtAddis(r.startAt.toISOString())}</Row>
              <Row icon={<Timer />} label={`Leave by · ${hours} h`}>{fmtAddis(r.endAt.toISOString())}</Row>
              <Row icon={<Car />} label="Vehicle"><span className="font-mono">{r.vehicle.plateNumber}</span></Row>
              <Row icon={<ParkingSquare />} label="Space">{r.space?.label ?? "Assigned on arrival"}</Row>
              <Row icon={<MapPin />} label="Address">{r.facility.address}{r.destinationName && <span className="block text-sm font-normal text-muted-foreground">Going to {r.destinationName}</span>}</Row>
            </dl>
          </section>

          <section className="rounded-2xl border border-border/80 bg-card p-5 shadow-[var(--shadow-card)]">
            <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-[0.12em] text-muted-foreground"><CreditCard aria-hidden className="size-4" /> Money</h2>
            <dl className="mt-3 space-y-2 text-sm">
              <div className="flex justify-between"><dt className="text-muted-foreground">Estimated fee</dt><dd className="font-semibold">{formatETB(r.estimatedFeeCents)}</dd></div>
              <div className="flex justify-between"><dt className="text-muted-foreground">Deposit</dt><dd className="font-semibold">{formatETB(r.depositCents)}</dd></div>
              <div className="flex justify-between border-t border-border/70 pt-2"><dt className="font-medium">Paid so far</dt><dd className="font-bold">{formatETB(paidCents)}</dd></div>
            </dl>
            {payments.length > 0 && (
              <ul className="mt-4 space-y-2">
                {payments.map((x) => (
                  <li key={x.id} className="rounded-xl bg-muted/60 p-3 text-sm">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium">{x.purpose === "EXTENSION" ? "Extension" : "Deposit"} · {formatETB(x.amountCents)}</span>
                      <Pill className={PAY_STATUS[x.status] ?? "bg-stone-100 text-stone-700 ring-stone-500/20"}>{x.status.replace(/_/g, " ").toLowerCase()}</Pill>
                    </div>
                    <span className="font-mono text-xs text-muted-foreground">{x.reference}</span>
                    {x.refunds.map((f) => <span key={f.reference} className="block text-xs text-muted-foreground">Refund {formatETB(f.amountCents)} · {f.status.toLowerCase()}</span>)}
                  </li>
                ))}
              </ul>
            )}
            {payments.some((x) => x.providerId === "mock") && <p className="mt-3 text-xs text-muted-foreground">Test-mode payments: no real money moved.</p>}
            {r.extensions.length > 0 && (
              <div className="mt-4 border-t border-border/70 pt-3">
                <h3 className="text-sm font-semibold">Extensions</h3>
                <ul className="mt-1 space-y-1 text-sm text-muted-foreground">
                  {r.extensions.map((e) => <li key={e.id}>Until {fmtAddis(e.newEndAt.toISOString())} · {formatETB(e.additionalFeeCents)} · {e.status.replace(/_/g, " ").toLowerCase()}</li>)}
                </ul>
              </div>
            )}
          </section>
        </aside>
      </div>
    </div>
  );
}
