/**
 * Email delivery seam. The rest of the app calls `emailProvider()` and never knows which service sends the mail.
 *
 *  EMAIL_PROVIDER=outbox  (default outside production) nothing leaves the server: the message is only kept in the
 *                         Notification table and shown on /dev/outbox, so reset links can be tried locally.
 *  EMAIL_PROVIDER=none    (default in production)     email is switched off; only in-app notifications are made.
 *
 * A real provider (Resend, SES, SMTP…) implements EmailProvider after checking its current documentation, and is
 * selected here. Nothing else changes.
 */
export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
}

export interface EmailProvider {
  readonly id: string;
  /** false = messages are kept for inspection, not delivered to a real inbox. */
  readonly delivers: boolean;
  send(msg: EmailMessage): Promise<{ ok: true } | { ok: false; error: string }>;
}

const outbox: EmailProvider = {
  id: "outbox",
  delivers: false,
  async send() {
    return { ok: true };
  },
};

/** The configured provider, or null when email is off. */
export function emailProvider(): EmailProvider | null {
  const id = process.env.EMAIL_PROVIDER ?? (process.env.NODE_ENV === "production" ? "none" : "outbox");
  if (id === "outbox") return outbox;
  return null;
}

/** /dev/outbox is a development tool: never available in a production build unless the outbox is explicitly chosen. */
export const outboxVisible = (): boolean => emailProvider()?.id === "outbox";
