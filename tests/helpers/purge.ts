import { db } from "@/platform/db";

/**
 * Test cleanup only. The ledger is append-only (a trigger rejects UPDATE/DELETE), so removing test money data means
 * switching that trigger off for the duration of one transaction. Never used outside tests.
 */
export async function purgeMoney(facilityIds: string[]): Promise<void> {
  const payments = await db.payment.findMany({ where: { reservation: { facilityId: { in: facilityIds } } }, select: { id: true, reference: true } });
  const ids = payments.map((p) => p.id);
  await db.$transaction([
    db.$executeRawUnsafe('ALTER TABLE "FinancialTransaction" DISABLE TRIGGER financial_transaction_immutable'),
    db.financialTransaction.deleteMany({ where: { facilityId: { in: facilityIds } } }),
    db.$executeRawUnsafe('ALTER TABLE "FinancialTransaction" ENABLE TRIGGER financial_transaction_immutable'),
    db.refund.deleteMany({ where: { paymentId: { in: ids } } }),
    db.paymentWebhook.deleteMany({ where: { OR: [{ paymentId: { in: ids } }, { signatureValid: false, error: { startsWith: "invalid" } }] } }),
    db.payment.deleteMany({ where: { id: { in: ids } } }),
    db.platformSetting.deleteMany({ where: { key: { in: payments.map((p) => `mock.charge.${p.reference}`) } } }),
  ]);
}
