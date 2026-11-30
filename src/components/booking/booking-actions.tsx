"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { FormMessage, Select } from "@/components/ui/misc";
import { api, ApiError } from "@/lib/api-client";
import { formatETB } from "@/platform/money";

export interface BookingActionsProps {
  id: string;
  status: string;
  startAt: string;
  endAt: string;
  holdExpiresAt: string | null;
  depositCents: number;
  refundIfCancelledNowCents: number;
  allowExtensions: boolean;
  pendingExtension: { id: string; additionalFeeCents: number; newEndAt: string; holdExpiresAt: string | null } | null;
  /** Mock provider in use: payment pages are test pages. */
  mockPayments: boolean;
}

function useCountdown(iso: string | null, onDone: () => void) {
  const [left, setLeft] = useState<number | null>(null);
  useEffect(() => {
    if (!iso) return setLeft(null);
    const tick = () => {
      const s = Math.max(0, Math.floor((new Date(iso).getTime() - Date.now()) / 1000));
      setLeft(s);
      if (s === 0) onDone();
    };
    tick();
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [iso]);
  return left;
}
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

export function BookingActions(p: BookingActionsProps) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ err?: string; ok?: string }>({});
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [extra, setExtra] = useState("60");
  const refresh = () => router.refresh();
  const holdLeft = useCountdown(p.status === "PENDING_PAYMENT" ? p.holdExpiresAt : null, refresh);
  const extLeft = useCountdown(p.pendingExtension?.holdExpiresAt ?? null, refresh);

  async function run(path: string, body?: unknown, okText?: string) {
    setBusy(true);
    setMsg({});
    try {
      await api(path, "POST", body);
      setMsg({ ok: okText });
      setConfirmCancel(false);
      refresh();
    } catch (x) {
      setMsg({ err: (x as ApiError).message });
    } finally {
      setBusy(false);
    }
  }

  async function pay(purpose: "DEPOSIT" | "EXTENSION") {
    setBusy(true);
    setMsg({});
    try {
      const res = await api<{ payment: { checkoutUrl: string | null } | null; confirmedWithoutPayment: boolean }>(`/api/reservations/${p.id}/pay`, "POST", { purpose });
      if (res.confirmedWithoutPayment) {
        setMsg({ ok: "Confirmed. Nothing needed paying." });
        refresh();
      } else if (res.payment?.checkoutUrl) {
        window.location.assign(res.payment.checkoutUrl);
        return; // leaving the page; keep the button disabled
      }
    } catch (x) {
      setMsg({ err: (x as ApiError).message });
    }
    setBusy(false);
  }

  const base = `/api/reservations/${p.id}`;
  const live = p.status === "PENDING_PAYMENT" || p.status === "CONFIRMED";
  const canExtend = ["CONFIRMED", "CHECKED_IN", "ACTIVE"].includes(p.status) && p.allowExtensions && !p.pendingExtension;

  return (
    <div className="space-y-4">
      {p.status === "PENDING_PAYMENT" && (
        <section className="rounded-2xl border border-amber-200 bg-gradient-to-br from-amber-50 to-white p-5 shadow-[var(--shadow-card)]" aria-live="polite">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-lg font-bold text-amber-950">Your space is held</p>
            {holdLeft != null && <span className="rounded-full bg-amber-500 px-3 py-1 font-mono text-sm font-bold tabular-nums text-white" aria-label={`${mmss(holdLeft)} left`}>{mmss(holdLeft)}</span>}
          </div>
          <p className="mt-1 text-sm">Pay the {formatETB(p.depositCents)} deposit to confirm it. If time runs out, the space is released.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button type="button" size="lg" disabled={busy} onClick={() => pay("DEPOSIT")}>Pay {formatETB(p.depositCents)} deposit</Button>
          </div>
          {p.mockPayments && <p className="mt-2 text-xs text-muted-foreground">Test mode: the next page is a stand-in for the payment provider. No real money moves.</p>}
        </section>
      )}

      {p.pendingExtension && (
        <section className="rounded-2xl border border-amber-200 bg-gradient-to-br from-amber-50 to-white p-5 shadow-[var(--shadow-card)]" aria-live="polite">
          <p className="font-medium">Extension waiting for payment{extLeft != null ? ` (${mmss(extLeft)} left)` : ""}.</p>
          <p className="mt-1 text-sm">Extra {formatETB(p.pendingExtension.additionalFeeCents)}. If it is not paid in time your original end time is restored.</p>
          <Button type="button" className="mt-3" disabled={busy} onClick={() => pay("EXTENSION")}>Pay {formatETB(p.pendingExtension.additionalFeeCents)} for the extension</Button>
        </section>
      )}

      {canExtend && (
        <section className="rounded-2xl border border-border/80 bg-card p-5 shadow-[var(--shadow-card)]">
          <h2 className="font-semibold">Need more time?</h2>
          <p className="text-sm text-muted-foreground">Extra time is held for you while you pay for it.</p>
          <div className="mt-2 flex flex-wrap items-end gap-2">
            <div className="space-y-1.5">
              <label htmlFor="extra" className="text-sm font-medium">Extend by</label>
              <Select id="extra" value={extra} onChange={(e) => setExtra(e.target.value)}>
                {[30, 60, 120, 180, 240].map((m) => <option key={m} value={m}>{m < 60 ? `${m} min` : `${m / 60} h`}</option>)}
              </Select>
            </div>
            <Button type="button" variant="outline" disabled={busy} onClick={() => run(`${base}/extend`, { extraMinutes: Number(extra) }, "Extension requested. Pay to confirm it.")}>Request extension</Button>
          </div>
        </section>
      )}

      {live && (
        <section className="rounded-2xl border border-border/80 bg-card p-5 shadow-[var(--shadow-card)]">
          <h2 className="font-semibold">Cancel reservation</h2>
          <p className="text-sm text-muted-foreground">Changed plans? Refunds follow the cancellation policy below.</p>
          {!confirmCancel ? (
            <Button type="button" variant="outline" className="mt-2" onClick={() => setConfirmCancel(true)}>Cancel this reservation</Button>
          ) : (
            <div className="mt-2 space-y-2">
              <p className="text-sm">
                {p.status === "CONFIRMED"
                  ? `If you cancel now you will be refunded ${formatETB(p.refundIfCancelledNowCents)} of your ${formatETB(p.depositCents)} deposit.`
                  : "Nothing has been paid, so nothing is charged."}
              </p>
              <div className="flex gap-2">
                <Button type="button" variant="danger" disabled={busy} onClick={() => run(`${base}/cancel`, undefined, "Reservation cancelled.")}>Yes, cancel</Button>
                <Button type="button" variant="ghost" onClick={() => setConfirmCancel(false)}>Keep it</Button>
              </div>
            </div>
          )}
        </section>
      )}
      <FormMessage error={msg.err} ok={msg.ok} />
    </div>
  );
}
