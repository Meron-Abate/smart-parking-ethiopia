import Link from "next/link";
import { notFound } from "next/navigation";
import { requirePageRole } from "@/modules/auth/current-user";
import { db } from "@/platform/db";
import { formatETB } from "@/platform/money";
import { mockPaymentsAllowed } from "@/modules/payments/mock-provider";
import { MockCheckout } from "@/components/booking/mock-checkout";

export const dynamic = "force-dynamic";

export default async function MockCheckoutPage({ params }: { params: Promise<{ reference: string }> }) {
  const { reference } = await params;
  const user = await requirePageRole("DRIVER");
  if (!mockPaymentsAllowed()) notFound();
  const p = await db.payment.findFirst({ where: { reference, providerId: "mock", reservation: { userId: user.id } }, include: { reservation: { select: { id: true, reference: true, facility: { select: { name: true } } } } } });
  if (!p) notFound();
  const open = p.status === "INITIATED" || p.status === "PENDING";
  return (
    <div className="mx-auto max-w-md space-y-4">
      <div role="note" className="rounded-lg border-2 border-amber-500 bg-amber-50 p-4 text-sm text-amber-950">
        <p className="font-semibold">TEST PAYMENT PAGE: no real money is taken.</p>
        <p className="mt-1">This is a stand-in for a payment provider (Chapa, Telebirr). Nothing here charges a card or mobile wallet.</p>
      </div>
      <section className="rounded-lg border border-border bg-card p-5">
        <h1 className="text-xl font-semibold">Pay {formatETB(p.amountCents)}</h1>
        <p className="text-sm text-muted-foreground">{p.purpose === "EXTENSION" ? "Extension" : "Deposit"} for {p.reservation.facility.name} · booking {p.reservation.reference}</p>
        <div className="mt-4">
          {open ? (
            <MockCheckout reference={p.reference} reservationId={p.reservation.id} />
          ) : (
            <p className="text-sm">This payment is already <strong>{p.status.replace(/_/g, " ").toLowerCase()}</strong>.</p>
          )}
        </div>
        <Link href={`/bookings/${p.reservation.id}`} className="mt-4 inline-block text-sm underline">&larr; Back to my booking</Link>
      </section>
    </div>
  );
}
