import { AuthForm } from "@/components/auth-form";
import { AuthSplit } from "@/components/auth-split";

export default function RegisterPage() {
  return (
    <AuthSplit title="Never circle the block again." points={["Search parking around where you're going", "Reserve with a small deposit; free cancellation windows", "Show a QR code at the gate and park"]}>
      <AuthForm mode="register" />
    </AuthSplit>
  );
}
