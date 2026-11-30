import { AppShell, type NavItem } from "@/components/app-shell";
import { requirePageRole } from "@/modules/auth/current-user";

const nav: NavItem[] = [
  { label: "Overview", href: "/dashboard", icon: "dashboard", ready: true },
  { label: "Find parking", href: "/search", icon: "search", ready: true },
  { label: "My bookings", href: "/bookings", icon: "bookings", ready: true },
  { label: "My vehicles", href: "/vehicles", icon: "vehicles", ready: true },
  { label: "Payments", href: "/payments", icon: "payments", ready: false },
  { label: "Notifications", href: "/notifications", icon: "bell", ready: false },
];

export default async function DriverLayout({ children }: { children: React.ReactNode }) {
  const user = await requirePageRole("DRIVER");
  return <AppShell area="Driver" user={user} nav={nav}>{children}</AppShell>;
}
