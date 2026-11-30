import Link from "next/link";
import { BrandMark } from "./brand";
import { buttonVariants } from "./ui/button";
import { getCurrentUser } from "@/modules/auth/current-user";
import { HOME_BY_ROLE } from "@/modules/rbac/policy";
import { cn } from "@/lib/utils";
import { t } from "@/i18n";

/** Header for public pages. `tone="dark"` sits on the brand hero; "light" on plain pages. */
export async function PublicHeader({ tone = "light" }: { tone?: "dark" | "light" }) {
  const user = await getCurrentUser();
  const dark = tone === "dark";
  const link = cn("rounded-lg px-3 py-2 text-sm font-medium transition-colors", dark ? "text-brand-200 hover:bg-white/10 hover:text-white" : "text-muted-foreground hover:bg-muted hover:text-foreground");
  return (
    <header className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-5 md:px-8">
      <Link href="/" className="flex items-center gap-3">
        <BrandMark />
        <span className={cn("text-[15px] font-bold tracking-tight", dark ? "text-white" : "text-foreground")}>{t("brand")}</span>
      </Link>
      <nav aria-label="Main" className="flex items-center gap-1">
        {user ? (
          <Link className={buttonVariants({ variant: dark ? "accent" : "primary", size: "sm" })} href={HOME_BY_ROLE[user.role]}>Open dashboard</Link>
        ) : (
          <>
            <Link className={cn(link, "hidden sm:inline-flex")} href="/register-facility">List your parking</Link>
            <Link className={link} href="/login">{t("nav.login")}</Link>
            <Link className={buttonVariants({ variant: dark ? "accent" : "primary", size: "sm" })} href="/register">{t("nav.register")}</Link>
          </>
        )}
      </nav>
    </header>
  );
}

export function PublicFooter() {
  return (
    <footer className="border-t border-border/70 bg-card">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-6 text-sm text-muted-foreground md:px-8">
        <span>© {new Date().getFullYear()} {t("brand")} · Addis Ababa</span>
        <span className="flex gap-4">
          <Link className="hover:text-foreground" href="/register-facility">For parking owners</Link>
          <Link className="hover:text-foreground" href="/docs">API</Link>
        </span>
      </div>
    </footer>
  );
}
