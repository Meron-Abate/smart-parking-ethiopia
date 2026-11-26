"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { FormMessage } from "@/components/ui/misc";
import { api, ApiError } from "@/lib/api-client";

/** Stands in for a payment provider's hosted checkout page. It is deliberately loud about being fake. */
export function MockCheckout({ reference, reservationId }: { reference: string; reservationId: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function finish(outcome: "succeeded" | "failed") {
    setBusy(true);
    setError(null);
    try {
      await api(`/api/mock-provider/${encodeURIComponent(reference)}/complete`, "POST", { outcome });
      // The booking page reads the real status from our database; it does not trust this redirect.
      router.push(`/bookings/${reservationId}?paid=${encodeURIComponent(reference)}`);
      router.refresh();
    } catch (x) {
      setError((x as ApiError).message);
      setBusy(false);
    }
  }
  return (
    <div className="space-y-3">
      <Button type="button" className="w-full" disabled={busy} onClick={() => finish("succeeded")}>Simulate a successful payment</Button>
      <Button type="button" variant="outline" className="w-full" disabled={busy} onClick={() => finish("failed")}>Simulate a declined payment</Button>
      <FormMessage error={error} />
    </div>
  );
}
