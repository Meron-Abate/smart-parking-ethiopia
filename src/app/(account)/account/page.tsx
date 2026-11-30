import { KeyRound, Mail, Phone, ShieldAlert, UserRound } from "lucide-react";
import { requireSignedIn } from "@/modules/auth/current-user";
import { HOME_BY_ROLE } from "@/modules/rbac/policy";
import { ChangePasswordForm } from "@/components/account/change-password-form";
import { PageHeader, Section } from "@/components/ui/misc";

export const dynamic = "force-dynamic";

const ROLE: Record<string, string> = { DRIVER: "Driver", ATTENDANT: "Gate attendant", FACILITY_ADMIN: "Facility admin", SUPER_ADMIN: "Platform admin" };

export default async function AccountPage({ searchParams }: { searchParams: Promise<{ first?: string }> }) {
  const user = await requireSignedIn();
  const firstTime = user.mustChangePassword || (await searchParams).first === "1";
  return (
    <div className="max-w-3xl space-y-6">
      <PageHeader title="Account" description="Your details and your password." />

      {user.mustChangePassword && (
        <div role="alert" className="flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-amber-950">
          <ShieldAlert aria-hidden className="mt-0.5 size-5 shrink-0" />
          <div>
            <p className="font-semibold">Choose your own password to continue</p>
            <p className="text-sm">Your account was created with a temporary password that someone else has seen. Set a new one before using the app.</p>
          </div>
        </div>
      )}

      <Section title="Your details">
        <dl className="grid gap-4 sm:grid-cols-2">
          {[
            { icon: <UserRound />, label: "Name", value: user.fullName ?? "—" },
            { icon: <ShieldAlert />, label: "Account type", value: ROLE[user.role] ?? user.role },
            { icon: <Mail />, label: "Email", value: user.email ?? "—" },
            { icon: <Phone />, label: "Phone", value: user.phone ?? "—" },
          ].map((r) => (
            <div key={r.label} className="flex items-start gap-3">
              <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-muted text-muted-foreground [&_svg]:size-4">{r.icon}</span>
              <div><dt className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{r.label}</dt><dd className="font-semibold">{r.value}</dd></div>
            </div>
          ))}
        </dl>
      </Section>

      <Section title="Password" description="Changing it signs you out everywhere else.">
        <div className="flex items-start gap-3">
          <span className="hidden size-9 shrink-0 place-items-center rounded-xl bg-primary-soft text-primary sm:grid"><KeyRound aria-hidden className="size-4" /></span>
          <ChangePasswordForm firstTime={firstTime} homeHref={HOME_BY_ROLE[user.role]} />
        </div>
      </Section>
    </div>
  );
}
