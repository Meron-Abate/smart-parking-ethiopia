import { Suspense } from "react";
import { getCurrentUser } from "@/modules/auth/current-user";
import { SearchClient } from "@/components/discovery/search-client";
import { defaultArrival } from "@/modules/discovery/service";
import { PublicHeader } from "@/components/public-header";

export const metadata = { title: "Find parking · Smart Parking Ethiopia" };
export const dynamic = "force-dynamic"; // the default arrival time depends on "now"

export default async function SearchPage() {
  const user = await getCurrentUser();
  const defaultArrivalIso = defaultArrival(new Date()).toISOString();
  return (
    <div className="min-h-screen">
      <div className="border-b border-border/70 bg-card/80 backdrop-blur"><PublicHeader /></div>
      <main>
        <h1 className="sr-only">Find parking near your destination</h1>
        <Suspense fallback={<p className="p-4 text-sm text-muted-foreground">Loading…</p>}>
          <SearchClient defaultArrivalIso={defaultArrivalIso} role={user?.role ?? null} />
        </Suspense>
      </main>
    </div>
  );
}
