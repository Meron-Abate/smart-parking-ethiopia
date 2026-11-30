/**
 * Phase 8: notifications. Every event creates an IN_APP row (the bell + /notifications). When the user has an email
 * address and email is switched on, an EMAIL row is created too and handed to the provider straight away; failures
 * stay FAILED and are retried by the sweep job.
 *
 * Notifying is ALWAYS best-effort: it runs after the change it reports has been committed, and a failure here is
 * logged, never thrown, so a mail outage can't break a booking, a payment or a check-in.
 */
import type { Prisma } from "@prisma/client";
import { db } from "@/platform/db";
import { AppError } from "@/platform/errors";
import { env } from "@/platform/env";
import { emailProvider } from "./email";

export interface NotificationInput {
  /** machine name, e.g. "reservation.confirmed" */
  event: string;
  title: string;
  body: string;
  /** app path the notification opens, e.g. /bookings/abc */
  link?: string;
  /** false = in-app only (e.g. "you were added as staff" must not leak by email to an unverified address) */
  email?: boolean;
  /** false = email only (a password-reset link has no place in the in-app inbox) */
  inApp?: boolean;
  /** the email carries a secret (reset link): once a real provider has delivered it, the stored copy is blanked */
  secret?: boolean;
}

const absolute = (link: string) => new URL(link, env().APP_ORIGIN).toString();

function emailText(n: NotificationInput): string {
  return [n.body, n.link ? `\nOpen: ${absolute(n.link)}` : "", "\n— Smart Parking Ethiopia"].join("\n");
}

async function deliver(id: string): Promise<boolean> {
  const provider = emailProvider();
  const row = await db.notification.findUnique({ where: { id }, include: { user: { select: { email: true } } } });
  if (!provider || !row || row.channel !== "EMAIL" || row.status === "SENT" || !row.user.email) return false;
  const data = (row.data ?? {}) as { text?: string; link?: string; secret?: boolean };
  const res = await provider.send({ to: row.user.email, subject: row.title, text: data.text ?? row.body }).catch((e: Error) => ({ ok: false as const, error: e.message }));
  await db.notification.update({
    where: { id },
    data: res.ok
      ? { status: "SENT", sentAt: new Date(), data: data.secret && provider.delivers ? { provider: provider.id, secret: true, text: "[removed after sending]" } : { ...data, provider: provider.id } }
      : { status: "FAILED", data: { ...data, provider: provider.id, error: res.error.slice(0, 300) } },
  });
  return res.ok;
}

/** Notify one or more users. Never throws. */
export async function notify(userIds: string | string[], n: NotificationInput): Promise<void> {
  try {
    const ids = [...new Set(Array.isArray(userIds) ? userIds : [userIds])].filter(Boolean);
    if (ids.length === 0) return;
    const data: Prisma.InputJsonValue = n.link ? { link: n.link } : {};
    if (n.inApp !== false) await db.notification.createMany({ data: ids.map((userId) => ({ userId, channel: "IN_APP" as const, event: n.event, title: n.title, body: n.body, data, status: "SENT" as const, sentAt: new Date() })) });

    if (n.email === false || !emailProvider()) return;
    const withEmail = await db.user.findMany({ where: { id: { in: ids }, email: { not: null }, status: "ACTIVE" }, select: { id: true } });
    for (const u of withEmail) {
      const row = await db.notification.create({
        data: { userId: u.id, channel: "EMAIL", event: n.event, title: n.title, body: n.body, data: { ...(n.link && !n.secret ? { link: n.link } : {}), text: emailText(n), ...(n.secret ? { secret: true } : {}) }, status: "PENDING" },
      });
      await deliver(row.id);
    }
  } catch (e) {
    console.error("[notify] failed", n.event, e);
  }
}

/** Sweep job: retry emails that failed in the last 2 days (at most 5 tries each). */
export async function retryFailedEmails(now: Date = new Date()): Promise<number> {
  if (!emailProvider()) return 0;
  const rows = await db.notification.findMany({ where: { channel: "EMAIL", status: { in: ["FAILED", "PENDING"] }, createdAt: { gt: new Date(now.getTime() - 2 * 86_400_000), lt: new Date(now.getTime() - 60_000) } }, select: { id: true, data: true }, take: 100 });
  let sent = 0;
  for (const r of rows) {
    const tries = ((r.data ?? {}) as { tries?: number }).tries ?? 0;
    if (tries >= 5) continue;
    await db.notification.update({ where: { id: r.id }, data: { data: { ...((r.data ?? {}) as object), tries: tries + 1 } } });
    if (await deliver(r.id)) sent++;
  }
  return sent;
}

// ────────────────────────── inbox ──────────────────────────

export interface InboxItem { id: string; event: string; title: string; body: string; link: string | null; createdAt: string; read: boolean }

export async function inbox(userId: string, opts: { limit?: number; before?: string } = {}): Promise<{ items: InboxItem[]; unread: number; nextBefore: string | null }> {
  const limit = Math.min(opts.limit ?? 30, 100);
  const [rows, unread] = await Promise.all([
    db.notification.findMany({
      where: { userId, channel: "IN_APP", ...(opts.before ? { createdAt: { lt: new Date(opts.before) } } : {}) },
      orderBy: { createdAt: "desc" },
      take: limit + 1,
    }),
    unreadCount(userId),
  ]);
  const page = rows.slice(0, limit);
  return {
    items: page.map((r) => ({ id: r.id, event: r.event, title: r.title, body: r.body, link: ((r.data ?? {}) as { link?: string }).link ?? null, createdAt: r.createdAt.toISOString(), read: r.readAt !== null })),
    unread,
    nextBefore: rows.length > limit ? page[page.length - 1]!.createdAt.toISOString() : null,
  };
}

export const unreadCount = (userId: string) => db.notification.count({ where: { userId, channel: "IN_APP", readAt: null } });

/** Mark some (or, with ids omitted, all) of MY notifications read. Other people's ids are silently ignored. */
export async function markRead(userId: string, ids?: string[]): Promise<number> {
  if (ids && ids.length > 200) throw new AppError("VALIDATION_ERROR", "Too many ids.");
  const res = await db.notification.updateMany({ where: { userId, channel: "IN_APP", readAt: null, ...(ids ? { id: { in: ids } } : {}) }, data: { readAt: new Date(), status: "READ" } });
  return res.count;
}

/** Development outbox: the latest emails that were "sent" through the outbox provider. */
export function outboxMessages(limit = 50) {
  return db.notification.findMany({ where: { channel: "EMAIL" }, orderBy: { createdAt: "desc" }, take: limit, include: { user: { select: { email: true } } } });
}
