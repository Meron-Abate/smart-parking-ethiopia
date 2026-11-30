"use client";

import { useState } from "react";
import { QrCode, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FormMessage } from "@/components/ui/misc";
import { api, ApiError } from "@/lib/api-client";
import { fmtAddis } from "@/lib/addis-time";
import { QrImage } from "./qr-image";

interface Props {
  reservationId: string;
  reference: string;
  plateNumber: string;
  opensAt: string;
  closesAt: string;
}

/**
 * What the driver shows at the gate, styled as a ticket. The QR holds a one-time entry code fetched on demand (opening
 * it again issues a new code and the old one stops working). The booking reference + plate is the fallback.
 */
export function EntryCode(p: Props) {
  const [code, setCode] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function show() {
    setBusy(true);
    setErr(null);
    try {
      const res = await api<{ code: string }>(`/api/reservations/${p.reservationId}/entry-code`, "POST");
      setCode(res.code);
    } catch (x) {
      setErr((x as ApiError).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="entry-h" className="bg-brand-pattern overflow-hidden rounded-3xl text-white shadow-[var(--shadow-raised)]">
      <div className="flex flex-col gap-6 p-6 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <h2 id="entry-h" className="text-xs font-bold uppercase tracking-[0.16em] text-accent">Your entry pass</h2>
          <p className="mt-3 text-xs uppercase tracking-wide text-brand-200">Booking reference</p>
          <p className="font-mono text-4xl font-bold tracking-wider">{p.reference}</p>
          <p className="mt-1 text-brand-200">Plate <span className="font-mono font-semibold text-white">{p.plateNumber}</span></p>
        </div>
        <div className="flex shrink-0 flex-col items-center gap-2">
          {code ? (
            <>
              <div className="rounded-2xl bg-white p-2.5 shadow-lg">
                <QrImage value={code} size={168} label={`Entry code for booking ${p.reference}`} />
              </div>
              <button type="button" onClick={show} disabled={busy} className="inline-flex items-center gap-1.5 text-xs font-medium text-brand-200 hover:text-white">
                <RefreshCw aria-hidden className="size-3.5" /> New code
              </button>
            </>
          ) : (
            <Button type="button" variant="accent" size="lg" disabled={busy} onClick={show}>
              <QrCode aria-hidden /> {busy ? "Loading…" : "Show entry QR code"}
            </Button>
          )}
        </div>
      </div>
      {/* ticket perforation */}
      <div aria-hidden className="relative h-0 border-t-2 border-dashed border-white/20">
        <span className="absolute -left-3 -top-3 size-6 rounded-full bg-background" />
        <span className="absolute -right-3 -top-3 size-6 rounded-full bg-background" />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 px-6 py-4 text-sm">
        <span className="text-brand-200">Show at the gate between</span>
        <span className="font-semibold">{fmtAddis(p.opensAt)} – {fmtAddis(p.closesAt)}</span>
      </div>
      {code && <p className="px-6 pb-4 text-xs text-brand-200/80">Each code works once. Making a new one switches the old one off.</p>}
      {err && <div className="px-6 pb-4"><FormMessage error={err} /></div>}
    </section>
  );
}
