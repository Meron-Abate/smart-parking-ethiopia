import Link from "next/link";
import { requirePageRole } from "@/modules/auth/current-user";
import { listFacilities } from "@/modules/facilities/service";
import { Building2, ChevronRight, Plus } from "lucide-react";
import { EmptyState, PageHeader, StatusBadge } from "@/components/ui/misc";
import { buttonVariants } from "@/components/ui/button";

export default async function FacilityHome() {
  const user = await requirePageRole("FACILITY_ADMIN", "SUPER_ADMIN");
  const { rows } = await listFacilities(user, { page: 1, limit: 50 });
  return (
    <div className="space-y-4">
      <PageHeader
        title="My facilities"
        description="Your car parks, their review status and everything drivers see."
        actions={<Link href="/facility/new" className={buttonVariants()}><Plus aria-hidden /> Add facility</Link>}
      />
      {rows.length === 0 ? (
        <EmptyState icon={<Building2 />} title="No facilities yet" action={<Link href="/facility/new" className={buttonVariants()}><Plus aria-hidden /> Add your first facility</Link>}>
          Register a car park, add its spaces, prices and hours, and send it for review.
        </EmptyState>
      ) : (
        <ul className="grid gap-4 md:grid-cols-2">
          {rows.map((f) => (
            <li key={f.id}>
              <Link href={`/facility/${f.id}`} className="group flex h-full items-start gap-4 rounded-2xl border border-border/80 bg-card p-5 shadow-[var(--shadow-card)] transition hover:-translate-y-0.5 hover:border-primary/30 hover:shadow-[var(--shadow-raised)]">
                <span className="grid size-12 shrink-0 place-items-center rounded-xl bg-primary-soft text-primary"><Building2 aria-hidden className="size-6" /></span>
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-2"><span className="font-semibold">{f.name}</span><StatusBadge status={f.status} /></span>
                  <span className="mt-1 block text-sm text-muted-foreground">{f.address}</span>
                  <span className="mt-3 inline-flex rounded-full bg-muted px-2.5 py-0.5 text-xs font-semibold">{f.totalCapacity} spaces</span>
                </span>
                <ChevronRight aria-hidden className="size-5 shrink-0 text-muted-foreground transition group-hover:translate-x-0.5 group-hover:text-primary" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
