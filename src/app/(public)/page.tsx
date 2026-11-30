import Link from "next/link";
import { ArrowRight, Building2, CalendarCheck, Clock, MapPinned, QrCode, ShieldCheck } from "lucide-react";
import { HomeSearch } from "@/components/discovery/home-search";
import { PublicFooter, PublicHeader } from "@/components/public-header";
import { buttonVariants } from "@/components/ui/button";
import { db } from "@/platform/db";
import { t } from "@/i18n";

const POPULAR = ["Meskel Square", "Bole International Airport", "Edna Mall", "Friendship City Center", "Piassa"];

const STEPS = [
  { icon: MapPinned, title: "Search where you're going", text: "Type the building, mall or landmark. We show parking around that place, not around you." },
  { icon: CalendarCheck, title: "Reserve with a small deposit", text: "See live availability and the price for your stay. Your space is held while you pay." },
  { icon: QrCode, title: "Show your code at the gate", text: "The attendant scans your QR, checks your plate, and you park. Pay the rest when you leave." },
];

export const dynamic = "force-dynamic";

export default async function HomePage() {
  // one-tap searches for well-known places (only the ones that exist in the landmark table)
  const popular = await db.landmark.findMany({ where: { name: { in: POPULAR } }, select: { name: true, latitude: true, longitude: true } });
  popular.sort((a, b) => POPULAR.indexOf(a.name) - POPULAR.indexOf(b.name));
  return (
    <div className="flex min-h-screen flex-col">
      <section className="bg-brand-pattern relative overflow-hidden pb-28 text-white">
        <PublicHeader tone="dark" />
        <div className="mx-auto max-w-6xl px-4 pt-10 md:px-8 md:pt-16">
          <p className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-xs font-semibold uppercase tracking-[0.14em] text-brand-200 ring-1 ring-white/15">
            <span className="size-1.5 rounded-full bg-emerald-400" /> Addis Ababa
          </p>
          <h1 className="mt-5 max-w-3xl text-4xl font-black leading-[1.05] tracking-tight md:text-6xl">
            {t("home.headline")} <span className="text-accent">Park there.</span>
          </h1>
          <p className="mt-4 max-w-xl text-lg text-brand-200">{t("home.sub")} No circling the block, no surprises at the gate.</p>
        </div>
      </section>

      <main className="flex-1">
        <div className="relative z-10 mx-auto -mt-20 max-w-6xl px-4 md:px-8">
          <div className="rounded-3xl border border-border/80 bg-card p-5 shadow-[var(--shadow-raised)] md:p-7">
            <label htmlFor="destination" className="text-sm font-semibold">{t("home.search.label")}</label>
            {/* Destination-first entry point: pick a place, then see parking around THAT place. */}
            <div className="mt-2"><HomeSearch /></div>
            <p className="mt-3 text-sm text-muted-foreground">{t("home.search.hint")}</p>
            <div className="mt-4 flex flex-wrap items-center gap-2 text-sm">
              <span className="text-muted-foreground">Popular:</span>
              {popular.map((p) => (
                <Link
                  key={p.name}
                  href={`/search?${new URLSearchParams({ lat: String(p.latitude), lng: String(p.longitude), name: p.name })}`}
                  className="rounded-full bg-muted px-3 py-1 font-medium text-foreground/80 transition-colors hover:bg-primary-soft hover:text-primary-hover"
                >
                  {p.name}
                </Link>
              ))}
            </div>
          </div>
        </div>

        <section aria-labelledby="how-h" className="mx-auto max-w-6xl px-4 py-16 md:px-8">
          <h2 id="how-h" className="text-sm font-bold uppercase tracking-[0.14em] text-primary">How it works</h2>
          <ol className="mt-6 grid gap-5 md:grid-cols-3">
            {STEPS.map((s, i) => (
              <li key={s.title} className="relative rounded-2xl border border-border/80 bg-card p-6 shadow-[var(--shadow-card)]">
                <span className="absolute right-5 top-5 text-5xl font-black text-muted" aria-hidden>{i + 1}</span>
                <span className="grid size-12 place-items-center rounded-2xl bg-primary-soft text-primary"><s.icon aria-hidden className="size-6" /></span>
                <h3 className="mt-4 text-lg font-bold">{s.title}</h3>
                <p className="mt-1.5 text-muted-foreground">{s.text}</p>
              </li>
            ))}
          </ol>
          <ul className="mt-8 flex flex-wrap gap-x-8 gap-y-3 text-sm font-medium text-muted-foreground">
            <li className="flex items-center gap-2"><ShieldCheck aria-hidden className="size-4 text-primary" /> Your space can't be double-booked</li>
            <li className="flex items-center gap-2"><Clock aria-hidden className="size-4 text-primary" /> Free cancellation windows set by each car park</li>
            <li className="flex items-center gap-2"><QrCode aria-hidden className="size-4 text-primary" /> One-time entry codes</li>
          </ul>
        </section>

        <section className="mx-auto max-w-6xl px-4 pb-16 md:px-8">
          <div className="bg-brand-pattern flex flex-col items-start justify-between gap-6 overflow-hidden rounded-3xl p-8 text-white md:flex-row md:items-center md:p-10">
            <div className="flex items-start gap-4">
              <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-accent text-accent-foreground"><Building2 aria-hidden className="size-6" /></span>
              <div>
                <h2 className="text-2xl font-bold tracking-tight">Run a car park?</h2>
                <p className="mt-1 max-w-lg text-brand-200">List your spaces, set your prices and hours, and let drivers book ahead. Your attendants check cars in with a phone.</p>
              </div>
            </div>
            <Link href="/register-facility" className={buttonVariants({ variant: "accent", size: "lg" })}>
              List your parking <ArrowRight aria-hidden />
            </Link>
          </div>
        </section>
      </main>
      <PublicFooter />
    </div>
  );
}
