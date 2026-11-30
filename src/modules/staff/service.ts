/**
 * Phase 7: facility staff. A facility admin (or super admin) adds attendants to a facility, and can switch them off
 * and on again. Attendants never manage staff. Deactivation keeps the row (and the audit trail of who checked whom in);
 * assertFacilityAccess already refuses inactive staff, so it takes effect on their very next request.
 */
import { randomInt } from "node:crypto";
import { Prisma } from "@prisma/client";
import { db } from "@/platform/db";
import { AppError, forbidden } from "@/platform/errors";
import { audit } from "@/modules/audit/service";
import { hashPassword } from "@/modules/auth/password";
import { assertFacilityAccess } from "@/modules/rbac/scope";
import type { AddStaffInput } from "./schemas";
import { notifyStaffAdded } from "@/modules/notifications/events";

interface Actor { id: string; role: string }
const MANAGERS = ["FACILITY_ADMIN", "SUPER_ADMIN"];

async function assertCanManage(actor: Actor, facilityId: string) {
  if (!MANAGERS.includes(actor.role)) throw forbidden();
  await assertFacilityAccess(db, actor as Parameters<typeof assertFacilityAccess>[1], facilityId);
}

// readable: no 0/O/1/l/I; letters + digits so it passes the password rules
const PW_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789";
export function temporaryPassword(): string {
  for (;;) {
    const pw = Array.from({ length: 12 }, () => PW_ALPHABET[randomInt(PW_ALPHABET.length)]).join("");
    if (/[A-Za-z]/.test(pw) && /\d/.test(pw)) return pw;
  }
}

const view = (s: Prisma.FacilityStaffGetPayload<{ include: { user: { include: { profile: true } } } }>) => ({
  id: s.id,
  role: s.role,
  active: s.active,
  addedAt: s.createdAt.toISOString(),
  userId: s.userId,
  fullName: s.user.profile?.fullName ?? null,
  email: s.user.email,
  phone: s.user.phone,
  accountStatus: s.user.status,
  lastLoginAt: s.user.lastLoginAt?.toISOString() ?? null,
});

export async function listStaff(actor: Actor, facilityId: string) {
  await assertCanManage(actor, facilityId);
  const rows = await db.facilityStaff.findMany({ where: { facilityId }, include: { user: { include: { profile: true } } }, orderBy: [{ active: "desc" }, { createdAt: "asc" }] });
  return rows.map(view);
}

/**
 * Adds a person as staff. Existing ATTENDANT accounts are linked (they can work at several facilities). Driver and
 * admin accounts are refused: one account has exactly one role, and turning a driver into staff would silently change
 * what that person can do everywhere. With no account yet, an ATTENDANT account is created with a temporary password
 * that is returned ONCE for the admin to hand over (no email/SMS delivery until Phase 8).
 */
export async function addStaff(actor: Actor, facilityId: string, input: AddStaffInput, ip?: string | null) {
  await assertCanManage(actor, facilityId);
  const existing = await db.user.findFirst({ where: input.phone ? { phone: input.phone } : { email: input.email! } });
  let userId: string;
  let temporary: string | null = null;
  if (existing) {
    if (existing.role !== "ATTENDANT") {
      throw new AppError("CONFLICT", "This email or phone already belongs to a non-attendant account. Use a separate work email or number for staff.");
    }
    userId = existing.id;
  } else {
    if (!input.fullName) throw new AppError("VALIDATION_ERROR", "Enter the person's name to create their account.", { fieldErrors: { fullName: ["Enter the person's name"] } });
    temporary = temporaryPassword();
    const u = await db.user.create({
      // mustChangePassword: the admin saw this password, so the attendant must pick their own on first sign-in
      data: { email: input.email, phone: input.phone, role: "ATTENDANT", passwordHash: await hashPassword(temporary), mustChangePassword: true, profile: { create: { fullName: input.fullName } } },
    });
    userId = u.id;
  }
  const already = await db.facilityStaff.findUnique({ where: { facilityId_userId: { facilityId, userId } } });
  if (already?.active) throw new AppError("CONFLICT", "This person is already staff here.");
  const row = already
    ? await db.facilityStaff.update({ where: { id: already.id }, data: { active: true, role: input.role }, include: { user: { include: { profile: true } } } })
    : await db.facilityStaff.create({ data: { facilityId, userId, role: input.role }, include: { user: { include: { profile: true } } } });
  await audit({ action: "staff.add", actorId: actor.id, entityType: "ParkingFacility", entityId: facilityId, ip, metadata: { staffId: row.id, userId, role: input.role, newAccount: temporary !== null } });
  const facility = await db.parkingFacility.findUnique({ where: { id: facilityId }, select: { name: true } });
  await notifyStaffAdded(userId, facility?.name ?? "your car park");
  return { staff: view(row), temporaryPassword: temporary };
}

export async function setStaffActive(actor: Actor, facilityId: string, staffId: string, active: boolean, ip?: string | null) {
  await assertCanManage(actor, facilityId);
  const row = await db.facilityStaff.findUnique({ where: { id: staffId } });
  if (!row || row.facilityId !== facilityId) throw new AppError("NOT_FOUND", "Staff member not found.");
  const updated = await db.facilityStaff.update({ where: { id: staffId }, data: { active }, include: { user: { include: { profile: true } } } });
  await audit({ action: active ? "staff.reactivate" : "staff.deactivate", actorId: actor.id, entityType: "ParkingFacility", entityId: facilityId, ip, metadata: { staffId, userId: row.userId } });
  return view(updated);
}
