import Link from "next/link";
import { CheckCircle2 } from "lucide-react";
import { BrandMark } from "./brand";
import { t } from "@/i18n";

/** Sign-in / sign-up frame: brand panel on the left (hidden on phones), the form on the right. */
export function AuthSplit({ children, title, points }: { children: React.ReactNode; title: string; points: string[] }) {
  return (
    <div className="grid min-h-screen lg:grid-cols-[1.05fr_1fr]">
      <aside className="bg-brand-pattern relative hidden flex-col justify-between p-10 text-white lg:flex">
        <Link href="/" className="flex items-center gap-3">
          <BrandMark />
          <span className="text-[15px] font-bold tracking-tight">{t("brand")}</span>
        </Link>
        <div className="max-w-md">
          <h2 className="text-4xl font-black leading-tight tracking-tight">{title}</h2>
          <ul className="mt-8 space-y-4">
            {points.map((p) => (
              <li key={p} className="flex items-start gap-3 text-brand-200">
                <CheckCircle2 aria-hidden className="mt-0.5 size-5 shrink-0 text-accent" />
                {p}
              </li>
            ))}
          </ul>
        </div>
        <p className="text-sm text-brand-200/70">Addis Ababa · Find it, book it, park it.</p>
      </aside>
      <main className="flex flex-col">
        <div className="flex items-center justify-between p-5 lg:hidden">
          <Link href="/" className="flex items-center gap-3">
            <BrandMark />
            <span className="text-[15px] font-bold tracking-tight">{t("brand")}</span>
          </Link>
        </div>
        <div className="flex flex-1 items-center justify-center px-5 pb-12 pt-4 lg:p-12">
          <div className="w-full max-w-md rounded-3xl border border-border/80 bg-card p-6 shadow-[var(--shadow-raised)] sm:p-8">{children}</div>
        </div>
      </main>
    </div>
  );
}
