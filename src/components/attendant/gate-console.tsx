"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/field";
import { EmptyState, FormMessage, Select, StatCard } from "@/components/ui/misc";
import { AlarmClock, CalendarClock, Car, LogOut, ScanLine, Search } from "lucide-react";
import { api, ApiError } from "@/lib/api-client";
import { fmtAddis } from "@/lib/addis-time";
import { formatETB } from "@/platform/money";
import { CameraScanner, cameraScanSupported } from "./camera-scanner";

interface Facility { id: string; name: string; address: string }
interface Booking {
  reservationId: string; reference: string; status: string; driverName: string | null; plateNumber: string;
  vehicle: { type: string; make: string | null; model: string | null; color: string | null };
  space: string | null; startAt: string; endAt: string; opensAt: string; closesAt: string;
}
interface Arrival extends Booking { late: boolean }
interface Parked { sessionId: string; reference: string; plateNumber: string; vehicleType: string; space: string | null; checkInAt: string; bookedEndAt: string; overdue: boolean }
interface Overview { now: string; arrivals: Arrival[]; sessions: Parked[] }
interface Preview { canCheckIn: boolean; problem: string | null; booking: Booking | null }
interface Bill {
  sessionId: string; reference: string; plateNumber: string; checkInAt: string; bookedEndAt: string; actualMinutes: number;
  overstayMinutes: number; billedMinutes: number; finalFeeCents: number; paidCents: number; balanceDueCents: number; refundDueCents: number;
}
interface Receipt extends Bill { receiptNumber: string; checkOutAt: string; refundedCents: number }

const STORE_KEY = "gate.facilityId";
const vehicleText = (v: Booking["vehicle"]) => [v.color, v.make, v.model].filter(Boolean).join(" ") || v.type.toLowerCase();
const hm = (m: number) => (m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ""}`);

export function GateConsole({ facilities }: { facilities: Facility[] }) {
  const [facilityId, setFacilityId] = useState(facilities[0]?.id ?? "");
  const [overview, setOverview] = useState<Overview | null>(null);
  const [loadErr, setLoadErr] = useState<string | null>(null);

  // remember the gate this device is used at
  useEffect(() => {
    const saved = window.localStorage.getItem(STORE_KEY);
    if (saved && facilities.some((f) => f.id === saved)) setFacilityId(saved);
  }, [facilities]);

  const load = useCallback(async () => {
    if (!facilityId) return;
    try {
      setOverview(await api<Overview>(`/api/attendant/overview?facilityId=${encodeURIComponent(facilityId)}`, "GET"));
      setLoadErr(null);
    } catch (x) {
      setLoadErr((x as ApiError).message);
    }
  }, [facilityId]);

  useEffect(() => {
    load();
    const t = setInterval(load, 30_000);
    return () => clearInterval(t);
  }, [load]);

  if (facilities.length === 0) {
    return <EmptyState icon={<ScanLine />} title="No car park yet">You are not assigned to any approved car park. Ask the facility admin to add you as staff.</EmptyState>;
  }

  return (
    <div className="space-y-6">
      {facilities.length > 1 && (
        <div className="max-w-md space-y-1.5">
          <label htmlFor="gate-facility" className="text-sm font-medium">Car park</label>
          <Select id="gate-facility" value={facilityId} onChange={(e) => { setFacilityId(e.target.value); window.localStorage.setItem(STORE_KEY, e.target.value); }}>
            {facilities.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
          </Select>
        </div>
      )}
      {facilities.length === 1 && <p className="text-muted-foreground"><span className="font-semibold text-foreground">{facilities[0]!.name}</span> · {facilities[0]!.address}</p>}
      <FormMessage error={loadErr} />

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard label="Expected today" value={overview?.arrivals.length ?? "–"} icon={<CalendarClock />} tone="primary" />
        <StatCard label="Parked now" value={overview?.sessions.length ?? "–"} icon={<Car />} tone="accent" />
        <StatCard label="Overdue" value={overview?.sessions.filter((x) => x.overdue).length ?? "–"} icon={<AlarmClock />} tone={overview?.sessions.some((x) => x.overdue) ? "danger" : "default"} hint="Past their booked time" />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <CheckInPanel key={`in-${facilityId}`} facilityId={facilityId} onDone={load} />
        <ParkedPanel key={`out-${facilityId}`} facilityId={facilityId} parked={overview?.sessions ?? null} onDone={load} />
      </div>

      <section aria-labelledby="arrivals-h" className="rounded-2xl border border-border/80 bg-card p-5 shadow-[var(--shadow-card)]">
        <h2 id="arrivals-h" className="flex items-center gap-2 text-lg font-bold"><span className="grid size-8 place-items-center rounded-lg bg-muted text-muted-foreground"><CalendarClock aria-hidden className="size-4" /></span> Expected today</h2>
        {!overview ? <p className="mt-2 text-sm text-muted-foreground">Loading…</p> : overview.arrivals.length === 0 ? (
          <p className="mt-2 text-sm text-muted-foreground">No more confirmed arrivals today.</p>
        ) : (
          <ul className="mt-3 divide-y divide-border/70">
            {overview.arrivals.map((a) => (
              <li key={a.reservationId} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm">
                <span>
                  <span className="rounded-md bg-muted px-2 py-0.5 font-mono font-bold">{a.plateNumber}</span> {vehicleText(a.vehicle)} <span className="text-muted-foreground">· {fmtAddis(a.startAt)}</span>
                  {a.space && <> · space {a.space}</>}
                  {a.late && <span className="ml-2 rounded-full bg-red-50 px-2 py-0.5 text-xs font-semibold text-red-800 ring-1 ring-red-600/20">window closed</span>}
                </span>
                <span className="font-mono text-muted-foreground">{a.reference}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function CheckInPanel({ facilityId, onDone }: { facilityId: string; onDone: () => void }) {
  const [code, setCode] = useState("");
  const [plate, setPlate] = useState("");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ err?: string; ok?: string }>({});
  const [scanning, setScanning] = useState(false);
  const [canScan, setCanScan] = useState(false);
  const plateRef = useRef<HTMLInputElement>(null);
  useEffect(() => setCanScan(cameraScanSupported()), []);

  async function identify(value = code) {
    if (value.trim().length < 3) return;
    setBusy(true);
    setMsg({});
    setPreview(null);
    try {
      const p = await api<Preview>("/api/attendant/arrivals/preview", "POST", { facilityId, code: value.trim() });
      setPreview(p);
      if (p.canCheckIn) setTimeout(() => plateRef.current?.focus(), 0);
    } catch (x) {
      setMsg({ err: (x as ApiError).message });
    } finally {
      setBusy(false);
    }
  }

  async function confirm() {
    setBusy(true);
    setMsg({});
    try {
      const r = await api<{ reference: string; space: string | null }>("/api/attendant/check-in", "POST", { facilityId, code: code.trim(), plateNumber: plate });
      setMsg({ ok: `Checked in ${r.reference}${r.space ? `, space ${r.space}` : ""}.` });
      setCode("");
      setPlate("");
      setPreview(null);
      onDone();
    } catch (x) {
      setMsg({ err: (x as ApiError).message });
    } finally {
      setBusy(false);
    }
  }

  const b = preview?.booking;
  return (
    <section aria-labelledby="checkin-h" className="rounded-2xl border border-border/80 bg-card p-5 shadow-[var(--shadow-card)]">
      <h2 id="checkin-h" className="flex items-center gap-2 text-lg font-bold"><span className="grid size-8 place-items-center rounded-lg bg-primary-soft text-primary"><ScanLine aria-hidden className="size-4" /></span> Check a car in</h2>
      <form className="mt-4 flex gap-2" onSubmit={(e) => { e.preventDefault(); identify(); }}>
        <label htmlFor="gate-code" className="sr-only">Entry code or booking reference</label>
        <div className="relative flex-1">
          <Search aria-hidden className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input id="gate-code" className="min-h-12 pl-10 font-mono" value={code} onChange={(e) => setCode(e.target.value)} placeholder="Scan the QR, or type SP-…" autoComplete="off" autoFocus />
        </div>
        <Button type="submit" size="lg" disabled={busy || code.trim().length < 3}>Find</Button>
      </form>
      {canScan && !scanning && <Button type="button" variant="outline" className="mt-3" onClick={() => setScanning(true)}><ScanLine aria-hidden /> Scan with camera</Button>}
      {scanning && (
        <CameraScanner
          onResult={(text) => { setScanning(false); setCode(text); identify(text); }}
          onClose={() => setScanning(false)}
        />
      )}

      {preview && !b && <div className="mt-4"><FormMessage error={preview.problem} /></div>}
      {b && (
        <div className={`mt-4 rounded-xl border p-4 text-sm ${preview!.canCheckIn ? "border-emerald-200 bg-emerald-50/70" : "border-red-200 bg-red-50/70"}`}>
          <p className="flex flex-wrap items-center gap-2 text-lg"><span className="rounded-md bg-white px-2 py-0.5 font-mono font-bold shadow-sm ring-1 ring-border">{b.plateNumber}</span> {vehicleText(b.vehicle)}</p>
          <p>{b.reference}{b.driverName ? ` · ${b.driverName}` : ""}{b.space ? ` · space ${b.space}` : ""}</p>
          <p>Booked {fmtAddis(b.startAt)} – {fmtAddis(b.endAt)}</p>
          {preview!.problem && <p role="alert" className="mt-2 font-medium text-red-900">{preview!.problem}</p>}
          {preview!.canCheckIn && (
            <form className="mt-3 space-y-2" onSubmit={(e) => { e.preventDefault(); confirm(); }}>
              <label htmlFor="gate-plate" className="text-sm font-medium">Type the plate you see on the car</label>
              <div className="flex gap-2">
                <Input id="gate-plate" ref={plateRef} value={plate} onChange={(e) => setPlate(e.target.value)} autoComplete="off" required minLength={3} />
                <Button type="submit" disabled={busy || plate.trim().length < 3}>Check in</Button>
              </div>
            </form>
          )}
        </div>
      )}
      <FormMessage error={msg.err} ok={msg.ok} />
    </section>
  );
}

function ParkedPanel({ facilityId, parked, onDone }: { facilityId: string; parked: Parked[] | null; onDone: () => void }) {
  const [bill, setBill] = useState<Bill | null>(null);
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [filter, setFilter] = useState("");

  async function quote(sessionId: string) {
    setBusy(true);
    setErr(null);
    setReceipt(null);
    try {
      setBill(await api<Bill>("/api/attendant/check-out/preview", "POST", { facilityId, sessionId }));
    } catch (x) {
      setErr((x as ApiError).message);
    } finally {
      setBusy(false);
    }
  }

  async function finish() {
    if (!bill) return;
    setBusy(true);
    setErr(null);
    try {
      setReceipt(await api<Receipt>("/api/attendant/check-out", "POST", { facilityId, sessionId: bill.sessionId, collectedCents: bill.balanceDueCents }));
      setBill(null);
      onDone();
    } catch (x) {
      setErr((x as ApiError).message);
      // the price may have moved on: show the new bill
      quote(bill.sessionId);
    } finally {
      setBusy(false);
    }
  }

  const needle = filter.replace(/\s+/g, "").toUpperCase();
  const shown = (parked ?? []).filter((p) => !needle || p.plateNumber.includes(needle) || p.reference.includes(needle));
  return (
    <section aria-labelledby="parked-h" className="rounded-2xl border border-border/80 bg-card p-5 shadow-[var(--shadow-card)]">
      <h2 id="parked-h" className="flex items-center gap-2 text-lg font-bold"><span className="grid size-8 place-items-center rounded-lg bg-amber-50 text-amber-700"><LogOut aria-hidden className="size-4" /></span> Parked now {parked && <span className="text-muted-foreground">({parked.length})</span>}</h2>

      {bill && (
        <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50/70 p-4 text-sm" aria-live="polite">
          <p className="text-lg"><strong className="font-mono">{bill.plateNumber}</strong> · {bill.reference}</p>
          <p>In {fmtAddis(bill.checkInAt)} ({hm(bill.actualMinutes)}). Booked until {fmtAddis(bill.bookedEndAt)}.</p>
          {bill.overstayMinutes > 0 && <p className="font-medium">Stayed {hm(bill.overstayMinutes)} past the booking: charged as extra time.</p>}
          <p>Total {formatETB(bill.finalFeeCents)} · already paid {formatETB(bill.paidCents)}</p>
          <p className="mt-2 text-2xl font-bold tracking-tight text-amber-950">{bill.balanceDueCents > 0 ? `Collect ${formatETB(bill.balanceDueCents)}` : "Nothing to collect"}</p>
          {bill.refundDueCents > 0 && <p>{formatETB(bill.refundDueCents)} will be refunded to the driver automatically.</p>}
          <div className="mt-2 flex gap-2">
            <Button type="button" disabled={busy} onClick={finish}>{bill.balanceDueCents > 0 ? `Collected ${formatETB(bill.balanceDueCents)}: check out` : "Check out"}</Button>
            <Button type="button" variant="ghost" onClick={() => setBill(null)}>Back</Button>
          </div>
        </div>
      )}
      {receipt && (
        <p role="status" className="mt-4 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-900 ring-1 ring-emerald-200">
          {receipt.plateNumber} checked out. Receipt <strong>{receipt.receiptNumber}</strong>, total {formatETB(receipt.finalFeeCents)}
          {receipt.balanceDueCents > 0 ? `, ${formatETB(receipt.balanceDueCents)} collected.` : "."}
        </p>
      )}
      <FormMessage error={err} />

      {parked && parked.length > 5 && (
        <div className="mt-2">
          <label htmlFor="parked-filter" className="sr-only">Filter by plate or reference</label>
          <Input id="parked-filter" value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Filter by plate or reference" />
        </div>
      )}
      {!parked ? <p className="mt-2 text-sm text-muted-foreground">Loading…</p> : shown.length === 0 ? (
        <p className="mt-2 text-sm text-muted-foreground">{parked.length === 0 ? "No cars checked in." : "No match."}</p>
      ) : (
        <ul className="mt-3 divide-y divide-border/70">
          {shown.map((p) => (
            <li key={p.sessionId} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm">
              <span>
                <span className="rounded-md bg-muted px-2 py-0.5 font-mono font-bold">{p.plateNumber}</span>{p.space && <> · space {p.space}</>} <span className="text-muted-foreground">· until {fmtAddis(p.bookedEndAt)}</span>
                {p.overdue && <span className="ml-2 rounded-full bg-red-50 px-2 py-0.5 text-xs font-semibold text-red-800 ring-1 ring-red-600/20">overdue</span>}
              </span>
              <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => quote(p.sessionId)}>Check out</Button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
