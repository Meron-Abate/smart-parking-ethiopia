/**
 * Housekeeping, safe to run every minute from the OS scheduler (or any worker):
 *  - release expired holds / unpaid extensions, mark no-shows        (reservations)
 *  - ask the provider about payments whose webhook never arrived      (payments)
 *  - retry refunds that failed at the provider                        (payments)
 */
import { config } from "dotenv";
config({ quiet: true });

async function main() {
  const { sweep } = await import("../src/modules/reservations/service");
  const { reconcilePending, retryFailedRefunds } = await import("../src/modules/payments/service");
  const { db } = await import("../src/platform/db");
  const reservations = await sweep();
  const reconciled = await reconcilePending();
  const refundsRetried = await retryFailedRefunds();
  console.log(JSON.stringify({ ...reservations, reconciledPayments: reconciled, refundsCompleted: refundsRetried }));
  await db.$disconnect();
}
main();
