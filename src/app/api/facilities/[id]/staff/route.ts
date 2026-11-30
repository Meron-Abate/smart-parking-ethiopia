import { route, ok } from "@/platform/http";
import { addStaffSchema } from "@/modules/staff/schemas";
import { addStaff, listStaff } from "@/modules/staff/service";

const roles = ["FACILITY_ADMIN", "SUPER_ADMIN"] as const;

export const GET = route({ roles: [...roles] }, async ({ user, params }) => ok(await listStaff(user, params.id!)));
// The response carries a temporary password when a new account was created: shown once, never stored in clear.
export const POST = route({ roles: [...roles], body: addStaffSchema, rateLimit: { name: "staff-add", limit: 30, windowMs: 60_000 } }, async ({ user, params, body, ip }) =>
  ok(await addStaff(user, params.id!, body, ip), { status: 201 }),
);
