"use client";

import Link from "next/link";
import { ArrowRight, CalendarX2, HeartPulse, MessageSquare, Repeat, Ticket, UserCheck } from "lucide-react";
import { daysBetween, fmtDate, fmtDayLong, fmtTime, joinNames, money } from "@rhk/data";
import { Avatar } from "@rhk/ui/components/avatar";
import { Badge } from "@rhk/ui/components/badge";
import { EmptyState, Steps, type Step } from "@rhk/ui/components/blocks";
import { Card, CardHeader } from "@rhk/ui/components/card";
import { cn } from "@rhk/ui/lib/cn";
import { useFamily, type Ride } from "./family";
import { childState, handOffNote, rideStatus, stopsLabel } from "./ride-status";

export function HomeView() {
  const { d, me, kids, rides, activeRide, openBills, balance } = useFamily();
  const first = (me?.name ?? d.me.name).split(" ")[0];
  const names = joinNames(kids.map((k) => k.first));
  const status = activeRide ? rideStatus(activeRide) : null;
  const nextBill = [...openBills].sort((a, b) => a.due.localeCompare(b.due))[0];
  const dueIn = nextBill ? daysBetween(d.today, nextBill.due) : 0;
  const trips = d.programs.filter((p) => p.status !== "done" && (!p.endDate || p.endDate >= d.today) && p.childIds.some((id) => kids.some((k) => k.id === id)));
  const news = d.announcements.slice(0, 2);

  return (
    <>
      <div className="pb-6 pt-4 lg:pt-6">
        <p className="mb-2 text-[13px] text-ink-muted">{fmtDayLong(d.today)}</p>
        <h1 className="font-display text-[28px] font-medium leading-[1.08] tracking-[-0.04em] sm:text-[32px]">
          <span className="text-ink">
            Hi {first},
          </span>{" "}
          <span className="text-ink-muted">{status && activeRide ? headline(activeRide, names) : kids.length ? `no rides for ${names} today.` : "your children will show up here."}</span>
        </h1>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* today's ride */}
        {activeRide && status ? (
          <section className="relative flex flex-col overflow-hidden rounded-[22px] bg-bus-card p-5 text-[#1d1a2f] sm:p-6 lg:col-span-7">
            <div className="flex items-center justify-between gap-3">
              <span className="inline-flex items-center gap-2 rounded-full bg-[#1d1a2f]/[0.08] px-3 py-1 text-[13px] font-medium">
                {activeRide.run.status === "running" ? <span className="size-2 animate-pulse rounded-full bg-[#1d1a2f]" /> : null}
                {status.label}
              </span>
              {activeRide.run.status === "running" && stopsLabel(activeRide.stopsBefore) && !["Home", "At school"].includes(status.label) ? (
                <span className="font-mono text-[13px] font-medium">{stopsLabel(activeRide.stopsBefore)}</span>
              ) : null}
            </div>
            <div className="mt-8 sm:mt-10">
              <p className="text-[14px] font-medium opacity-70">{activeRide.route.slot === "am" ? "Morning ride" : "Afternoon ride"}{activeRide.stop ? ` · ${activeRide.stop.address || activeRide.stop.label}` : ""}</p>
              <p className="mt-2 max-w-[30ch] font-display text-[26px] font-medium leading-[1.1] tracking-[-0.04em] sm:text-[32px]">{status.detail}</p>
            </div>
            <div className="mt-auto flex flex-wrap items-center gap-3 pt-7">
              {activeRide.driver ? (
                <span className="flex w-full min-w-0 items-center gap-3 rounded-full bg-[#1d1a2f]/[0.08] py-1.5 pl-1.5 pr-4 sm:w-auto sm:flex-1">
                  <Avatar seed={activeRide.driver.id} name={activeRide.driver.name} photo={activeRide.driver.photo} size={36} />
                  <span className="min-w-0 leading-tight">
                    <span className="block truncate text-[14px] font-medium">{activeRide.driver.name}</span>
                    <span className="block truncate text-[13px] opacity-70">{activeRide.van ? `${activeRide.van.name}${activeRide.van.plate ? ` · ${activeRide.van.plate}` : ""}` : activeRide.route.name}</span>
                  </span>
                </span>
              ) : null}
              <Link href="/live" className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-full bg-[#1d1a2f] px-6 text-[15px] font-medium text-white transition-transform active:scale-[0.98] sm:w-auto">
                {activeRide.run.status === "running" ? "Watch live" : "Ride details"} <ArrowRight className="size-4" />
              </Link>
            </div>
          </section>
        ) : (
          <Card className="lg:col-span-7">
            <EmptyState
              icon={<CalendarX2 />}
              title="No rides today"
              body={kids.length ? "Rides run Monday to Friday on your children's days. The van shows up here when one is on the way." : "Once the office adds your children, their rides show up here."}
              action={
                <Link href="/schedule" className="text-[14px] font-medium text-ink underline-offset-2 hover:underline">
                  See the schedule
                </Link>
              }
            />
          </Card>
        )}

        <div className="flex flex-col gap-4 lg:col-span-5">
          {nextBill ? (
            <Link href="/bills" className="group block rounded-2xl border border-line bg-card p-5 transition-colors hover:border-line-strong">
              <div className="flex items-center justify-between">
                <span className="text-[14px] font-medium">{openBills.length > 1 ? "To pay" : nextBill.cadence === "weekly" ? "This week's bill" : "This month's bill"}</span>
                <Badge tone={nextBill.status === "overdue" || dueIn < 0 ? "bad" : dueIn <= 2 ? "warn" : "neutral"} dot>
                  {nextBill.status === "overdue" || dueIn < 0 ? "Overdue" : dueIn === 0 ? "Due today" : dueIn === 1 ? "Due tomorrow" : `Due ${fmtDate(nextBill.due)}`}
                </Badge>
              </div>
              <p className="mt-3 font-display text-[32px] font-medium leading-none tracking-[-0.04em] tabular">{money(balance)}</p>
              <p className="mt-2 flex items-center justify-between text-[14px] text-ink-muted">
                {openBills.length > 1 ? `${openBills.length} open bills` : nextBill.periodLabel} · Zelle or Cash App
                <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" />
              </p>
            </Link>
          ) : null}
          <div className="grid grid-cols-2 gap-2.5">
            <Quick href="/schedule" color="var(--color-coral)" icon={<CalendarX2 />} label="Report an absence" />
            <Quick href="/schedule" color="var(--color-route-3)" icon={<Repeat />} label="Request a change" />
            {kids[0] ? <Quick href={kids.length === 1 ? `/children/${kids[0].id}` : "/children"} color="var(--color-route-1)" icon={<UserCheck />} label="Approved adults" /> : null}
            <Quick href="/messages" color="var(--color-route-2)" icon={<MessageSquare />} label="Message the office" />
          </div>
        </div>

        {rides.length ? (
          <Card className="lg:col-span-7">
            <CardHeader title="Today" subtitle={names} />
            <Steps className="mt-5" steps={rides.flatMap(stepsFor)} />
          </Card>
        ) : null}

        <div className={cn("flex flex-col gap-4", rides.length ? "lg:col-span-5" : "lg:col-span-12 lg:grid lg:grid-cols-2")}>
          {kids.map((k) => {
            const ride = rides.find((r) => r.kids.some((x) => x.id === k.id) && r === activeRide) ?? rides.find((r) => r.kids.some((x) => x.id === k.id));
            const s = ride ? childState(ride, k.id)?.state : undefined;
            return (
              <Link key={k.id} href={`/children/${k.id}`} className="flex items-center gap-3.5 rounded-2xl border border-line bg-card p-4 transition-colors hover:border-line-strong">
                <Avatar seed={k.id} name={k.first} photo={k.photo} size={48} />
                <span className="min-w-0 flex-1">
                  <span className="block text-[16px] font-medium">
                    {k.first} {k.last}
                  </span>
                  <span className="block truncate text-[13px] text-ink-muted">{[k.grade && `${k.grade} grade`, k.teacher, d.getSchool(k.schoolId)?.short].filter(Boolean).join(" · ")}</span>
                  {k.medical ? (
                    <span className="mt-1 flex items-center gap-1.5 truncate text-[13px] font-medium text-bad">
                      <HeartPulse className="size-3.5 shrink-0" /> {k.medical}
                    </span>
                  ) : null}
                </span>
                {s ? <StateBadge state={s} am={ride?.route.slot === "am"} /> : null}
              </Link>
            );
          })}
          {trips.length || news.length ? (
            <Card>
              <CardHeader title="Coming up" icon={<Ticket className="size-4" />} actions={trips.length ? <Link href="/trips" className="text-[13px] font-medium text-ink-muted hover:text-ink">All</Link> : undefined} />
              <ul className="mt-3">
                {trips.slice(0, 2).map((t) => (
                  <Upcoming key={t.id} title={t.name} sub={`${t.startDate ? fmtDate(t.startDate) : "Date to be set"} · ${joinNames(kids.filter((k) => t.childIds.includes(k.id)).map((k) => k.first))}`} />
                ))}
                {news.map((a) => (
                  <Upcoming key={a.id} title={a.title} sub={a.body} />
                ))}
              </ul>
            </Card>
          ) : null}
        </div>
      </div>
    </>
  );
}

function headline(ride: Ride, names: string) {
  const s = rideStatus(ride);
  const am = ride.route.slot === "am";
  const plural = ride.kids.length > 1;
  if (s.label === "Home") return `${names} ${plural ? "are" : "is"} home.`;
  if (s.label === "At school") return `${names} ${plural ? "are" : "is"} at school.`;
  if (s.label === "On the way home") return `${names} ${plural ? "are" : "is"} on the way home.`;
  if (s.label === "On the way to school") return `${names} ${plural ? "are" : "is"} on the way to school.`;
  if (s.label === "Not riding") return `${names} ${plural ? "aren't" : "isn't"} riding ${am ? "this morning" : "this afternoon"}.`;
  if (s.label === "The office is calling you") return "the office needs to reach you.";
  if (ride.run.status === "running") return am ? "the van is on its way to you." : "the van is heading to school.";
  return am ? "the morning ride is coming up." : "the ride home is this afternoon.";
}

function stepsFor(ride: Ride): Step[] {
  const am = ride.route.slot === "am";
  const kids = ride.kids.map((k) => ({ k, c: childState(ride, k.id) }));
  const riding = kids.filter((x) => x.c?.state !== "absent");
  if (!riding.length) return [{ title: am ? "Morning ride" : "Afternoon ride", detail: "Not riding today", state: "done" as const }];
  const ons = riding.map((x) => x.c?.onAt).filter(Boolean) as string[];
  const offs = riding.filter((x) => x.c?.state === "off").map((x) => x.c?.at).filter(Boolean) as string[];
  const allOn = riding.every((x) => x.c && (x.c.onAt || x.c.state === "off"));
  const allOff = riding.every((x) => x.c?.state === "off");
  const by = handOffNote(riding.map((x) => x.c?.receivedBy));
  const school = ride.school?.label ?? "school";
  const pickupTitle = am ? "Picked up from home" : `Picked up at ${school}`;
  const dropTitle = am ? `Dropped at ${school}` : "Home";
  return [
    {
      title: pickupTitle,
      detail: am ? ride.stop?.label : ride.driver ? `${ride.van?.name ?? ride.route.name} · ${ride.driver.name.split(" ")[0]}` : ride.route.name,
      meta: ons.length ? fmtTime(ons.sort()[0]) : undefined,
      state: allOn ? ("done" as const) : ride.run.status === "running" ? ("current" as const) : ("todo" as const),
    },
    {
      title: dropTitle,
      detail: allOff ? (am ? "Checked in by the driver" : by ?? undefined) : am ? undefined : "Hand-off to you or an approved adult",
      meta: offs.length ? fmtTime(offs.sort().at(-1)) : undefined,
      state: allOff ? ("done" as const) : allOn ? ("current" as const) : ("todo" as const),
    },
  ];
}

function StateBadge({ state, am }: { state: string; am?: boolean }) {
  if (state === "on")
    return (
      <Badge tone="good" dot>
        On board
      </Badge>
    );
  if (state === "off") return <Badge tone="good">{am ? "At school" : "Home"}</Badge>;
  if (state === "absent") return <Badge>Not riding</Badge>;
  if (state === "held") return <Badge tone="bad" dot>With the driver</Badge>;
  return <Badge tone="neutral">Waiting</Badge>;
}

function Quick({ href, icon, label, color }: { href: string; icon: React.ReactNode; label: string; color: string }) {
  return (
    <Link href={href} className="flex min-h-[92px] flex-col justify-between rounded-2xl border border-line bg-card p-4 transition-colors hover:border-line-strong active:scale-[0.99]">
      <span className="grid size-8 place-items-center rounded-[10px] [&_svg]:size-4" style={{ background: `color-mix(in oklab, ${color} 12%, var(--color-card))`, color: `color-mix(in oklab, ${color} 80%, var(--color-ink))` }}>
        {icon}
      </span>
      <span className="text-[14px] font-medium leading-tight">{label}</span>
    </Link>
  );
}

function Upcoming({ title, sub }: { title: string; sub: string }) {
  return (
    <li className="border-b border-line py-3 last:border-0 last:pb-0">
      <p className="text-[14px] font-medium">{title}</p>
      <p className="mt-0.5 line-clamp-2 text-[13px] text-ink-muted">{sub}</p>
    </li>
  );
}
