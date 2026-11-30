import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/platform/db";
import { verifyPassword } from "@/modules/auth/password";
import { login } from "@/modules/auth/service";
import { addStaffSchema } from "@/modules/staff/schemas";
import { addStaff, listStaff, setStaffActive } from "@/modules/staff/service";
import { gateOverview } from "@/modules/checkin/service";

const tag = `st${Date.now()}`;
const orgIds: string[] = [];
const userIds: string[] = [];
const facilityIds: string[] = [];
const mail = (n: string) => `${n}.${tag}@test.example`;
const input = (v: Record<string, unknown>) => addStaffSchema.parse(v);

async function org() {
  const o = await db.organization.create({ data: { name: `Org-${tag}-${orgIds.length}`, status: "ACTIVE" } });
  orgIds.push(o.id);
  return o.id;
}
async function user(n: string, role: "DRIVER" | "ATTENDANT" | "FACILITY_ADMIN" | "SUPER_ADMIN", orgId?: string) {
  const u = await db.user.create({ data: { email: mail(n), passwordHash: "x", role } });
  userIds.push(u.id);
  if (orgId) await db.organizationMember.create({ data: { organizationId: orgId, userId: u.id } });
  return { id: u.id, role };
}
async function facility(orgId: string, name: string) {
  const f = await db.parkingFacility.create({
    data: { organizationId: orgId, name: `${name}-${tag}`, type: "MALL", status: "APPROVED", address: "Test", is24Hours: true, latitude: 9.5, longitude: 39.3, totalCapacity: 5, inventoryModel: "CAPACITY_BASED" },
  });
  facilityIds.push(f.id);
  return f.id;
}

let orgA: string, orgB: string, fA1: string, fA2: string, fB: string;
let adminA: { id: string; role: string }, adminB: { id: string; role: string };

beforeAll(async () => {
  [orgA, orgB] = [await org(), await org()];
  [fA1, fA2, fB] = [await facility(orgA, "a1"), await facility(orgA, "a2"), await facility(orgB, "b")];
  adminA = await user("admin-a", "FACILITY_ADMIN", orgA);
  adminB = await user("admin-b", "FACILITY_ADMIN", orgB);
});

afterAll(async () => {
  const created = await db.user.findMany({ where: { email: { endsWith: `.${tag}@test.example` } }, select: { id: true } });
  const ids = [...new Set([...userIds, ...created.map((u) => u.id)])];
  await db.auditLog.deleteMany({ where: { OR: [{ actorId: { in: ids } }, { entityId: { in: facilityIds } }] } });
  await db.facilityStaff.deleteMany({ where: { facilityId: { in: facilityIds } } });
  await db.parkingFacility.deleteMany({ where: { id: { in: facilityIds } } });
  await db.user.deleteMany({ where: { id: { in: ids } } });
  await db.organization.deleteMany({ where: { id: { in: orgIds } } });
});

describe("adding staff", () => {
  it("creates an attendant account with a one-time password that works, and gives gate access to that facility only", async () => {
    const out = await addStaff(adminA, fA1, input({ identifier: mail("new1").toUpperCase(), fullName: "Hana Gate" }));
    expect(out.temporaryPassword).toMatch(/^[A-Za-z2-9]{12}$/);
    expect(out.staff).toMatchObject({ email: mail("new1"), fullName: "Hana Gate", role: "ATTENDANT", active: true });
    const u = await db.user.findUniqueOrThrow({ where: { email: mail("new1") } });
    expect(u.role).toBe("ATTENDANT");
    expect(u.mustChangePassword).toBe(true); // the admin saw the temporary password
    expect(await db.notification.count({ where: { userId: u.id, event: "staff.added", channel: "IN_APP" } })).toBe(1);
    expect(u.passwordHash).not.toContain(out.temporaryPassword);
    expect(await verifyPassword(out.temporaryPassword!, u.passwordHash)).toBe(true);
    await expect(login({ identifier: mail("new1"), password: out.temporaryPassword! })).resolves.toMatchObject({ role: "ATTENDANT" });

    const attendant = { id: u.id, role: "ATTENDANT" };
    await expect(gateOverview(attendant, fA1)).resolves.toBeTruthy();
    await expect(gateOverview(attendant, fA2)).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("links an existing attendant to another facility without touching their password", async () => {
    const first = await addStaff(adminA, fA1, input({ identifier: mail("new2"), fullName: "Abel Gate" }));
    const before = (await db.user.findUniqueOrThrow({ where: { email: mail("new2") } })).passwordHash;
    const second = await addStaff(adminA, fA2, input({ identifier: mail("new2") }));
    expect(second.temporaryPassword).toBeNull();
    expect(second.staff.userId).toBe(first.staff.userId);
    expect((await db.user.findUniqueOrThrow({ where: { email: mail("new2") } })).passwordHash).toBe(before);
  });

  it("accepts an Ethiopian mobile number in any common format", async () => {
    const out = await addStaff(adminA, fA1, input({ identifier: "0911 22 33 44", fullName: "Phone Gate" }));
    expect(out.staff.phone).toBe("+251911223344");
    userIds.push(out.staff.userId);
  });

  it("refuses driver and admin accounts, duplicates, and a new account without a name", async () => {
    await user("drv", "DRIVER");
    await expect(addStaff(adminA, fA1, input({ identifier: mail("drv") }))).rejects.toMatchObject({ code: "CONFLICT" });
    await expect(addStaff(adminA, fA1, input({ identifier: mail("admin-b") }))).rejects.toMatchObject({ code: "CONFLICT" });
    await addStaff(adminA, fA1, input({ identifier: mail("dup"), fullName: "Dup" }));
    await expect(addStaff(adminA, fA1, input({ identifier: mail("dup") }))).rejects.toMatchObject({ code: "CONFLICT" });
    await expect(addStaff(adminA, fA1, input({ identifier: mail("noname") }))).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
    expect(() => input({ identifier: "not-an-email" })).toThrow();
  });
});

describe("who may manage staff", () => {
  it("only the facility's own admins (and super admins)", async () => {
    const att = await user("att-mgr", "ATTENDANT");
    await db.facilityStaff.create({ data: { facilityId: fA1, userId: att.id } });
    await expect(listStaff(att, fA1)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(addStaff(att, fA1, input({ identifier: mail("x1"), fullName: "Xavier" }))).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(listStaff(adminB, fA1)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(addStaff(adminB, fA1, input({ identifier: mail("x2"), fullName: "Xavier" }))).rejects.toMatchObject({ code: "FORBIDDEN" });
    const sup = await user("super", "SUPER_ADMIN");
    await expect(listStaff(sup, fB)).resolves.toBeInstanceOf(Array);
  });

  it("a staff id from another facility can't be changed through this one", async () => {
    const out = await addStaff(adminB, fB, input({ identifier: mail("bstaff"), fullName: "B Staff" }));
    await expect(setStaffActive(adminA, fA1, out.staff.id, false)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});

describe("deactivating", () => {
  it("cuts gate access immediately and can be undone", async () => {
    const out = await addStaff(adminA, fA2, input({ identifier: mail("off"), fullName: "Off Switch" }));
    const attendant = { id: out.staff.userId, role: "ATTENDANT" };
    await expect(gateOverview(attendant, fA2)).resolves.toBeTruthy();
    expect(await setStaffActive(adminA, fA2, out.staff.id, false)).toMatchObject({ active: false });
    await expect(gateOverview(attendant, fA2)).rejects.toMatchObject({ code: "FORBIDDEN" });
    // re-adding reactivates the same row
    const again = await addStaff(adminA, fA2, input({ identifier: mail("off") }));
    expect(again.staff).toMatchObject({ id: out.staff.id, active: true });
    await expect(gateOverview(attendant, fA2)).resolves.toBeTruthy();
    const list = await listStaff(adminA, fA2);
    expect(list.find((s) => s.id === out.staff.id)).toMatchObject({ active: true, fullName: "Off Switch" });
  });
});
