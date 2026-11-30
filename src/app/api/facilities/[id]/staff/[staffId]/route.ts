import { route, ok } from "@/platform/http";
import { setStaffActiveSchema } from "@/modules/staff/schemas";
import { setStaffActive } from "@/modules/staff/service";

export const PATCH = route({ roles: ["FACILITY_ADMIN", "SUPER_ADMIN"], body: setStaffActiveSchema }, async ({ user, params, body, ip }) =>
  ok(await setStaffActive(user, params.id!, params.staffId!, body.active, ip)),
);
