import { AuthForm } from "@/components/auth-form";
import { AuthSplit } from "@/components/auth-split";

export default function LoginPage() {
  return (
    <AuthSplit title="Welcome back." points={["Your bookings, entry codes and receipts in one place", "Attendants: open the gate screen for your car park", "Owners: manage spaces, prices, hours and staff"]}>
      <AuthForm mode="login" />
    </AuthSplit>
  );
}
