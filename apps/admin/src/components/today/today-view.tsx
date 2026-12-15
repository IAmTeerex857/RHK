"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { AlertTriangle, ArrowRight, BadgeDollarSign, CalendarClock, ChevronRight, Download, FileText, MapPinOff, Route as RouteIcon, ShieldAlert, UserRoundX, Users, Wrench } from "lucide-react";
import { addDays, dateOf, fmtClock, fmtDate, fmtDayLong, fmtTime, fmtWhen, money, mondayOf, owed, routeTone, runSignal, weekdayOf, weekdayShort, WEEKDAYS, type Run } from "@rhk/data";
import { useData } from "@rhk/data/context";
import { Avatar } from "@rhk/ui/components/avatar";
import { Badge, Delta, StatusDot } from "@rhk/ui/components/badge";
import { ActionRow, EmptyState, Stat } from "@rhk/ui/components/blocks";
import { Button } from "@rhk/ui/components/button";
import { Card, CardHeader } from "@rhk/ui/components/card";
import { BarChart, Heatmap, SegmentBar } from "@rhk/ui/components/charts";
import { downloadCsv } from "@rhk/ui/lib/download";
import { toast } from "@rhk/ui/components/toast";
import { Segmented } from "@rhk/ui/components/segmented";
import { PageHeader } from "@rhk/ui/shell/app-shell";
import { runTone } from "../routes/route-detail";

/** Minutes after a stop's planned time that still count as on time. */
const GRACE = 10;

const minutesOf = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
};
const clockOf = (ts: string) => {
  const t = new Date(ts).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "America/New_York" });
  return minutesOf(t);
};

export function TodayView() {
  const d = useData();
  const { today } = d;
  const nowSlot = new Date().toLocaleTimeString("en-GB", { hour: "2-digit", hour12: false, timeZone: "America/New_York" }) < "12" ? "am" : "pm";
  const [slot, setSlot] = useState<"am" | "pm">(nowSlot);

  /* drop-offs with a planned time, and whether they were on time */
  const dropoffs = useMemo(() => {
    const out: { date: string; routeId: string; late: boolean; minuteOfDay: number }[] = [];
    for (const run of d.runs) {
      const r = d.getRoute(run.routeId);
      if (!r) continue;
      for (const s of run.stops) {
        const stop = r.stops.find((x) => x.id === s.stopId);
        if (!stop?.time || !s.doneAt || !stop.childIds.length) continue;
        if (r.slot === "pm" && stop.kind === "school") continue;
        if (r.slot === "am" && stop.kind !== "school") continue;
        const m = clockOf(s.doneAt);
        out.push({ date: run.date, routeId: r.id, late: m > minutesOf(stop.time) + GRACE, minuteOfDay: m });
      }
    }
    return out;
  }, [d]);

  const monday = mondayOf(today);
  const week = dropoffs.filter((x) => x.date >= monday);
  const lastWeek = dropoffs.filter((x) => x.date >= addDays(monday, -7) && x.date < monday);
  const rate = (list: typeof dropoffs) => (list.length ? (list.filter((x) => !x.late).length / list.length) * 100 : null);
  const thisRate = rate(week);
  const lastRate = rate(lastWeek);

  const weekRuns = d.runs.filter((r) => r.date >= monday && r.date <= today);
  const rides = weekRuns.flatMap((r) => r.children);
  const given = rides.filter((c) => c.state === "on" || c.state === "off").length;
  const absent = rides.filter((c) => c.state === "absent").length;

  const todays = d.todayRuns
    .map((run) => ({ run, route: d.getRoute(run.routeId)! }))
    .filter((x) => x.route)
    .sort((a, b) => a.route.number - b.route.number);
  const shown = todays.filter((x) => x.route.slot === slot);

  const lateRun = todays.find((x) => x.run.status === "running" && x.run.lateMinutes > 0);
  const quiet = todays.filter((x) => x.run.status === "running" && x.run.quietAlertedAt);
  const held = todays.flatMap((x) => x.run.children.filter((c) => c.state === "held").map((c) => ({ ...c, route: x.route })));

  const waitingApps = d.applications.filter((a) => a.status === "submitted");
  const feePaid = d.applications.filter((a) => a.status === "fee_paid");
  const pending = d.changeRequests.filter((c) => c.status === "pending");
  const pendingTimeOff = d.timeOff.filter((t) => t.status === "pending");
  const overdue = d.invoices.filter((i) => i.status === "overdue");
  const overdueTotal = overdue.reduce((s, i) => s + owed(i), 0);
  const fees = d.absences.filter((a) => a.late && !a.feeWaived && !a.invoiced && a.reportedBy === "parent");
  const vansDue = d.vans.filter((v) => v.status === "inspection_due" || (v.nextService && v.nextService <= today));
  const openIncidents = d.incidents.filter((i) => i.status === "open");
  const absentToday = d.absences.filter((a) => a.date === today);

  const needs = [
    ...held.map((h) => ({ key: `held-${h.childId}`, icon: <UserRoundX />, tone: "bad" as const, title: `${d.getChild(h.childId)?.first ?? "A child"} is still on the van`, subtitle: `No approved adult · Route ${h.route.number}`, href: "/incidents" })),
    ...quiet.map((q) => ({ key: `quiet-${q.run.id}`, icon: <MapPinOff />, tone: "bad" as const, title: q.run.appLeftAlertedAt ? `${d.getDriver(q.run.driverId)?.name ?? "A driver"} left the driver app` : `${d.getDriver(q.run.driverId)?.name ?? "A driver"}'s location stopped`, subtitle: `Route ${q.route.number} · check in with the driver`, href: "/live" })),
    ...(openIncidents.length ? [{ key: "inc", icon: <ShieldAlert />, tone: "bad" as const, title: `${openIncidents.length} open ${openIncidents.length === 1 ? "incident" : "incidents"}`, subtitle: openIncidents[0].title, href: "/incidents" }] : []),
    ...(waitingApps.length || feePaid.length
      ? [{ key: "apps", icon: <FileText />, tone: "info" as const, title: `${waitingApps.length} new ${waitingApps.length === 1 ? "application" : "applications"}`, subtitle: `Call to confirm a route${feePaid.length ? ` · ${feePaid.length} fee paid, ready to approve` : ""}`, href: "/applications" }]
      : []),
    ...(pending.length
      ? [{ key: "changes", icon: <CalendarClock />, tone: "warn" as const, title: `${pending.length} schedule ${pending.length === 1 ? "change" : "changes"}`, subtitle: pending.some((p) => p.feeApplies) ? `${pending.filter((p) => p.feeApplies).length} inside a week: fee applies` : "Waiting for approval", href: "/schedules" }]
      : []),
    ...(pendingTimeOff.length ? [{ key: "timeoff", icon: <Users />, tone: "warn" as const, title: `${pendingTimeOff.length} time-off ${pendingTimeOff.length === 1 ? "request" : "requests"}`, subtitle: "Approve and pick who covers", href: "/drivers" }] : []),
    ...(d.owner && overdue.length ? [{ key: "overdue", icon: <BadgeDollarSign />, tone: "bad" as const, title: `${overdue.length} ${overdue.length === 1 ? "bill" : "bills"} overdue`, subtitle: `${money(overdueTotal)} across ${new Set(overdue.map((i) => i.familyId)).size} ${new Set(overdue.map((i) => i.familyId)).size === 1 ? "family" : "families"}`, href: "/billing" }] : []),
    ...(fees.length ? [{ key: "fees", icon: <BadgeDollarSign />, tone: "neutral" as const, title: `Review ${fees.length} late-cancellation ${fees.length === 1 ? "fee" : "fees"}`, subtitle: `${money(d.settings.feeLateCancel, true)} each, added to the next bill unless waived`, href: "/schedules" }] : []),
    ...vansDue.map((v) => ({ key: `van-${v.id}`, icon: <Wrench />, tone: "bad" as const, title: `${v.name} ${v.status === "inspection_due" ? "inspection due" : "service due"}`, subtitle: v.lastInspection ? `Last inspected ${fmtDate(v.lastInspection)}` : "No inspection logged", href: "/fleet" })),
  ];

  /* 12-week trend and late heatmap, only from real drop-offs */
  const trend = Array.from({ length: 12 }, (_, i) => {
    const start = addDays(monday, -7 * (11 - i));
    const list = dropoffs.filter((x) => x.date >= start && x.date < addDays(start, 7));
    return { label: fmtDate(start), value: rate(list) ?? 0, has: list.length > 0 };
  });
  const hasTrend = trend.some((t) => t.has);
  const lates = dropoffs.filter((x) => x.late);
  const cols = ["2:30", "2:45", "3:00", "3:15", "3:30", "3:45", "4:00", "4:15", "4:30", "4:45"];
  const heat = WEEKDAYS.map((w) => cols.map((_, ci) => lates.filter((x) => weekdayOf(x.date) === w && Math.floor((x.minuteOfDay - (14 * 60 + 30)) / 15) === ci).length));
  const heatMax = Math.max(1, ...heat.flat());

  const exportRuns = () => {
    const header = ["Date", "Run", "Route", "Van", "Driver", "Status", "Stops done", "Stops", "On board", "Dropped off", "Absent"];
    const rows = shown.map(({ run, route }) => [
      today,
      slot === "am" ? "Morning" : "Afternoon",
      route.name,
      d.getVan(route.vanId)?.name ?? "",
      d.getDriver(run.driverId)?.name ?? "",
      runTone(run).label,
      run.stops.filter((s) => s.doneAt).length,
      route.stops.length,
      run.children.filter((c) => c.state === "on").length,
      run.children.filter((c) => c.state === "off").length,
      run.children.filter((c) => c.state === "absent").length,
    ]);
    downloadCsv(`rush-hour-kids-${today}-${slot === "pm" ? "afternoon" : "morning"}-runs.csv`, [header, ...rows]);
    toast("Export downloaded", { body: `${rows.length} ${slot === "pm" ? "afternoon" : "morning"} runs` });
  };

  const totals = (list: Run[]) => ({
    on: list.reduce((n, r) => n + r.children.filter((c) => c.state === "on").length, 0),
    off: list.reduce((n, r) => n + r.children.filter((c) => c.state === "off").length, 0),
    waiting: list.reduce((n, r) => n + r.children.filter((c) => c.state === "waiting").length, 0),
    absent: list.reduce((n, r) => n + r.children.filter((c) => c.state === "absent").length, 0),
  });
  const t = totals(shown.map((x) => x.run));
  const weekend = !weekdayOf(today);

  return (
    <>
      <PageHeader
        eyebrow={
          <span className="inline-flex items-center gap-2 text-[13px] text-ink-muted">
            <StatusDot tone={todays.some((x) => x.run.status === "running") ? "good" : "neutral"} pulse={todays.some((x) => x.run.status === "running")}>
              {fmtDayLong(today)}
            </StatusDot>
          </span>
        }
        title="Today"
        description={
          weekend
            ? "No school runs on weekends."
            : needs.length
              ? `${needs.length} ${needs.length === 1 ? "thing needs" : "things need"} you. Runs update live as drivers tap.`
              : todays.length
                ? "Nothing needs you right now. Runs update live as drivers tap."
                : "No runs today yet. Routes appear here once they're set up."
        }
        actions={
          todays.length ? (
            <>
              <Segmented
                aria-label="Run"
                value={slot}
                onChange={setSlot}
                options={[
                  { value: "am", label: "Morning", count: todays.filter((x) => x.route.slot === "am").length },
                  { value: "pm", label: "Afternoon", count: todays.filter((x) => x.route.slot === "pm").length },
                ]}
              />
              <Button variant="outline" size="sm" icon={<Download className="size-4" />} onClick={exportRuns} disabled={!shown.length}>
                Export
              </Button>
            </>
          ) : null
        }
      />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 xl:grid-cols-12">
        {/* on-time */}
        <Card className="flex flex-col xl:col-span-4">
          <CardHeader title="On-time drop-offs" subtitle={`This week · from ${fmtDate(monday)}`} />
          {thisRate != null ? (
            <>
              <Stat className="mt-6" size="xl" value={thisRate.toFixed(1)} unit="%" delta={lastRate != null ? <Delta value={Math.round((thisRate - lastRate) * 10) / 10} suffix=" pts" /> : undefined} note={lastRate != null ? "vs last week" : undefined} />
              <p className="mt-5 text-[14px] leading-relaxed text-ink-soft">
                <span className="text-ink">
                  {week.filter((x) => !x.late).length} of {week.length}
                </span>{" "}
                drop-offs were within {GRACE} minutes of the stop time.
              </p>
            </>
          ) : (
            <p className="mt-6 text-[14px] text-ink-muted">Shows once drivers finish stops that have a planned time.</p>
          )}
          <dl className="mt-5 divide-y divide-line">
            {[
              { k: "Rides given", v: given },
              { k: "Absences", v: absent },
              { k: "Late drop-offs", v: week.filter((x) => x.late).length },
            ].map((r) => (
              <div key={r.k} className="grid grid-cols-[1fr_auto] items-center gap-3 py-3 text-[14px]">
                <dt className="text-ink-muted">{r.k}</dt>
                <dd className="font-medium tabular">{r.v}</dd>
              </div>
            ))}
          </dl>
          {week.length ? (
            <div className="mt-auto pt-5">
              <p className="text-[13px] font-medium text-ink-muted">By route</p>
              <ul className="mt-3 flex flex-col gap-2.5">
                {[...new Set(week.map((x) => x.routeId))].map((rid) => {
                  const r = d.getRoute(rid)!;
                  const v = (rate(week.filter((x) => x.routeId === rid)) ?? 0) / 100;
                  return (
                    <li key={rid} className="grid grid-cols-[84px_1fr_48px] items-center gap-3 text-[13px]">
                      <span className="truncate text-ink-soft">
                        Route {r.number} {r.slot === "am" ? "AM" : "PM"}
                      </span>
                      <span className="relative h-2 rounded-full bg-raised">
                        <span className={`absolute inset-y-0 left-0 rounded-full ${v < 0.95 ? "bg-bad" : "bg-data-500"}`} style={{ width: `${v * 100}%` }} />
                      </span>
                      <span className="text-right font-mono tabular text-ink">{(v * 100).toFixed(0)}%</span>
                    </li>
                  );
                })}
              </ul>
            </div>
          ) : null}
        </Card>

        {/* runs */}
        <Card className="flex flex-col xl:col-span-5" flush>
          <div className="p-5 pb-3">
            <CardHeader
              title={slot === "pm" ? "Afternoon runs" : "Morning runs"}
              subtitle={shown.length ? `${shown.filter((x) => x.run.status === "running").length} on the road · ${shown.filter((x) => x.run.status === "done").length} done` : weekend ? "No runs on weekends" : "No runs for this part of the day"}
              actions={
                <Link href="/live" className="inline-flex items-center gap-1 text-[14px] font-medium text-ink-soft hover:text-ink">
                  Live map <ChevronRight className="size-4" />
                </Link>
              }
            />
          </div>
          {shown.length ? (
            <ul className="divide-y divide-line border-t border-line">
              {shown.map(({ run, route }) => {
                const drv = d.getDriver(run.driverId);
                const van = d.getVan(route.vanId);
                const tone = runTone(run);
                const done = run.stops.filter((s) => s.doneAt).length;
                const next = route.stops.find((s) => !run.stops.find((x) => x.stopId === s.id)?.doneAt);
                return (
                  <li key={run.id}>
                    <Link href={`/routes/${route.id}`} className="group flex items-center gap-3.5 px-5 py-3.5 transition-colors hover:bg-raised/60">
                      <Avatar seed={drv?.id ?? route.id} name={drv?.name ?? route.name} photo={drv?.photo} size={36} />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-3">
                          <p className="truncate text-[14px] font-medium">
                            <span className="mr-1.5 inline-block size-2 rounded-[3px] align-middle" style={{ background: routeTone(route) }} aria-hidden />
                            Route {route.number} <span className="font-normal text-ink-muted">· {[van?.name, drv?.name.split(" ")[0]].filter(Boolean).join(" · ") || "No van or driver"}</span>
                          </p>
                          <Badge tone={runSignal(run) ? "bad" : tone.tone} dot>
                            {runSignal(run) ?? tone.label}
                          </Badge>
                        </div>
                        <SegmentBar className="mt-2.5" size="sm" value={done} total={Math.max(route.stops.length, 1)} tone={run.lateMinutes ? "bad" : "data"} label={`${done} of ${route.stops.length} stops`} />
                        <p className="mt-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[13px] text-ink-muted">
                          <span className="min-w-0 truncate">
                            {run.status === "done" ? (
                              `Finished ${fmtTime(run.endedAt)}`
                            ) : run.status === "not_started" ? (
                              run.clockIn ? `Clocked in ${fmtTime(run.clockIn)}` : route.start ? `Leaves ${fmtClock(route.start)}` : "Not started"
                            ) : next ? (
                              <>
                                Next: <span className="text-ink-soft">{next.label}</span>
                              </>
                            ) : (
                              "Last stop"
                            )}
                          </span>
                          <span className="shrink-0 font-mono tabular">
                            {done}/{route.stops.length} · {run.children.filter((c) => c.state === "on").length} on board
                          </span>
                        </p>
                      </div>
                    </Link>
                  </li>
                );
              })}
            </ul>
          ) : (
            <EmptyState
              icon={<RouteIcon />}
              title={weekend ? "It's the weekend" : d.routes.length ? "No runs here today" : "No routes yet"}
              body={weekend ? "Runs are made for school days." : d.routes.length ? "Switch between morning and afternoon above." : "Create routes, add stops and riders, and each school day's runs appear here."}
              action={
                !d.routes.length ? (
                  <Button href="/routes" variant="outline" size="sm" linkAs={Link}>
                    Set up routes
                  </Button>
                ) : undefined
              }
            />
          )}
          {shown.length ? (
            <dl className="mt-auto grid grid-cols-4 divide-x divide-line border-t border-line">
              {[
                { k: "On board", v: t.on },
                { k: slot === "am" ? "At school" : "Dropped off", v: t.off },
                { k: "Waiting", v: t.waiting },
                { k: "Absent", v: t.absent },
              ].map((m) => (
                <div key={m.k} className="px-5 py-4">
                  <dt className="text-[13px] text-ink-muted">{m.k}</dt>
                  <dd className="mt-1 font-mono text-[18px] font-medium tabular">{m.v}</dd>
                </div>
              ))}
            </dl>
          ) : null}
        </Card>

        {/* highlight + needs you */}
        <div className="flex flex-col gap-4 lg:col-span-2 lg:grid lg:grid-cols-2 xl:col-span-3 xl:flex">
          {lateRun ? (
            <section className="theme-light relative flex flex-col overflow-hidden rounded-2xl bg-bus-card p-5 text-[#1d1a2f]">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[#1d1a2f]/10 px-2.5 py-1 text-[12px] font-medium">
                  <AlertTriangle className="size-3.5" /> Running late
                </span>
                <span className="font-mono text-[12px] opacity-60">Live</span>
              </div>
              <p className="mt-5 font-display text-[40px] font-medium leading-none tracking-[-0.04em] tabular">{lateRun.run.lateMinutes} min</p>
              <p className="mt-1 text-[13px] opacity-70">behind on Route {lateRun.route.number}</p>
              <p className="mt-4 text-[15px] font-medium leading-snug">
                {d.getDriver(lateRun.run.driverId)?.name.split(" ")[0] ?? "The driver"} reported it{lateRun.run.lateNote ? `: ${lateRun.run.lateNote}` : ""}. Families still waiting got a delay alert.
              </p>
              <div className="flex-1" aria-hidden />
              <Link href="/live" className="mt-5 inline-flex h-9 items-center gap-1.5 self-start rounded-full bg-white px-4 text-[14px] font-medium text-[#1d1a2f] shadow-subtle transition-transform hover:translate-x-0.5">
                Open live map <ArrowRight className="size-4" />
              </Link>
            </section>
          ) : null}

          <Card className={`flex-1 ${lateRun ? "" : "lg:col-span-2"}`}>
            <CardHeader title="Needs you" subtitle={needs.length ? `${needs.length} ${needs.length === 1 ? "thing" : "things"}` : "All clear"} />
            {needs.length ? (
              <div className="-mx-2 mt-3 flex flex-col">
                {needs.slice(0, 8).map((n) => (
                  <ActionRow key={n.key} LinkAs={Link} href={n.href} icon={n.icon} tone={n.tone} title={n.title} subtitle={n.subtitle} />
                ))}
              </div>
            ) : (
              <p className="mt-3 text-[14px] text-ink-muted">Applications, schedule changes, overdue bills and van service show up here when they need you.</p>
            )}
          </Card>
        </div>

        {/* trend */}
        <Card className="xl:col-span-4">
          <CardHeader title="Last 12 weeks" subtitle="On-time rate by week" actions={<span className="font-mono text-[12px] text-ink-muted">%</span>} />
          {hasTrend ? (
            <BarChart className="mt-8" height={250} data={trend.map((x) => ({ label: x.label, value: x.value }))} min={Math.min(80, ...trend.filter((x) => x.has).map((x) => Math.floor(x.value)))} max={100} reference={95} referenceLabel="Goal 95%" format={(v) => `${v.toFixed(1)}%`} />
          ) : (
            <EmptyState title="No weeks to show yet" body="Each week's on-time rate appears here once drop-offs are recorded." />
          )}
        </Card>

        {/* heatmap */}
        <Card className="xl:col-span-5">
          <CardHeader title="When we run late" subtitle="Late afternoon drop-offs by weekday and time, last 8 weeks" />
          {lates.length ? (
            <Heatmap
              className="mt-6"
              rows={WEEKDAYS.map((w) => weekdayShort[w])}
              cols={cols}
              values={heat.map((row) => row.map((v) => v / heatMax))}
              colEvery={2}
              legend={["Fewer", "More late"]}
              format={(r, c, v) => `${r} ${c} PM · ${Math.round((v ?? 0) * heatMax)} late`}
            />
          ) : (
            <EmptyState title="No late drop-offs" body={`A drop-off counts as late when it's more than ${GRACE} minutes after the stop's planned time.`} />
          )}
        </Card>

        {/* absences + activity */}
        <Card className="lg:col-span-2 xl:col-span-3">
          <CardHeader title="Absent today" subtitle={`${absentToday.length} ${absentToday.length === 1 ? "child" : "children"}`} />
          {absentToday.length ? (
            <ul className="mt-3 flex flex-col gap-1">
              {absentToday.map((a) => {
                const c = d.getChild(a.childId);
                if (!c) return null;
                return (
                  <li key={a.id} className="flex items-center gap-3 py-1.5">
                    <Avatar seed={c.id} name={c.first} photo={c.photo} size={30} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[14px] font-medium">
                        {c.first} {c.last}
                      </p>
                      <p className="truncate text-[13px] text-ink-muted">
                        {a.slot === "am" ? "Morning" : a.slot === "pm" ? "Afternoon" : "All day"} · {a.reportedBy === "driver" ? "marked by driver" : a.reportedBy === "office" ? "office" : "parent told us"}
                      </p>
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="mt-3 text-[14px] text-ink-muted">Nobody so far.</p>
          )}
          <div className="mt-4 border-t border-line pt-4">
            <p className="text-[13px] font-medium text-ink-muted">Recent activity</p>
            {d.audit.length ? (
              <ul className="mt-2 flex flex-col gap-2.5">
                {d.audit.slice(0, 5).map((e) => (
                  <li key={e.id} className="flex gap-2.5 text-[13px]">
                    <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-ink-muted" />
                    <span className="min-w-0 flex-1 text-ink-soft">
                      <span className="font-medium text-ink">{e.who}</span> {e.action.toLowerCase()} {e.target}
                    </span>
                    <span className="shrink-0 font-mono text-[12px] text-ink-muted">{dateOf(e.at) === today ? fmtTime(e.at) : fmtWhen(e.at)}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-2 text-[13px] text-ink-muted">Changes show up here as they happen.</p>
            )}
            <Link href="/history" className="mt-3 inline-flex items-center gap-1 text-[13px] font-medium text-ink-soft hover:text-ink">
              Change history <ChevronRight className="size-4" />
            </Link>
          </div>
        </Card>
      </div>
    </>
  );
}
