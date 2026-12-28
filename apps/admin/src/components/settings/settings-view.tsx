"use client";

import { useEffect, useState } from "react";
import { Crown, GraduationCap, KeyRound, LogOut, Mail, MoreHorizontal, Plus, UserCog, UserMinus, UserPlus } from "lucide-react";
import { fmtWhen } from "@rhk/data";
import { useData } from "@rhk/data/context";
import { save, upsert } from "@rhk/data/actions";
import { changePassword, signOut } from "@rhk/data/auth-actions";
import { createStaff, sendPasswordLink, setActive, setOfficeRole } from "@rhk/data/office-actions";
import { Group, Item } from "@rhk/ui/components/account";
import { Avatar } from "@rhk/ui/components/avatar";
import { Badge } from "@rhk/ui/components/badge";
import { Button } from "@rhk/ui/components/button";
import { Card, CardHeader } from "@rhk/ui/components/card";
import { IconButton, Menu, Switch } from "@rhk/ui/components/controls";
import { Dialog } from "@rhk/ui/components/dialog";
import { Field } from "@rhk/ui/components/field";
import { Tabs } from "@rhk/ui/components/segmented";
import { toast } from "@rhk/ui/components/toast";
import { PageHeader } from "@rhk/ui/shell/app-shell";
import { ChangePasswordDialog } from "@rhk/ui/shell/auth";
import { cn } from "@rhk/ui/lib/cn";

const roles = [
  { value: "owner", label: "Owner", icon: Crown, desc: "Everything, including money, prices and staff." },
  { value: "staff", label: "Staff", icon: UserCog, desc: "Families, routes, rides, messages and incidents. No payments or prices." },
] as const;

const PREFS = [
  { key: "late", label: "A route is running late" },
  { key: "apps", label: "A new application arrives" },
  { key: "changes", label: "A parent asks for a schedule change" },
  { key: "absences", label: "A child is marked absent at a stop" },
  { key: "timeoff", label: "A driver asks for time off" },
  { key: "messages", label: "A new message from a parent or driver" },
] as const;

export function SettingsView() {
  const d = useData();
  const [tab, setTab] = useState<"team" | "business" | "training" | "notifications" | "account">("team");
  const [invite, setInvite] = useState(false);
  const [role, setRole] = useState<"owner" | "staff">("staff");
  const [inv, setInv] = useState({ name: "", email: "" });
  const [inviteError, setInviteError] = useState<string | undefined>();
  const [removing, setRemoving] = useState<(typeof d.staff)[number] | null>(null);
  const [pwOpen, setPwOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [biz, setBiz] = useState(d.settings);
  const [prefs, setPrefs] = useState<Record<string, boolean>>({});
  useEffect(() => {
    // The account menu links here as ?tab=account.
    if (new URLSearchParams(window.location.search).get("tab") === "account") setTab("account");
  }, []);
  useEffect(() => {
    // Preferences load lazily (only this page needs them).
    import("@rhk/data/browser").then(({ browserClient }) =>
      browserClient()
        .from("notification_prefs")
        .select("prefs")
        .eq("profile_id", d.me.id)
        .maybeSingle()
        .then(({ data }) => setPrefs((data?.prefs as Record<string, boolean>) ?? {})),
    );
  }, [d.me.id]);

  const team = d.staff.filter((s) => s.active);
  const owners = team.filter((t) => t.role === "owner").length;

  const sendInvite = async () => {
    if (!inv.name.trim()) return setInviteError("Enter their name.");
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(inv.email.trim())) return setInviteError("Enter a full email address.");
    setBusy(true);
    const r = await createStaff({ name: inv.name, email: inv.email, role });
    setBusy(false);
    if (!r.ok) return setInviteError(r.message);
    setInviteError(undefined);
    setInvite(false);
    toast("Invite sent", { body: `${inv.email.trim()} can set a password from the email. They join as ${role === "owner" ? "an owner" : "staff"}.` });
    setInv({ name: "", email: "" });
  };

  const saveBiz = async (fields: Record<string, unknown>, title: string) => {
    setBusy(true);
    const r = await save("settings", fields, "1");
    setBusy(false);
    toast(r.ok ? title : "Not saved", { body: r.ok ? "New bills and emails use them." : r.message, tone: r.ok ? "good" : "bad" });
  };

  const setPref = async (key: string, v: boolean) => {
    const next = { ...prefs, [key]: v };
    setPrefs(next);
    const r = await upsert("notification_prefs", { profile_id: d.me.id, prefs: next }, "profile_id");
    if (!r.ok) toast("Not saved", { body: r.message, tone: "bad" });
  };

  return (
    <>
      <PageHeader title="Settings" />
      <Tabs
        className="mb-5"
        value={tab}
        onChange={setTab}
        options={[
          { value: "team", label: "Team", count: team.length },
          { value: "business", label: "Business" },
          { value: "training", label: "Training", count: d.courses.length },
          { value: "notifications", label: "Notifications" },
          { value: "account", label: "Your account" },
        ]}
      />
      {tab === "team" ? (
        <Card flush>
          <div className="flex items-center justify-between p-5">
            <CardHeader title="Office team" subtitle="Owners can do everything. Staff can't see money or prices." />
            {d.owner ? (
              <Button variant="ink" size="sm" icon={<Plus className="size-4" />} onClick={() => setInvite(true)}>
                Invite
              </Button>
            ) : null}
          </div>
          <ul className="border-t border-line">
            {team.map((s) => (
              <li key={s.id} className="flex items-center gap-3 border-b border-line px-5 py-4 last:border-0">
                <Avatar seed={s.id} name={s.name} photo={s.photo} size={36} />
                <div className="min-w-0 flex-1">
                  <p className="text-[14px] font-medium">{s.name}</p>
                  <p className="truncate text-[13px] text-ink-muted">{s.email}</p>
                </div>
                <span className="hidden text-[13px] text-ink-muted sm:block">{s.passwordSet ? (s.lastActive ? `Active ${fmtWhen(s.lastActive)}` : "Password set") : "Invited"}</span>
                <Badge tone={s.role === "owner" ? "brand" : "neutral"}>{s.role === "owner" ? "Owner" : "Staff"}</Badge>
                {s.id !== d.me.id && d.owner ? (
                  <Menu
                    trigger={({ toggle }) => (
                      <IconButton label={`Options for ${s.name}`} variant="ghost" size="sm" onClick={toggle}>
                        <MoreHorizontal className="size-4" />
                      </IconButton>
                    )}
                    items={[
                      {
                        label: s.passwordSet ? "Send password reset" : "Resend invite",
                        icon: <KeyRound />,
                        onSelect: async () => {
                          const r = await sendPasswordLink(s.id, s.passwordSet ? "reset" : "invite");
                          toast(r.ok ? "Email sent" : "Not sent", { body: r.ok ? `To ${s.email}` : r.message, tone: r.ok ? "good" : "bad" });
                        },
                      },
                      {
                        label: s.role === "owner" ? "Change to staff" : "Make an owner",
                        icon: s.role === "owner" ? <UserCog /> : <Crown />,
                        onSelect: async () => {
                          if (s.role === "owner" && owners === 1) return toast("Keep at least one owner", { tone: "bad" });
                          const r = await setOfficeRole(s.id, s.role === "owner" ? "staff" : "owner");
                          toast(r.ok ? `${s.name.split(" ")[0]} is now ${s.role === "owner" ? "staff" : "an owner"}` : "Not changed", { body: r.ok ? "It applies the next time their sign-in refreshes, within an hour." : r.message, tone: r.ok ? "good" : "bad" });
                        },
                      },
                      "divider",
                      { label: "Remove from the office", icon: <UserMinus />, tone: "danger", onSelect: () => setRemoving(s) },
                    ]}
                  />
                ) : s.id === d.me.id ? (
                  <span className="w-8 text-center font-mono text-[12px] text-ink-muted">You</span>
                ) : (
                  <span className="w-8" />
                )}
              </li>
            ))}
          </ul>
          {!d.owner ? <p className="border-t border-line px-5 py-3 text-[13px] text-ink-muted">Only an owner can invite or change office accounts.</p> : null}
        </Card>
      ) : tab === "business" ? (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader title="On receipts and bills" subtitle={d.owner ? undefined : "Only an owner can change these"} />
            <div className="mt-4 flex flex-col gap-3">
              <Field label="Business name" disabled={!d.owner} value={biz.businessName} onChange={(e) => setBiz((x) => ({ ...x, businessName: e.target.value }))} />
              <Field label="Address" disabled={!d.owner} value={biz.address} onChange={(e) => setBiz((x) => ({ ...x, address: e.target.value }))} />
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Field label="Office email" type="email" hint="Website messages and email replies go here" disabled={!d.owner} value={biz.officeEmail} onChange={(e) => setBiz((x) => ({ ...x, officeEmail: e.target.value }))} />
                <Field label="Office phone" disabled={!d.owner} value={biz.officePhone} onChange={(e) => setBiz((x) => ({ ...x, officePhone: e.target.value }))} />
              </div>
              {d.owner ? (
                <Button
                  variant="ink"
                  size="sm"
                  className="mt-1 self-start"
                  disabled={busy}
                  onClick={() => saveBiz({ business_name: biz.businessName.trim(), address: biz.address.trim(), office_email: biz.officeEmail.trim(), office_phone: biz.officePhone.trim() }, "Business details saved")}
                >
                  Save details
                </Button>
              ) : null}
            </div>
          </Card>
          <Card>
            <CardHeader title="How families pay" subtitle="Shown on every bill and reminder" />
            <div className="mt-4 flex flex-col gap-3">
              <Field label="Zelle" hint="The phone number or email the business Zelle is linked to" disabled={!d.owner} value={biz.zelle} onChange={(e) => setBiz((x) => ({ ...x, zelle: e.target.value }))} />
              <Field label="Cash App" disabled={!d.owner} value={biz.cashApp} onChange={(e) => setBiz((x) => ({ ...x, cashApp: e.target.value }))} />
              <div className="grid grid-cols-2 gap-3">
                <Field label="Application fee" inputMode="decimal" disabled={!d.owner} value={String(biz.feeApplication)} onChange={(e) => setBiz((x) => ({ ...x, feeApplication: Number(e.target.value) || 0 }))} />
                <Field label="Late cancellation fee" inputMode="decimal" disabled={!d.owner} value={String(biz.feeLateCancel)} onChange={(e) => setBiz((x) => ({ ...x, feeLateCancel: Number(e.target.value) || 0 }))} />
              </div>
              {d.owner ? (
                <Button
                  variant="ink"
                  size="sm"
                  className="mt-1 self-start"
                  disabled={busy}
                  onClick={() => saveBiz({ zelle: biz.zelle.trim(), cash_app: biz.cashApp.trim(), fee_application: biz.feeApplication, fee_late_cancel: biz.feeLateCancel }, "Payment details saved")}
                >
                  Save payment details
                </Button>
              ) : null}
            </div>
          </Card>
        </div>
      ) : tab === "training" ? (
        <Card flush>
          <div className="p-5">
            <CardHeader title="Driver training" subtitle="Drafted by us. Drivers only see approved courses. The check-on course must be done before a driver starts a route." icon={<GraduationCap className="size-4" />} />
          </div>
          <ul className="border-t border-line">
            {d.courses.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center gap-3 border-b border-line px-5 py-4 last:border-0">
                <div className="min-w-0 flex-1">
                  <p className="text-[14px] font-medium">{c.title}</p>
                  <p className="text-[13px] text-ink-muted">
                    {c.minutes} min · {c.lessons.length} lessons · {c.completedBy.length} {c.completedBy.length === 1 ? "driver" : "drivers"} done
                  </p>
                  <p className="mt-1 text-[13px] text-ink-soft">{c.summary}</p>
                </div>
                <Switch
                  checked={c.status === "approved"}
                  disabled={!d.owner}
                  onChange={async (v) => {
                    const r = await save("courses", { status: v ? "approved" : "draft" }, c.id);
                    toast(r.ok ? (v ? `${c.title} approved` : `${c.title} back to draft`) : "Not changed", { body: r.ok ? (v ? "Drivers see it in their app." : "Drivers no longer see it.") : r.message, tone: r.ok ? "good" : "bad" });
                  }}
                  label={c.status === "approved" ? "Approved" : "Draft"}
                />
              </li>
            ))}
          </ul>
          {!d.owner ? <p className="border-t border-line px-5 py-3 text-[13px] text-ink-muted">Only an owner can approve courses.</p> : null}
        </Card>
      ) : tab === "notifications" ? (
        <Card className="max-w-2xl">
          <CardHeader title="Tell me when" subtitle="Alerts show in the bell at the top of the office app. Safety alerts can't be turned off." />
          <div className="mt-5 flex flex-col gap-5">
            <Switch checked onChange={() => {}} disabled label="Emergencies and incidents" description="Always on" />
            <Switch checked onChange={() => {}} disabled label="A driver leaves the app during a run" description="Always on. Sent 30 seconds after the driver app is closed, put in the background or the phone is locked." />
            <Switch checked onChange={() => {}} disabled label="A driver's location stops during a run" description="Always on. Sent when a van's position hasn't updated for 3 minutes, for example if the phone died." />
            <Switch checked onChange={() => {}} disabled label="No approved adult at a drop-off" description="Always on" />
            {PREFS.map((p) => (
              <Switch key={p.key} checked={prefs[p.key] ?? true} onChange={(v) => setPref(p.key, v)} label={p.label} />
            ))}
          </div>
        </Card>
      ) : (
        <div className="flex max-w-[640px] flex-col gap-6">
          <Group>
            <div className="flex items-center gap-3 px-4 py-4">
              <Avatar seed={d.me.id} name={d.me.name} photo={d.me.photo} size={48} />
              <div className="min-w-0">
                <p className="truncate text-[16px] font-medium">{d.me.name}</p>
                <p className="truncate text-[14px] text-ink-muted">{d.owner ? "Owner" : "Staff"}</p>
              </div>
            </div>
            <Item icon={<Mail />} label="Email" value={d.me.email} />
          </Group>
          <Group footer={d.owner ? undefined : "Forgot your password? An owner can send you a reset link."}>
            <Item icon={<KeyRound />} label="Change password" onClick={() => setPwOpen(true)} />
            <Item icon={<LogOut />} label="Sign out" tone="bad" onClick={() => void signOut()} />
          </Group>
        </div>
      )}

      <Dialog
        open={invite}
        onClose={() => setInvite(false)}
        icon={<UserPlus className="size-5" />}
        title="Invite to the office"
        description="They'll get an email to set a password."
        footer={
          <>
            <Button variant="soft" size="sm" onClick={() => setInvite(false)}>
              Cancel
            </Button>
            <Button variant="ink" size="sm" onClick={sendInvite} disabled={busy}>
              {busy ? "Sending…" : "Send invite"}
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-4">
          <Field label="Full name" value={inv.name} onChange={(e) => setInv((x) => ({ ...x, name: e.target.value }))} />
          <Field label="Email address" type="email" value={inv.email} onChange={(e) => setInv((x) => ({ ...x, email: e.target.value }))} error={inviteError} />
          <div>
            <p className="mb-2 text-[13px] font-medium text-ink-soft">Role</p>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {roles.map((r) => (
                <button
                  key={r.value}
                  type="button"
                  onClick={() => setRole(r.value)}
                  aria-pressed={role === r.value}
                  className={cn(
                    "flex items-start gap-3 rounded-2xl border p-4 text-left transition-colors",
                    role === r.value ? "border-ink bg-card shadow-[0_0_0_1px_var(--color-ink)]" : "border-line bg-raised/50 hover:border-line-strong",
                  )}
                >
                  <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-card">
                    <r.icon className="size-4" />
                  </span>
                  <span>
                    <span className="block text-[14px] font-medium">{r.label}</span>
                    <span className="mt-0.5 block text-[13px] text-ink-muted">{r.desc}</span>
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </Dialog>

      <Dialog
        open={Boolean(removing)}
        onClose={() => setRemoving(null)}
        size="sm"
        icon={<UserMinus className="size-5" />}
        title={removing ? `Remove ${removing.name}?` : ""}
        description="They're signed out and can't sign in again. Their past changes stay in the change history."
        footer={
          <>
            <Button variant="soft" size="sm" onClick={() => setRemoving(null)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              size="sm"
              disabled={busy}
              onClick={async () => {
                if (!removing) return;
                setBusy(true);
                const r = await setActive(removing.id, false);
                setBusy(false);
                toast(r.ok ? `${removing.name} removed` : "Not removed", { body: r.ok ? undefined : r.message, tone: r.ok ? "good" : "bad" });
                setRemoving(null);
              }}
            >
              Remove
            </Button>
          </>
        }
      >
        <p className="text-[14px] text-ink-soft">You can invite them again later if you need to.</p>
      </Dialog>
      <ChangePasswordDialog open={pwOpen} onClose={() => setPwOpen(false)} onSave={changePassword} />
    </>
  );
}
