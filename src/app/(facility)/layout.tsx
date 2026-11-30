import { AppShell, type NavItem } from "@/components/app-shell";
import { requirePageRole } from "@/modules/auth/current-user";

const nav: NavItem[] = [
  { label: "My facilities", href: "/facility", icon: "building", ready: true },
  { label: "Add facility", href: "/facility/new", icon: "plus", ready: true },
  { label: "Gate", href: "/attendant", icon: "gate", ready: true },
  { label: "Reports", href: "#", icon: "reports", ready: false },
  { label: "API docs", href: "/docs", icon: "docs", ready: true },
];

export default async function FacilityLayout({ children }: { children: React.ReactNode }) {
  const user = await requirePageRole("FACILITY_ADMIN", "SUPER_ADMIN");
  return <AppShell area="Facility management" user={user} nav={nav}>{children}</AppShell>;
}
