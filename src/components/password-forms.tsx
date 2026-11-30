"use client";

import { useState } from "react";
import Link from "next/link";
import { MailCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { FormMessage } from "@/components/ui/misc";
import { api, ApiError } from "@/lib/api-client";

export function ForgotPasswordForm() {
  const [identifier, setIdentifier] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    try {
      const res = await api<{ message: string }>("/api/auth/password/forgot", "POST", { identifier });
      setDone(res.message);
    } catch (x) {
      setErr((x as ApiError).message);
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <div className="space-y-4 text-center">
        <span className="mx-auto grid size-12 place-items-center rounded-2xl bg-primary-soft text-primary"><MailCheck aria-hidden className="size-6" /></span>
        <h1 className="text-2xl font-bold tracking-tight">Check your email</h1>
        <p className="text-muted-foreground">{done}</p>
        <p className="text-sm text-muted-foreground">No email? Check your spam folder, or contact support if your account only has a phone number.</p>
        <Link href="/login" className="inline-block font-semibold text-primary hover:underline">Back to sign in</Link>
      </div>
    );
  }
  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Forgot your password?</h1>
        <p className="mt-1 text-sm text-muted-foreground">Enter the email you signed up with and we&apos;ll send you a link to choose a new one.</p>
      </div>
      <Field id="fp-id" label="Email">
        <Input id="fp-id" type="email" autoComplete="email" value={identifier} onChange={(e) => setIdentifier(e.target.value)} required autoFocus />
      </Field>
      <FormMessage error={err} />
      <Button type="submit" size="lg" className="w-full" disabled={busy || identifier.trim().length < 3}>Send reset link</Button>
      <p className="border-t border-border/70 pt-4 text-sm text-muted-foreground">Remembered it? <Link className="font-semibold text-primary hover:underline" href="/login">Sign in</Link></p>
    </form>
  );
}

export function ResetPasswordForm({ token }: { token: string }) {
  const [password, setPassword] = useState("");
  const [again, setAgain] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [err, setErr] = useState<{ msg?: string; pw?: string; again?: string }>({});

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr({});
    if (password !== again) return setErr({ again: "The two passwords don't match." });
    setBusy(true);
    try {
      await api("/api/auth/password/reset", "POST", { token, password });
      setDone(true);
    } catch (x) {
      const e2 = x as ApiError;
      setErr({ msg: e2.message, pw: e2.field("password") });
    } finally {
      setBusy(false);
    }
  }

  if (!token) return <FormMessage error="This link is incomplete. Open the link from the email again, or ask for a new one." />;
  if (done) {
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-bold tracking-tight">Password changed</h1>
        <p className="text-muted-foreground">You can sign in with your new password. Any other devices were signed out.</p>
        <Link href="/login" className="block"><Button size="lg" className="w-full">Sign in</Button></Link>
      </div>
    );
  }
  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Choose a new password</h1>
        <p className="mt-1 text-sm text-muted-foreground">At least 8 characters, with a letter and a digit.</p>
      </div>
      <Field id="rp-pw" label="New password" error={err.pw}>
        <Input id="rp-pw" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} required autoFocus />
      </Field>
      <Field id="rp-again" label="New password again" error={err.again}>
        <Input id="rp-again" type="password" autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} required />
      </Field>
      <FormMessage error={err.msg} />
      <Button type="submit" size="lg" className="w-full" disabled={busy || password.length < 8}>Save new password</Button>
      <p className="text-sm text-muted-foreground">Link expired? <Link className="font-semibold text-primary hover:underline" href="/forgot-password">Ask for a new one</Link></p>
    </form>
  );
}
