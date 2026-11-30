/**
 * OpenAPI 3.1 description of the HTTP API, generated from the SAME Zod schemas the route handlers validate with
 * (Zod 4's built-in JSON Schema export; no extra library). A test checks that every route file is listed here, so a new
 * endpoint can't ship undocumented.
 */
import { z } from "zod";
import { SESSION_COOKIE } from "@/modules/auth/session";
import { changePasswordSchema, forgotPasswordSchema, loginSchema, registerSchema, resetPasswordSchema } from "@/modules/auth/schemas";
import { arrivalKey, checkInSchema, checkOutPreviewSchema, checkOutSchema, facilityQuery, lookupQuery } from "@/modules/checkin/schemas";
import { destinationSearchQuery, discoverQuery } from "@/modules/discovery/schemas";
import {
  facilityCreateSchema, facilityListQuery, facilityUpdateSchema, floorSchema, hoursSchema, organizationRegisterSchema,
  policiesSchema, pricingRulesSchema, rejectSchema, spaceUpdateSchema, spacesCreateSchema, zoneSchema,
} from "@/modules/facilities/schemas";
import { createReservationSchema, extendSchema, myReservationsQuery, quoteQuery } from "@/modules/reservations/schemas";
import { addStaffSchema, setStaffActiveSchema } from "@/modules/staff/schemas";
import { vehicleSchema } from "@/modules/vehicles/schemas";

type Method = "get" | "post" | "put" | "patch" | "delete";
type Who = "public" | "signed-in" | "DRIVER" | "STAFF" | "FACILITY_ADMIN" | "SUPER_ADMIN" | "provider" | "cron";

export interface Endpoint {
  method: Method;
  /** Next.js style, e.g. /api/reservations/[id]/pay. Converted to {id} in the document. */
  path: string;
  tag: string;
  summary: string;
  who: Who;
  body?: z.ZodType;
  query?: z.ZodType;
  status?: number;
}

const payBody = z.object({ purpose: z.enum(["DEPOSIT", "EXTENSION"]).default("DEPOSIT") });
const mockComplete = z.object({ outcome: z.enum(["succeeded", "failed"]) });

export const ENDPOINTS: Endpoint[] = [
  // auth
  { method: "post", path: "/api/auth/register", tag: "Auth", summary: "Create a driver account", who: "public", body: registerSchema, status: 201 },
  { method: "post", path: "/api/auth/login", tag: "Auth", summary: "Sign in (email or Ethiopian mobile + password); sets the session cookie", who: "public", body: loginSchema },
  { method: "post", path: "/api/auth/logout", tag: "Auth", summary: "Sign out", who: "public" },
  { method: "get", path: "/api/auth/me", tag: "Auth", summary: "The signed-in user", who: "signed-in" },
  { method: "post", path: "/api/auth/password/forgot", tag: "Auth", summary: "Email a one-time reset link (same answer whether or not the account exists)", who: "public", body: forgotPasswordSchema },
  { method: "post", path: "/api/auth/password/reset", tag: "Auth", summary: "Set a new password with the link's token; signs out every device", who: "public", body: resetPasswordSchema },
  { method: "post", path: "/api/auth/password/change", tag: "Auth", summary: "Change my password (current one required); signs out my other devices", who: "signed-in", body: changePasswordSchema },
  { method: "get", path: "/api/notifications", tag: "Notifications", summary: "My notifications, newest first (before = cursor) with the unread count", who: "signed-in", query: z.object({ before: z.string().optional(), limit: z.coerce.number().int().min(1).max(100).optional() }) },
  { method: "post", path: "/api/notifications/read", tag: "Notifications", summary: "Mark some (ids) or all of my notifications read", who: "signed-in", body: z.object({ ids: z.array(z.string()).max(200).optional() }) },
  { method: "post", path: "/api/organizations", tag: "Auth", summary: "Sign up as a parking operator (creates a facility admin + organization)", who: "public", body: organizationRegisterSchema, status: 201 },

  // discovery
  { method: "get", path: "/api/destinations/search", tag: "Discovery", summary: "Destination autocomplete (landmarks and facilities)", who: "public", query: destinationSearchQuery },
  { method: "get", path: "/api/parking/discover", tag: "Discovery", summary: "Parking around a destination, with availability and price for the requested stay", who: "public", query: discoverQuery },

  // driver
  { method: "get", path: "/api/vehicles", tag: "Driver", summary: "My vehicles", who: "DRIVER" },
  { method: "post", path: "/api/vehicles", tag: "Driver", summary: "Add a vehicle", who: "DRIVER", body: vehicleSchema, status: 201 },
  { method: "delete", path: "/api/vehicles/[id]", tag: "Driver", summary: "Remove a vehicle", who: "DRIVER" },
  { method: "get", path: "/api/reservations", tag: "Driver", summary: "My reservations", who: "DRIVER", query: myReservationsQuery },
  { method: "post", path: "/api/reservations", tag: "Driver", summary: "Hold a space (PENDING_PAYMENT until the deposit is paid)", who: "DRIVER", body: createReservationSchema, status: 201 },
  { method: "get", path: "/api/reservations/quote", tag: "Driver", summary: "Price and deposit for a stay, before booking", who: "DRIVER", query: quoteQuery },
  { method: "get", path: "/api/reservations/[id]", tag: "Driver", summary: "One of my reservations", who: "DRIVER" },
  { method: "post", path: "/api/reservations/[id]/cancel", tag: "Driver", summary: "Cancel; refund follows the cancellation policy snapshot", who: "DRIVER" },
  { method: "post", path: "/api/reservations/[id]/extend", tag: "Driver", summary: "Request more time (held until paid)", who: "DRIVER", body: extendSchema, status: 201 },
  { method: "post", path: "/api/reservations/[id]/entry-code", tag: "Driver", summary: "New one-time entry code (QR) for a confirmed booking; revokes the previous one", who: "DRIVER", status: 201 },

  // payments
  { method: "post", path: "/api/reservations/[id]/pay", tag: "Payments", summary: "Start paying the deposit or a pending extension (optional Idempotency-Key header). Amount decided by the server.", who: "DRIVER", body: payBody, status: 201 },
  { method: "get", path: "/api/reservations/[id]/payments", tag: "Payments", summary: "Payments and refunds of one of my reservations", who: "DRIVER" },
  { method: "post", path: "/api/webhooks/payments/[provider]", tag: "Payments", summary: "Payment provider callback (signature-checked; settlement re-verifies with the provider)", who: "provider" },
  { method: "post", path: "/api/mock-provider/[reference]/complete", tag: "Payments", summary: "TEST ONLY: complete a mock payment (404 unless the mock provider is allowed)", who: "DRIVER", body: mockComplete },

  // gate
  { method: "get", path: "/api/attendant/facilities", tag: "Gate", summary: "Facilities I work at", who: "STAFF" },
  { method: "get", path: "/api/attendant/overview", tag: "Gate", summary: "Today's expected arrivals and parked cars", who: "STAFF", query: facilityQuery },
  { method: "get", path: "/api/attendant/lookup", tag: "Gate", summary: "Find a booking by part of its reference or plate", who: "STAFF", query: lookupQuery },
  { method: "post", path: "/api/attendant/arrivals/preview", tag: "Gate", summary: "Identify a scanned code or typed reference (changes nothing; logged)", who: "STAFF", body: arrivalKey },
  { method: "post", path: "/api/attendant/check-in", tag: "Gate", summary: "Check a car in after verifying its plate", who: "STAFF", body: checkInSchema, status: 201 },
  { method: "post", path: "/api/attendant/check-out/preview", tag: "Gate", summary: "The bill for a parked car, now", who: "STAFF", body: checkOutPreviewSchema },
  { method: "post", path: "/api/attendant/check-out", tag: "Gate", summary: "Check out; collectedCents must equal the balance shown", who: "STAFF", body: checkOutSchema },

  // facility management
  { method: "get", path: "/api/facilities", tag: "Facility management", summary: "My facilities", who: "FACILITY_ADMIN", query: facilityListQuery },
  { method: "post", path: "/api/facilities", tag: "Facility management", summary: "Register a facility (starts PENDING_APPROVAL)", who: "FACILITY_ADMIN", body: facilityCreateSchema, status: 201 },
  { method: "get", path: "/api/facilities/[id]", tag: "Facility management", summary: "One facility with inventory, pricing, hours and policies", who: "FACILITY_ADMIN" },
  { method: "patch", path: "/api/facilities/[id]", tag: "Facility management", summary: "Edit details (resubmits a rejected facility)", who: "FACILITY_ADMIN", body: facilityUpdateSchema },
  { method: "post", path: "/api/facilities/[id]/floors", tag: "Facility management", summary: "Add a floor", who: "FACILITY_ADMIN", body: floorSchema, status: 201 },
  { method: "post", path: "/api/facilities/[id]/zones", tag: "Facility management", summary: "Add a zone", who: "FACILITY_ADMIN", body: zoneSchema, status: 201 },
  { method: "post", path: "/api/facilities/[id]/spaces", tag: "Facility management", summary: "Add numbered spaces", who: "FACILITY_ADMIN", body: spacesCreateSchema, status: 201 },
  { method: "patch", path: "/api/parking-spaces/[id]", tag: "Facility management", summary: "Edit a space (status, vehicle types…)", who: "FACILITY_ADMIN", body: spaceUpdateSchema },
  { method: "put", path: "/api/facilities/[id]/pricing", tag: "Facility management", summary: "Replace the pricing rules", who: "FACILITY_ADMIN", body: pricingRulesSchema },
  { method: "put", path: "/api/facilities/[id]/hours", tag: "Facility management", summary: "Replace the opening hours", who: "FACILITY_ADMIN", body: hoursSchema },
  { method: "put", path: "/api/facilities/[id]/policies", tag: "Facility management", summary: "Reservation and cancellation policies", who: "FACILITY_ADMIN", body: policiesSchema },
  { method: "get", path: "/api/facilities/[id]/staff", tag: "Facility management", summary: "Staff of a facility", who: "FACILITY_ADMIN" },
  { method: "post", path: "/api/facilities/[id]/staff", tag: "Facility management", summary: "Add an attendant (creates the account if needed; the temporary password is returned once)", who: "FACILITY_ADMIN", body: addStaffSchema, status: 201 },
  { method: "patch", path: "/api/facilities/[id]/staff/[staffId]", tag: "Facility management", summary: "Deactivate or reactivate a staff member", who: "FACILITY_ADMIN", body: setStaffActiveSchema },

  // operations
  { method: "get", path: "/api/cron/sweep", tag: "Operations", summary: "Scheduled housekeeping: expire holds, no-shows, reconcile payments, retry refunds", who: "cron" },

  // platform admin
  { method: "get", path: "/api/super-admin/facilities", tag: "Platform admin", summary: "All facilities, filterable by status", who: "SUPER_ADMIN", query: facilityListQuery },
  { method: "post", path: "/api/super-admin/facilities/[id]/[action]", tag: "Platform admin", summary: "Review a facility: action = approve | reject | suspend (reason required for reject/suspend)", who: "SUPER_ADMIN", body: rejectSchema.partial() },
];

const WHO_TEXT: Record<Who, string> = {
  public: "No sign-in needed.",
  "signed-in": "Any signed-in user.",
  DRIVER: "Drivers only.",
  STAFF: "Attendants, facility admins and super admins, for facilities they work at.",
  FACILITY_ADMIN: "Facility admins of the owning organization, and super admins.",
  SUPER_ADMIN: "Super admins only.",
  provider: "Called by the payment provider; authenticated by its signature, not a session.",
  cron: "Called by the scheduler with Authorization: Bearer CRON_SECRET.",
};

const jsonSchema = (s: z.ZodType) => z.toJSONSchema(s, { io: "input", unrepresentable: "any", target: "draft-2020-12" }) as Record<string, unknown>;

function queryParameters(s: z.ZodType) {
  const js = jsonSchema(s) as { properties?: Record<string, Record<string, unknown>>; required?: string[] };
  return Object.entries(js.properties ?? {}).map(([name, schema]) => ({ name, in: "query", required: js.required?.includes(name) ?? false, schema }));
}

const errorSchema = {
  type: "object",
  properties: { error: { type: "object", properties: { code: { type: "string" }, message: { type: "string" }, details: {} }, required: ["code", "message"] } },
};

export function buildOpenApi(serverUrl: string) {
  const paths: Record<string, Record<string, unknown>> = {};
  for (const e of ENDPOINTS) {
    const path = e.path.replace(/\[([^\]]+)\]/g, "{$1}");
    const pathParams = [...e.path.matchAll(/\[([^\]]+)\]/g)].map((m) => ({ name: m[1], in: "path", required: true, schema: { type: "string" } }));
    const ok = String(e.status ?? 200);
    paths[path] ??= {};
    paths[path][e.method] = {
      tags: [e.tag],
      summary: e.summary,
      description: WHO_TEXT[e.who] + (e.who !== "public" && e.who !== "provider" && e.who !== "cron" && e.method !== "get" ? " State-changing requests must come from the app's own origin (CSRF check)." : ""),
      ...(e.who !== "public" && e.who !== "provider" && e.who !== "cron" ? { security: [{ session: [] }] } : {}),
      parameters: [...pathParams, ...(e.query ? queryParameters(e.query) : [])],
      ...(e.body ? { requestBody: { required: true, content: { "application/json": { schema: jsonSchema(e.body) } } } } : {}),
      responses: {
        [ok]: { description: "Success. The payload is in `data` (lists may add `meta`).", content: { "application/json": { schema: { type: "object", properties: { data: {}, meta: {} } } } } },
        default: { description: "Error (401 sign in, 403 not allowed, 404 not found, 409 conflict, 422 invalid input, 429 rate limited)", content: { "application/json": { schema: errorSchema } } },
      },
    };
  }
  return {
    openapi: "3.1.0",
    info: {
      title: "Smart Parking Ethiopia API",
      version: "0.7.0",
      description: "Destination-based parking discovery, reservation, payment and gate operations. Money is in santim (integer cents of ETB); times are UTC ISO-8601.",
    },
    servers: [{ url: serverUrl }],
    components: { securitySchemes: { session: { type: "apiKey", in: "cookie", name: SESSION_COOKIE, description: "Set by POST /api/auth/login (httpOnly)." } } },
    tags: [...new Set(ENDPOINTS.map((e) => e.tag))].map((name) => ({ name })),
    paths,
  };
}
