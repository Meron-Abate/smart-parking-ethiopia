import { RESERVATION_STATUS } from "@/lib/reservation-ui";
import { Pill } from "@/components/ui/misc";

/** Status is always shown as text, never by colour alone. */
export function ReservationBadge({ status }: { status: string }) {
  const s = RESERVATION_STATUS[status] ?? { text: status, cls: "bg-stone-100 text-stone-700 ring-stone-500/20" };
  return <Pill className={s.cls}>{s.text}</Pill>;
}
