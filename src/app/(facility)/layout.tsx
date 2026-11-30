import { AppShell } from "@/components/app-shell";
import { FACILITY_NAV } from "@/components/navs";
import { requirePageRole } from "@/modules/auth/current-user";

export default async function FacilityLayout({ children }: { children: React.ReactNode }) {
  const user = await requirePageRole("FACILITY_ADMIN", "SUPER_ADMIN");
  return <AppShell area="Facility management" user={user} nav={FACILITY_NAV}>{children}</AppShell>;
}
