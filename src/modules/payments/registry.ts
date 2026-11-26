import { AppError } from "@/platform/errors";
import { db } from "@/platform/db";
import { mockPaymentsAllowed, mockProvider } from "./mock-provider";
import type { PaymentProvider } from "./provider";

/** Register real providers here once implemented. Only the mock exists today. */
const PROVIDERS: Record<string, PaymentProvider> = { mock: mockProvider };

export function getProvider(id: string): PaymentProvider {
  const p = PROVIDERS[id];
  if (!p) throw new AppError("CONFLICT", `Payment provider "${id}" is not available.`);
  if (id === "mock" && !mockPaymentsAllowed()) throw new AppError("CONFLICT", "The mock payment provider is disabled in production.");
  return p;
}

/** The provider used for new checkouts: PAYMENT_PROVIDER, which must also be enabled in the PaymentProvider table. */
export async function activeProvider(): Promise<PaymentProvider> {
  const id = process.env.PAYMENT_PROVIDER ?? "mock";
  const row = await db.paymentProvider.findUnique({ where: { id } });
  if (!row?.enabled) throw new AppError("CONFLICT", "Online payment is not available right now.");
  return getProvider(id);
}
