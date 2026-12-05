"use client";

import Link from "next/link";
import { useState } from "react";
import { CheckCircle2, Circle, Clock3, Gauge, GraduationCap, KeyRound, MessageSquare, Pencil, Phone, Power, Route as RouteIcon, UserRound } from "lucide-react";
import { addDays, fmtDate, fmtDateYear, fmtWhen, mondayOf, weekdayOf, weekdayShort, WEEKDAYS } from "@rhk/data";
import { useData } from "@rhk/data/context";
import { save } from "@rhk/data/actions";
import { sendPasswordLink, setActive, updateEmail } from "@rhk/data/office-actions";
import { Avatar } from "@rhk/ui/components/avatar";
import { Badge, Delta } from "@rhk/ui/components/badge";
import { EmptyState, Stat } from "@rhk/ui/components/blocks";
import { Button } from "@rhk/ui/components/button";
import { Card, CardHeader, MoreButton, Row } from "@rhk/ui/components/card";
import { BarChart } from "@rhk/ui/components/charts";
import { Menu, Select } from "@rhk/ui/components/controls";
import { Dialog } from "@rhk/ui/components/dialog";
import { Field } from "@rhk/ui/components/field";
import { toast } from "@rhk/ui/components/toast";
import { Crumb, PageHeader } from "@rhk/ui/shell/app-shell";

export function DriverDetail({ id }: { id: string }) {
  const d = useData();
  const drv = d.getDriver(id);
  const [edit, setEdit] = useState(false);
  const [busy, setBusy] = useState(false);
  const [f, setF] = useState({ name: "", email: "", phone: "", vanId: "", license: "", expires: "", status: "active" });

  if (!drv) {
    return (
      <Card>
        <EmptyState
          icon={<UserRound />}
          title="Driver not found"
          action={
            <Button href="/drivers" linkAs={Link} variant="outline" size="sm">
              All drivers
            </Button>
          }
        />
      </Card>
    );
  }

  const van = d.getVan(drv.vanId);
  const rts = d.routesFor(id);
  const monday = mondayOf(d.today);
  const mine = d.shifts.filter((s) => s.driverId === id);
  const thisWeek = mine.filter((s) => s.date >= monday);
  const lastWeek = mine.filter((s) => s.date >= addDays(monday, -7) && s.date < monday);
  const hours = (list: typeof mine) => list.reduce((n, s) => n + s.hours, 0);
  const miles = thisWeek.reduce((n, s) => n + (s.miles ?? 0), 0);
  const days = WEEKDAYS.map((w) => ({ label: weekdayShort[w], value: thisWeek.filter((s) => weekdayOf(s.date) === w).reduce((n, s) => n + s.hours, 0) }));
  const visible = d.courses.filter((c) => c.status === "approved");
  const required = visible.filter((c) => c.required);
  const doneCount = required.filter((c) => c.completedBy.includes(id)).length;
  const myTimeOff = d.timeOff.filter((t) => t.driverId === id && t.status !== "declined" && t.to >= d.today);

  const open = () => {
    setF({ name: drv.name, email: drv.email, phone: drv.phone, vanId: drv.vanId ?? "", license: drv.licenseNumber, expires: drv.licenseExpires ?? "", status: drv.status });
    setEdit(true);
  };
  const submit = async () => {
    setBusy(true);
    const a = await save("profiles", { name: f.name.trim(), phone: f.phone.trim() }, drv.id);
    const b = await save("drivers", { van_id: f.vanId || null, license_number: f.license.trim(), license_expires: f.expires || null, status: f.status }, drv.id);
    const c = f.email.trim().toLowerCase() !== drv.email ? await updateEmail(drv.id, f.email) : { ok: true as const };
    setBusy(false);
    const problem = [a, b, c].find((x) => !x.ok) as { ok: false; message: string } | undefined;
    if (problem) return toast("Some changes weren't saved", { body: problem.message, tone: "bad" });
    setEdit(false);
    toast("Driver saved");
  };

  return (
    <>
      <Crumb>{drv.name}</Crumb>
      <PageHeader
        eyebrow={
          <span className="flex items-center gap-2">
            <Avatar seed={drv.id} name={drv.name} photo={drv.photo} size={28} />
            {!drv.active ? (
              <Badge>Turned off</Badge>
            ) : !drv.passwordSet ? (
              <Badge tone="warn" dot>
                Invited
              </Badge>
            ) : (
              <Badge tone={drv.status === "substitute" ? "lilac" : drv.status === "off" ? "neutral" : "good"} dot>
                {drv.status === "substitute" ? "Substitute" : drv.status === "off" ? "Off" : "Active"}
              </Badge>
            )}
          </span>
        }
        title={drv.name}
        description={`${van ? `${van.name}${van.plate ? ` · ${van.plate}` : ""}` : "No regular van"} · with us since ${fmtDateYear(drv.since)}`}
        actions={
          <>
            {drv.phone ? (
              <Button variant="outline" size="sm" href={`tel:${drv.phone}`} icon={<Phone className="size-4" />}>
                Call
              </Button>
            ) : null}
            <Button variant="outline" size="sm" icon={<Pencil className="size-4" />} onClick={open}>
              Edit
            </Button>
            <Button variant="ink" size="sm" href={`/messages?driver=${drv.id}`} linkAs={Link} icon={<MessageSquare className="size-4" />}>
              Message
            </Button>
            <Menu
              trigger={({ toggle }) => <MoreButton onClick={toggle} />}
              items={[
                {
                  label: drv.passwordSet ? "Send password reset" : "Resend set-password email",
                  icon: <KeyRound />,
                  onSelect: async () => {
                    const r = await sendPasswordLink(drv.id, drv.passwordSet ? "reset" : "invite");
                    toast(r.ok ? "Email sent" : "Not sent", { body: r.ok ? `To ${drv.email}` : r.message, tone: r.ok ? "good" : "bad" });
                  },
                },
                "divider",
                {
                  label: drv.active ? "Turn off account" : "Turn account back on",
                  icon: <Power />,
                  tone: drv.active ? "danger" : undefined,
                  onSelect: async () => {
                    const r = await setActive(drv.id, !drv.active);
                    toast(r.ok ? (drv.active ? "Account turned off" : "Account back on") : "Not changed", { body: r.ok ? (drv.active ? "They're signed out and can't sign in." : undefined) : r.message, tone: r.ok ? "good" : "bad" });
                  },
                },
              ]}
            />
          </>
        }
      />
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <Card className="lg:col-span-3">
          <Stat icon={<Clock3 />} iconTone="blue" label="Hours this week" value={hours(thisWeek).toFixed(1)} unit="h" size="lg" delta={lastWeek.length ? <Delta value={Math.round((hours(thisWeek) - hours(lastWeek)) * 10) / 10} suffix="h" /> : undefined} note={lastWeek.length ? "vs last week" : "No runs last week"} />
        </Card>
        <Card className="lg:col-span-3">
          <Stat icon={<RouteIcon />} iconTone="green" label="Runs this week" value={thisWeek.length} size="lg" note={`${thisWeek.filter((s) => s.out).length} clocked out`} />
        </Card>
        <Card className="lg:col-span-3">
          <Stat icon={<Gauge />} iconTone="orange" label="Miles this week" value={miles.toFixed(0)} unit="mi" size="lg" note="From start and end odometer" />
        </Card>
        <Card className="lg:col-span-3">
          <Stat icon={<GraduationCap />} iconTone="violet" label="Training" value={required.length ? `${doneCount}/${required.length}` : "–"} size="lg" note={!required.length ? "No required courses" : doneCount === required.length ? "All courses done" : "Courses still open"} />
        </Card>

        <Card className="lg:col-span-7">
          <CardHeader title="Hours by day" subtitle={`This week, from ${fmtDate(monday)}`} actions={<span className="font-mono text-[12px] text-ink-muted">Hours</span>} />
          {thisWeek.length ? <BarChart className="mt-8" height={180} data={days} format={(v) => `${v.toFixed(2)} h`} /> : <EmptyState title="No runs yet this week" body="Hours appear when the driver clocks in." />}
        </Card>
        <Card className="lg:col-span-5">
          <CardHeader title="Details" />
          <div className="mt-2">
            <Row label="Phone" value={drv.phone || "Not set"} />
            <Row label="Email" value={drv.email} />
            {drv.licenseNumber ? <Row label="License" value={drv.licenseNumber} /> : null}
            <Row label="License expires" value={drv.licenseExpires ? fmtDate(drv.licenseExpires) : "Not on file"} />
            <Row label="Routes" value={rts.length ? rts.map((r) => r.name).join(", ") : "Covers when needed"} />
            <Row label="Time off" value={myTimeOff.length ? myTimeOff.map((t) => `${fmtDate(t.from)}${t.to !== t.from ? `–${fmtDate(t.to)}` : ""}${t.status === "pending" ? " (asked)" : ""}`).join(", ") : "None booked"} />
            <Row label="Last seen" value={drv.lastActive ? fmtWhen(drv.lastActive) : "Not signed in yet"} />
          </div>
        </Card>
        <Card className="lg:col-span-12">
          <CardHeader title="Training" subtitle="Drafted by us, approved by the owner" />
          {visible.length ? (
            <ul className="mt-4 grid grid-cols-1 gap-2 md:grid-cols-2">
              {visible.map((c) => {
                const done = c.completedBy.includes(id);
                return (
                  <li key={c.id} className="flex items-start gap-3 rounded-xl border border-line px-4 py-3">
                    {done ? <CheckCircle2 className="mt-0.5 size-5 text-good" /> : <Circle className="mt-0.5 size-5 text-ink-muted" />}
                    <div className="min-w-0 flex-1">
                      <p className="text-[14px] font-medium">{c.title}</p>
                      <p className="mt-0.5 flex items-center gap-1.5 text-[13px] text-ink-muted">
                        <Clock3 className="size-3.5" /> {c.minutes} min · {c.lessons.length} lessons {c.required ? "· required" : ""}
                      </p>
                    </div>
                    {done ? <Badge tone="good">Done</Badge> : <Badge>To do</Badge>}
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="mt-3 text-[14px] text-ink-muted">No approved courses yet. Approve them in Settings, Training.</p>
          )}
        </Card>
      </div>

      <Dialog
        open={edit}
        onClose={() => setEdit(false)}
        icon={<Pencil className="size-5" />}
        title={`Edit ${drv.name}`}
        footer={
          <>
            <Button variant="soft" size="sm" onClick={() => setEdit(false)}>
              Cancel
            </Button>
            <Button variant="ink" size="sm" onClick={submit} disabled={busy}>
              {busy ? "Saving…" : "Save"}
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-3">
          <Field label="Full name" value={f.name} onChange={(e) => setF((x) => ({ ...x, name: e.target.value }))} />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="Email" type="email" hint="They sign in with this" value={f.email} onChange={(e) => setF((x) => ({ ...x, email: e.target.value }))} />
            <Field label="Phone" type="tel" value={f.phone} onChange={(e) => setF((x) => ({ ...x, phone: e.target.value }))} />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Select label="Van" value={f.vanId} onChange={(e) => setF((x) => ({ ...x, vanId: e.target.value }))}>
              <option value="">No van (substitute)</option>
              {d.vans.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name}
                </option>
              ))}
            </Select>
            <Select label="Status" value={f.status} onChange={(e) => setF((x) => ({ ...x, status: e.target.value }))}>
              <option value="active">Active</option>
              <option value="substitute">Substitute</option>
              <option value="off">Off</option>
            </Select>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="License number" value={f.license} onChange={(e) => setF((x) => ({ ...x, license: e.target.value }))} />
            <Field label="License expires" type="date" value={f.expires} onChange={(e) => setF((x) => ({ ...x, expires: e.target.value }))} />
          </div>
        </div>
      </Dialog>
    </>
  );
}
