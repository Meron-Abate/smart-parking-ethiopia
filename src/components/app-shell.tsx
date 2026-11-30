import Link from "next/link";
import { Bell, Sparkles } from "lucide-react";
import { unreadCount } from "@/modules/notifications/service";
import type { PublicUser } from "@/modules/auth/service";
import { LogoutButton } from "./logout-button";
import { SidebarNav, type NavItem } from "./sidebar-nav";
import { BrandMark } from "./brand";
import { EmptyState } from "./ui/misc";
import { t } from "@/i18n";

export type { NavItem } from "./sidebar-nav";

const ROLE_LABEL: Record<string, string> = { DRIVER: "Driver", ATTENDANT: "Attendant", FACILITY_ADMIN: "Facility admin", SUPER_ADMIN: "Platform admin" };

const initials = (s: string) =>
  s.split(/[\s@.]+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("") || "?";

export async function AppShell({ area, user, nav, children }: { area: string; user: PublicUser; nav: NavItem[]; children: React.ReactNode }) {
  const name = user.fullName ?? user.email ?? user.phone ?? "";
  const unread = await unreadCount(user.id).catch(() => 0);
  return (
    <div className="min-h-screen md:grid md:grid-cols-[16.5rem_1fr]">
      <aside className="bg-brand-pattern text-white md:sticky md:top-0 md:flex md:h-screen md:flex-col">
        <div className="flex items-center justify-between gap-3 px-4 pb-3 pt-4 md:block md:px-5 md:pt-6">
          <Link href="/" className="flex items-center gap-3">
            <BrandMark />
            <span className="leading-tight">
              <span className="block text-[15px] font-bold tracking-tight">{t("brand")}</span>
              <span className="block text-xs font-medium uppercase tracking-[0.14em] text-brand-200/80">{area}</span>
            </span>
          </Link>
        </div>
        <div className="px-3 pb-3 md:mt-4 md:flex-1 md:px-3">
          <SidebarNav nav={nav} label={`${area} navigation`} />
        </div>
        <div className="hidden border-t border-white/10 p-4 md:block">
          <div className="flex items-center gap-3">
            <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-full bg-accent text-sm font-bold text-accent-foreground">{initials(name)}</span>
            <span className="min-w-0 leading-tight">
              <span className="block truncate text-sm font-semibold">{name}</span>
              <span className="block text-xs text-brand-200/80">{ROLE_LABEL[user.role] ?? user.role}</span>
            </span>
          </div>
        </div>
      </aside>
      <div className="min-w-0">
        <header className="sticky top-0 z-20 flex items-center justify-between gap-3 border-b border-border/70 bg-background/80 px-4 py-3 backdrop-blur md:px-8">
          <span className="text-sm text-muted-foreground md:hidden">{name}</span>
          <span className="hidden text-sm text-muted-foreground md:block">
            Signed in as <span className="font-medium text-foreground">{name}</span>
          </span>
          <div className="flex items-center gap-1">
            <Link
              href="/notifications"
              aria-label={unread > 0 ? `Notifications, ${unread} unread` : "Notifications"}
              className="relative grid size-10 place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              <Bell aria-hidden className="size-5" />
              {unread > 0 && (
                <span aria-hidden className="absolute right-1 top-1 grid min-w-5 place-items-center rounded-full bg-danger px-1 text-[11px] font-bold leading-5 text-white ring-2 ring-background">
                  {unread > 99 ? "99+" : unread}
                </span>
              )}
            </Link>
            <LogoutButton />
          </div>
        </header>
        <main className="mx-auto max-w-6xl px-4 py-6 md:px-8 md:py-10">{children}</main>
      </div>
    </div>
  );
}

export function PhasePlaceholder({ title, phase }: { title: string; phase: string }) {
  return (
    <section className="space-y-4">
      <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
      <EmptyState icon={<Sparkles />} title="Coming soon">{t("phase.placeholder", { phase })}</EmptyState>
    </section>
  );
}
