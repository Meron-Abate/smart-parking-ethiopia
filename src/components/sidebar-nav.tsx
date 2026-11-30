"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BookOpen, Building2, CalendarCheck, Car, CircleDollarSign, LayoutDashboard, PlusCircle, ScanLine, Search, Bell, ShieldCheck, Users, BarChart3, Settings, ReceiptText,
} from "lucide-react";
import { cn } from "@/lib/utils";

/** Icon names are strings so server layouts can pass them to this client component. */
export const NAV_ICONS = {
  dashboard: LayoutDashboard, search: Search, bookings: CalendarCheck, vehicles: Car, payments: CircleDollarSign, bell: Bell,
  building: Building2, plus: PlusCircle, gate: ScanLine, users: Users, reports: BarChart3, shield: ShieldCheck, settings: Settings,
  docs: BookOpen, receipt: ReceiptText,
} as const;
export type NavIcon = keyof typeof NAV_ICONS;

export interface NavItem {
  label: string;
  href: string;
  icon: NavIcon;
  /** false = planned section; rendered as inert text, never a dead link. */
  ready: boolean;
  /** Match the current URL exactly (for overview pages that are a prefix of everything else). */
  exact?: boolean;
}

export function SidebarNav({ nav, label }: { nav: NavItem[]; label: string }) {
  const path = usePathname();
  const active = (n: NavItem) => (n.exact ? path === n.href : path === n.href || path.startsWith(n.href + "/"));
  // the most specific matching item wins (e.g. /facility/new over /facility)
  const current = nav.filter((n) => n.ready && active(n)).sort((a, b) => b.href.length - a.href.length)[0];
  return (
    <nav aria-label={label}>
      <ul className="flex gap-1 overflow-x-auto pb-1 md:flex-col md:overflow-visible md:pb-0">
        {nav.map((n) => {
          const Icon = NAV_ICONS[n.icon];
          const on = current === n;
          return (
            <li key={n.label} className="shrink-0">
              {n.ready ? (
                <Link
                  href={n.href}
                  aria-current={on ? "page" : undefined}
                  className={cn(
                    "group relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors",
                    on ? "bg-white/12 text-white shadow-inner shadow-black/10" : "text-brand-200/90 hover:bg-white/6 hover:text-white",
                  )}
                >
                  {on && <span aria-hidden className="absolute left-0 top-1/2 hidden h-5 w-1 -translate-y-1/2 rounded-r-full bg-accent md:block" />}
                  <Icon aria-hidden className={cn("size-[18px] shrink-0", on ? "text-accent" : "text-brand-200/70 group-hover:text-white")} />
                  {n.label}
                </Link>
              ) : (
                <span className="flex items-center gap-3 px-3 py-2.5 text-sm text-brand-200/45" aria-disabled="true">
                  <Icon aria-hidden className="size-[18px] shrink-0" />
                  {n.label}
                  <span className="ml-auto rounded-full bg-white/8 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide">Soon</span>
                </span>
              )}
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
