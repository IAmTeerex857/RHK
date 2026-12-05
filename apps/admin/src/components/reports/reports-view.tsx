"use client";

import { useMemo, useState } from "react";
import { Bus, CalendarDays, Clock3, Download, ShieldAlert, Wallet } from "lucide-react";
import { addDays, fmtDate, methodLabel, money, mondayOf } from "@rhk/data";
import { useData } from "@rhk/data/context";
import { EmptyState, Stat } from "@rhk/ui/components/blocks";
import { Button } from "@rhk/ui/components/button";
import { Card, CardHeader } from "@rhk/ui/components/card";
import { BarChart, ShareBar } from "@rhk/ui/components/charts";
import { downloadCsv } from "@rhk/ui/lib/download";
import { toast } from "@rhk/ui/components/toast";
import { Segmented } from "@rhk/ui/components/segmented";
import { PageHeader } from "@rhk/ui/shell/app-shell";

const GRACE = 10;
const mins = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
const clock = (ts: string) => mins(new Date(ts).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "America/New_York" }));
const shades = ["bg-data-700", "bg-data-500", "bg-data-300", "bg-data-200", "bg-data-100"];

export function ReportsView() {
  const d = useData();
  const [range, setRange] = useState<"month" | "weeks">("weeks");
  const from = range === "month" ? `${d.today.slice(0, 7)}-01` : addDays(mondayOf(d.today), -49);
  const weeks = Array.from({ length: 8 }, (_, i) => addDays(mondayOf(d.today), -7 * (7 - i)));

  const r = useMemo(() => {
    const runs = d.runs.filter((x) => x.date >= from && x.date <= d.today);
    const rides = runs.flatMap((x) => x.children).filter((c) => c.state === "on" || c.state === "off").length;
    const drops: { date: string; late: boolean }[] = [];
    for (const run of runs) {
      const route = d.getRoute(run.routeId);
      if (!route) continue;
      for (const s of run.stops) {
        const stop = route.stops.find((x) => x.id === s.stopId);
        if (!stop?.time || !s.doneAt || !stop.childIds.length) continue;
        if ((route.slot === "pm" && stop.kind === "school") || (route.slot === "am" && stop.kind !== "school")) continue;
        drops.push({ date: run.date, late: clock(s.doneAt) > mins(stop.time) + GRACE });
      }
    }
    const pays = d.payments.filter((p) => p.receivedAt.slice(0, 10) >= from);
    const incidents = d.incidents.filter((i) => i.at.slice(0, 10) >= from);
    const miles = new Map<string, number>();
    for (const s of d.shifts.filter((x) => x.date >= from && x.miles != null)) {
      const van = d.getRoute(s.routeId)?.vanId;
      if (van) miles.set(van, (miles.get(van) ?? 0) + (s.miles ?? 0));
    }
    const byMethod = new Map<string, number>();
    for (const p of pays) byMethod.set(p.method, (byMethod.get(p.method) ?? 0) + p.amount);
    return { runs, rides, drops, pays, incidents, miles, byMethod };
  }, [d, from]);

  const revenue = r.pays.reduce((n, p) => n + p.amount, 0);
  const onTime = r.drops.length ? (r.drops.filter((x) => !x.late).length / r.drops.length) * 100 : null;
  const revenueWeeks = weeks.map((w) => ({ label: fmtDate(w), value: d.payments.filter((p) => p.receivedAt.slice(0, 10) >= w && p.receivedAt.slice(0, 10) < addDays(w, 7)).reduce((n, p) => n + p.amount, 0) }));
  const onTimeWeeks = weeks.map((w) => {
    const l = r.drops.filter((x) => x.date >= w && x.date < addDays(w, 7));
    return { label: fmtDate(w), value: l.length ? (l.filter((x) => !x.late).length / l.length) * 100 : 0, has: l.length > 0 };
  });

  return (
    <>
      <PageHeader
        title="Reports"
        description="Attendance, money, mileage and incidents from the last 8 weeks. Export any time to CSV."
        actions={
          <>
            <Segmented
              value={range}
              onChange={setRange}
              options={[
                { value: "month", label: "This month" },
                { value: "weeks", label: "Last 8 weeks" },
              ]}
            />
            <span className="inline-flex h-10 items-center gap-2 px-1 font-mono text-[13px] text-ink-muted tabular">
              <CalendarDays className="size-4" />
              {fmtDate(from)} – {fmtDate(d.today)}
            </span>
            <Button
              variant="outline"
              size="sm"
              icon={<Download className="size-4" />}
              onClick={() => {
                downloadCsv(`rush-hour-kids-report-${from}-to-${d.today}.csv`, [
                  ["Week of", "On time (%)", ...(d.owner ? ["Collected ($)"] : [])],
                  ...weeks.map((w, i) => [w, onTimeWeeks[i].has ? onTimeWeeks[i].value.toFixed(1) : "", ...(d.owner ? [revenueWeeks[i].value.toFixed(2)] : [])]),
                  [],
                  ["Van", "Miles"],
                  ...[...r.miles].map(([v, m]) => [d.getVan(v)?.name ?? "", m]),
                  [],
                  ["Rides given", r.rides],
                  ["Incidents", r.incidents.length],
                ]);
                toast("Report downloaded");
              }}
            >
              Export
            </Button>
          </>
        }
      />
      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        {d.owner ? (
          <Card>
            <Stat icon={<Wallet />} iconTone="green" label="Collected" value={money(revenue, true)} note={`${r.pays.length} payments`} />
          </Card>
        ) : null}
        <Card>
          <Stat icon={<Bus />} iconTone="yellow" label="Rides given" value={r.rides.toLocaleString()} note={`${r.runs.length} runs`} />
        </Card>
        <Card>
          <Stat icon={<Clock3 />} iconTone="blue" label="On-time rate" value={onTime != null ? onTime.toFixed(1) : "–"} unit={onTime != null ? "%" : undefined} note={`Within ${GRACE} min of the stop time`} />
        </Card>
        <Card>
          <Stat icon={<ShieldAlert />} iconTone="coral" label="Incidents" value={r.incidents.length} note={`${r.incidents.filter((i) => i.status !== "closed").length} still open`} />
        </Card>

        {d.owner ? (
          <Card className="col-span-2">
            <CardHeader title="Money collected by week" subtitle="Payments recorded in Billing" actions={<span className="font-mono text-[12px] text-ink-muted">USD</span>} />
            {revenueWeeks.some((w) => w.value) ? <BarChart className="mt-8" height={220} data={revenueWeeks} format={(v) => money(v, true)} /> : <EmptyState title="No payments recorded yet" />}
          </Card>
        ) : null}
        <Card className="col-span-2">
          <CardHeader title="On-time rate by week" subtitle="All routes, drop-offs with a planned time" actions={<span className="font-mono text-[12px] text-ink-muted">%</span>} />
          {onTimeWeeks.some((w) => w.has) ? (
            <BarChart className="mt-8" height={220} data={onTimeWeeks.map((w) => ({ label: w.label, value: w.value }))} min={Math.min(80, ...onTimeWeeks.filter((w) => w.has).map((w) => Math.floor(w.value)))} max={100} reference={95} referenceLabel="Goal 95%" format={(v) => `${v.toFixed(1)}%`} />
          ) : (
            <EmptyState title="No drop-offs recorded yet" />
          )}
        </Card>

        <Card className="col-span-2">
          <CardHeader title="Miles by van" subtitle="From the odometer at the start and end of each run" />
          {r.miles.size ? (
            <ShareBar
              className="mt-6"
              parts={[...r.miles].map(([v, m], i) => ({ label: `${d.getVan(v)?.name ?? "Van"}${d.getVan(v)?.plate ? ` · ${d.getVan(v)!.plate}` : ""}`, value: m, note: `${m.toLocaleString()} mi`, className: shades[i % shades.length] }))}
            />
          ) : (
            <EmptyState title="No miles recorded yet" body="Drivers enter the odometer at the pre-trip check and when they finish." />
          )}
        </Card>
        {d.owner ? (
          <Card className="col-span-2">
            <CardHeader title="How families pay" subtitle="Share of money collected" />
            {revenue ? (
              <ShareBar className="mt-6" parts={[...r.byMethod].map(([m, v], i) => ({ label: methodLabel[m as keyof typeof methodLabel], value: v, note: money(v, true), className: shades[i % shades.length] }))} />
            ) : (
              <EmptyState title="No payments recorded yet" />
            )}
          </Card>
        ) : null}
      </div>
    </>
  );
}
