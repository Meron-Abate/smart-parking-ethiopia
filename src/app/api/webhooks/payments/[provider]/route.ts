import { NextResponse } from "next/server";
import { route } from "@/platform/http";
import { handleWebhook } from "@/modules/payments/service";

/**
 * Provider callback. Public by necessity: authenticity comes from the provider's signature, checked inside the provider
 * implementation. Duplicate deliveries are acknowledged (200) without being re-applied; a bad signature gets 401.
 */
export const POST = route({ skipOriginCheck: true, rawBody: true, rateLimit: { name: "webhook", limit: 300, windowMs: 60_000 } }, async ({ params, req, rawText }) => {
  const outcome = await handleWebhook(params.provider!, rawText, req.headers);
  return NextResponse.json({ data: { outcome } }, { status: outcome === "rejected" ? 401 : 200 });
});
