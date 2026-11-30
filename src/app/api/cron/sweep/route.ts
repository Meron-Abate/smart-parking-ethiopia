import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { sweep } from "@/modules/reservations/service";
import { reconcilePending, retryFailedRefunds } from "@/modules/payments/service";
import { retryFailedEmails } from "@/modules/notifications/service";
import { purgeAuthTokens } from "@/modules/auth/password-reset";

/**
 * Scheduled housekeeping for serverless hosting (Vercel Cron calls this with `Authorization: Bearer $CRON_SECRET`).
 * Same work as `npm run job:sweep`: expire unpaid holds, mark no-shows, settle payments whose webhook never arrived,
 * retry failed refunds. Expiry also happens lazily on every booking read/write, so a slow schedule is safe.
 */
export const dynamic = "force-dynamic";
export const maxDuration = 60;

function authorised(req: NextRequest): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret || secret.length < 16) return false; // not configured = closed
  const got = Buffer.from(req.headers.get("authorization") ?? "");
  const want = Buffer.from(`Bearer ${secret}`);
  return got.length === want.length && timingSafeEqual(got, want);
}

export async function GET(req: NextRequest) {
  if (!authorised(req)) return NextResponse.json({ error: { code: "UNAUTHENTICATED", message: "Not allowed." } }, { status: 401 });
  const reservations = await sweep();
  const reconciledPayments = await reconcilePending();
  const refundsCompleted = await retryFailedRefunds();
  const emailsResent = await retryFailedEmails();
  const tokensPurged = (await purgeAuthTokens()).count;
  return NextResponse.json({ data: { ...reservations, reconciledPayments, refundsCompleted, emailsResent, tokensPurged } });
}
