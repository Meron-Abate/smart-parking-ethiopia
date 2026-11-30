import { z } from "zod";
import { route, ok } from "@/platform/http";
import { inbox } from "@/modules/notifications/service";

const query = z.object({ before: z.iso.datetime({ offset: true }).optional(), limit: z.coerce.number().int().min(1).max(100).optional() });

export const GET = route({ roles: [], query }, async ({ user, query }) => ok(await inbox(user.id, query)));
