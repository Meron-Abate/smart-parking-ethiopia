import type { Metadata } from "next";
import { Download, Globe, Lock, Webhook } from "lucide-react";
import { ENDPOINTS } from "@/platform/openapi";
import { PublicFooter, PublicHeader } from "@/components/public-header";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "API · Smart Parking Ethiopia" };

const METHOD: Record<string, string> = {
  get: "bg-sky-50 text-sky-800 ring-sky-600/20",
  post: "bg-emerald-50 text-emerald-800 ring-emerald-600/20",
  put: "bg-amber-50 text-amber-800 ring-amber-600/20",
  patch: "bg-violet-50 text-violet-800 ring-violet-600/20",
  delete: "bg-red-50 text-red-800 ring-red-600/20",
};
const WHO: Record<string, string> = {
  public: "Public", "signed-in": "Signed in", DRIVER: "Driver", STAFF: "Gate staff", FACILITY_ADMIN: "Facility admin", SUPER_ADMIN: "Super admin", provider: "Provider signature", cron: "Scheduler secret",
};
const anchor = (t: string) => t.toLowerCase().replace(/\s+/g, "-");

export default function DocsPage() {
  const tags = [...new Set(ENDPOINTS.map((e) => e.tag))];
  return (
    <div className="flex min-h-screen flex-col">
      <PublicHeader />
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 pb-16 md:px-8">
        <section className="bg-brand-pattern rounded-3xl p-8 text-white shadow-[var(--shadow-raised)] md:p-10">
          <p className="text-sm font-semibold uppercase tracking-[0.14em] text-accent">Developers</p>
          <h1 className="mt-2 text-3xl font-black tracking-tight md:text-4xl">Smart Parking API</h1>
          <p className="mt-2 max-w-2xl text-brand-200">
            {ENDPOINTS.length} endpoints, generated from the same validation schemas the server uses, so this page can&apos;t drift from the code.
            Money is in santim (integer cents of ETB), times are UTC ISO-8601, and every response is <code className="rounded bg-white/10 px-1">{"{ data }"}</code> or{" "}
            <code className="rounded bg-white/10 px-1">{"{ error }"}</code>.
          </p>
          <a href="/api/openapi.json" className={cn(buttonVariants({ variant: "accent" }), "mt-6")}><Download aria-hidden /> OpenAPI 3.1 (JSON)</a>
          <ul className="mt-6 flex flex-wrap gap-x-6 gap-y-2 text-sm text-brand-200">
            <li className="flex items-center gap-2"><Lock aria-hidden className="size-4 text-accent" /> Session cookie from <code>POST /api/auth/login</code></li>
            <li className="flex items-center gap-2"><Globe aria-hidden className="size-4 text-accent" /> State changes must come from the app&apos;s own origin</li>
            <li className="flex items-center gap-2"><Webhook aria-hidden className="size-4 text-accent" /> Webhooks authenticate by signature</li>
          </ul>
        </section>

        <nav aria-label="API sections" className="sticky top-0 z-10 -mx-4 mt-6 flex gap-2 overflow-x-auto bg-background/90 px-4 py-3 backdrop-blur md:mx-0 md:px-0">
          {tags.map((t) => (
            <a key={t} href={`#${anchor(t)}`} className="shrink-0 rounded-full bg-card px-3 py-1.5 text-sm font-semibold shadow-[var(--shadow-card)] ring-1 ring-border hover:ring-primary/40">{t}</a>
          ))}
        </nav>

        <div className="mt-4 space-y-8">
          {tags.map((t) => (
            <section key={t} id={anchor(t)} className="scroll-mt-20">
              <h2 className="text-xl font-bold tracking-tight">{t}</h2>
              <ul className="mt-3 divide-y divide-border/70 overflow-hidden rounded-2xl border border-border/80 bg-card shadow-[var(--shadow-card)]">
                {ENDPOINTS.filter((e) => e.tag === t).map((e) => (
                  <li key={e.method + e.path} className="flex flex-col gap-2 p-4 md:flex-row md:items-center md:gap-4">
                    <span className={cn("w-16 shrink-0 rounded-md py-1 text-center font-mono text-xs font-bold uppercase ring-1 ring-inset", METHOD[e.method])}>{e.method}</span>
                    <code className="shrink-0 font-mono text-sm font-semibold md:w-[22rem] md:truncate">{e.path.replace(/\[([^\]]+)\]/g, "{$1}")}</code>
                    <span className="flex-1 text-sm text-muted-foreground">{e.summary}</span>
                    <span className="shrink-0 rounded-full bg-muted px-2.5 py-0.5 text-xs font-semibold">{WHO[e.who]}</span>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </main>
      <PublicFooter />
    </div>
  );
}
