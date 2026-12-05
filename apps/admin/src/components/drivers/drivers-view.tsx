"use client";

import { useMemo, useState } from "react";
import { Check, Download, Plus, UserRound, X } from "lucide-react";
import { addDays, daysBetween, fmtDate, fmtDay, fmtTime, mondayOf, type TimeOff } from "@rhk/data";
import { useData } from "@rhk/data/context";
import { save } from "@rhk/data/actions";
import { createDriver } from "@rhk/data/office-actions";
import { Avatar } from "@rhk/ui/components/avatar";
import { Badge } from "@rhk/ui/components/badge";
import { EmptyState } from "@rhk/ui/components/blocks";
import { Button } from "@rhk/ui/components/button";
import { Card, CardHeader } from "@rhk/ui/components/card";
import { SegmentBar } from "@rhk/ui/components/charts";
import { Select } from "@rhk/ui/components/controls";
import { Dialog } from "@rhk/ui/components/dialog";
import { Field } from "@rhk/ui/components/field";
import { Segmented, Tabs } from "@rhk/ui/components/segmented";
import { DataTable } from "@rhk/ui/components/table";
import { toast } from "@rhk/ui/components/toast";
import { downloadCsv } from "@rhk/ui/lib/download";
import { PageHeader } from "@rhk/ui/shell/app-shell";

function TimeOffRow({ t }: { t: TimeOff }) {
  const d = useData();
  const drv = d.getDriver(t.driverId);
  const [cover, setCover] = useState("");
  const [busy, setBusy] = useState(false);
  const decide = async (status: "approved" | "declined") => {
    setBusy(true);
    const r = await save("time_off", { status, cover_id: status === "approved" ? cover || null : null, decided_by: d.me.id, decided_at: new Date().toISOString() }, t.id);
    setBusy(false);
    toast(r.ok ? (status === "approved" ? "Time off approved" : "Time off declined") : "Not saved", { body: r.ok ? (status === "approved" && cover ? `${d.getDriver(cover)?.name} covers the runs.` : undefined) : r.message, tone: r.ok ? "good" : "bad" });
  };
  if (!drv) return null;
  const others = d.drivers.filter((x) => x.id !== drv.id && x.active);
  return (
    <li className="flex flex-wrap items-center gap-3 border-b border-line px-5 py-4 last:border-0">
      <Avatar seed={drv.id} name={drv.name} photo={drv.photo} size={34} />
      <div className="min-w-0 flex-1">
        <p className="text-[14px] font-medium">
          {drv.name} <span className="font-normal text-ink-muted">· {t.from === t.to ? fmtDay(t.from) : `${fmtDate(t.from)} – ${fmtDate(t.to)}`}</span>
        </p>
        <p className="text-[13px] text-ink-muted">
          {t.reason || "No reason given"}
          {t.coverId ? ` · covered by ${d.getDriver(t.coverId)?.name ?? "another driver"}` : ""}
        </p>
      </div>
      {t.status === "pending" ? (
        <div className="flex flex-wrap items-center gap-2">
          <select aria-label="Who covers" value={cover} onChange={(e) => setCover(e.target.value)} className="h-8 rounded-lg border border-line bg-card px-2 text-[13px]">
            <option value="">No cover</option>
            {others.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name} covers
              </option>
            ))}
          </select>
          <Button variant="soft" size="xs" icon={<X />} disabled={busy} onClick={() => decide("declined")}>
            Decline
          </Button>
          <Button variant="ink" size="xs" icon={<Check />} disabled={busy} onClick={() => decide("approved")}>
            Approve
          </Button>
        </div>
      ) : (
        <Badge tone={t.status === "approved" ? "good" : "neutral"} dot>
          {t.status === "approved" ? "Approved" : "Declined"}
        </Badge>
      )}
    </li>
  );
}

type Period = "this" | "last" | "two";

export function DriversView() {
  const d = useData();
  const { drivers, shifts, timeOff, courses, vans, today } = d;
  const [tab, setTab] = useState<"team" | "timeoff" | "hours">("team");
  const [invite, setInvite] = useState(false);
  const [period, setPeriod] = useState<Period>("this");
  const [who, setWho] = useState("");
  const [nd, setNd] = useState({ name: "", email: "", phone: "", vanId: "", license: "", expires: "" });
  const [err, setErr] = useState<string>();
  const [busy, setBusy] = useState(false);

  const monday = mondayOf(today);
  const range: [string, string] = period === "this" ? [monday, addDays(monday, 6)] : period === "last" ? [addDays(monday, -7), addDays(monday, -1)] : [addDays(monday, -7), addDays(monday, 6)];
  const [from, to] = range;
  const inRange = useMemo(() => shifts.filter((s) => s.date >= from && s.date <= to && (!who || s.driverId === who)).sort((a, b) => b.in.localeCompare(a.in)), [shifts, from, to, who]);
  const weekHours = (id: string) => shifts.filter((s) => s.driverId === id && s.date >= monday).reduce((n, s) => n + s.hours, 0);
  const required = courses.filter((c) => c.status === "approved" && c.required);
  const done = (id: string) => required.filter((c) => c.completedBy.includes(id)).length;
  const totalHours = drivers.reduce((n, x) => n + weekHours(x.id), 0);

  const exportHours = () => {
    const rows: (string | number)[][] = [["Driver", "Date", "Run", "Route", "Clock in", "Clock out", "Hours", "Miles"]];
    for (const s of inRange) rows.push([d.getDriver(s.driverId)?.name ?? "", s.date, s.slot === "am" ? "Morning" : "Afternoon", d.getRoute(s.routeId)?.name ?? "", fmtTime(s.in), s.out ? fmtTime(s.out) : "", s.hours.toFixed(2), s.miles != null ? s.miles : ""]);
    downloadCsv(`rhk-driver-hours-${range[0]}-to-${range[1]}.csv`, rows.map((r) => r.map(String)));
    toast("Hours exported", { body: `${inRange.length} runs, ${fmtDate(range[0])} – ${fmtDate(range[1])}` });
  };

  const add = async () => {
    setBusy(true);
    const r = await createDriver({ name: nd.name, email: nd.email, phone: nd.phone, vanId: nd.vanId || null, licenseNumber: nd.license, licenseExpires: nd.expires || null });
    setBusy(false);
    if (!r.ok) return setErr(r.message);
    setInvite(false);
    setErr(undefined);
    toast(`${nd.name.trim()} added`, { body: `Set-password email sent to ${nd.email.trim()}` });
    setNd({ name: "", email: "", phone: "", vanId: "", license: "", expires: "" });
  };

  return (
    <>
      <PageHeader
        title="Drivers"
        description={drivers.length ? `${drivers.length} ${drivers.length === 1 ? "driver" : "drivers"} · ${totalHours.toFixed(1)} hours this week · drivers clock in and out for each run.` : "Add each driver. They get an email to set a password and use the driver app on their phone."}
        actions={
          <>
            {drivers.length ? (
              <Button variant="outline" size="sm" icon={<Download className="size-4" />} onClick={exportHours}>
                Export hours (CSV)
              </Button>
            ) : null}
            <Button variant="ink" size="sm" icon={<Plus className="size-4" />} onClick={() => setInvite(true)}>
              Add driver
            </Button>
          </>
        }
      />
      <Tabs
        className="mb-5"
        value={tab}
        onChange={setTab}
        options={[
          { value: "team", label: "Team", count: drivers.length },
          { value: "timeoff", label: "Time off", count: timeOff.filter((t) => t.status === "pending").length },
          { value: "hours", label: "Hours" },
        ]}
      />
      {tab === "team" ? (
        <Card flush>
          <DataTable
            rows={drivers}
            empty={
              <EmptyState
                icon={<UserRound />}
                title="No drivers yet"
                body="Add a driver and they get an email to set a password."
                action={
                  <Button variant="ink" size="sm" icon={<Plus className="size-4" />} onClick={() => setInvite(true)}>
                    Add driver
                  </Button>
                }
              />
            }
            rowKey={(x) => x.id}
            href={(x) => `/drivers/${x.id}`}
            columns={[
              {
                key: "name",
                header: "Driver",
                sort: (x) => x.name,
                cell: (x) => (
                  <span className="flex items-center gap-3">
                    <Avatar seed={x.id} name={x.name} photo={x.photo} size={32} />
                    <span>
                      <span className="block font-medium">{x.name}</span>
                      <span className="block text-[13px] text-ink-muted">{x.phone || x.email}</span>
                    </span>
                  </span>
                ),
              },
              { key: "van", header: "Van", cell: (x) => (d.getVan(x.vanId) ? d.getVan(x.vanId)!.name : <Badge tone="lilac">No van</Badge>), hideBelow: "sm" },
              {
                key: "status",
                header: "Account",
                cell: (x) => (!x.active ? <Badge>Turned off</Badge> : x.passwordSet ? <Badge tone="good" dot>Active</Badge> : <Badge tone="warn" dot>Invited</Badge>),
                hideBelow: "md",
              },
              { key: "hours", header: "Hours this week", align: "right", sort: (x) => weekHours(x.id), cell: (x) => <span className="font-mono tabular">{weekHours(x.id).toFixed(1)}</span>, hideBelow: "md" },
              {
                key: "training",
                header: "Training",
                cell: (x) =>
                  required.length ? (
                    <span className="flex items-center gap-2.5">
                      <SegmentBar className="w-20" size="sm" value={done(x.id)} total={required.length} tone={done(x.id) === required.length ? "good" : "warn"} label="Courses done" />
                      <span className="font-mono text-[13px] text-ink-muted tabular">
                        {done(x.id)}/{required.length}
                      </span>
                    </span>
                  ) : (
                    <span className="text-ink-muted">No courses</span>
                  ),
                hideBelow: "lg",
              },
              {
                key: "license",
                header: "License",
                align: "right",
                cell: (x) =>
                  !x.licenseExpires ? (
                    <span className="text-ink-muted">Not on file</span>
                  ) : daysBetween(today, x.licenseExpires) < 60 ? (
                    <Badge tone={daysBetween(today, x.licenseExpires) < 0 ? "bad" : "warn"}>{daysBetween(today, x.licenseExpires) < 0 ? "Expired" : "Renew by"} {fmtDate(x.licenseExpires)}</Badge>
                  ) : (
                    <span className="text-ink-muted">{fmtDate(x.licenseExpires)}</span>
                  ),
                hideBelow: "xl",
              },
            ]}
          />
        </Card>
      ) : tab === "timeoff" ? (
        <Card flush>
          {timeOff.length ? (
            <ul>
              {[...timeOff]
                .sort((a, b) => Number(b.status === "pending") - Number(a.status === "pending") || b.from.localeCompare(a.from))
                .map((t) => (
                  <TimeOffRow key={t.id} t={t} />
                ))}
            </ul>
          ) : (
            <EmptyState title="No time-off requests" body="Drivers ask for time off in their app. Requests show up here to approve, with a driver to cover." />
          )}
        </Card>
      ) : (
        <Card flush>
          <div className="flex flex-wrap items-center justify-between gap-3 p-5">
            <CardHeader title="Hours" subtitle={`${fmtDate(range[0])} – ${fmtDate(range[1])} · per run`} />
            <div className="flex flex-wrap items-center gap-2">
              <select aria-label="Driver" value={who} onChange={(e) => setWho(e.target.value)} className="h-8 rounded-lg border border-line bg-card px-2 text-[13px]">
                <option value="">All drivers</option>
                {drivers.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.name}
                  </option>
                ))}
              </select>
              <Segmented
                size="sm"
                value={period}
                onChange={setPeriod}
                options={[
                  { value: "this", label: "This week" },
                  { value: "last", label: "Last week" },
                  { value: "two", label: "2 weeks" },
                ]}
              />
              <Button variant="outline" size="xs" icon={<Download />} onClick={exportHours} disabled={!inRange.length}>
                CSV
              </Button>
            </div>
          </div>
          <DataTable
            dense
            rows={inRange}
            empty={<EmptyState title="No shifts in this period" body="Shifts appear when drivers clock in and out of each run." />}
            rowKey={(s) => s.runId}
            columns={[
              { key: "driver", header: "Driver", cell: (s) => d.getDriver(s.driverId)?.name ?? "" },
              { key: "date", header: "Day", cell: (s) => fmtDay(s.date) },
              { key: "run", header: "Run", cell: (s) => (s.slot === "am" ? "Morning" : "Afternoon"), hideBelow: "sm" },
              { key: "in", header: "In", cell: (s) => <span className="font-mono tabular">{fmtTime(s.in)}</span> },
              { key: "out", header: "Out", cell: (s) => (s.out ? <span className="font-mono tabular">{fmtTime(s.out)}</span> : <Badge tone="info" dot>On the clock</Badge>) },
              { key: "miles", header: "Miles", align: "right", cell: (s) => <span className="font-mono tabular">{s.miles != null ? s.miles : "–"}</span>, hideBelow: "sm" },
              { key: "hours", header: "Hours", align: "right", cell: (s) => <span className="font-mono tabular">{s.out ? s.hours.toFixed(2) : "–"}</span> },
            ]}
          />
          {inRange.length ? (
            <p className="border-t border-line px-5 py-3 text-right text-[13px] text-ink-muted">
              Total <span className="font-mono text-ink tabular">{inRange.reduce((n, s) => n + s.hours, 0).toFixed(2)}</span> hours
            </p>
          ) : null}
        </Card>
      )}

      <Dialog
        open={invite}
        onClose={() => setInvite(false)}
        icon={<Plus className="size-5" />}
        title="Add a driver"
        description="They'll get an email to set a password and use the driver app."
        footer={
          <>
            <Button variant="soft" size="sm" onClick={() => setInvite(false)}>
              Cancel
            </Button>
            <Button variant="ink" size="sm" onClick={add} disabled={busy}>
              {busy ? "Sending…" : "Send invite"}
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-3">
          <Field label="Full name" value={nd.name} onChange={(e) => setNd((x) => ({ ...x, name: e.target.value }))} />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="Email" type="email" value={nd.email} onChange={(e) => setNd((x) => ({ ...x, email: e.target.value }))} />
            <Field label="Phone" type="tel" value={nd.phone} onChange={(e) => setNd((x) => ({ ...x, phone: e.target.value }))} />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Select label="Van" value={nd.vanId} onChange={(e) => setNd((x) => ({ ...x, vanId: e.target.value }))}>
              <option value="">{vans.length ? "No van (substitute)" : "No vans yet"}</option>
              {vans.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name}
                </option>
              ))}
            </Select>
            <Field label="License expires" type="date" value={nd.expires} onChange={(e) => setNd((x) => ({ ...x, expires: e.target.value }))} />
          </div>
          <Field label="License number (optional)" value={nd.license} onChange={(e) => setNd((x) => ({ ...x, license: e.target.value }))} />
          {required.length ? <p className="rounded-xl bg-raised px-4 py-3 text-[13px] text-ink-soft">Required courses show in their app. They can&apos;t start a route until the check-on course is done.</p> : null}
          {err ? <p className="text-[13px] font-medium text-bad">{err}</p> : null}
        </div>
      </Dialog>
    </>
  );
}
