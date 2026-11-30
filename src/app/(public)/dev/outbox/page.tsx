import { notFound } from "next/navigation";
import { Mail } from "lucide-react";
import { outboxVisible } from "@/modules/notifications/email";
import { outboxMessages } from "@/modules/notifications/service";
import { PublicHeader } from "@/components/public-header";
import { EmptyState } from "@/components/ui/misc";

export const dynamic = "force-dynamic";
export const metadata = { title: "Test outbox · Smart Parking Ethiopia", robots: { index: false } };

/**
 * DEVELOPMENT ONLY: the emails the app would have sent, so password-reset links can be followed without a mail service.
 * 404 unless EMAIL_PROVIDER is the outbox (the default outside production; never set it on a real production site).
 */
export default async function OutboxPage() {
  if (!outboxVisible()) notFound();
  const rows = await outboxMessages(50);
  return (
    <div className="min-h-screen">
      <PublicHeader />
      <main className="mx-auto max-w-4xl space-y-4 px-4 pb-16 md:px-8">
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">
          <strong>Test outbox.</strong> No email is really sent; this page shows what would have been. It only exists while email is in test mode.
        </div>
        <h1 className="text-2xl font-bold tracking-tight">Emails</h1>
        {rows.length === 0 ? (
          <EmptyState icon={<Mail />} title="Nothing sent yet">Book something, or use &ldquo;Forgot your password?&rdquo; on the sign-in page.</EmptyState>
        ) : (
          <ul className="space-y-3">
            {rows.map((m) => {
              const text = ((m.data ?? {}) as { text?: string }).text ?? m.body;
              return (
                <li key={m.id} className="rounded-2xl border border-border/80 bg-card p-5 shadow-[var(--shadow-card)]">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
                    <span>To <strong className="text-foreground">{m.user.email}</strong></span>
                    <span>{m.createdAt.toISOString().replace("T", " ").slice(0, 16)} UTC · {m.status.toLowerCase()}</span>
                  </div>
                  <p className="mt-2 font-semibold">{m.title}</p>
                  <pre className="mt-2 whitespace-pre-wrap break-words font-sans text-sm text-muted-foreground">
                    {text.split(/(https?:\/\/\S+)/g).map((part, i) => (/^https?:\/\//.test(part) ? <a key={i} href={part} className="font-medium text-primary underline">{part}</a> : part))}
                  </pre>
                </li>
              );
            })}
          </ul>
        )}
      </main>
    </div>
  );
}
