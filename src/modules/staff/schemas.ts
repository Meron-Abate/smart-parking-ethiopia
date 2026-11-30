import { z } from "zod";
import { normalizePhone } from "@/modules/auth/schemas";

/** Add an attendant by email or Ethiopian mobile number. A new account is created when none exists. */
export const addStaffSchema = z
  .object({
    identifier: z.string().trim().min(3).max(254),
    fullName: z.string().trim().min(2).max(100).optional(),
    role: z.enum(["ATTENDANT", "MANAGER"]).default("ATTENDANT"),
  })
  .transform((v, ctx) => {
    const phone = normalizePhone(v.identifier);
    const email = phone ? null : v.identifier.toLowerCase();
    if (email && !z.email().safeParse(email).success) {
      ctx.addIssue({ code: "custom", path: ["identifier"], message: "Enter an email address or an Ethiopian mobile number" });
      return z.NEVER;
    }
    return { ...v, email, phone };
  });
export type AddStaffInput = z.infer<typeof addStaffSchema>;

export const setStaffActiveSchema = z.object({ active: z.boolean() });
