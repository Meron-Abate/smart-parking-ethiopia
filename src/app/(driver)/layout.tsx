import { AppShell } from "@/components/app-shell";
import { DRIVER_NAV } from "@/components/navs";
import { requirePageRole } from "@/modules/auth/current-user";

export default async function DriverLayout({ children }: { children: React.ReactNode }) {
  const user = await requirePageRole("DRIVER");
  return <AppShell area="Driver" user={user} nav={DRIVER_NAV}>{children}</AppShell>;
}
