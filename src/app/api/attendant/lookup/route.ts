import { route, ok } from "@/platform/http";
import { lookupQuery } from "@/modules/checkin/schemas";
import { lookup } from "@/modules/checkin/service";
import { STAFF } from "../staff";

export const GET = route({ roles: STAFF, query: lookupQuery, rateLimit: { name: "gate-lookup", limit: 120, windowMs: 60_000 } }, async ({ user, query }) =>
  ok(await lookup(user, query.facilityId, query.q)),
);
