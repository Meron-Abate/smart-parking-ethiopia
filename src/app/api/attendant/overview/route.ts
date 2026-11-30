import { route, ok } from "@/platform/http";
import { facilityQuery } from "@/modules/checkin/schemas";
import { gateOverview } from "@/modules/checkin/service";
import { STAFF } from "../staff";

// Today's expected arrivals and the cars currently parked.
export const GET = route({ roles: STAFF, query: facilityQuery }, async ({ user, query }) => ok(await gateOverview(user, query.facilityId)));
