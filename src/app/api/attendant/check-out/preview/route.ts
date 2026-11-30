import { route, ok } from "@/platform/http";
import { checkOutPreviewSchema } from "@/modules/checkin/schemas";
import { checkOutPreview } from "@/modules/checkin/service";
import { STAFF } from "../../staff";

// The bill for a parked car, computed now. Changes nothing.
export const POST = route({ roles: STAFF, body: checkOutPreviewSchema }, async ({ user, body }) => ok(await checkOutPreview(user, body)));
