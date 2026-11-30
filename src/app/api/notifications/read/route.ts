import { z } from "zod";
import { route, ok } from "@/platform/http";
import { markRead } from "@/modules/notifications/service";

// ids omitted = mark everything read
const body = z.object({ ids: z.array(z.string().min(1)).max(200).optional() });

export const POST = route({ roles: [], body }, async ({ user, body }) => ok({ marked: await markRead(user.id, body.ids) }));
