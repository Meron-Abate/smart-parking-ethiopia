import { AuthSplit } from "@/components/auth-split";
import { ForgotPasswordForm } from "@/components/password-forms";

export const metadata = { title: "Forgot password · Smart Parking Ethiopia" };

export default function ForgotPasswordPage() {
  return (
    <AuthSplit title="It happens." points={["We email you a link that works once, for 30 minutes", "Choosing a new password signs you out everywhere else", "Nobody at Smart Parking will ever ask for your password"]}>
      <ForgotPasswordForm />
    </AuthSplit>
  );
}
