"use client";

import { useState } from "react";
import { Copy, KeyRound, UserPlus, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { EmptyState, FormMessage, Pill, Section, Select } from "@/components/ui/misc";
import { api, ApiError } from "@/lib/api-client";

export interface StaffRow {
  id: string; role: string; active: boolean; fullName: string | null; email: string | null; phone: string | null; lastLoginAt: string | null;
}

const initials = (s: string) => s.split(/[\s@.]+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("") || "?";

/** Facility admins add attendants (new accounts get a one-time password to hand over) and switch them off/on. */
export function StaffSection({ facilityId, initial }: { facilityId: string; initial: StaffRow[] }) {
  const [rows, setRows] = useState(initial);
  const [identifier, setIdentifier] = useState("");
  const [fullName, setFullName] = useState("");
  const [role, setRole] = useState("ATTENDANT");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ err?: string; ok?: string }>({});
  const [fieldErr, setFieldErr] = useState<{ identifier?: string; fullName?: string }>({});
  const [handover, setHandover] = useState<{ who: string; login: string; password: string } | null>(null);
  const [copied, setCopied] = useState(false);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg({});
    setFieldErr({});
    setHandover(null);
    try {
      const out = await api<{ staff: StaffRow; temporaryPassword: string | null }>(`/api/facilities/${facilityId}/staff`, "POST", { identifier, fullName: fullName || undefined, role });
      setRows((r) => [out.staff, ...r.filter((x) => x.id !== out.staff.id)]);
      const who = out.staff.fullName ?? identifier;
      if (out.temporaryPassword) setHandover({ who, login: out.staff.email ?? out.staff.phone ?? identifier, password: out.temporaryPassword });
      else setMsg({ ok: `${who} can now use the gate screen here with their existing password.` });
      setIdentifier("");
      setFullName("");
    } catch (x) {
      const err = x as ApiError;
      setFieldErr({ identifier: err.field("identifier"), fullName: err.field("fullName") });
      setMsg({ err: err.message });
    } finally {
      setBusy(false);
    }
  }

  async function toggle(s: StaffRow) {
    setBusy(true);
    setMsg({});
    try {
      const updated = await api<StaffRow>(`/api/facilities/${facilityId}/staff/${s.id}`, "PATCH", { active: !s.active });
      setRows((r) => r.map((x) => (x.id === s.id ? updated : x)));
    } catch (x) {
      setMsg({ err: (x as ApiError).message });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Section title="Staff" description="Attendants use the gate screen to check cars in and out. Switching someone off takes effect immediately.">
      <form onSubmit={add} className="grid gap-3 rounded-xl bg-muted/50 p-4 md:grid-cols-[1.3fr_1fr_10rem_auto] md:items-end" noValidate>
        <Field id="staff-id" label="Email or phone" error={fieldErr.identifier}>
          <Input id="staff-id" value={identifier} onChange={(e) => setIdentifier(e.target.value)} placeholder="name@company.com or 0911…" autoComplete="off" required />
        </Field>
        <Field id="staff-name" label="Full name (new accounts)" error={fieldErr.fullName}>
          <Input id="staff-name" value={fullName} onChange={(e) => setFullName(e.target.value)} autoComplete="off" />
        </Field>
        <div className="space-y-1.5">
          <label htmlFor="staff-role" className="text-sm font-medium">Role</label>
          <Select id="staff-role" value={role} onChange={(e) => setRole(e.target.value)}>
            <option value="ATTENDANT">Attendant</option>
            <option value="MANAGER">Manager</option>
          </Select>
        </div>
        <Button type="submit" disabled={busy || identifier.trim().length < 3}><UserPlus aria-hidden /> Add</Button>
      </form>

      {handover && (
        <div role="status" className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">
          <p className="flex items-center gap-2 font-semibold"><KeyRound aria-hidden className="size-4" /> Account created for {handover.who}</p>
          <p className="mt-1">Give them these sign-in details. The password is shown only this once.</p>
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <code className="rounded-lg bg-white px-3 py-2 font-mono ring-1 ring-amber-200">{handover.login}</code>
            <code className="rounded-lg bg-white px-3 py-2 font-mono text-base font-bold tracking-wider ring-1 ring-amber-200">{handover.password}</code>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={async () => { await navigator.clipboard.writeText(`${handover.login}\n${handover.password}`); setCopied(true); setTimeout(() => setCopied(false), 2000); }}
            >
              <Copy aria-hidden /> {copied ? "Copied" : "Copy"}
            </Button>
          </div>
        </div>
      )}
      <div className="mt-4"><FormMessage error={msg.err} ok={msg.ok} /></div>

      {rows.length === 0 ? (
        <div className="mt-4"><EmptyState icon={<Users />} title="No staff yet">Add the people who work your gate. They sign in and see only this car park.</EmptyState></div>
      ) : (
        <ul className="mt-4 divide-y divide-border/70">
          {rows.map((s) => {
            const name = s.fullName ?? s.email ?? s.phone ?? "Staff member";
            return (
              <li key={s.id} className="flex flex-wrap items-center gap-3 py-3">
                <span aria-hidden className={`grid size-10 shrink-0 place-items-center rounded-full text-sm font-bold ${s.active ? "bg-primary-soft text-primary-hover" : "bg-muted text-muted-foreground"}`}>{initials(name)}</span>
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold">{name}</span>
                    <Pill className={s.active ? "bg-emerald-50 text-emerald-800 ring-emerald-600/20" : "bg-stone-100 text-stone-700 ring-stone-500/20"}>{s.active ? "Active" : "Switched off"}</Pill>
                    <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{s.role.toLowerCase()}</span>
                  </span>
                  <span className="block truncate text-sm text-muted-foreground">
                    {[s.email, s.phone].filter(Boolean).join(" · ")}{s.lastLoginAt ? ` · last signed in ${new Date(s.lastLoginAt).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}` : " · never signed in"}
                  </span>
                </span>
                <Button type="button" variant={s.active ? "ghost" : "outline"} size="sm" disabled={busy} onClick={() => toggle(s)}>
                  {s.active ? "Switch off" : "Switch on"}
                </Button>
              </li>
            );
          })}
        </ul>
      )}
    </Section>
  );
}
