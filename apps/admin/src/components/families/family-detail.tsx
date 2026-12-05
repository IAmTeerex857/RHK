"use client";

import Link from "next/link";
import { useState } from "react";
import { AlertTriangle, HeartPulse, KeyRound, Mail, MessageSquare, Pause, Pencil, Phone, Play, Plus, ShieldCheck, Trash2, Upload, UserCheck, UserPlus, Users } from "lucide-react";
import { balanceOf, fmtClock, fmtDate, fmtDateYear, fmtWhen, methodLabel, money, owed, primaryGuardian, routeTone, serviceLabel, weekdayShort, type Child } from "@rhk/data";
import { useData } from "@rhk/data/context";
import { rpc, save } from "@rhk/data/actions";
import { uploadPhoto } from "@rhk/data/browser";
import { addGuardian, removeGuardian, sendPasswordLink, updateEmail } from "@rhk/data/office-actions";
import { Avatar } from "@rhk/ui/components/avatar";
import { Badge } from "@rhk/ui/components/badge";
import { EmptyState } from "@rhk/ui/components/blocks";
import { Button } from "@rhk/ui/components/button";
import { Card, CardHeader, MoreButton, Row } from "@rhk/ui/components/card";
import { Tree } from "@rhk/ui/components/flow";
import { Menu, Select, Switch } from "@rhk/ui/components/controls";
import { Dialog, Sheet } from "@rhk/ui/components/dialog";
import { Field } from "@rhk/ui/components/field";
import { toast } from "@rhk/ui/components/toast";
import { Tabs } from "@rhk/ui/components/segmented";
import { DataTable } from "@rhk/ui/components/table";
import { Crumb, PageHeader } from "@rhk/ui/shell/app-shell";
import { childStatus, invoiceStatus, StatusBadge } from "../status";
import { ChildSheet } from "./child-sheet";

function ChildCard({ c, onEdit }: { c: Child; onEdit: () => void }) {
  const { getSchool, getRoute, getVan, owner } = useData();
  const [busy, setBusy] = useState(false);
  const school = getSchool(c.schoolId);
  const am = getRoute(c.amRouteId);
  const pm = getRoute(c.pmRouteId);
  const stopTime = (routeId: string | null, last: boolean) => {
    const r = getRoute(routeId);
    const stops = r?.stops.filter((s) => s.childIds.includes(c.id)) ?? [];
    const s = last ? stops[stops.length - 1] : stops[0];
    return s ? (s.time ? fmtClock(s.time) : "on a stop") : null;
  };
  const routeRow = (r: typeof am, last: boolean) =>
    r ? (
      <Link className="inline-flex items-center gap-1.5 hover:underline" href={`/routes/${r.id}`}>
        <span className="size-2 rounded-[3px]" style={{ background: routeTone(r) }} aria-hidden />
        {r.name}
        {getVan(r.vanId) ? ` · ${getVan(r.vanId)!.name}` : ""}
        {stopTime(r.id, last) ? ` · ${stopTime(r.id, last)}` : " · not on a stop yet"}
      </Link>
    ) : (
      <span className="text-ink-muted">Not on a route</span>
    );

  return (
    <Card>
      <div className="flex items-start gap-4">
        <div className="relative">
          <Avatar seed={c.id} name={c.first} photo={c.photo} size={64} />
          <label
            title={`Replace ${c.first}'s photo`}
            className="absolute -bottom-1 -right-1 grid size-7 cursor-pointer place-items-center rounded-full border border-line bg-card text-ink-muted shadow-subtle hover:text-ink"
          >
            <Upload className="size-3.5" />
            <input
              type="file"
              accept="image/*"
              className="sr-only"
              aria-label={`Replace ${c.first}'s photo`}
              disabled={busy}
              onChange={async (e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (!file) return;
                setBusy(true);
                try {
                  const path = await uploadPhoto("children", c.id, file);
                  const r = await rpc("set_child_photo", { p_child: c.id, p_path: path });
                  toast(r.ok ? `${c.first}'s photo replaced` : "Photo not saved", { body: r.ok ? "The parent and the driver see the new one." : r.message, tone: r.ok ? "good" : "bad" });
                } catch (err) {
                  toast("Photo not saved", { body: err instanceof Error ? err.message : undefined, tone: "bad" });
                }
                setBusy(false);
              }}
            />
          </label>
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-3">
            <p className="font-display text-[18px] font-medium tracking-[-0.02em]">
              {c.first} {c.last}
            </p>
            <span className="flex items-center gap-1">
              <StatusBadge map={childStatus} value={c.status} />
              <Button variant="ghost" size="xs" icon={<Pencil />} onClick={onEdit} aria-label={`Edit ${c.first}`} />
            </span>
          </div>
          <p className="mt-0.5 text-[14px] text-ink-muted">
            {[c.age != null ? `Age ${c.age}` : null, c.grade ? `${c.grade} grade` : null, school?.short || school?.name, c.teacher].filter(Boolean).join(" · ") || "Add age, grade and school"}
          </p>
        </div>
      </div>

      {c.medical ? (
        <p className="mt-4 flex items-start gap-2.5 rounded-xl border border-[color-mix(in_oklab,var(--color-bad)_25%,transparent)] bg-coral-soft px-3.5 py-2.5 text-[14px] text-ink">
          <HeartPulse className="mt-0.5 size-4 shrink-0 text-bad" /> {c.medical}
        </p>
      ) : null}

      <div className="mt-3">
        <Row label="Service" value={serviceLabel[c.service]} />
        <Row
          label="Days"
          value={
            <span className="flex justify-end gap-1">
              {(["mon", "tue", "wed", "thu", "fri"] as const).map((d) => (
                <span key={d} className={`grid h-6 w-9 place-items-center rounded-md text-[12px] ${c.days.includes(d) ? "bg-raised font-medium text-ink ring-1 ring-inset ring-line-strong" : "text-ink-muted/50"}`}>
                  {weekdayShort[d]}
                </span>
              ))}
            </span>
          }
        />
        {c.service !== "pm" ? <Row label="Morning" value={routeRow(am, false)} /> : null}
        {c.service !== "am" ? <Row label="Afternoon" value={routeRow(pm, true)} /> : null}
        {c.startDate ? <Row label="First day" value={fmtDateYear(c.startDate)} /> : null}
        {owner ? (
          <Row
            label="Price"
            value={
              c.price != null ? (
                <span className="flex items-center justify-end gap-2">
                  {money(c.price)}
                  {c.priceNote ? <Badge tone="lilac">{c.priceNote}</Badge> : null}
                </span>
              ) : (
                <button type="button" onClick={onEdit} className="font-medium text-bad underline-offset-2 hover:underline">
                  Set a price
                </button>
              )
            }
          />
        ) : null}
      </div>

      <div className="mt-4">
        <div className="flex items-center justify-between">
          <p className="text-[13px] font-medium text-ink-muted">Approved adults for home drop-off</p>
          <span className="text-[12px] text-ink-muted">Added by the parent</span>
        </div>
        {c.approvedAdults.length ? (
          <ul className="mt-2 flex flex-col gap-1.5">
            {c.approvedAdults.map((a) => (
              <li key={a.id} className="flex items-center gap-3 rounded-xl bg-raised px-3 py-2">
                <Avatar seed={a.id} name={a.name} photo={a.photo} size={28} />
                <span className="min-w-0 flex-1 text-[14px]">
                  <span className="font-medium">{a.name}</span> <span className="text-ink-muted">· {a.relationship}</span>
                </span>
                <span className="font-mono text-[12px] text-ink-muted">{a.phone}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-2 rounded-xl border border-dashed border-line-strong px-3 py-2.5 text-[13px] text-ink-muted">Only the parents on this account can receive {c.first}.</p>
        )}
      </div>
      <div className="mt-4 rounded-xl border border-line px-3.5 py-3">
        <Switch
          checked={c.dropOffAlone}
          onChange={async (v) => {
            const r = await save("children", { drop_off_alone: v }, c.id);
            if (!r.ok) return toast("Not saved", { body: r.message, tone: "bad" });
            toast(v ? `${c.first} can be dropped off without an adult` : `An adult must receive ${c.first}`, { body: "The driver and the parent see the change." });
          }}
          label="OK to drop off without an adult"
          description={c.dropOffAlone ? `The driver can leave ${c.first} at home with no one there.` : `Only a parent or approved adult can receive ${c.first} at home.`}
        />
      </div>
      {c.notes ? <p className="mt-4 text-[14px] text-ink-soft">Note: {c.notes}</p> : null}
    </Card>
  );
}

export function FamilyDetail({ id }: { id: string }) {
  const d = useData();
  const f = d.getFamily(id);
  const [tab, setTab] = useState<"children" | "billing" | "activity">("children");
  const [confirm, setConfirm] = useState<null | "pause" | "end">(null);
  const [edit, setEdit] = useState(false);
  const [childSheet, setChildSheetState] = useState<{ open: boolean; child?: Child; key: number }>({ open: false, key: 0 });
  const setChildSheet = (v: { open: boolean; child?: Child }) => setChildSheetState((x) => ({ ...v, child: v.open ? v.child : x.child, key: v.open ? x.key + 1 : x.key }));
  const [guardianOpen, setGuardianOpen] = useState(false);
  const [ng, setNg] = useState({ name: "", email: "", phone: "", relationship: "Parent" });
  const [gErr, setGErr] = useState<string>();
  const [removing, setRemoving] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const g = primaryGuardian(f);
  const fresh = () => ({
    name: f?.name ?? "",
    address: f?.address ?? "",
    city: f?.city ?? "",
    area: f?.area ?? "",
    cadence: f?.cadence ?? ("weekly" as const),
    gName: g?.name ?? "",
    phone: g?.phone ?? "",
    email: g?.email ?? "",
    emName: f?.emergency.name ?? "",
    emRel: f?.emergency.relationship ?? "",
    emPhone: f?.emergency.phone ?? "",
    notes: f?.officeNotes ?? "",
  });
  const [info, setInfo] = useState(fresh);

  if (!f) {
    return (
      <Card>
        <EmptyState
          icon={<Users />}
          title="Family not found"
          body="It may have been removed, or the link is wrong."
          action={
            <Button href="/families" linkAs={Link} variant="outline" size="sm">
              All families
            </Button>
          }
        />
      </Card>
    );
  }

  const kids = d.childrenOf(id);
  const bills = d.invoicesOf(id);
  const balance = balanceOf(id, d.invoices);
  const names = new Set([...kids.map((k) => `${k.first} ${k.last}`), f.name, ...f.guardians.map((x) => x.name)]);
  const activity = d.audit.filter((a) => names.has(a.target) || f.guardians.some((x) => a.who === x.name));

  const setStatus = async (status: "active" | "paused" | "ended") => {
    setBusy(true);
    const r = await save("families", { status }, f.id);
    if (r.ok) for (const k of kids) if (k.status !== "ended" || status === "ended") await save("children", { status }, k.id);
    setBusy(false);
    setConfirm(null);
    if (!r.ok) return toast("Not changed", { body: r.message, tone: "bad" });
    toast(status === "active" ? `${f.name} service resumed` : status === "paused" ? `${f.name} service paused` : `${f.name} service ended`, {
      body: status === "active" ? "The children are back on their routes from the next run." : "The children are off their routes and no new bills are made.",
    });
  };

  const saveInfo = async () => {
    setBusy(true);
    const r = await save(
      "families",
      {
        name: info.name.trim(),
        address: info.address.trim(),
        city: info.city.trim(),
        area: info.area.trim(),
        cadence: info.cadence,
        emergency_name: info.emName.trim(),
        emergency_relationship: info.emRel.trim(),
        emergency_phone: info.emPhone.trim(),
        office_notes: info.notes.trim(),
      },
      f.id,
    );
    let problem = r.ok ? undefined : r.message;
    if (g) {
      if (info.gName.trim() !== g.name || info.phone.trim() !== g.phone) {
        const p = await save("profiles", { name: info.gName.trim(), phone: info.phone.trim() }, g.id);
        if (!p.ok) problem = p.message;
      }
      if (info.email.trim().toLowerCase() !== g.email) {
        const e = await updateEmail(g.id, info.email);
        if (!e.ok) problem = e.message;
      }
    }
    setBusy(false);
    if (problem) return toast("Some changes weren't saved", { body: problem, tone: "bad" });
    setEdit(false);
    toast("Family details saved", { body: "Logged in the change history." });
  };

  const invite = async (profileId: string, kind: "invite" | "reset", email: string) => {
    const r = await sendPasswordLink(profileId, kind);
    toast(r.ok ? (kind === "reset" ? "Reset link sent" : "Set-password email sent") : "Not sent", { body: r.ok ? `Emailed to ${email}` : r.message, tone: r.ok ? "good" : "bad" });
  };

  return (
    <>
      <Crumb>{`${f.name} family`}</Crumb>
      <PageHeader
        eyebrow={
          <span className="flex items-center gap-2 text-[13px] text-ink-muted">
            {f.status === "paused" ? (
              <Badge dot>Paused</Badge>
            ) : f.status === "ended" ? (
              <Badge tone="bad" dot>
                Service ended
              </Badge>
            ) : (
              <Badge tone="good" dot>
                Active
              </Badge>
            )}
            <span>Since {fmtDateYear(f.joined)}</span>
            <span>·</span>
            <span className="capitalize">{f.cadence} plan</span>
          </span>
        }
        title={`The ${f.name} family`}
        description={[f.address, f.city, f.area].filter(Boolean).join(", ") || "No address yet. Add it with Edit."}
        actions={
          <>
            <Button variant="outline" size="sm" href={`/messages?family=${f.id}`} linkAs={Link} icon={<MessageSquare className="size-4" />}>
              Message
            </Button>
            <Button
              variant="outline"
              size="sm"
              icon={<Pencil className="size-4" />}
              onClick={() => {
                setInfo(fresh());
                setEdit(true);
              }}
            >
              Edit
            </Button>
            <Menu
              trigger={({ toggle }) => <MoreButton onClick={toggle} />}
              items={[
                f.status === "paused" || f.status === "ended"
                  ? { label: "Resume service", icon: <Play />, onSelect: () => setStatus("active") }
                  : { label: "Pause service", icon: <Pause />, onSelect: () => setConfirm("pause") },
                ...(g ? [{ label: g.passwordSet ? "Send password reset" : "Resend set-password email", icon: g.passwordSet ? <KeyRound /> : <Mail />, onSelect: () => invite(g.id, g.passwordSet ? "reset" : "invite", g.email) }] : []),
                ...(f.status !== "ended" ? ["divider" as const, { label: "End service", icon: <AlertTriangle />, tone: "danger" as const, onSelect: () => setConfirm("end") }] : []),
              ]}
            />
          </>
        }
      />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="flex flex-col gap-4 lg:col-span-4">
          <Card>
            <CardHeader
              title="Parents"
              subtitle="Can sign in and receive the children"
              actions={
                <Button variant="ghost" size="xs" icon={<UserPlus />} onClick={() => setGuardianOpen(true)}>
                  Add
                </Button>
              }
            />
            <ul className="mt-4 flex flex-col gap-4">
              {f.guardians.map((p) => (
                <li key={p.id} className="flex items-center gap-3">
                  <Avatar seed={p.id} name={p.name} photo={p.photo} size={40} />
                  <div className="min-w-0 flex-1">
                    <p className="text-[14px] font-medium">
                      {p.name} {p.relationship !== "Parent" ? <span className="font-normal text-ink-muted">· {p.relationship}</span> : null}
                    </p>
                    <p className="truncate text-[13px] text-ink-muted">{p.email}</p>
                    <p className="text-[12px] text-ink-muted">
                      {p.passwordSet ? (p.lastActive ? `Last seen ${fmtWhen(p.lastActive)}` : "Password set") : p.invitedAt ? `Invited ${fmtWhen(p.invitedAt)}, not signed in yet` : "Not invited yet"}
                    </p>
                  </div>
                  <Menu
                    trigger={({ toggle }) => <MoreButton onClick={toggle} />}
                    items={[
                      ...(p.phone ? [{ label: `Call ${p.phone}`, icon: <Phone />, onSelect: () => (window.location.href = `tel:${p.phone}`) }] : []),
                      { label: p.passwordSet ? "Send password reset" : "Send set-password email", icon: <KeyRound />, onSelect: () => invite(p.id, p.passwordSet ? "reset" : "invite", p.email) },
                      ...(f.guardians.length > 1 ? ["divider" as const, { label: "Remove from family", icon: <Trash2 />, tone: "danger" as const, onSelect: () => setRemoving(p.id) }] : []),
                    ]}
                  />
                </li>
              ))}
              {!f.guardians.length ? <li className="text-[14px] text-ink-muted">No parent on this account yet.</li> : null}
            </ul>
          </Card>
          <Card>
            <CardHeader title="Account" />
            <div className="mt-2">
              {d.owner ? <Row label="Balance" value={<span className={balance > 0 ? "text-bad" : undefined}>{money(balance)}</span>} /> : null}
              <Row label="Plan" value={<span className="capitalize">{f.cadence} · {f.cadence === "weekly" ? "due Fridays" : "due 2nd Friday"}</span>} />
              {g?.phone ? <Row label="Phone" value={g.phone} /> : null}
              <Row
                label="Sign-in"
                value={
                  <span className="inline-flex items-center gap-1.5">
                    <ShieldCheck className="size-4 text-good" /> Password + email code
                  </span>
                }
              />
            </div>
            {f.officeNotes ? <p className="mt-3 rounded-xl bg-raised p-3 text-[13px] text-ink-soft">{f.officeNotes}</p> : null}
          </Card>
          <Card>
            <CardHeader title="Emergency contact" icon={<UserCheck className="size-4" />} />
            {f.emergency.name ? (
              <>
                <p className="mt-3 text-[14px] font-medium">{f.emergency.name}</p>
                <p className="text-[13px] text-ink-muted">{[f.emergency.relationship, f.emergency.phone].filter(Boolean).join(" · ")}</p>
              </>
            ) : (
              <p className="mt-3 text-[14px] text-ink-muted">None on file. Add one with Edit.</p>
            )}
          </Card>
          {kids.length ? (
            <Card>
              <CardHeader title="Who can receive each child" subtitle="What the driver sees at the door" />
              <Tree
                className="mt-3"
                nodes={kids.map((k) => ({
                  id: k.id,
                  icon: <Avatar seed={k.id} name={k.first} photo={k.photo} size={24} />,
                  title: k.first,
                  detail: k.dropOffAlone ? "OK without an adult" : d.getRoute(k.pmRouteId)?.name,
                  children: [
                    ...f.guardians.map((x) => ({ id: `${k.id}-${x.id}`, icon: <Avatar seed={x.id} name={x.name} photo={x.photo} size={20} />, title: x.name, detail: x.relationship })),
                    ...k.approvedAdults.map((a) => ({ id: `${k.id}-${a.id}`, icon: <Avatar seed={a.id} name={a.name} photo={a.photo} size={20} />, title: a.name, detail: a.relationship, meta: `added ${fmtDate(a.addedOn)}` })),
                  ],
                }))}
              />
            </Card>
          ) : null}
        </div>

        <div className="lg:col-span-8">
          <div className="mb-4 flex items-center justify-between gap-3">
            <Tabs
              value={tab}
              onChange={setTab}
              options={[
                { value: "children", label: "Children", count: kids.length },
                ...(d.owner ? [{ value: "billing" as const, label: "Bills", count: bills.length }] : []),
                { value: "activity", label: "Activity" },
              ]}
            />
            {tab === "children" && kids.length ? (
              <Button variant="ink" size="sm" icon={<Plus className="size-4" />} onClick={() => setChildSheet({ open: true })}>
                Add child
              </Button>
            ) : null}
          </div>
          {tab === "children" ? (
            kids.length ? (
              <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
                {kids.map((c) => (
                  <ChildCard key={c.id} c={c} onEdit={() => setChildSheet({ open: true, child: c })} />
                ))}
              </div>
            ) : (
              <Card>
                <EmptyState
                  title="No children yet"
                  body="Add each child with their school, days and routes."
                  action={
                    <Button variant="ink" size="sm" icon={<Plus className="size-4" />} onClick={() => setChildSheet({ open: true })}>
                      Add child
                    </Button>
                  }
                />
              </Card>
            )
          ) : tab === "billing" ? (
            <Card flush>
              <DataTable
                rows={bills}
                rowKey={(i) => i.id}
                empty={<EmptyState title="No bills yet" body={`Bills are made automatically ${f.cadence === "weekly" ? "each Monday for the next week" : "on the 1st of each month"}.`} />}
                columns={[
                  { key: "num", header: "Bill", cell: (i) => <span className="font-mono text-[13px]">{i.number}</span> },
                  { key: "period", header: "Period", cell: (i) => i.periodLabel },
                  { key: "due", header: "Due", cell: (i) => <span className="text-ink-soft">{fmtDate(i.due)}</span>, hideBelow: "sm" },
                  { key: "total", header: "Total", align: "right", cell: (i) => <span className="font-mono tabular">{money(i.total)}</span> },
                  { key: "owed", header: "Owed", align: "right", cell: (i) => <span className="font-mono tabular text-ink-muted">{owed(i) ? money(owed(i)) : "Paid"}</span>, hideBelow: "md" },
                  { key: "status", header: "Status", align: "right", cell: (i) => <StatusBadge map={invoiceStatus} value={i.status} /> },
                ]}
              />
              <div className="border-t border-line px-5 py-4">
                <p className="text-[13px] font-medium text-ink-muted">Payments</p>
                {d.paymentsOf(id).length ? (
                  <ul className="mt-2 divide-y divide-line">
                    {d.paymentsOf(id).map((p) => (
                      <li key={p.id} className="flex items-center justify-between py-2.5 text-[14px]">
                        <span>
                          {methodLabel[p.method]}{" "}
                          <span className="text-ink-muted">
                            {p.reference ? `· ${p.reference} ` : ""}
                            {p.recordedBy ? `· recorded by ${p.recordedBy}` : ""}
                          </span>
                        </span>
                        <span className="flex items-center gap-4">
                          <span className="text-ink-muted">{fmtWhen(p.receivedAt)}</span>
                          <span className="font-mono tabular">{money(p.amount)}</span>
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-2 text-[14px] text-ink-muted">No payments recorded yet.</p>
                )}
              </div>
            </Card>
          ) : (
            <Card>
              {activity.length ? (
                <ul className="flex flex-col">
                  {activity.slice(0, 60).map((e) => (
                    <li key={e.id} className="flex gap-3 border-b border-line py-3 last:border-0">
                      <span className="mt-2 size-1.5 shrink-0 rounded-full bg-ink-muted" />
                      <div className="min-w-0 flex-1 text-[14px]">
                        <p>
                          <span className="font-medium">{e.who}</span> <span className="text-ink-soft">{e.action.toLowerCase()}</span> {e.target}
                        </p>
                        {e.detail ? <p className="text-[13px] text-ink-muted">{e.detail}</p> : null}
                      </div>
                      <span className="whitespace-nowrap font-mono text-[12px] text-ink-muted">{fmtWhen(e.at)}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <EmptyState title="No activity yet" body="Changes to this family and its children show up here." />
              )}
            </Card>
          )}
        </div>
      </div>

      <ChildSheet key={childSheet.key} open={childSheet.open} child={childSheet.child} familyId={f.id} lastName={f.name} onClose={() => setChildSheet({ open: false })} />

      <Dialog
        open={confirm !== null}
        onClose={() => setConfirm(null)}
        size="sm"
        icon={confirm === "end" ? <AlertTriangle className="size-5" /> : <Pause className="size-5" />}
        title={confirm === "end" ? `End service for the ${f.name} family?` : `Pause service for the ${f.name} family?`}
        description={
          confirm === "end"
            ? "The children come off their routes and no new bills are made. Past bills and history stay. The parents can still sign in to see them."
            : "The children come off their routes and no new bills are made until you resume. The parents can still sign in."
        }
        footer={
          <>
            <Button variant="soft" size="sm" onClick={() => setConfirm(null)}>
              Cancel
            </Button>
            <Button variant={confirm === "end" ? "danger" : "ink"} size="sm" disabled={busy} onClick={() => setStatus(confirm === "end" ? "ended" : "paused")}>
              {confirm === "end" ? "End service" : "Pause service"}
            </Button>
          </>
        }
      >
        {kids.length || (d.owner && balance > 0) ? (
          <p className="text-[14px] text-ink-soft">
            {kids.length ? `${kids.map((k) => k.first).join(" and ")} ${kids.length === 1 ? "is" : "are"} on a ${f.cadence} plan. ` : ""}
            {d.owner && balance > 0 ? `The open balance of ${money(balance)} stays on the account.` : ""}
          </p>
        ) : null}
      </Dialog>

      <Dialog
        open={removing !== null}
        onClose={() => setRemoving(null)}
        size="sm"
        icon={<Trash2 className="size-5" />}
        title="Remove this parent?"
        description="They can no longer sign in to see this family. The other parents are not affected."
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
                const r = await removeGuardian(f.id, removing);
                setBusy(false);
                setRemoving(null);
                toast(r.ok ? "Parent removed" : "Not removed", { body: r.ok ? undefined : r.message, tone: r.ok ? "good" : "bad" });
              }}
            >
              Remove
            </Button>
          </>
        }
      />

      <Dialog
        open={guardianOpen}
        onClose={() => setGuardianOpen(false)}
        icon={<UserPlus className="size-5" />}
        title="Add a parent or guardian"
        description="They get their own sign-in and can receive the children. We'll email them a set-password link."
        footer={
          <>
            <Button variant="soft" size="sm" onClick={() => setGuardianOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="ink"
              size="sm"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                const r = await addGuardian(f.id, ng);
                setBusy(false);
                if (!r.ok) return setGErr(r.message);
                setGErr(undefined);
                setGuardianOpen(false);
                toast(`${ng.name.trim()} added`, { body: `Set-password email sent to ${ng.email.trim()}` });
                setNg({ name: "", email: "", phone: "", relationship: "Parent" });
              }}
            >
              {busy ? "Adding…" : "Add and invite"}
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-3">
          <Field label="Full name" value={ng.name} onChange={(e) => setNg((x) => ({ ...x, name: e.target.value }))} />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="Email" type="email" value={ng.email} onChange={(e) => setNg((x) => ({ ...x, email: e.target.value }))} />
            <Field label="Phone" type="tel" value={ng.phone} onChange={(e) => setNg((x) => ({ ...x, phone: e.target.value }))} />
          </div>
          <Field label="Relationship" hint="Parent, grandparent, guardian" value={ng.relationship} onChange={(e) => setNg((x) => ({ ...x, relationship: e.target.value }))} />
          {gErr ? <p className="text-[13px] font-medium text-bad">{gErr}</p> : null}
        </div>
      </Dialog>

      <Sheet
        open={edit}
        onClose={() => setEdit(false)}
        icon={<Pencil className="size-5" />}
        title={`Edit the ${f.name} family`}
        description="Address changes can move the children to a different route. Check Routes after saving."
        footer={
          <>
            <Button variant="soft" size="sm" onClick={() => setEdit(false)}>
              Cancel
            </Button>
            <Button variant="ink" size="sm" disabled={busy} onClick={saveInfo}>
              {busy ? "Saving…" : "Save changes"}
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-3">
          <Field label="Family name" value={info.name} onChange={(e) => setInfo((x) => ({ ...x, name: e.target.value }))} />
          {g ? (
            <>
              <p className="mt-3 text-[13px] font-medium text-ink-muted">Main parent</p>
              <Field label="Name" value={info.gName} onChange={(e) => setInfo((x) => ({ ...x, gName: e.target.value }))} />
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Field label="Email" type="email" hint="They sign in with this" value={info.email} onChange={(e) => setInfo((x) => ({ ...x, email: e.target.value }))} />
                <Field label="Phone" type="tel" value={info.phone} onChange={(e) => setInfo((x) => ({ ...x, phone: e.target.value }))} />
              </div>
            </>
          ) : null}
          <p className="mt-3 text-[13px] font-medium text-ink-muted">Home</p>
          <Field label="Street address" value={info.address} onChange={(e) => setInfo((x) => ({ ...x, address: e.target.value }))} />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="City" value={info.city} onChange={(e) => setInfo((x) => ({ ...x, city: e.target.value }))} />
            <Field label="Area" hint="Used for announcements by area" value={info.area} onChange={(e) => setInfo((x) => ({ ...x, area: e.target.value }))} />
          </div>
          <p className="mt-3 text-[13px] font-medium text-ink-muted">Billing</p>
          <Select label="Plan" value={info.cadence} onChange={(e) => setInfo((x) => ({ ...x, cadence: e.target.value as typeof x.cadence }))}>
            <option value="weekly">Weekly, due Fridays for the next week</option>
            <option value="monthly">Monthly, due by the 2nd Friday</option>
          </Select>
          <p className="mt-3 text-[13px] font-medium text-ink-muted">Emergency contact</p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="Name" value={info.emName} onChange={(e) => setInfo((x) => ({ ...x, emName: e.target.value }))} />
            <Field label="Relationship" value={info.emRel} onChange={(e) => setInfo((x) => ({ ...x, emRel: e.target.value }))} />
          </div>
          <Field label="Phone" type="tel" value={info.emPhone} onChange={(e) => setInfo((x) => ({ ...x, emPhone: e.target.value }))} />
          <p className="mt-3 text-[13px] font-medium text-ink-muted">Office notes</p>
          <Field label="Only the office sees this" value={info.notes} onChange={(e) => setInfo((x) => ({ ...x, notes: e.target.value }))} />
        </div>
      </Sheet>
    </>
  );
}
