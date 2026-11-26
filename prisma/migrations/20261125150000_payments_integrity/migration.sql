-- Phase 5 money-integrity guarantees that Prisma cannot express.

-- At most ONE live (not yet settled) payment per reservation + purpose + extension, so a double-click or a
-- retry storm can never create two checkouts for the same thing.
CREATE UNIQUE INDEX "Payment_one_live_per_target"
  ON "Payment" ("reservationId", "purpose", COALESCE("extensionId", ''))
  WHERE "status" IN ('INITIATED', 'PENDING');

-- A payment is credited to the ledger at most once per type, and a refund is debited at most once.
CREATE UNIQUE INDEX "FinancialTransaction_payment_type_once"
  ON "FinancialTransaction" ("paymentId", "type")
  WHERE "paymentId" IS NOT NULL AND "refundId" IS NULL;
CREATE UNIQUE INDEX "FinancialTransaction_refund_once"
  ON "FinancialTransaction" ("refundId")
  WHERE "refundId" IS NOT NULL;

-- Sign discipline: refunds are negative, money in is positive. FORFEITURE is a reclassification marker (positive).
ALTER TABLE "FinancialTransaction"
  ADD CONSTRAINT "FinancialTransaction_sign" CHECK (
    ("type" = 'REFUND' AND "amountCents" < 0) OR ("type" <> 'REFUND' AND "amountCents" > 0)
  );
