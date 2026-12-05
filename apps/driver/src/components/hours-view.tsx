"use client";

import { useState } from "react";
import { Bus, CalendarDays, Clock3, Gauge } from "lucide-react";
import { addDays, fmtDate, fmtDay, fmtTime, hoursBetween, mondayOf, plural, slotLabel, weekdayShort, WEEKDAYS } from "@rhk/data";
import { useData } from "@rhk/data/context";
import { Badge } from "@rhk/ui/components/badge";
import { EmptyState, Stat } from "@rhk/ui/components/blocks";
import { Card, CardHeader } from "@rhk/ui/components/card";
import { BarChart } from "@rhk/ui/components/charts";
import { Tabs } from "@rhk/ui/components/segmented";
import { DataTable } from "@rhk/ui/components/table";
import { PageHeader } from "@rhk/ui/shell/app-shell";

type Week = "this" | "last";

export function HoursView() {
  const d = useData();
  const [week, setWeek] = useState<Week>("this");
  const monday = mondayOf(d.today);
  const from = week === "this" ? monday : addDays(monday, -7);
  const to = addDays(from, 4);

  /* Open shifts count up to now so today's run shows while it's still on the clock. */
  const now = new Date().toISOString();
  const mine = d.shifts
    .filter((s) => s.driverId === d.me.id && s.date >= from && s.date <= to)
    .map((s) => ({ ...s, hours: s.out ? s.hours : hoursBetween(s.in, now) }))
    .sort((a, b) => (a.date === b.date ? (a.slot === "am" ? -1 : 1) : a.date.localeCompare(b.date)));

  const total = mine.reduce((n, s) => n + s.hours, 0);
  const miles = mine.reduce((n, s) => n + (s.miles ?? 0), 0);
  const lastWeekTotal = d.shifts
    .filter((s) => s.driverId === d.me.id && s.date >= addDays(monday, -7) && s.date <= addDays(monday, -3))
    .reduce((n, s) => n + s.hours, 0);
  const byDay = WEEKDAYS.map((wd, i) => {
    const iso = addDays(from, i);
    return { label: weekdayShort[wd], value: Number(mine.filter((s) => s.date === iso).reduce((n, s) => n + s.hours, 0).toFixed(2)) };
  });
  const openShift = mine.some((s) => !s.out);

  return (
    <>
      <PageHeader title="Hours" description="Clocked per run, morning and afternoon. Tell the office if a time looks wrong." />
      <Tabs
        className="mb-4"
        value={week}
        onChange={setWeek}
        options={[
          { value: "this", label: "This week" },
          { value: "last", label: "Last week" },
        ]}
      />

      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3">
        <Card className="col-span-2 lg:col-span-1">
          <Stat
            icon={<Clock3 />}
            iconTone="blue"
            label="Hours"
            value={total.toFixed(1)}
            unit="h"
            note={week === "this" ? `${fmtDate(from)} to ${fmtDate(to)} · ${lastWeekTotal.toFixed(1)}h last week` : `${fmtDate(from)} to ${fmtDate(to)}`}
          />
        </Card>
        <Card>
          <Stat icon={<Bus />} iconTone="yellow" label="Runs" value={mine.length} note={openShift ? "One still open" : "Clocked in and out"} />
        </Card>
        <Card>
          <Stat icon={<Gauge />} iconTone="orange" label="Miles" value={miles.toLocaleString()} unit="mi" note="From odometer readings" />
        </Card>

        <Card className="col-span-2 lg:col-span-3">
          <CardHeader title="Hours by day" subtitle={openShift ? "Both runs added together · today is still open" : "Both runs added together"} icon={<CalendarDays className="size-4" />} />
          <BarChart className="mt-8" height={170} data={byDay} highlightLast={false} format={(v) => `${v.toFixed(1)}h`} />
        </Card>

        <Card flush className="col-span-2 lg:col-span-3">
          <div className="p-5 pb-3">
            <CardHeader title="Clock records" subtitle="If the office fixes a time, the change shows in their change history." />
          </div>
          <DataTable
            dense
            rows={mine}
            empty={<EmptyState title={week === "this" ? "No runs yet this week" : "No runs last week"} body="Clock in for a run and it shows up here." />}
            rowKey={(s) => s.runId}
            columns={[
              { key: "date", header: "Day", cell: (s) => <span className="whitespace-nowrap">{fmtDay(s.date)}</span> },
              { key: "slot", header: "Run", cell: (s) => `${slotLabel[s.slot]}${d.getRoute(s.routeId) ? ` · ${d.getRoute(s.routeId)!.name}` : ""}` },
              { key: "in", header: "In", cell: (s) => <span className="font-mono text-[13px] tabular">{fmtTime(s.in)}</span>, hideBelow: "sm" },
              {
                key: "out",
                header: "Out",
                cell: (s) =>
                  s.out ? (
                    <span className="font-mono text-[13px] tabular">{fmtTime(s.out)}</span>
                  ) : (
                    <Badge tone="info" dot>
                      On the clock
                    </Badge>
                  ),
                hideBelow: "sm",
              },
              { key: "miles", header: "Miles", align: "right", cell: (s) => <span className="font-mono text-[13px] tabular">{s.miles == null ? "–" : s.miles.toLocaleString()}</span>, hideBelow: "md" },
              {
                key: "hours",
                header: "Hours",
                align: "right",
                cell: (s) => <span className="font-mono text-[13px] font-medium tabular">{s.out ? s.hours.toFixed(2) : <span className="text-ink-muted">Open</span>}</span>,
              },
            ]}
          />
          {mine.length ? <p className="border-t border-line px-5 py-3 text-right text-[13px] text-ink-muted">{plural(mine.length, "run")} · {total.toFixed(2)} hours</p> : null}
        </Card>
      </div>
    </>
  );
}
