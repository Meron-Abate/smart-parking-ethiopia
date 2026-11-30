import { route, ok } from "@/platform/http";
import { checkInSchema } from "@/modules/checkin/schemas";
import { checkIn } from "@/modules/checkin/service";
import { STAFF } from "../staff";

export const POST = route({ roles: STAFF, body: checkInSchema, rateLimit: { name: "gate-checkin", limit: 60, windowMs: 60_000 } }, async ({ user, body }) =>
  ok(await checkIn(user, body), { status: 201 }),
);
