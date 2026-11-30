import { route, ok } from "@/platform/http";
import { issueEntryCode } from "@/modules/checkin/service";

// A fresh entry code (shown as a QR) for a confirmed booking. Any earlier code for the booking stops working.
export const POST = route({ roles: ["DRIVER"], rateLimit: { name: "entry-code", limit: 20, windowMs: 60_000 } }, async ({ user, params }) =>
  ok(await issueEntryCode(user, params.id!), { status: 201 }),
);
