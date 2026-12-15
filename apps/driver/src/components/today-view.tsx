"use client";

import Link from "next/link";
import { ArrowRight, CalendarDays, Check, Fuel, HeartPulse, MessageSquare, Megaphone, Route as RouteIcon, Sunrise, Sunset } from "lucide-react";
import { addDays, fmtClock, fmtDay, fmtDayLong, fmtTime, fmtWhen, greeting, mondayOf, routeTone, weekdayOf } from "@rhk/data";
import { useData } from "@rhk/data/context";
import { Avatar, AvatarStack } from "@rhk/ui/components/avatar";
import { Badge } from "@rhk/ui/components/badge";
import { EmptyState } from "@rhk/ui/components/blocks";
import { Card, CardHeader } from "@rhk/ui/components/card";
import { SegmentBar } from "@rhk/ui/components/charts";
import { cn } from "@rhk/ui/lib/cn";
import { isPickup, kidsAt, stopName, useRun } from "./run-store";

export function TodayView() {
  const d = useData();
  const run = useRun();
  const first = d.me.name.split(" ")[0];
  const onBoard = run.onBoard.map((id) => d.getChild(id)).filter((c): c is NonNullable<typeof c> => Boolean(c));
  const medical = onBoard.filter((c) => c.medical);
  const monday = mondayOf(d.today);
  const week = d.shifts.filter((s) => s.driverId === d.me.id && s.date >= monday);
  const hours = week.reduce((n, s) => n + s.hours, 0);
  const thread = d.conversations[0];
  const lastFromOffice = thread ? [...thread.messages].reverse().find((m) => m.side === "office") : undefined;
  const news = d.announcements[0];
  const myRoutes = d.routes.filter((r) => r.driverId === d.me.id && r.active);
  const next = nextRun(d.today, myRoutes, d.timeOff.filter((t) => t.driverId === d.me.id && t.status === "approved"));

  return (
    <>
      <div className="pb-6 pt-4 lg:pt-6">
        <p className="mb-2 flex items-center gap-2 text-[13px] text-ink-muted">
          <span className="tabular">{fmtDayLong(d.today)}</span>
        </p>
        <h1 className="font-display text-[28px] font-medium leading-[1.08] tracking-[-0.04em] sm:text-[32px]">
          <span className="text-ink">
            {greeting()}, {first}.
          </span>{" "}
          <span className="text-ink-muted">{headline(run.phase, run.route?.number)}</span>
        </h1>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {run.run ? (
          <>
            <RunHero className="lg:col-span-7" />
            <ComingUp className="lg:col-span-5" />
          </>
        ) : (
          <Card className="lg:col-span-12">
            <EmptyState
              icon={<RouteIcon />}
              title={weekdayOf(d.today) ? "No runs for you today" : "No runs on weekends"}
              body={myRoutes.length ? (next ? `Your next run is ${next}.` : "The office will let you know your next run.") : "The office hasn't put you on a route yet. Your runs show here once they do."}
            />
          </Card>
        )}

        {run.run ? (
          <Card className="lg:col-span-4">
            <CardHeader
              title="On board now"
              subtitle={run.van ? `${run.van.name} · ${run.van.capacity} seats` : undefined}
              actions={<span className="font-display text-[28px] font-medium leading-none tracking-[-0.04em] tabular">{onBoard.length}</span>}
            />
            {onBoard.length ? (
              <div className="mt-4 flex items-center gap-3">
                <AvatarStack people={onBoard.map((c) => ({ seed: c.id, name: c.first, photo: c.photo }))} size={30} max={5} />
                <p className="min-w-0 truncate text-[14px] text-ink-soft">{onBoard.map((c) => c.first).join(", ")}</p>
              </div>
            ) : (
              <p className="mt-4 text-[14px] text-ink-muted">Nobody on the van</p>
            )}
            {medical.length ? (
              <ul className="mt-4 flex flex-col gap-2 border-t border-line pt-4">
                {medical.map((c) => (
                  <li key={c.id} className="flex items-start gap-2.5 text-[14px]">
                    <HeartPulse className="mt-0.5 size-4 shrink-0 text-bad" />
                    <span className="text-ink-soft">
                      <span className="font-medium text-ink">{c.first}</span> · {c.medical}
                    </span>
                  </li>
                ))}
              </ul>
            ) : null}
          </Card>
        ) : null}

        {run.runs.length ? (
          <Card flush className="lg:col-span-4">
            <div className="px-5 pb-2 pt-5">
              <CardHeader title="Today's runs" subtitle="Clock in for each run" />
            </div>
            <ul>
              {[...run.runs]
                .sort((a, b) => (d.getRoute(a.routeId)?.slot ?? "").localeCompare(d.getRoute(b.routeId)?.slot ?? ""))
                .map((r) => {
                  const rt = d.getRoute(r.routeId)!;
                  return (
                    <RunRow
                      key={r.id}
                      icon={rt.slot === "am" ? <Sunrise className="size-4" /> : <Sunset className="size-4" />}
                      title={`${rt.slot === "am" ? "Morning" : "Afternoon"} · Route ${rt.number}`}
                      sub={r.clockIn ? `Clocked in ${fmtTime(r.clockIn)}${r.clockOut ? ` – ${fmtTime(r.clockOut)}` : ""}` : rt.start ? `Leaves ${fmtClock(rt.start)}` : "Not started"}
                      right={
                        r.status === "done" ? (
                          <Badge tone="good">Done</Badge>
                        ) : r.status === "running" ? (
                          <Badge tone="info" dot>
                            On the road
                          </Badge>
                        ) : r.clockIn ? (
                          <Badge tone="info" dot>
                            On the clock
                          </Badge>
                        ) : (
                          <Badge>Not started</Badge>
                        )
                      }
                      done={r.status === "done"}
                    />
                  );
                })}
            </ul>
          </Card>
        ) : null}

        <Card className="lg:col-span-4">
          <CardHeader title="This week" subtitle={`From ${fmtDay(monday)}`} actions={<Link href="/hours" className="text-[13px] font-medium text-ink-muted hover:text-ink">Hours</Link>} />
          <dl className="mt-5 grid grid-cols-2 gap-3">
            <WeekStat label="Hours" value={hours.toFixed(1)} />
            <WeekStat label="Runs" value={String(week.length)} />
          </dl>
          {next ? (
            <Link href="/schedule" className="mt-5 flex items-center gap-3 rounded-xl border border-line px-3.5 py-3 transition-colors hover:bg-raised/60">
              <CalendarDays className="size-4 shrink-0 text-ink-muted" />
              <span className="min-w-0 flex-1 truncate text-[14px]">
                Next: <span className="font-medium">{next}</span>
              </span>
              <ArrowRight className="size-4 shrink-0 text-ink-muted" />
            </Link>
          ) : null}
        </Card>

        <Card className={cn(run.run ? "lg:col-span-12" : "lg:col-span-8")}>
          <CardHeader title="From the office" icon={<MessageSquare className="size-4" />} actions={<Link href="/messages" className="text-[13px] font-medium text-ink-muted hover:text-ink">Open</Link>} />
          {lastFromOffice || news ? (
            <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2 md:gap-8">
              {lastFromOffice ? (
                <Link href="/messages" className="-m-1 flex items-start gap-3 rounded-xl p-1 transition-colors hover:bg-raised/60">
                  <Avatar seed={lastFromOffice.author} name={lastFromOffice.author} size={34} />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-baseline justify-between gap-3">
                      <span className="text-[14px] font-medium">{lastFromOffice.author}</span>
                      <span className="font-mono text-[12px] text-ink-muted tabular">{fmtWhen(lastFromOffice.at)}</span>
                    </span>
                    <span className="mt-0.5 block text-[14px] text-ink-soft">{lastFromOffice.body}</span>
                  </span>
                </Link>
              ) : (
                <p className="text-[14px] text-ink-muted">No messages from the office yet.</p>
              )}
              {news ? (
                <div className="flex items-start gap-3 border-t border-line pt-4 md:border-l md:border-t-0 md:pl-8 md:pt-0">
                  <span className="grid size-[34px] shrink-0 place-items-center rounded-full bg-raised">
                    <Megaphone className="size-4 text-ink-muted" />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-[14px] font-medium">{news.title}</span>
                    <span className="mt-0.5 block whitespace-pre-wrap text-[14px] text-ink-muted">{news.body}</span>
                  </span>
                </div>
              ) : null}
            </div>
          ) : (
            <p className="mt-4 text-[14px] text-ink-muted">Messages and announcements from the office show up here.</p>
          )}
        </Card>
      </div>
    </>
  );
}

/** The next school-day run for this driver after today, as words. */
function nextRun(today: string, routes: { slot: "am" | "pm"; start: string | null; number: number }[], timeOff: { from: string; to: string }[]) {
  if (!routes.length) return null;
  for (let i = 1; i <= 14; i++) {
    const day = addDays(today, i);
    if (!weekdayOf(day) || timeOff.some((t) => day >= t.from && day <= t.to)) continue;
    const r = [...routes].sort((a, b) => a.slot.localeCompare(b.slot))[0];
    return `${fmtDay(day)}${r.start ? ` · ${fmtClock(r.start)}` : ""}`;
  }
  return null;
}

function WeekStat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-[13px] text-ink-muted">{label}</dt>
      <dd className="mt-1 font-display text-[28px] font-medium leading-none tracking-[-0.04em] tabular">{value}</dd>
    </div>
  );
}

/** Every stop on this run as a timeline in the route colour: done, here now, still to come. */
function ComingUp({ className }: { className?: string }) {
  const d = useData();
  const run = useRun();
  if (!run.route) return null;
  const route = run.route;
  const color = routeTone(route);
  const live = run.phase === "live" || run.phase === "closing";
  return (
    <Card flush className={cn("flex flex-col", className)}>
      <div className="px-5 pb-1 pt-5">
        <CardHeader
          title="Stops on this run"
          subtitle={`${route.name} · ${route.stops.length} ${route.stops.length === 1 ? "stop" : "stops"}${route.miles ? ` · ${route.miles} mi` : ""}`}
          actions={<Link href="/route" className="text-[13px] font-medium text-ink-muted hover:text-ink">Route</Link>}
        />
      </div>
      {route.stops.length ? (
        <ol className="flex flex-1 flex-col justify-between px-5 pb-4 pt-3">
          {route.stops.map((stop, i) => {
            const doneAt = run.stopsDone[stop.id];
            const state = doneAt ? "done" : live && i === run.current ? "now" : "todo";
            const last = i === route.stops.length - 1;
            const kids = kidsAt(stop, run.riding).map((id) => d.getChild(id)?.first).filter(Boolean);
            const what = isPickup(route, stop) ? (kids.length ? `Pick up ${kids.join(", ")}` : "Nobody to pick up") : kids.length ? `Drop ${kids.join(" and ")}` : "No drop-offs";
            return (
              <li key={stop.id} className="relative flex gap-3 pb-1">
                {!last ? <span aria-hidden className="absolute -bottom-1 left-[9px] top-6 w-0.5 rounded-full" style={{ background: doneAt ? color : "var(--color-line-strong)" }} /> : null}
                <span className="relative mt-1.5 grid size-5 shrink-0 place-items-center">
                  {state === "done" ? (
                    <span className="grid size-5 place-items-center rounded-full text-white" style={{ background: color }}>
                      <Check className="size-3 stroke-[3]" />
                    </span>
                  ) : state === "now" ? (
                    <>
                      <span className="absolute inset-0 animate-ping rounded-full opacity-40" style={{ background: color }} />
                      <span className="relative size-5 rounded-full border-[5px] bg-card" style={{ borderColor: color }} />
                    </>
                  ) : (
                    <span className="size-3.5 rounded-full border-2 border-line-strong bg-card" />
                  )}
                </span>
                <div className={cn("flex min-w-0 flex-1 items-start justify-between gap-3 rounded-xl px-2.5 py-1.5", state === "now" && "bg-raised")}>
                  <span className="min-w-0">
                    <span className={cn("block truncate text-[14px] font-medium", state === "done" ? "text-ink-muted" : "text-ink")}>{stopName(stop)}</span>
                    <span className="block truncate text-[13px] text-ink-muted">{what}</span>
                  </span>
                  <span className="shrink-0 pt-px text-right">
                    <span className={cn("block font-mono text-[13px] tabular", state === "done" ? "text-ink-muted" : "text-ink")}>{doneAt ?? fmtClock(stop.time)}</span>
                    <span className="block text-[12px] text-ink-muted">{state === "done" ? "Done" : state === "now" ? (run.arrivedAt ? "Here now" : "Next") : "Planned"}</span>
                  </span>
                </div>
              </li>
            );
          })}
        </ol>
      ) : (
        <p className="px-5 pb-5 pt-3 text-[14px] text-ink-muted">This route has no stops yet. The office adds them.</p>
      )}
    </Card>
  );
}

const headline = (p: string, n?: number) =>
  ({ none: "", pre: "Clock in when you're ready to do the pre-trip.", live: `Route ${n ?? ""} is on the road.`, closing: "Last stop done. Close the route.", closed: "That run is done." })[p] ?? "";

function RunRow({ icon, title, sub, right, done }: { icon: React.ReactNode; title: string; sub: string; right: React.ReactNode; done?: boolean }) {
  return (
    <li className="flex items-center gap-3 border-t border-line px-5 py-3.5">
      <span className={cn("grid size-9 shrink-0 place-items-center rounded-full", done ? "bg-mint-soft text-good" : "bg-raised text-ink-muted")}>{done ? <Check className="size-4 stroke-[2.5]" /> : icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block text-[14px] font-medium">{title}</span>
        <span className="block truncate text-[13px] text-ink-muted">{sub}</span>
      </span>
      {right}
    </li>
  );
}

/** The big yellow card: what to do next on this run. */
function RunHero({ className }: { className?: string }) {
  const d = useData();
  const run = useRun();
  const route = run.route!;
  const stop = run.stop;
  const done = Object.keys(run.stopsDone).length;
  const dropping = stop && !isPickup(route, stop) ? kidsAt(stop, run.riding).filter((id) => run.kids[id]?.state === "on").map((id) => d.getChild(id)!).filter(Boolean) : [];
  const riders = run.riding.size;

  const cta =
    run.phase === "pre"
      ? { href: "/start", label: run.run?.clockIn ? "Finish the pre-trip" : "Clock in and start pre-trip" }
      : run.phase === "closing"
        ? { href: "/route/finish", label: "Empty-van check and clock out" }
        : run.phase === "closed"
          ? { href: "/hours", label: "See your hours" }
          : { href: "/route", label: "Continue route" };

  return (
    <section className={cn("relative flex flex-col overflow-hidden rounded-[22px] bg-bus-card p-5 text-[#1d1a2f] sm:p-6", className)}>
      <div className="flex items-center justify-between gap-3">
        <span className="inline-flex items-center gap-2 rounded-full bg-[#1d1a2f]/[0.08] px-3 py-1 text-[13px] font-medium">
          {run.phase === "live" ? <span className="size-2 animate-pulse rounded-full bg-[#1d1a2f]" /> : null}
          {run.phase === "live" ? "Live" : run.phase === "pre" ? "Next run" : run.phase === "closing" ? "Last stop done" : "Run finished"} · {route.name}
        </span>
        {run.phase === "live" && run.late ? <span className="font-mono text-[13px] font-medium">{run.late.minutes} min behind</span> : null}
      </div>

      <div className="mt-6 sm:mt-8">
        {run.phase === "live" && stop ? (
          <>
            <p className="text-[14px] font-medium opacity-70">
              Stop {run.current + 1} of {route.stops.length} · {run.arrivedAt ? "you're here" : stop.time ? `planned ${fmtClock(stop.time)}` : "next"}
            </p>
            <p className="mt-1 font-display text-[32px] font-medium leading-[1.02] tracking-[-0.045em] sm:text-[40px]">{stopName(stop)}</p>
            <p className="mt-2 text-[15px] opacity-75">{stop.address}</p>
            {dropping.length ? (
              <div className="mt-5 flex flex-wrap gap-2">
                {dropping.map((c) => (
                  <span key={c.id} className="inline-flex h-10 items-center gap-2 rounded-full bg-white/55 pl-1 pr-3.5 text-[14px] font-medium">
                    <Avatar seed={c.id} name={c.first} photo={c.photo} size={32} />
                    {c.first}
                    {c.medical ? <HeartPulse className="size-4 text-[#b4231a]" aria-label={c.medical} /> : null}
                  </span>
                ))}
              </div>
            ) : null}
          </>
        ) : run.phase === "pre" ? (
          <>
            <p className="text-[14px] font-medium opacity-70">{route.start ? `Leaves ${fmtClock(route.start)}` : "Clock in when you're at the van"}</p>
            <p className="mt-1 font-display text-[32px] font-medium leading-[1.02] tracking-[-0.045em] sm:text-[40px]">
              {riders} {riders === 1 ? "rider" : "riders"} · {route.stops.length} {route.stops.length === 1 ? "stop" : "stops"}
            </p>
            {run.van ? (
              <p className="mt-2 text-[15px] opacity-75">
                {run.van.name}
                {run.van.plate ? ` · ${run.van.plate}` : ""}
              </p>
            ) : null}
          </>
        ) : (
          <>
            <p className="text-[14px] font-medium opacity-70">{run.phase === "closed" ? `Clocked out ${fmtTime(run.run?.clockOut)}` : "Walk the van before you clock out"}</p>
            <p className="mt-1 font-display text-[32px] font-medium leading-[1.02] tracking-[-0.045em] sm:text-[40px]">{run.phase === "closed" ? "Every rider accounted for" : "Check every seat"}</p>
          </>
        )}
      </div>

      <div className="mt-auto pt-6">
        <div className="flex items-center justify-between text-[13px] font-medium">
          <span>
            {done} of {route.stops.length} stops
          </span>
          <span className="flex items-center gap-3 font-mono">
            <span>{run.onBoard.length} on board</span>
            {run.phase === "live" && run.fuel != null ? (
              <span className="inline-flex items-center gap-1" title="Fuel">
                <Fuel className="size-3.5" aria-hidden />
                Fuel {Math.round(run.fuel * 100)}%
              </span>
            ) : null}
          </span>
        </div>
        <SegmentBar className="mt-2" value={done} total={Math.max(route.stops.length, 1)} tone="onBrand" size="sm" label="Stops done" />
      </div>

      <div className="mt-6 flex flex-wrap items-center gap-2">
        <Link href={cta.href} className="inline-flex h-12 flex-1 items-center justify-center gap-2 rounded-full bg-[#1d1a2f] px-6 text-[16px] font-medium text-white transition-transform active:scale-[0.98] sm:flex-none">
          {cta.label}
          <ArrowRight className="size-4" />
        </Link>
      </div>
    </section>
  );
}

