import { AppShell, type NavItem } from "@/components/app-shell";
import { requirePageRole } from "@/modules/auth/current-user";

// Check-in (scan / reference), parked cars and today's arrivals all live on the one gate screen.
const nav: NavItem[] = [{ label: "Gate", href: "/attendant", ready: true }];

export default async function AttendantLayout({ children }: { children: React.ReactNode }) {
  const user = await requirePageRole("ATTENDANT", "FACILITY_ADMIN", "SUPER_ADMIN");
  return <AppShell area="Attendant" user={user} nav={nav}>{children}</AppShell>;
}
