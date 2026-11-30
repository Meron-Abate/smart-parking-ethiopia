import Link from "next/link";
import { ArrowRight, Building2, CalendarCheck, CircleDollarSign, Clock, ParkingSquare, Users } from "lucide-react";
import { requirePageRole } from "@/modules/auth/current-user";
import { PageHeader, StatCard } from "@/components/ui/misc";
import { buttonVariants } from "@/components/ui/button";
import { localDayStart } from "@/modules/checkin/service";
import { formatETB } from "@/platform/money";
import { db } from "@/platform/db";

export const dynamic = "force-dynamic";

export default async function AdminOverview() {
  await requirePageRole("SUPER_ADMIN");
  const now = new Date();
  const today = localDayStart(now);
  const monthAgo = new Date(now.getTime() - 30 * 86_400_000);
  const [byStatus, users, todays, parked, money] = await Promise.all([
    db.parkingFacility.groupBy({ by: ["status"], _count: { _all: true } }),
    db.user.groupBy({ by: ["role"], _count: { _all: true } }),
    db.reservation.count({ where: { startAt: { gte: today, lt: new Date(today.getTime() + 86_400_000) }, status: { in: ["CONFIRMED", "CHECKED_IN", "COMPLETED"] } } }),
    db.parkingSession.count({ where: { status: "ACTIVE" } }),
    db.financialTransaction.aggregate({ where: { createdAt: { gte: monthAgo }, type: { in: ["DEPOSIT", "EXTENSION", "FINAL_BALANCE", "REFUND"] } }, _sum: { amountCents: true } }),
  ]);
  const fac = (s: string) => byStatus.find((x) => x.status === s)?._count._all ?? 0;
  const role = (r: string) => users.find((x) => x.role === r)?._count._all ?? 0;
  const pending = fac("PENDING_APPROVAL");
  return (
    <div className="space-y-8">
      <PageHeader title="Platform overview" description="Live numbers across every car park." />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <StatCard label="Approved car parks" value={fac("APPROVED")} icon={<Building2 />} tone="primary" />
        <StatCard label="Waiting for review" value={pending} icon={<Clock />} tone={pending ? "accent" : "default"} />
        <StatCard label="Drivers" value={role("DRIVER")} icon={<Users />} hint={`${role("ATTENDANT")} attendants · ${role("FACILITY_ADMIN")} facility admins`} />
        <StatCard label="Bookings today" value={todays} icon={<CalendarCheck />} />
        <StatCard label="Cars parked now" value={parked} icon={<ParkingSquare />} />
        <StatCard label="Net collected, 30 days" value={formatETB(money._sum.amountCents ?? 0)} icon={<CircleDollarSign />} tone="primary" hint="Deposits, extensions and gate balances, minus refunds" />
      </div>
      {pending > 0 && (
        <section className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-amber-200 bg-gradient-to-r from-amber-50 to-white p-5 shadow-[var(--shadow-card)]">
          <div>
            <h2 className="font-bold text-amber-950">{pending} car park{pending === 1 ? "" : "s"} waiting for review</h2>
            <p className="text-sm text-amber-900">Drivers can&apos;t find them until they&apos;re approved.</p>
          </div>
          <Link href="/admin/facilities" className={buttonVariants({ variant: "accent" })}>Review now <ArrowRight aria-hidden /></Link>
        </section>
      )}
    </div>
  );
}
