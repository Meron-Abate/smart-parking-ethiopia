# Smart Parking Ethiopia

Destination-based parking discovery, reservation and management for Addis Ababa.
**Central promise:** pick where you are going → see available parking around *that destination* → reserve → arrive with a space secured.

Architecture, ER diagram, lifecycle and payment diagrams, assumptions: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Status

| Phase | State |
|-------|-------|
| 1 Foundation (scaffold, schema, auth, RBAC, layouts, Docker) | **done** (see limitations below) |
| 2 Facility management (operator sign-up, facilities, inventory, pricing, hours, policies, admin review) | **done** |
| 3 Destination discovery (autocomplete, radius search, availability, map) | **done** (see Phase 3 notes) |
| 4 Reservations (holds, no-double-booking, cancel, extend, expiry/no-show sweep, vehicles) | **done** |
| 5 Payments (provider abstraction, mock provider, webhooks, reconciliation, refunds, ledger) | **done** (mock provider only; no real provider integrated yet, see Phase 5 notes) |
| 6 Gate: entry codes, check-in, parking sessions, check-out with final fee | **done** (see Phase 6 notes) |
| 7 Staff management, API documentation, redesigned UI | **done** (see Phase 7 notes) |
| 8 Notifications, password reset, password change, forced change for temporary passwords | **done** (email in test mode until a provider is chosen, see Phase 8 notes) |
| 9 | started: hosted on Vercel + Neon, see docs/DEPLOY.md |

Driver pages for active parking, payments and notifications are placeholders until their phase. Unbuilt sidebar items are deliberately not links.

## Quick start

```bash
cp .env.example .env            # then set AUTH_SECRET (>= 32 chars)
npm install
npm run db:up                   # PostgreSQL 16 + PostGIS on localhost:5433
npm run db:deploy               # apply migrations
npm run db:seed                 # dev-only fake data (+ landmark reference data)
npm run job:sweep               # release expired holds / mark no-shows (schedule every minute in production)
npm run db:seed:demo            # dev-only: 16 demo facilities around Addis landmarks (see Phase 3 notes)
npm run dev                     # http://localhost:3000 (Turbopack; `npm run dev:webpack` for the old bundler)
npm test                        # unit + integration (integration needs the DB)
```

**Speed.** `next dev` compiles each page on its first visit and adds roughly 0.5 s to every request; that is
development overhead, not the app. Measured on the same machine: place search ~0.6 s and parking discovery ~0.8 s in
`npm run dev`, but 20–100 ms after `npm run build && npm run start`. Use a production build for demos.
Don't run `next build` while the dev server is running: both write to `.next`.

Seed accounts (password `Passw0rd!dev`): `admin@parking.test` (super admin),
`owner@bole-atlas-parking.test` (facility admin), `attendant@bole-atlas-parking.test`, `driver@parking.test`.
Seed facilities use approximate coordinates and are marked "(demo)".

## Conventions

* Money: integer santim. Time: UTC in the DB, `Africa/Addis_Ababa` for display (`src/platform/time.ts`).
* Public registration can only create DRIVER accounts. Role is re-read from the DB on every request.
* Every route handler goes through `route()` in `src/platform/http.ts` (origin check, rate limit, auth, validation, error mapping).
* Facility-scoped operations must call `assertFacilityAccess` (`src/modules/rbac/scope.ts`).
* DB-only guarantees (PostGIS trigger/index, no-double-booking exclusion constraint, CHECKs) live in the raw SQL migration `prisma/migrations/*_postgis_and_constraints`.

## Phase 2 notes

* Operators sign up at `/register-facility` (creates a FACILITY_ADMIN + active organization). Every facility starts `PENDING_APPROVAL`;
  a super admin reviews it at `/admin/facilities`. Approval is refused until the facility has capacity, opening hours (or is 24h) and an active pricing rule.
* Facility status changes only through the action table in `src/modules/facilities/transitions.ts` (approve / reject / suspend / resubmit).
  Editing a rejected facility resubmits it. Operators cannot change status or inventory model.
* Individual-space facilities: capacity always equals the number of spaces. Capacity-based facilities: capacity is edited directly.
* Facility location is entered as coordinates (validated to lie within Ethiopia). Map picking arrives with Phase 3.
* Not yet in Phase 2: facility image upload (needs a storage decision), CSV import of spaces. (Staff management arrived in Phase 7.)
* Payments use the **mock** provider only; no real provider is integrated.

## Known Phase 1 limitations

* Email/phone verification: not implemented yet (the token table supports it; needs a real email/SMS provider).
* Rate limiter is in-memory/per-process; Redis-backed in Phase 4.
* shadcn/ui components are hand-written in shadcn's style (`src/components/ui`); the shadcn CLI was not run.
* The `Roles`/`Permissions` tables from the spec are replaced by a role enum + membership tables (see ARCHITECTURE §0.1 C3).
* Dockerfile is a dev image only; production image is Phase 9.

## Phase 3 notes: destination discovery

* Driver flow: home page (or `/search`) → type a destination → pick it → parking within 500 m / 1 / 2 / 5 km **of the destination**, for the chosen arrival time, stay length and vehicle. The driver's GPS is never used (`discoverQuery` has no such input; a test enforces it).
* API (public, rate-limited): `GET /api/destinations/search?q=` and `GET /api/parking/discover?lat&lng&radius&arrivalAt&durationMinutes&vehicleType&covered&indoor&open24&features&maxPriceCents&showUnavailable&sort`.
* Availability counts, for the whole requested window, spaces not held by a reservation (`blocksInventory`) or maintenance. Capacity-based facilities subtract every overlapping booking (conservative; Phase 4 enforces the exact rule under a lock). Facilities are also marked CLOSED (outside opening hours, Addis time), NOT_BOOKABLE (stay length / advance-booking policy) or NO_PRICE.
* Prices are **server-side estimates** (`src/modules/pricing/calculate.ts`, integer santim). Weekday/time-band price rules are not evaluated yet.
* **Replaceable seams** (`src/modules/geo`): `GeocodingProvider` (default: seeded landmark table + approved facility names via pg_trgm; no external calls) and `RoutingProvider` (default: straight-line distance x 1.3, labelled an estimate). Swap by implementing the interface in `src/modules/geo/types.ts` and changing `src/modules/geo/index.ts`.
* Landmarks (`prisma/landmarks.ts`, 41 places) have **approximate** coordinates (~300 m) and must be verified before launch. `npm run db:seed:landmarks` loads them in any environment.
* Map: Leaflet + OpenStreetMap tiles (fine for development; production needs a tile provider agreement). The facility form now has a click-to-set-location map.
* The "Reserve" button on results is deliberately disabled until Phase 4.

### Trying it with your own data

1. **Bulk demo data:** `npm run db:seed:demo` (after `npm run db:seed`). Remove it again with `npm run db:seed:demo -- --remove`. Then search for Meskel Square, Bole Airport, Edna Mall, Piassa, Kazanchis… The set includes nearly-full, full, closed-by-hours, covered, EV-charging and 24h examples.
2. **Through the UI:** sign in as `owner@bole-atlas-parking.test` → Add facility (pick the spot on the map) → add spaces, pricing and hours → sign in as `admin@parking.test` → approve at `/admin/facilities` → search for a nearby landmark as any visitor.

## Phase 4 notes: reservations

* Driver flow: search → **Reserve** → pick vehicle → `POST /api/reservations` creates a **hold** (`PENDING_PAYMENT`, inventory blocked, `hold.minutes` platform setting, default 10) → pay the deposit → `CONFIRMED`. Also: cancel (refund per the policy snapshot), extend, vehicles CRUD (`/vehicles`), `/bookings`, `/bookings/:id`.
* API (all DRIVER-only, CSRF + rate-limited): `GET/POST /api/vehicles`, `DELETE /api/vehicles/:id`, `GET /api/reservations/quote`, `GET/POST /api/reservations`, `GET /api/reservations/:id`, `POST /api/reservations/:id/{cancel,extend}`.
* **No double booking.** Numbered spaces: the database exclusion constraint `Reservation_no_space_overlap` is the guard (loser of a race moves to the next free space or gets a clean 409). Capacity-based: a per-facility Postgres advisory lock serialises the check, which uses **peak concurrent load** over the requested window (`src/modules/reservations/availability.ts`). Tests fire 8–10 simultaneous requests and assert the exact number of winners; removing the lock makes the capacity test fail (verified).
* **Price and deposit are computed on the server** from the facility's pricing rule and are snapshotted (with the cancellation and reservation policy) on the reservation; input cannot carry price, status or owner fields. Extensions are priced from the snapshot.
* **Lifecycle** lives in `src/modules/reservations/transitions.ts` (confirm / expire / cancel / noShow). A reservation can be extended while confirmed/active: the extra time is held immediately and reverted by the sweeper if the extension is not paid in time.
* **Expiry and no-shows** are done by `sweep()` (`npm run job:sweep`): unpaid holds -> EXPIRED, unpaid extensions reverted, confirmed bookings not arrived within the grace period -> NO_SHOW. It also runs lazily before reservation reads/writes, and availability ignores expired holds even before the sweep. **There is no Redis/BullMQ worker yet** (no Redis in this stack): in production schedule `npm run job:sweep` every minute (or add a queue in Phase 9). Deposit forfeiture on no-show is recorded as policy only; money moves in Phase 5.
* Payment and refunds: see Phase 5 (the Phase 4 "Simulate payment" endpoint is gone).
* **Concurrency.** Every read-then-change of a reservation (confirm, cancel, extend, confirm extension, payment settlement) first row-locks the reservation (`lockReservation`, `SELECT … FOR UPDATE`), so simultaneous requests are applied one after another and the second sees the first's result. Tests fire concurrent cancels and assert exactly one succeeds and one refund exists.
* Limits: 3 unpaid holds per driver; a vehicle cannot hold two overlapping reservations; 10 vehicles per driver.
* Not in Phase 4: choosing a specific numbered space in the UI (the API accepts `spaceId`; the UI auto-assigns), notifications (Phase 8).

## Phase 5 notes: payments

* Driver flow: hold → **Pay deposit** on `/bookings/:id` → provider checkout (for the mock: `/pay/mock/:reference`, clearly labelled, two buttons: pay / decline) → the provider calls our webhook → we **verify with the provider server-to-server** → reservation `CONFIRMED`. The browser's return to our site is never treated as proof of payment. Extensions are paid the same way (`purpose: "EXTENSION"`).
* API: `POST /api/reservations/:id/pay` (`{ purpose }`, optional `Idempotency-Key` header; the amount is always computed on the server), `GET /api/reservations/:id/payments` (payments + refunds), `POST /api/webhooks/payments/:provider` (public, signature-checked, rate-limited), `POST /api/mock-provider/:reference/complete` (mock only).
* **Provider seam** (`src/modules/payments/provider.ts`): `createCheckout`, `parseWebhook`, `verifyPayment`, `refund`. Nothing outside a provider implementation knows a provider's field names. Selected with `PAYMENT_PROVIDER` (default `mock`); register new providers in `registry.ts`.
* **Mock provider** (`mock-provider.ts`): HMAC-signed webhooks, charges recorded in `PlatformSetting`. Allowed when `NODE_ENV != production`, or in production only with `ALLOW_MOCK_PAYMENTS=true` (for staging). Its `isLive` is false; it must never be shown to users as a real payment method.
* **Money integrity**: every settled payment and refund is written to the `FinancialTransaction` ledger. The `payments_integrity` migration adds what Prisma can't express: one live payment per reservation + purpose (double-clicks can't create two checkouts), each payment credited once, each refund debited once, and a sign check (refunds negative).
* **Safety nets** (all in `npm run job:sweep`, schedule every minute): `reconcilePending` asks the provider about payments whose webhook never arrived (settles them, or expires them with their hold); `retryFailedRefunds` retries refunds the provider rejected. A cancellation is never blocked by a provider outage: the refund is recorded as FAILED and retried.
* **Late payment**: money that arrives after the hold expired or the booking was cancelled is marked `REFUND_REQUIRED` and refunded in full automatically. An amount/currency mismatch reported by the provider confirms nothing (`AMOUNT_MISMATCH`, audited, needs a human).
* Refunds on cancel follow the policy snapshot taken at booking time, bounded by what was actually paid.
* **Not done yet:** a real provider. Chapa (public API: initialize / verify / signed webhook) and Telebirr (merchant API, needs business onboarding) must be implemented against their *current* documentation and tested in their sandboxes before going live. Payment history page (`/payments`) and facility payouts are later phases.

## Phase 6 notes: the gate

* **Driver:** a confirmed booking shows an "At the gate" card with the booking reference, the plate and a button for the entry QR. Opening it calls `POST /api/reservations/:id/entry-code`, which issues a one-time code and revokes any earlier one. Only the code's SHA-256 hash is stored. The QR is drawn as an SVG by `src/components/booking/qr-image.tsx` (`qrcode-generator`, MIT, no dependencies; error correction M). After check-in the card becomes "You're parked", and after check-out it becomes a receipt.
* **Attendant** (`/attendant`, also open to facility admins and super admins): one gate screen per car park.
  * Check a car in: scan the QR or type the booking reference, see the booking, type the plate read off the car, then confirm.
  * Parked now: each parked car has a Check out button. It shows the bill first, then completes the check-out with a receipt.
  * Expected today: today's confirmed arrivals (in Addis time).
  * Camera scanning uses the browser's built-in `BarcodeDetector` (Chrome/Edge on Android, ChromeOS and macOS) and is hidden where that isn't available. Handheld USB or Bluetooth scanners work everywhere, because they type into the code box.
* **Rules:**
  * Check-in opens `checkin.earlyMinutes` (default 30) before the arrival time and closes when the booking's arrival grace period ends. After that the no-show sweep takes over.
  * The plate must match the booked vehicle (case and spaces ignored).
  * A code works once.
  * A checked-in booking can't be cancelled and is never swept as a no-show.
  * Staff can only act on their own facility. A booking from another car park reveals nothing.
* **Bill at check-out:** the booked time is charged (paid extensions included, an unpaid pending extension not) even when leaving early. Leaving more than `checkout.overstayGraceMinutes` (default 10) after the booked end is charged as extra time at the booking's snapshotted price (the facility's rounding applies). The balance after what was paid online is collected at the gate and written to the ledger as `FINAL_BALANCE`. Any overpayment is refunded automatically. The attendant must confirm exactly the amount shown; if time moved the price on, the server refuses and shows the new bill.
* **Concurrency:** check-in and check-out lock the reservation like every other change. Tests run three attendants checking the same car in, and out, at once and assert one session, one receipt and one ledger entry.
* **Audit:** every scan, including failures (INVALID / EXPIRED / USED / WRONG_FACILITY / BAD_STATUS / TOO_EARLY / TOO_LATE / PLATE_MISMATCH), is a `QRScanEvent`. Check-in and check-out are also in the audit log.
* API (staff roles + facility scope): `GET /api/attendant/facilities`, `GET /api/attendant/overview?facilityId`, `GET /api/attendant/lookup?facilityId&q` (plate or reference, around today), `POST /api/attendant/arrivals/preview`, `POST /api/attendant/check-in`, `POST /api/attendant/check-out/preview`, `POST /api/attendant/check-out`.
* **Not done yet:**
  * Overstays that run into the next booking of the same numbered space are not detected.
  * Taking the gate balance through the payment provider: it's recorded as collected at the gate (cash).
  * Managing attendants from the facility pages (Phase 7).

## Phase 7 notes: staff, API docs, design

* **Staff** (facility page → Staff, or `/api/facilities/:id/staff`): a facility admin adds an attendant by email or Ethiopian mobile number.
  * With no account yet, an ATTENDANT account is created and a **temporary password is shown once** for the admin to hand over (no email/SMS until Phase 8). Only its bcrypt hash is stored.
  * An existing attendant is linked without touching their password, so one person can work at several car parks.
  * Driver and admin accounts are refused: one account has one role, and silently turning a driver into staff would change what they can do everywhere. Use a work email or number.
  * "Switch off" deactivates the staff row; the gate refuses them on their next request. Adding them again switches them back on. Rows are never deleted, so the audit trail of who checked whom in stays intact.
  * Attendants can't manage staff. Admins of another organization get 403. Every add / switch-off / switch-on is audited.
* **API documentation:** `/docs` (readable) and `/api/openapi.json` (OpenAPI 3.1 for Postman, Insomnia and similar tools). Both are generated from the same Zod schemas the routes validate with (Zod 4's built-in JSON Schema export, no extra library). `tests/unit/openapi.test.ts` fails if a route file exists without a docs entry, or the other way round.
* **Design:** tokens live in `src/app/globals.css`: deep green brand, amber accent, soft card shadows, and `.bg-brand-pattern` for dark brand surfaces.
  * Shared pieces in `src/components/ui`: `Button` (primary / accent / outline / ghost / danger / light, sizes sm/md/lg), `PageHeader`, `Section`, `StatCard`, `EmptyState`, `Pill`, `FormMessage`.
  * The app shell has a dark sidebar with icons, highlights the current page (`SidebarNav`) and has a user block. Planned sections show a "Soon" tag instead of a dead link.
  * Icons come from `lucide-react`, which was already a dependency. No new packages were added for the redesign.
* **Admin overview** (`/admin`) shows live numbers: car parks by status, users, today's bookings, cars parked now, and net money collected over the last 30 days.
* **Fix:** concurrent bookings of the last numbered space could hit a Postgres deadlock (`40P01`), which returned a 500 to the losing driver. The insert now retries briefly, so the loser gets the normal "space was just taken" message.

## Phase 8 notes: notifications and passwords

* **In-app notifications** for every event that matters to someone: booking confirmed, payment declined, late payment refunded, extension confirmed, cancelled (with refund), hold expired, no-show, checked in, checked out (receipt), car park approved / rejected / suspended (to the organization's admins), added as staff, password changed.
  * Bell with an unread count in the top bar; `/notifications` (all roles) with mark-read and older pages.
  * Messages are written in `src/modules/notifications/events.ts`.
  * Notifying is best-effort and runs after the change is committed: a failure is logged and never breaks a booking, payment or check-in.
  * Expired holds are found with `UPDATE … RETURNING`, so each driver is told exactly once even when sweeps overlap.
* **Email:** `EMAIL_PROVIDER` selects the provider (`src/modules/notifications/email.ts`).
  * `outbox` (the default outside production) sends nothing; the messages are listed on `/dev/outbox` so reset links can be followed locally.
  * `none` (the default in production) means in-app only.
  * A real provider (Resend, SES, SMTP…) still has to be chosen; it implements one `send()` against its current docs.
  * Failed emails are retried by the sweep job, up to 5 times within 2 days. Messages that carry a secret (reset links) are blanked in the database once a real provider has delivered them.
* **Forgot password** (`/forgot-password` → email → `/reset-password?token=`):
  * The link is 32 random bytes; only its SHA-256 hash is stored. It works once, for 30 minutes, and at most 3 are sent per account per hour.
  * The answer is the same whether or not the account exists.
  * Resetting voids the account's other links and clears the lockout.
  * Phone-only accounts can't reset until an SMS provider is chosen.
* **Sign out everywhere:** a password reset or change sets `passwordChangedAt`. Sessions issued before it are rejected on their next request; the device that changed the password gets a fresh session.
* **Account page** (`/account`): your details and a password change (current password required, can't reuse it).
* **Temporary passwords:** staff accounts created by an admin start with `mustChangePassword`.
  * Pages redirect them to `/account?first=1`, and every API except `/api/auth/*` answers 403 until they choose their own password.
* Housekeeping (`/api/cron/sweep`, `npm run job:sweep`) also retries failed emails and deletes used or expired one-time tokens after 7 days.
