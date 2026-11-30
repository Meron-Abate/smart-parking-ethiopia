import { requirePageRole } from "@/modules/auth/current-user";
import { staffFacilities } from "@/modules/checkin/service";
import { GateConsole } from "@/components/attendant/gate-console";

export const dynamic = "force-dynamic";

export default async function AttendantHome() {
  const user = await requirePageRole("ATTENDANT", "FACILITY_ADMIN", "SUPER_ADMIN");
  const facilities = await staffFacilities(user);
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">Gate</h1>
      <GateConsole facilities={facilities} />
    </div>
  );
}
