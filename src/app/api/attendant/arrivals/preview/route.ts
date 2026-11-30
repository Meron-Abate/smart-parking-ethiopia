import { route, ok } from "@/platform/http";
import { arrivalKey } from "@/modules/checkin/schemas";
import { previewArrival } from "@/modules/checkin/service";
import { STAFF } from "../../staff";

// "Who is this?" for a scanned QR or typed booking reference. Changes nothing; every attempt is logged.
export const POST = route({ roles: STAFF, body: arrivalKey, rateLimit: { name: "gate-scan", limit: 120, windowMs: 60_000 } }, async ({ user, body }) =>
  ok(await previewArrival(user, body)),
);
