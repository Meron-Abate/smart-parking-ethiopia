import { route, ok } from "@/platform/http";
import { staffFacilities } from "@/modules/checkin/service";
import { STAFF } from "../staff";

export const GET = route({ roles: STAFF }, async ({ user }) => ok(await staffFacilities(user)));
