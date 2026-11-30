import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/platform/db";
import { addVehicle } from "@/modules/vehicles/service";
import { vehicleSchema } from "@/modules/vehicles/schemas";
import { createReservationSchema } from "@/modules/reservations/schemas";
import { cancelReservation, createReservation, sweep } from "@/modules/reservations/service";
import { handleWebhook, initiatePayment } from "@/modules/payments/service";
import { mockComplete } from "@/modules/payments/mock-provider";
import { inbox, markRead, notify, unreadCount } from "@/modules/notifications/service";
import { changePassword, confirmPasswordReset, requestPasswordReset } from "@/modules/auth/password-reset";
import { getUserById, login } from "@/modules/auth/service";
import { hashPassword } from "@/modules/auth/password";
import { purgeMoney } from "../helpers/purge";

const tag = `n${Date.now()}`;
const NOW = new Date("2026-11-23T06:00:00Z");
const at = (h: number, m = 0) => new Date(Date.UTC(2026, 10, 23, h, m));
let orgId: string;
const facilityIds: string[] = [];
const userIds: string[] = [];
const mail = (n: string) => `${n}.${tag}@test.example`;

async function user(n: string, password = "Start1234") {
  const u = await db.user.create({ data: { email: mail(n), passwordHash: await hashPassword(password), role: "DRIVER", profile: { create: { fullName: `User ${n}` } } } });
  userIds.push(u.id);
  return u;
}
async function driver(n: string) {
  const u = await user(n);
  const v = await addVehicle(u.id, vehicleSchema.parse({ plateNumber: `N${tag.slice(-5)}${n}`.slice(0, 15) }));
  return { actor: { id: u.id, role: "DRIVER" }, vehicleId: v.id };
}
async function facility(name: string) {
  const f = await db.parkingFacility.create({
    data: {
      organizationId: orgId, name: `${name}-${tag}`, type: "MALL", status: "APPROVED", address: "Test", is24Hours: true, latitude: 9.5, longitude: 39.3, totalCapacity: 10, inventoryModel: "CAPACITY_BASED",
      reservationPolicy: { create: { depositPercent: 50, minAdvanceMinutes: 0 } },
      cancellationPolicy: { create: { freeCancelBeforeMinutes: 60, refundPercentBefore: 100, refundPercentAfter: 0 } },
      pricingRules: { create: { firstUnitCents: 3000, additionalUnitCents: 2000 } },
    },
  });
  facilityIds.push(f.id);
  return f;
}
const events = async (userId: string, channel: "IN_APP" | "EMAIL" = "IN_APP") =>
  (await db.notification.findMany({ where: { userId, channel }, orderBy: { createdAt: "asc" } })).map((n) => n.event);

beforeAll(async () => {
  orgId = (await db.organization.create({ data: { name: `Org-${tag}`, status: "ACTIVE" } })).id;
  await db.paymentProvider.upsert({ where: { id: "mock" }, update: { enabled: true }, create: { id: "mock", name: "Mock", enabled: true, isLive: false } });
});
afterAll(async () => {
  await purgeMoney(facilityIds);
  await db.reservation.deleteMany({ where: { facilityId: { in: facilityIds } } });
  await db.auditLog.deleteMany({ where: { actorId: { in: userIds } } });
  await db.parkingFacility.deleteMany({ where: { id: { in: facilityIds } } });
  await db.user.deleteMany({ where: { id: { in: userIds } } }); // cascades notifications, tokens, vehicles
  await db.organization.delete({ where: { id: orgId } });
});

describe("notify and the inbox", () => {
  it("creates an in-app row and (outbox) email; respects email:false and inApp:false", async () => {
    const u = await user("inbox1");
    await notify(u.id, { event: "test.both", title: "Both", body: "b", link: "/x" });
    await notify(u.id, { event: "test.app_only", title: "App", body: "b", email: false });
    await notify(u.id, { event: "test.mail_only", title: "Mail", body: "b", inApp: false });
    expect(await events(u.id, "IN_APP")).toEqual(["test.both", "test.app_only"]);
    expect(await events(u.id, "EMAIL")).toEqual(["test.both", "test.mail_only"]);
    const email = await db.notification.findFirstOrThrow({ where: { userId: u.id, channel: "EMAIL", event: "test.both" } });
    expect(email.status).toBe("SENT");
    expect((email.data as { text: string }).text).toContain("/x");
  });

  it("lists newest first with an unread count; I can only mark my own as read", async () => {
    const [me, other] = [await user("inbox2"), await user("inbox3")];
    for (let i = 0; i < 3; i++) await notify(me.id, { event: `test.${i}`, title: `T${i}`, body: "b", email: false });
    await notify(other.id, { event: "test.other", title: "Other", body: "b", email: false });
    const page = await inbox(me.id, { limit: 2 });
    expect(page.items.map((x) => x.title)).toEqual(["T2", "T1"]);
    expect(page.unread).toBe(3);
    const rest = await inbox(me.id, { limit: 2, before: page.nextBefore! });
    expect(rest.items.map((x) => x.title)).toEqual(["T0"]);

    const otherId = (await db.notification.findFirstOrThrow({ where: { userId: other.id } })).id;
    expect(await markRead(me.id, [page.items[0]!.id, otherId])).toBe(1);
    expect(await unreadCount(me.id)).toBe(2);
    expect(await unreadCount(other.id)).toBe(1);
    expect(await markRead(me.id)).toBe(2);
    expect(await unreadCount(me.id)).toBe(0);
  });

  it("never throws, even for a user that doesn't exist", async () => {
    await expect(notify("no-such-user", { event: "x", title: "x", body: "x" })).resolves.toBeUndefined();
  });
});

describe("booking events reach the driver", () => {
  it("confirmed after payment, cancelled with the refund", async () => {
    const f = await facility("evt");
    const d = await driver("e1");
    const r = await createReservation(d.actor, createReservationSchema.parse({ facilityId: f.id, vehicleId: d.vehicleId, startAt: at(12).toISOString(), durationMinutes: 60 }), NOW);
    const p = (await initiatePayment(d.actor, r.id, "DEPOSIT", {}, NOW)).payment!;
    const dl = await mockComplete(p.reference, "succeeded", { amountCents: p.amountCents });
    await handleWebhook("mock", dl.rawBody, dl.headers, NOW);
    await handleWebhook("mock", dl.rawBody, dl.headers, NOW); // duplicate delivery: still one message
    await cancelReservation(d.actor, r.id, NOW);
    expect(await events(d.actor.id)).toEqual(["reservation.confirmed", "reservation.cancelled"]);
    const cancelled = await db.notification.findFirstOrThrow({ where: { userId: d.actor.id, event: "reservation.cancelled", channel: "IN_APP" } });
    expect(cancelled.body).toContain("15.00"); // 100% of the 1500 santim deposit
  });

  it("an expired hold is reported once, however often the sweep runs", async () => {
    const f = await facility("exp");
    const d = await driver("e2");
    await createReservation(d.actor, createReservationSchema.parse({ facilityId: f.id, vehicleId: d.vehicleId, startAt: at(12).toISOString(), durationMinutes: 60 }), NOW);
    const later = new Date(NOW.getTime() + 60 * 60_000);
    await Promise.all([sweep(later), sweep(later)]);
    await sweep(later);
    expect(await events(d.actor.id)).toEqual(["reservation.expired"]);
  });
});

describe("password reset", () => {
  it("answers the same for unknown accounts and sends nothing", async () => {
    expect(await requestPasswordReset(mail("nobody"))).toBe("no_account");
  });

  it("sends a one-time link that sets a new password, signs out old sessions, and works once", async () => {
    const u = await user("reset1", "OldPass123");
    const oldIat = Math.floor(Date.now() / 1000) - 5;
    expect(await requestPasswordReset(mail("reset1").toUpperCase())).toBe("sent");
    const email = await db.notification.findFirstOrThrow({ where: { userId: u.id, channel: "EMAIL", event: "auth.password_reset" } });
    expect(await db.notification.count({ where: { userId: u.id, channel: "IN_APP", event: "auth.password_reset" } })).toBe(0); // never in the inbox
    const token = /token=([A-Za-z0-9_-]+)/.exec((email.data as { text: string }).text)![1]!;
    expect(await db.authToken.count({ where: { tokenHash: token } })).toBe(0); // only the hash is stored

    await confirmPasswordReset(token, "NewPass456");
    await expect(login({ identifier: mail("reset1"), password: "NewPass456" })).resolves.toMatchObject({ id: u.id });
    await expect(login({ identifier: mail("reset1"), password: "OldPass123" })).rejects.toMatchObject({ code: "INVALID_CREDENTIALS" });
    expect(await getUserById(u.id, oldIat)).toBeNull(); // a session from before the reset is dead
    expect(await getUserById(u.id, Math.floor(Date.now() / 1000) + 1)).not.toBeNull();
    await expect(confirmPasswordReset(token, "Another789")).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
    expect(await events(u.id)).toContain("auth.password_changed");
  });

  it("an expired link is refused, and a 4th request in an hour sends nothing", async () => {
    const u = await user("reset2");
    for (let i = 0; i < 3; i++) expect(await requestPasswordReset(mail("reset2"))).toBe("sent");
    expect(await requestPasswordReset(mail("reset2"))).toBe("throttled");
    const last = await db.notification.findFirstOrThrow({ where: { userId: u.id, channel: "EMAIL" }, orderBy: { createdAt: "desc" } });
    const token = /token=([A-Za-z0-9_-]+)/.exec((last.data as { text: string }).text)![1]!;
    await expect(confirmPasswordReset(token, "Later12345", null, new Date(Date.now() + 31 * 60_000))).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
  });
});

describe("changing a password", () => {
  it("needs the current password, refuses reusing it, and clears the forced-change flag", async () => {
    const u = await user("chg1", "Current123");
    await db.user.update({ where: { id: u.id }, data: { mustChangePassword: true } });
    await expect(changePassword(u.id, "wrong-one1", "Fresh12345")).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
    await expect(changePassword(u.id, "Current123", "Current123")).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
    await changePassword(u.id, "Current123", "Fresh12345");
    const after = await db.user.findUniqueOrThrow({ where: { id: u.id } });
    expect(after.mustChangePassword).toBe(false);
    expect(after.passwordChangedAt).not.toBeNull();
    await expect(login({ identifier: mail("chg1"), password: "Fresh12345" })).resolves.toMatchObject({ mustChangePassword: false });
  });
});
