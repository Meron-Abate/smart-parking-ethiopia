import type { UserRole } from "@prisma/client";

/** Who may work the gate. Facility scope is checked per request by assertFacilityAccess inside the check-in service. */
export const STAFF: UserRole[] = ["ATTENDANT", "FACILITY_ADMIN", "SUPER_ADMIN"];
