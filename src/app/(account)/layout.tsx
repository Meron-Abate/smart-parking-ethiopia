import { AppShell } from "@/components/app-shell";
import { AREA_BY_ROLE } from "@/components/navs";
import { requireSignedIn } from "@/modules/auth/current-user";

/** Pages every role shares (notifications, account). The sidebar is the signed-in role's own. */
export default async function AccountLayout({ children }: { children: React.ReactNode }) {
  const user = await requireSignedIn();
  const { area, nav } = AREA_BY_ROLE[user.role];
  return <AppShell area={area} user={user} nav={nav}>{children}</AppShell>;
}
