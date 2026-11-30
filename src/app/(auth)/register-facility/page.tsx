import { RegisterFacilityForm } from "@/components/register-facility-form";
import { AuthSplit } from "@/components/auth-split";

export default function RegisterFacilityPage() {
  return (
    <AuthSplit title="Fill your spaces before drivers arrive." points={["List your car park with your own prices and opening hours", "Drivers pay a deposit when they book; no double-booking", "Your attendants check cars in and out from a phone"]}>
      <RegisterFacilityForm />
    </AuthSplit>
  );
}
