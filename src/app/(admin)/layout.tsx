import { AppShell } from "@/components/app-shell";
import { ADMIN_NAV } from "@/components/navs";
import { requirePageRole } from "@/modules/auth/current-user";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const user = await requirePageRole("SUPER_ADMIN");
  return <AppShell area="Platform admin" user={user} nav={ADMIN_NAV}>{children}</AppShell>;
}
