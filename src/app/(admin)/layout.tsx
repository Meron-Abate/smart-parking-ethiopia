import { AppShell, type NavItem } from "@/components/app-shell";
import { requirePageRole } from "@/modules/auth/current-user";

const nav: NavItem[] = [
  { label: "Overview", href: "/admin", icon: "dashboard", ready: true, exact: true },
  { label: "Facilities", href: "/admin/facilities", icon: "building", ready: true },
  { label: "Users", href: "#", icon: "users", ready: false },
  { label: "Transactions", href: "#", icon: "receipt", ready: false },
  { label: "Settings", href: "#", icon: "settings", ready: false },
  { label: "API docs", href: "/docs", icon: "docs", ready: true },
];

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const user = await requirePageRole("SUPER_ADMIN");
  return <AppShell area="Platform admin" user={user} nav={nav}>{children}</AppShell>;
}
