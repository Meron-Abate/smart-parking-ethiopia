import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { ReservationBadge } from "./reservation-badge";
import { formatETB } from "@/platform/money";
import { cn } from "@/lib/utils";

const ADDIS = "Africa/Addis_Ababa";
const part = (d: Date, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-GB", { timeZone: ADDIS, ...o }).format(d);

/** A booking as a row with a calendar-style date block. Used on the overview and the bookings list. */
export function BookingCard({ r, muted }: { r: { id: string; reference: string; status: string; startAt: Date; endAt: Date; estimatedFeeCents: number; facility: { name: string; address: string }; vehicle: { plateNumber: string } }; muted?: boolean }) {
  return (
    <li>
      <Link
        href={`/bookings/${r.id}`}
        className={cn(
          "group flex items-center gap-4 rounded-2xl border border-border/80 bg-card p-4 shadow-[var(--shadow-card)] transition hover:-translate-y-0.5 hover:border-primary/30 hover:shadow-[var(--shadow-raised)]",
          muted && "opacity-80",
        )}
      >
        <span className={cn("flex w-14 shrink-0 flex-col items-center rounded-xl py-2", muted ? "bg-muted text-muted-foreground" : "bg-primary-soft text-primary-hover")}>
          <span className="text-[11px] font-bold uppercase tracking-wide">{part(r.startAt, { month: "short" })}</span>
          <span className="text-2xl font-black leading-none">{part(r.startAt, { day: "numeric" })}</span>
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-2">
            <span className="truncate font-semibold">{r.facility.name}</span>
            <ReservationBadge status={r.status} />
          </span>
          <span className="mt-0.5 block truncate text-sm text-muted-foreground">
            {part(r.startAt, { weekday: "short", hour: "2-digit", minute: "2-digit" })}–{part(r.endAt, { hour: "2-digit", minute: "2-digit" })} · <span className="font-mono">{r.vehicle.plateNumber}</span> · {r.reference}
          </span>
        </span>
        <span className="hidden text-right sm:block">
          <span className="block font-semibold">{formatETB(r.estimatedFeeCents)}</span>
          <span className="block text-xs text-muted-foreground">estimated</span>
        </span>
        <ChevronRight aria-hidden className="size-5 shrink-0 text-muted-foreground transition group-hover:translate-x-0.5 group-hover:text-primary" />
      </Link>
    </li>
  );
}
