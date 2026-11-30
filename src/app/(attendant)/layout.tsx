import { AppShell } from "@/components/app-shell";
import { gateNav } from "@/components/navs";
import { requirePageRole } from "@/modules/auth/current-user";

// Check-in (scan / reference), parked cars and today's arrivals all live on the one gate screen.
export default async function AttendantLayout({ children }: { children: React.ReactNode }) {
  const user = await requirePageRole("ATTENDANT", "FACILITY_ADMIN", "SUPER_ADMIN");
  return <AppShell area="Gate" user={user} nav={gateNav(user.role)}>{children}</AppShell>;
}
