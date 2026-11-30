import { route, ok } from "@/platform/http";
import { checkOutSchema } from "@/modules/checkin/schemas";
import { checkOut } from "@/modules/checkin/service";
import { STAFF } from "../staff";

export const POST = route({ roles: STAFF, body: checkOutSchema, rateLimit: { name: "gate-checkout", limit: 60, windowMs: 60_000 } }, async ({ user, body }) =>
  ok(await checkOut(user, body)),
);
