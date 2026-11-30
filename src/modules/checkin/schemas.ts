import { z } from "zod";

/** What the attendant scanned or typed: an entry code (from the QR) or a booking reference (SP-XXXXXX). */
export const arrivalKey = z.object({
  facilityId: z.string().min(1),
  code: z.string().trim().min(3).max(80),
});

export const checkInSchema = arrivalKey.extend({
  /** The plate the attendant reads off the car. Compared with the booked vehicle. */
  plateNumber: z.string().trim().min(3).max(20),
});

export const checkOutPreviewSchema = z.object({ facilityId: z.string().min(1), sessionId: z.string().min(1) });

export const checkOutSchema = checkOutPreviewSchema.extend({
  /**
   * The balance the attendant collected, exactly as the preview showed it. If time has moved the price on, the server
   * refuses and the attendant re-checks, so nobody is ever charged an amount they were not shown.
   */
  collectedCents: z.number().int().min(0),
});

export const facilityQuery = z.object({ facilityId: z.string().min(1) });
export const lookupQuery = facilityQuery.extend({ q: z.string().trim().min(2).max(40) });
