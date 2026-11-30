"use client";

import { useState } from "react";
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
 * What the driver shows at the gate. The QR holds a one-time entry code fetched on demand (opening it again issues a new
 * code and the old one stops working). The booking reference + plate is the fallback when scanning isn't possible.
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
    <section className="rounded-lg border border-emerald-300 bg-emerald-50 p-4" aria-labelledby="entry-h">
      <h2 id="entry-h" className="font-semibold text-emerald-950">At the gate</h2>
      <p className="mt-1 text-sm text-emerald-950">
        Show this to the attendant between <strong>{fmtAddis(p.opensAt)}</strong> and <strong>{fmtAddis(p.closesAt)}</strong>.
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-6">
        <div>
          <p className="text-xs uppercase tracking-wide text-emerald-900">Booking reference</p>
          <p className="font-mono text-3xl font-bold tracking-wider text-emerald-950">{p.reference}</p>
          <p className="text-sm text-emerald-950">Plate {p.plateNumber}</p>
        </div>
        {code ? (
          <div className="rounded-md bg-white p-2">
            <QrImage value={code} size={176} label={`Entry code for booking ${p.reference}`} />
          </div>
        ) : (
          <Button type="button" disabled={busy} onClick={show}>{busy ? "Loading…" : "Show entry QR code"}</Button>
        )}
      </div>
      {code && <p className="mt-2 text-xs text-emerald-900">This code works once. Showing it again makes a new one and the old one stops working.</p>}
      <FormMessage error={err} />
    </section>
  );
}
