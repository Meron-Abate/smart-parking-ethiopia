import * as React from "react";
import Link from "next/link";
import { AlertCircle, ArrowLeft, CheckCircle2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { inputClass } from "./field";

const STATUS_STYLE: Record<string, string> = {
  PENDING_APPROVAL: "bg-amber-50 text-amber-800 ring-amber-600/20",
  APPROVED: "bg-emerald-50 text-emerald-800 ring-emerald-600/20",
  REJECTED: "bg-red-50 text-red-800 ring-red-600/20",
  SUSPENDED: "bg-stone-100 text-stone-700 ring-stone-500/20",
};
const STATUS_LABEL: Record<string, string> = {
  PENDING_APPROVAL: "Pending approval", APPROVED: "Approved", REJECTED: "Rejected", SUSPENDED: "Suspended",
};

/** A rounded label with a coloured dot. Status is always conveyed by text, not colour alone. */
export function Pill({ className, children }: { className?: string; children: React.ReactNode }) {
  return (
    <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset", className)}>
      <span aria-hidden className="size-1.5 rounded-full bg-current opacity-70" />
      {children}
    </span>
  );
}

export const StatusBadge = ({ status }: { status: string }) => <Pill className={STATUS_STYLE[status]}>{STATUS_LABEL[status] ?? status}</Pill>;

export const Select = React.forwardRef<HTMLSelectElement, React.SelectHTMLAttributes<HTMLSelectElement>>(({ className, ...p }, ref) => (
  <select ref={ref} className={cn(inputClass, "cursor-pointer pr-8", className)} {...p} />
));
Select.displayName = "Select";

export function Section({ title, description, actions, children, className }: { title: string; description?: string; actions?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section className={cn("rounded-2xl border border-border/80 bg-card shadow-[var(--shadow-card)]", className)}>
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border/70 px-5 py-4">
        <div>
          <h2 className="text-base font-semibold">{title}</h2>
          {description && <p className="mt-0.5 text-sm text-muted-foreground">{description}</p>}
        </div>
        {actions}
      </div>
      <div className="p-5">{children}</div>
    </section>
  );
}

export function Checkbox({ label, ...p }: React.InputHTMLAttributes<HTMLInputElement> & { label: string }) {
  return (
    <label className="flex min-h-11 cursor-pointer items-center gap-2.5 text-sm">
      <input type="checkbox" className="size-4 accent-[var(--color-primary)]" {...p} />
      {label}
    </label>
  );
}

export const FormMessage = ({ error, ok }: { error?: string | null; ok?: string | null }) =>
  error ? (
    <p role="alert" className="flex items-start gap-2 rounded-lg bg-danger-soft px-3 py-2.5 text-sm font-medium text-danger">
      <AlertCircle aria-hidden className="mt-0.5 size-4 shrink-0" />
      {error}
    </p>
  ) : ok ? (
    <p role="status" className="flex items-start gap-2 rounded-lg bg-primary-soft px-3 py-2.5 text-sm font-medium text-primary-hover">
      <CheckCircle2 aria-hidden className="mt-0.5 size-4 shrink-0" />
      {ok}
    </p>
  ) : null;

/** Page title row: optional back link, title + badge, description and actions. */
export function PageHeader({ title, description, back, badge, actions }: { title: React.ReactNode; description?: React.ReactNode; back?: { href: string; label: string }; badge?: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <header className="space-y-2">
      {back && (
        <Link href={back.href} className="inline-flex items-center gap-1 text-sm font-medium text-muted-foreground hover:text-primary">
          <ArrowLeft aria-hidden className="size-4" /> {back.label}
        </Link>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-bold tracking-tight md:text-3xl">{title}</h1>
            {badge}
          </div>
          {description && <p className="mt-1 text-muted-foreground">{description}</p>}
        </div>
        {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
      </div>
    </header>
  );
}

export function StatCard({ label, value, icon, tone = "default", hint }: { label: string; value: React.ReactNode; icon?: React.ReactNode; tone?: "default" | "primary" | "accent" | "danger"; hint?: string }) {
  const toneCls = {
    default: "bg-muted text-muted-foreground",
    primary: "bg-primary-soft text-primary",
    accent: "bg-amber-50 text-amber-700",
    danger: "bg-danger-soft text-danger",
  }[tone];
  return (
    <div className="flex items-center gap-4 rounded-2xl border border-border/80 bg-card p-4 shadow-[var(--shadow-card)]">
      {icon && <span className={cn("grid size-11 shrink-0 place-items-center rounded-xl [&_svg]:size-5", toneCls)}>{icon}</span>}
      <div className="min-w-0">
        <p className="text-sm text-muted-foreground">{label}</p>
        <p className="text-2xl font-bold tabular-nums tracking-tight">{value}</p>
        {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
      </div>
    </div>
  );
}

export function EmptyState({ icon, title, children, action }: { icon?: React.ReactNode; title: string; children?: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center rounded-2xl border border-dashed border-border bg-card/60 px-6 py-10 text-center">
      {icon && <span className="mb-3 grid size-12 place-items-center rounded-2xl bg-primary-soft text-primary [&_svg]:size-6">{icon}</span>}
      <p className="font-semibold">{title}</p>
      {children && <div className="mt-1 max-w-md text-sm text-muted-foreground">{children}</div>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
