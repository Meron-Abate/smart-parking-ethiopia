import Link from "next/link";
import { CalendarCheck, Search } from "lucide-react";
import { requirePageRole } from "@/modules/auth/current-user";
import { listMyReservations } from "@/modules/reservations/service";
import { BookingCard } from "@/components/booking/booking-card";
import { EmptyState, PageHeader } from "@/components/ui/misc";
import { buttonVariants } from "@/components/ui/button";

export const dynamic = "force-dynamic";

export default async function BookingsPage() {
  const user = await requirePageRole("DRIVER");
  const [upcoming, past] = await Promise.all([listMyReservations(user, "upcoming"), listMyReservations(user, "past")]);
  const find = <Link href="/search" className={buttonVariants()}><Search aria-hidden /> Find parking</Link>;
  return (
    <div className="max-w-4xl space-y-8">
      <PageHeader title="My bookings" description="Upcoming stays first, then your history." actions={find} />
      <section aria-labelledby="up-h" className="space-y-3">
        <h2 id="up-h" className="text-sm font-bold uppercase tracking-[0.12em] text-muted-foreground">Upcoming</h2>
        {upcoming.length === 0 ? (
          <EmptyState icon={<CalendarCheck />} title="Nothing booked yet" action={find}>Search for where you are going and reserve a space before you leave.</EmptyState>
        ) : (
          <ul className="space-y-3">{upcoming.map((r) => <BookingCard key={r.id} r={r} />)}</ul>
        )}
      </section>
      {past.length > 0 && (
        <section aria-labelledby="past-h" className="space-y-3">
          <h2 id="past-h" className="text-sm font-bold uppercase tracking-[0.12em] text-muted-foreground">Past</h2>
          <ul className="space-y-3">{past.map((r) => <BookingCard key={r.id} r={r} muted />)}</ul>
        </section>
      )}
    </div>
  );
}
