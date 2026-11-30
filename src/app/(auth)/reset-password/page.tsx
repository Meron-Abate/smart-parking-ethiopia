import { AuthSplit } from "@/components/auth-split";
import { ResetPasswordForm } from "@/components/password-forms";

export const metadata = { title: "New password · Smart Parking Ethiopia", referrer: "no-referrer" };

// The token travels in the URL; referrer: no-referrer keeps it from leaking to any other site the page links to.
export default async function ResetPasswordPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token } = await searchParams;
  return (
    <AuthSplit title="Almost there." points={["Pick something you do not use anywhere else", "Your other devices will be signed out"]}>
      <ResetPasswordForm token={token ?? ""} />
    </AuthSplit>
  );
}
