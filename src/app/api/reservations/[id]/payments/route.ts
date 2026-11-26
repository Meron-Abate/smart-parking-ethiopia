import { route, ok } from "@/platform/http";
import { paymentsForReservation } from "@/modules/payments/service";

export const GET = route({ roles: ["DRIVER"] }, async ({ user, params }) => ok(await paymentsForReservation(user, params.id!)));
