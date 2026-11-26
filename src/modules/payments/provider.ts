/**
 * Provider seam. The rest of the system talks ONLY to this interface, so adding Chapa / Telebirr means
 * implementing it (after verifying the provider's current docs) and registering it in ./registry.ts.
 * Nothing outside a provider implementation may know a provider's field names.
 */
export interface CheckoutRequest {
  /** Our unique transaction reference (what the provider echoes back as tx_ref). */
  reference: string;
  amountCents: number;
  currency: string;
  /** Where the customer's browser returns after paying. Never trusted as proof of payment. */
  returnUrl: string;
  description: string;
}

export interface CheckoutResult {
  providerReference: string;
  checkoutUrl: string;
}

/** Normalised view of a payment according to the PROVIDER (server-to-server truth, not a webhook payload). */
export interface ProviderPayment {
  status: "succeeded" | "failed" | "pending" | "unknown";
  amountCents: number;
  currency: string;
  providerReference: string | null;
}

export interface ParsedWebhook {
  /** Unique per provider event; used to drop duplicate deliveries. */
  eventId: string;
  /** Our reference (tx_ref). */
  reference: string;
  /** What the webhook CLAIMS. Informational only: settlement always re-verifies with the provider. */
  claimedStatus: string;
  payload: unknown;
}

export interface RefundRequest {
  reference: string;
  paymentReference: string;
  providerPaymentReference: string | null;
  amountCents: number;
}

export interface RefundResult {
  status: "succeeded" | "pending" | "failed";
  providerReference: string | null;
  failureReason?: string;
}

export interface PaymentProvider {
  readonly id: string;
  /** false for the mock: it must never be presented to users as a real payment method. */
  readonly isLive: boolean;
  createCheckout(req: CheckoutRequest): Promise<CheckoutResult>;
  /** Returns null when the signature is missing/invalid or the body is malformed. */
  parseWebhook(rawBody: string, headers: Headers): ParsedWebhook | null;
  /** Server-to-server lookup of the real state of a payment. */
  verifyPayment(reference: string): Promise<ProviderPayment>;
  refund(req: RefundRequest): Promise<RefundResult>;
}
