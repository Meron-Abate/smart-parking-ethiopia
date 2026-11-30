"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { FormMessage } from "@/components/ui/misc";
import { api, ApiError } from "@/lib/api-client";

export function ChangePasswordForm({ firstTime, homeHref }: { firstTime: boolean; homeHref: string }) {
  const router = useRouter();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [again, setAgain] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ err?: string; ok?: string }>({});
  const [field, setField] = useState<{ currentPassword?: string; newPassword?: string; again?: string }>({});

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setMsg({});
    setField({});
    if (next !== again) return setField({ again: "The two new passwords don't match." });
    setBusy(true);
    try {
      await api("/api/auth/password/change", "POST", { currentPassword: current, newPassword: next });
      setCurrent("");
      setNext("");
      setAgain("");
      if (firstTime) {
        router.push(homeHref);
        router.refresh();
        return;
      }
      setMsg({ ok: "Password changed. Your other devices have been signed out." });
      router.refresh();
    } catch (x) {
      const err = x as ApiError;
      setField({ currentPassword: err.field("currentPassword"), newPassword: err.field("newPassword") });
      setMsg({ err: err.message });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="max-w-md space-y-4" noValidate>
      <Field id="pw-current" label={firstTime ? "Temporary password you were given" : "Current password"} error={field.currentPassword}>
        <Input id="pw-current" type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} required />
      </Field>
      <Field id="pw-new" label="New password" hint="At least 8 characters, with a letter and a digit." error={field.newPassword}>
        <Input id="pw-new" type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} required />
      </Field>
      <Field id="pw-again" label="New password again" error={field.again}>
        <Input id="pw-again" type="password" autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} required />
      </Field>
      <FormMessage error={msg.err} ok={msg.ok} />
      <Button type="submit" disabled={busy || !current || next.length < 8}>{firstTime ? "Set my password and continue" : "Change password"}</Button>
    </form>
  );
}
