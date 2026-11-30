import type { UserRole } from "@prisma/client";
import type { NavItem } from "./sidebar-nav";

/** Sidebar menus, one place. Every role also gets Notifications and Account (shared pages). */
const shared: NavItem[] = [
  { label: "Notifications", href: "/notifications", icon: "bell", ready: true },
  { label: "Account", href: "/account", icon: "settings", ready: true },
];

export const DRIVER_NAV: NavItem[] = [
  { label: "Overview", href: "/dashboard", icon: "dashboard", ready: true },
  { label: "Find parking", href: "/search", icon: "search", ready: true },
  { label: "My bookings", href: "/bookings", icon: "bookings", ready: true },
  { label: "My vehicles", href: "/vehicles", icon: "vehicles", ready: true },
  ...shared,
];

export const FACILITY_NAV: NavItem[] = [
  { label: "My facilities", href: "/facility", icon: "building", ready: true },
  { label: "Add facility", href: "/facility/new", icon: "plus", ready: true },
  { label: "Gate", href: "/attendant", icon: "gate", ready: true },
  { label: "Reports", href: "#", icon: "reports", ready: false },
  ...shared,
  { label: "API docs", href: "/docs", icon: "docs", ready: true },
];

export const ADMIN_NAV: NavItem[] = [
  { label: "Overview", href: "/admin", icon: "dashboard", ready: true, exact: true },
  { label: "Facilities", href: "/admin/facilities", icon: "building", ready: true },
  { label: "Users", href: "#", icon: "users", ready: false },
  { label: "Transactions", href: "#", icon: "receipt", ready: false },
  ...shared,
  { label: "API docs", href: "/docs", icon: "docs", ready: true },
];

const gate: NavItem = { label: "Gate", href: "/attendant", icon: "gate", ready: true };

/** The gate is reached by attendants and, from their own areas, by admins (who need the way back). */
export function gateNav(role: UserRole): NavItem[] {
  if (role === "FACILITY_ADMIN") return [gate, { label: "My facilities", href: "/facility", icon: "building", ready: true }, ...shared];
  if (role === "SUPER_ADMIN") return [gate, { label: "Platform admin", href: "/admin", icon: "shield", ready: true, exact: true }, ...shared];
  return [gate, ...shared];
}

export const AREA_BY_ROLE: Record<UserRole, { area: string; nav: NavItem[] }> = {
  DRIVER: { area: "Driver", nav: DRIVER_NAV },
  ATTENDANT: { area: "Gate", nav: gateNav("ATTENDANT") },
  FACILITY_ADMIN: { area: "Facility management", nav: FACILITY_NAV },
  SUPER_ADMIN: { area: "Platform admin", nav: ADMIN_NAV },
};
