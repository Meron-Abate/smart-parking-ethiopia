import { AppShell, type NavItem } from "@/components/app-shell";
import { requirePageRole } from "@/modules/auth/current-user";

// Check-in (scan / reference), parked cars and today's arrivals all live on the one gate screen.
const gate: NavItem = { label: "Gate", href: "/attendant", icon: "gate", ready: true };

export default async function AttendantLayout({ children }: { children: React.ReactNode }) {
  const user = await requirePageRole("ATTENDANT", "FACILITY_ADMIN", "SUPER_ADMIN");
  // admins reach the gate from their own area; give them the way back
  const nav: NavItem[] =
    user.role === "FACILITY_ADMIN" ? [gate, { label: "My facilities", href: "/facility", icon: "building", ready: true }]
    : user.role === "SUPER_ADMIN" ? [gate, { label: "Platform admin", href: "/admin", icon: "shield", ready: true, exact: true }]
    : [gate];
  return <AppShell area="Gate" user={user} nav={nav}>{children}</AppShell>;
}
