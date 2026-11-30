import { requirePageRole } from "@/modules/auth/current-user";
import { staffFacilities } from "@/modules/checkin/service";
import { GateConsole } from "@/components/attendant/gate-console";
import { PageHeader } from "@/components/ui/misc";

export const dynamic = "force-dynamic";

export default async function AttendantHome() {
  const user = await requirePageRole("ATTENDANT", "FACILITY_ADMIN", "SUPER_ADMIN");
  const facilities = await staffFacilities(user);
  return (
    <div className="space-y-6">
      <PageHeader title="Gate" description="Scan or type the driver's code, check the plate, and wave them in." />
      <GateConsole facilities={facilities} />
    </div>
  );
}
