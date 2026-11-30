"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, Bell, CalendarCheck, CheckCheck, KeyRound, LogIn, LogOut, ReceiptText, ShieldCheck, Timer, UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState, FormMessage } from "@/components/ui/misc";
import { api, ApiError } from "@/lib/api-client";
import { cn } from "@/lib/utils";
import type { InboxItem } from "@/modules/notifications/service";

const ICON: Record<string, React.ComponentType<{ className?: string; "aria-hidden"?: boolean }>> = {
  "reservation.confirmed": CalendarCheck,
  "extension.confirmed": Timer,
  "reservation.cancelled": ReceiptText,
  "reservation.expired": Timer,
  "reservation.no_show": AlertTriangle,
  "payment.declined": AlertTriangle,
  "payment.late_refunded": ReceiptText,
  "session.checked_in": LogIn,
  "session.checked_out": LogOut,
  "staff.added": UserPlus,
  "auth.password_changed": KeyRound,
};
const icon = (event: string) => ICON[event] ?? (event.startsWith("facility.") ? ShieldCheck : Bell);
const warn = (event: string) => /declined|no_show|expired|suspend|reject/.test(event);

function ago(iso: string): string {
  const s = Math.round((Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86_400) return `${Math.floor(s / 3600)} h ago`;
  return new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Addis_Ababa", day: "numeric", month: "short" }).format(new Date(iso));
}

export function InboxList({ initial, unread: initialUnread, nextBefore: initialNext }: { initial: InboxItem[]; unread: number; nextBefore: string | null }) {
  const router = useRouter();
  const [items, setItems] = useState(initial);
  const [unread, setUnread] = useState(initialUnread);
  const [next, setNext] = useState(initialNext);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function markAll() {
    setBusy(true);
    setErr(null);
    try {
      await api("/api/notifications/read", "POST", {});
      setItems((xs) => xs.map((x) => ({ ...x, read: true })));
      setUnread(0);
      router.refresh(); // the bell's count
    } catch (x) {
      setErr((x as ApiError).message);
    } finally {
      setBusy(false);
    }
  }

  async function open(n: InboxItem) {
    if (!n.read) {
      setItems((xs) => xs.map((x) => (x.id === n.id ? { ...x, read: true } : x)));
      setUnread((u) => Math.max(0, u - 1));
      await api("/api/notifications/read", "POST", { ids: [n.id] }).catch(() => undefined);
    }
    if (n.link) router.push(n.link);
    else router.refresh();
  }

  async function more() {
    if (!next) return;
    setBusy(true);
    try {
      const page = await api<{ items: InboxItem[]; nextBefore: string | null }>(`/api/notifications?before=${encodeURIComponent(next)}`, "GET");
      setItems((xs) => [...xs, ...page.items]);
      setNext(page.nextBefore);
    } catch (x) {
      setErr((x as ApiError).message);
    } finally {
      setBusy(false);
    }
  }

  if (items.length === 0) return <EmptyState icon={<Bell />} title="No notifications yet">Booking confirmations, gate check-ins, receipts and account alerts will appear here.</EmptyState>;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">{unread > 0 ? `${unread} unread` : "All caught up"}</p>
        {unread > 0 && <Button type="button" variant="outline" size="sm" disabled={busy} onClick={markAll}><CheckCheck aria-hidden /> Mark all read</Button>}
      </div>
      <FormMessage error={err} />
      <ul className="divide-y divide-border/70 overflow-hidden rounded-2xl border border-border/80 bg-card shadow-[var(--shadow-card)]">
        {items.map((n) => {
          const Icon = icon(n.event);
          return (
            <li key={n.id}>
              <button type="button" onClick={() => open(n)} className={cn("flex w-full items-start gap-4 p-4 text-left transition-colors hover:bg-muted/60", !n.read && "bg-primary-soft/40")}>
                <span className={cn("grid size-10 shrink-0 place-items-center rounded-xl", warn(n.event) ? "bg-amber-50 text-amber-700" : "bg-primary-soft text-primary")}>
                  <Icon aria-hidden className="size-5" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-start justify-between gap-3">
                    <span className={cn("font-semibold", n.read && "font-medium text-foreground/80")}>{n.title}</span>
                    <span className="shrink-0 text-xs text-muted-foreground">{ago(n.createdAt)}</span>
                  </span>
                  <span className="mt-0.5 block text-sm text-muted-foreground">{n.body}</span>
                </span>
                {!n.read && <span aria-label="Unread" className="mt-2 size-2.5 shrink-0 rounded-full bg-primary" />}
              </button>
            </li>
          );
        })}
      </ul>
      {next && <div className="text-center"><Button type="button" variant="ghost" disabled={busy} onClick={more}>Show older</Button></div>}
    </div>
  );
}
