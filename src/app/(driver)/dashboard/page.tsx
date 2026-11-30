import Link from "next/link";
import { ArrowRight, Car, CalendarCheck, ParkingSquare, Search } from "lucide-react";
import { requirePageRole } from "@/modules/auth/current-user";
import { listMyReservations } from "@/modules/reservations/service";
import { BookingCard } from "@/components/booking/booking-card";
import { EmptyState, StatCard } from "@/components/ui/misc";
import { buttonVariants } from "@/components/ui/button";
import { db } from "@/platform/db";

export const dynamic = "force-dynamic";

export default async function DriverDashboard() {
  const user = await requirePageRole("DRIVER");
  const [upcoming, vehicles] = await Promise.all([listMyReservations(user, "upcoming"), db.vehicle.count({ where: { userId: user.id, deletedAt: null } })]);
  const parked = upcoming.filter((r) => r.status === "CHECKED_IN").length;
  const first = (user.fullName ?? "").split(" ")[0];
  return (
    <div className="space-y-8">
      <section className="bg-brand-pattern relative overflow-hidden rounded-3xl p-6 text-white shadow-[var(--shadow-raised)] md:p-8">
        <p className="text-sm font-semibold uppercase tracking-[0.14em] text-accent">Overview</p>
        <h1 className="mt-2 text-3xl font-black tracking-tight md:text-4xl">{first ? `Selam, ${first}.` : "Selam."} Where to next?</h1>
        <p className="mt-2 max-w-xl text-brand-200">Search around your destination and have a space waiting when you arrive.</p>
        <Link href="/search" className={`${buttonVariants({ variant: "accent", size: "lg" })} mt-6`}>
          <Search aria-hidden /> Find parking <ArrowRight aria-hidden />
        </Link>
      </section>

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard label="Upcoming bookings" value={upcoming.length - parked} icon={<CalendarCheck />} tone="primary" />
        <StatCard label="Parked now" value={parked} icon={<ParkingSquare />} tone="accent" />
        <StatCard label="My vehicles" value={vehicles} icon={<Car />} />
      </div>

      <section aria-labelledby="next-h" className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 id="next-h" className="text-lg font-bold">Coming up</h2>
          {upcoming.length > 0 && <Link href="/bookings" className="text-sm font-semibold text-primary hover:underline">All bookings</Link>}
        </div>
        {upcoming.length === 0 ? (
          <EmptyState icon={<CalendarCheck />} title="No upcoming reservations">Your next booking will show here with its entry code.</EmptyState>
        ) : (
          <ul className="space-y-3">{upcoming.slice(0, 4).map((r) => <BookingCard key={r.id} r={r} />)}</ul>
        )}
      </section>
    </div>
  );
}
