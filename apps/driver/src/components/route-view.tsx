"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ArrowRight, BellRing, Check, CircleSlash, HeartPulse, House, MapPin, Navigation, Phone, School, ShieldAlert, Timer, Undo2, UserCheck, UserRoundX } from "lucide-react";
import { fmtClock, routeTone, type RouteStop } from "@rhk/data";
import { useData, useVanPositions } from "@rhk/data/context";
import { rpc } from "@rhk/data/actions";
import { Avatar } from "@rhk/ui/components/avatar";
import { Badge } from "@rhk/ui/components/badge";
import { SlideToConfirm, Steps, type Step } from "@rhk/ui/components/blocks";
import { Button } from "@rhk/ui/components/button";
import { Card, CardHeader } from "@rhk/ui/components/card";
import { Ring } from "@rhk/ui/components/charts";
import { Dialog } from "@rhk/ui/components/dialog";
import { GeoMap } from "@rhk/ui/components/geo-map";
import { cn } from "@rhk/ui/lib/cn";
import { LateDialog } from "./frame";
import { isPickup, kidsAt, markDirections, mmss, stopName, stopResolved, useRun, useWait, type ChildRec } from "./run-store";

export function RouteView() {
  const d = useData();
  const run = useRun();
  const [late, setLate] = useState(false);

  if (run.phase === "none") return <NoRun />;
  if (run.phase === "pre") return <NotStarted />;
  const route = run.route!;
  const stop = run.stop;

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-3 pb-5 pt-4 lg:pt-6">
        <div>
          <p className="mono-label text-ink-muted">
            {route.name}
            {run.van ? ` · ${run.van.name}` : ""}
          </p>
          <h1 className="mt-2 font-display text-[28px] font-medium leading-[1.1] tracking-[-0.035em] sm:text-[32px]">
            {run.phase === "live" ? `${run.onBoard.length} on board` : run.phase === "closing" ? "Last stop done" : "Route closed"}
          </h1>
        </div>
        {run.phase === "live" ? (
          run.late ? (
            <Badge tone="warn" dot>
              {run.late.minutes} min behind
            </Badge>
          ) : (
            <Badge tone="good" dot>
              On the road
            </Badge>
          )
        ) : null}
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="flex flex-col gap-4 lg:col-span-7">
          {run.phase === "live" && stop ? <CurrentStop key={stop.id} stop={stop} /> : <Finished />}

          <div className="grid grid-cols-3 gap-2">
            <QuickAction color="var(--color-route-4)" icon={<Timer />} label="Running late" onClick={() => setLate(true)} disabled={run.phase !== "live"} />
            <QuickAction color="var(--color-coral)" icon={<ShieldAlert />} label="Report" href="/report" />
            <QuickAction color="var(--color-good)" icon={<Phone />} label="Call office" href={`tel:${d.settings.officePhone}`} />
          </div>
        </div>

        <div className="flex flex-col gap-4 lg:col-span-5">
          <Card flush className="overflow-hidden">
            <LiveMap />
          </Card>
          <Card>
            <CardHeader title="Stops" subtitle={`${Object.keys(run.stopsDone).length} of ${route.stops.length} done${route.miles ? ` · ${route.miles} mi` : ""}`} />
            <Steps className="mt-5" dense steps={stopSteps(run, d.getChild)} />
          </Card>
          <Card>
            <CardHeader title="Run log" subtitle="Sent to the office as it happens" />
            {run.log.length ? (
              <ul className="mt-4 flex flex-col">
                {run.log.slice(0, 8).map((l, i) => (
                  <li key={`${l.at}-${i}`} className="flex gap-3 border-b border-line py-2.5 text-[14px] last:border-0">
                    <span className="w-[62px] shrink-0 font-mono text-[12px] text-ink-muted tabular">{l.at}</span>
                    <span className={cn(l.tone === "bad" ? "text-bad" : l.tone === "warn" ? "text-ink" : "text-ink-soft")}>{l.text}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-3 text-[14px] text-ink-muted">Nothing yet.</p>
            )}
          </Card>
        </div>
      </div>

      <LateDialog open={late} onClose={() => setLate(false)} />
    </>
  );
}

/* ------------------------------------------------------------------ current stop */

function CurrentStop({ stop }: { stop: RouteStop }) {
  const d = useData();
  const run = useRun();
  const router = useRouter();
  const route = run.route!;
  const wait = d.settings.waitMinutes * 60;
  const left = useWait(run.arrivedAt, wait);
  const [handOff, setHandOff] = useState<string | null>(null);
  const kids = kidsAt(stop, run.riding);
  const here = Boolean(run.arrivedAt);
  const resolved = stopResolved(run, stop);
  const last = run.current === route.stops.length - 1;
  const pickup = isPickup(route, stop);
  const schoolDrop = !pickup && stop.kind === "school";
  const maps = stop.lat != null && stop.lng != null ? `https://www.google.com/maps/dir/?api=1&destination=${stop.lat},${stop.lng}` : `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(stop.address)}`;

  return (
    <section className="overflow-hidden rounded-[22px] border border-line bg-card">
      <div className={cn("p-5 sm:p-6", !here && "bg-bus-card text-[#1d1a2f]")}>
        <div className="flex items-center justify-between gap-3">
          <span className={cn("mono-label", here ? "text-ink-muted" : "text-[#1d1a2f]/70")}>
            Stop {run.current + 1} of {route.stops.length} · {pickup ? "Pick up" : schoolDrop ? "Drop at school" : "Drop off"}
          </span>
          <span className={cn("font-mono text-[13px] tabular", here ? "text-ink-muted" : "text-[#1d1a2f]/70")}>{here ? "Arrived" : stop.time ? `Planned ${fmtClock(stop.time)}` : ""}</span>
        </div>
        <h2 className="mt-3 font-display text-[32px] font-medium leading-[1.02] tracking-[-0.045em] sm:text-[40px]">{stopName(stop)}</h2>
        <p className={cn("mt-1.5 flex items-center gap-1.5 text-[15px]", here ? "text-ink-muted" : "text-[#1d1a2f]/75")}>
          <MapPin className="size-4" /> {stop.address || "No address on file"}
        </p>
        {!here ? (
          <div className="mt-5 flex gap-2">
            <a href={maps} target="_blank" rel="noreferrer" onClick={markDirections} className="inline-flex h-12 items-center justify-center gap-2 rounded-full bg-[#1d1a2f]/[0.08] px-5 text-[15px] font-medium transition-colors hover:bg-[#1d1a2f]/[0.12]">
              <Navigation className="size-4" /> Directions
            </a>
            <button
              type="button"
              disabled={run.pending}
              onClick={() => run.dispatch({ type: "arrive" })}
              className="inline-flex h-12 flex-1 items-center justify-center gap-2 rounded-full bg-[#1d1a2f] px-5 text-[16px] font-medium text-white transition-transform active:scale-[0.98] disabled:opacity-60"
            >
              I&apos;m here
            </button>
          </div>
        ) : null}
      </div>

      {here && kids.length && !schoolDrop ? <WaitTimer left={left ?? wait} total={wait} pickup={pickup} /> : null}

      {kids.length ? (
        <ul className="border-t border-line">
          {kids.map((id) => (
            <ChildRow key={id} id={id} rec={run.kids[id]} pickup={pickup} schoolDrop={schoolDrop} enabled={here && !run.pending} onHandOff={() => setHandOff(id)} />
          ))}
        </ul>
      ) : (
        <p className="border-t border-line px-5 py-5 text-[14px] text-ink-muted sm:px-6">No riders at this stop today. Move on when you&apos;re ready.</p>
      )}

      <div className="border-t border-line p-4 sm:p-5">
        {here || !kids.length ? (
          resolved ? (
            <SlideToConfirm
              key={stop.id}
              tone={last ? "brand" : "ink"}
              label={last ? "Slide to finish the stops" : "Slide to leave this stop"}
              doneLabel={last ? "Stops finished" : "On to the next stop"}
              onConfirm={async () => {
                if ((await run.dispatch({ type: "depart" })) && last) router.push("/route/finish");
              }}
            />
          ) : (
            <p className="flex items-center justify-center gap-2 py-3 text-[14px] text-ink-muted">
              <UserCheck className="size-4" />
              {pickup ? "Check every child on, or mark them absent" : schoolDrop ? "Mark each child dropped at school" : "Hand each child to an approved adult"}
            </p>
          )
        ) : (
          <p className="py-3 text-center text-[14px] text-ink-muted">Tap “I&apos;m here” when you pull up.</p>
        )}
      </div>

      {handOff ? <HandOffDialog id={handOff} onClose={() => setHandOff(null)} /> : null}
    </section>
  );
}

function WaitTimer({ left, total, pickup }: { left: number; total: number; pickup: boolean }) {
  const up = left === 0;
  const mins = Math.round(total / 60);
  return (
    <div className={cn("flex items-center gap-4 border-t border-line px-5 py-4 sm:px-6", up && "bg-coral-soft")}>
      <Ring value={left / total} size={52} stroke={5} tone={up ? "bad" : left < 60 ? "warn" : "good"}>
        <Timer className="size-4 text-ink-muted" />
      </Ring>
      <div className="min-w-0 flex-1">
        <p className="font-mono text-[24px] font-medium leading-none tabular">{mmss(left)}</p>
        <p className="mt-1 text-[13px] text-ink-muted">
          {pickup
            ? up
              ? `${mins} minutes are up. You can mark a child who hasn't come out as absent.`
              : `Wait up to ${mins} minutes for the children to come out.`
            : up
              ? `${mins} minutes are up. If no approved adult is here, alert the office.`
              : `Wait up to ${mins} minutes for an approved adult.`}
        </p>
      </div>
    </div>
  );
}

function ChildRow({ id, rec, pickup, schoolDrop, enabled, onHandOff }: { id: string; rec?: ChildRec; pickup: boolean; schoolDrop: boolean; enabled: boolean; onHandOff: () => void }) {
  const run = useRun();
  const c = run.child(id);
  if (!c) return null;
  const state = rec?.state ?? "waiting";
  const settled = pickup ? state === "on" || state === "absent" : state === "off" || state === "held" || state === "absent";
  return (
    <li className="flex flex-wrap items-center gap-3 border-b border-line px-5 py-4 last:border-0 sm:px-6">
      <Avatar seed={c.id} name={c.first} photo={c.photo} size={44} />
      <div className="min-w-0 flex-1">
        <p className="text-[16px] font-medium">
          {c.first} {c.last}
        </p>
        <p className="text-[13px] text-ink-muted">
          {[c.age != null ? `Age ${c.age}` : null, c.grade ? `${c.grade} grade` : null].filter(Boolean).join(" · ")}
          {!pickup && !schoolDrop && c.dropOffAlone ? " · OK without an adult" : ""}
        </p>
        {c.medical ? (
          <p className="mt-1 inline-flex items-center gap-1.5 text-[13px] font-medium text-bad">
            <HeartPulse className="size-3.5" /> {c.medical}
          </p>
        ) : null}
      </div>
      {settled ? (
        <div className="flex items-center gap-2">
          {state === "on" ? (
            <Badge tone="good" dot>
              On board
            </Badge>
          ) : state === "absent" ? (
            <Badge tone="neutral">Absent</Badge>
          ) : state === "held" ? (
            <Badge tone="bad" dot>
              Office alerted
            </Badge>
          ) : (
            <Badge tone="good" icon={<Check className="size-3.5" />}>
              {rec?.by === "alone" ? "No adult needed" : (rec?.by?.split(" · ")[0] ?? "Dropped off")}
            </Badge>
          )}
          {state !== "absent" || pickup ? (
            <button
              type="button"
              disabled={run.pending}
              onClick={() => run.dispatch({ type: "undo", id })}
              aria-label={`Undo for ${c.first}`}
              className="grid size-8 place-items-center rounded-lg text-ink-muted transition-colors hover:bg-raised hover:text-ink"
            >
              <Undo2 className="size-4" />
            </button>
          ) : null}
        </div>
      ) : pickup ? (
        <div className="flex w-full gap-2 sm:w-auto">
          <Button variant="outline" size="md" disabled={!enabled} onClick={() => run.dispatch({ type: "absent", id })} icon={<CircleSlash className="size-4" />} className="flex-1 sm:flex-none">
            Absent
          </Button>
          <Button variant={enabled ? "ink" : "outline"} size="md" disabled={!enabled} onClick={() => run.dispatch({ type: "board", id })} icon={<Check className="size-4" />} className="flex-1 sm:flex-none">
            On board
          </Button>
        </div>
      ) : schoolDrop ? (
        <Button variant={enabled ? "ink" : "outline"} size="md" disabled={!enabled} onClick={() => run.dispatch({ type: "handOff", id, by: "School" })} icon={<School className="size-4" />} className="w-full sm:w-auto">
          At school
        </Button>
      ) : (
        <Button variant={enabled ? "ink" : "outline"} size="md" disabled={!enabled} onClick={onHandOff} icon={<UserCheck className="size-4" />} className="w-full sm:w-auto">
          Hand off
        </Button>
      )}
    </li>
  );
}

/* ------------------------------------------------------------------ hand-off */

const ALONE = "alone";
type Receiver = { id: string; name: string; relationship: string; photo_path: string | null };

function HandOffDialog({ id, onClose }: { id: string; onClose: () => void }) {
  const run = useRun();
  const [pick, setPick] = useState<string | null>(null);
  const [confirmHold, setConfirmHold] = useState(false);
  const [people, setPeople] = useState<Receiver[] | null>(null);
  const c = run.child(id);
  useEffect(() => {
    let live = true;
    rpc<Receiver[]>("driver_receivers", { p_child: id }).then((r) => live && setPeople(r.ok ? (r.data ?? []) : []));
    return () => {
      live = false;
    };
  }, [id]);
  const chosen = pick === ALONE && c?.dropOffAlone ? { id: ALONE, name: "alone", relationship: "" } : people?.find((p) => p.id === pick);

  return (
    <Dialog
      open
      onClose={onClose}
      size="sm"
      icon={<UserCheck className="size-5" />}
      title={c ? `Who's receiving ${c.first}?` : ""}
      description="Only hand a child to someone on this list. Ask for photo ID if you don't know them."
      footer={
        confirmHold ? (
          <>
            <Button variant="soft" size="sm" onClick={() => setConfirmHold(false)}>
              Back
            </Button>
            <Button
              variant="ink"
              size="sm"
              icon={<BellRing className="size-4" />}
              disabled={run.pending}
              onClick={async () => {
                if (await run.dispatch({ type: "hold", id })) onClose();
              }}
            >
              Alert the office
            </Button>
          </>
        ) : (
          <>
            <Button variant="danger" size="sm" icon={<UserRoundX className="size-4" />} onClick={() => setConfirmHold(true)} className="mr-auto">
              No approved adult
            </Button>
            <Button
              variant="ink"
              size="sm"
              disabled={!chosen || run.pending}
              onClick={async () => {
                if (chosen && (await run.dispatch({ type: "handOff", id, by: chosen.id === ALONE ? "alone" : `${chosen.name} · ${chosen.relationship}` }))) onClose();
              }}
            >
              {chosen ? (chosen.id === ALONE ? "Dropped off" : `Hand to ${chosen.name.split(" ")[0]}`) : "Choose someone"}
            </Button>
          </>
        )
      }
    >
      {confirmHold && c ? (
        <div className="rounded-2xl border border-[color-mix(in_oklab,var(--color-bad)_30%,transparent)] bg-coral-soft p-4">
          <p className="text-[15px] font-medium">{c.first} stays on the van.</p>
          <ul className="mt-2 flex list-disc flex-col gap-1 pl-5 text-[14px] text-ink-soft">
            <li>The office calls the parent and the approved adults now.</li>
            <li>Keep {c.first} buckled in and carry on with the route.</li>
            <li>The office tells you where to bring {c.first}. Don&apos;t call the family yourself.</li>
          </ul>
        </div>
      ) : (
        <ul className="flex flex-col gap-2" role="radiogroup" aria-label="Approved adults">
          {c?.dropOffAlone ? (
            <li>
              <button
                type="button"
                role="radio"
                aria-checked={pick === ALONE}
                onClick={() => setPick(ALONE)}
                className={cn("flex w-full items-center gap-3 rounded-2xl border p-3 text-left transition-colors", pick === ALONE ? "border-ink bg-card shadow-[0_0_0_1px_var(--color-ink)]" : "border-line hover:bg-raised/60")}
              >
                <span className="grid size-10 shrink-0 place-items-center rounded-full bg-raised text-ink-muted">
                  <House className="size-5" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[15px] font-medium">No adult needed</span>
                  <span className="block text-[13px] text-ink-muted">The office OK&apos;d dropping {c.first} off alone</span>
                </span>
                <span className={cn("grid size-5 place-items-center rounded-full border", pick === ALONE ? "border-ink bg-ink text-cream" : "border-line-strong")}>{pick === ALONE ? <Check className="size-3 stroke-[3]" /> : null}</span>
              </button>
            </li>
          ) : null}
          {people === null ? (
            <li className="py-4 text-center text-[14px] text-ink-muted">Loading the list…</li>
          ) : (
            people.map((p) => {
              const on = pick === p.id;
              return (
                <li key={p.id}>
                  <button
                    type="button"
                    role="radio"
                    aria-checked={on}
                    onClick={() => setPick(p.id)}
                    className={cn("flex w-full items-center gap-3 rounded-2xl border p-3 text-left transition-colors", on ? "border-ink bg-card shadow-[0_0_0_1px_var(--color-ink)]" : "border-line hover:bg-raised/60")}
                  >
                    <Avatar seed={p.id} name={p.name} size={40} />
                    <span className="min-w-0 flex-1">
                      <span className="block text-[15px] font-medium">{p.name}</span>
                      <span className="block text-[13px] text-ink-muted">{p.relationship}</span>
                    </span>
                    <span className={cn("grid size-5 place-items-center rounded-full border", on ? "border-ink bg-ink text-cream" : "border-line-strong")}>{on ? <Check className="size-3 stroke-[3]" /> : null}</span>
                  </button>
                </li>
              );
            })
          )}
        </ul>
      )}
    </Dialog>
  );
}

/* ------------------------------------------------------------------ side panels */

function LiveMap() {
  const run = useRun();
  const route = run.route!;
  const positions = useVanPositions(run.run && run.phase !== "closed" ? [run.run.id] : []);
  const pos = run.run ? positions[run.run.id] : undefined;
  return (
    <GeoMap
      className="h-[260px] lg:h-[300px]"
      path
      color={routeTone(route)}
      emptyText="The map shows once the stops have addresses we can place."
      points={route.stops.map((s, idx) => ({
        id: s.id,
        lat: s.lat,
        lng: s.lng,
        label: s.kind === "school" ? "S" : String(idx + 1),
        title: s.label,
        state: s.kind === "school" ? "school" : run.stopsDone[s.id] ? "done" : idx === run.current ? "next" : "todo",
      }))}
      vans={pos ? [{ id: "me", lat: pos.lat, lng: pos.lng, label: run.van?.name ?? "Van", tone: "data", color: routeTone(route) }] : []}
    />
  );
}

function stopSteps(run: ReturnType<typeof useRun>, getChild: ReturnType<typeof useData>["getChild"]): Step[] {
  const route = run.route!;
  return route.stops.map((s, idx) => {
    const kids = kidsAt(s, run.riding);
    const held = kids.some((id) => run.kids[id]?.state === "held");
    const doneAt = run.stopsDone[s.id];
    const names = kids.map((id) => {
      const k = run.kids[id];
      const n = getChild(id)?.first ?? "?";
      if (k?.state === "absent") return `${n} (absent)`;
      if (k?.state === "held") return `${n} (on van)`;
      return n;
    });
    return {
      title: stopName(s),
      detail: names.length ? names.join(", ") : "No riders today",
      meta: doneAt ?? (idx === run.current && run.phase === "live" ? (run.arrivedAt ? "Here" : fmtClock(s.time)) : fmtClock(s.time)),
      state: held ? "alert" : doneAt ? "done" : idx === run.current && run.phase === "live" ? "current" : "todo",
    };
  });
}

function QuickAction({ icon: glyph, label, href, onClick, color, disabled }: { icon: React.ReactNode; label: string; href?: string; onClick?: () => void; color: string; disabled?: boolean }) {
  const cls = "flex h-[84px] flex-col items-center justify-center gap-2 rounded-2xl border border-line bg-card text-[13px] font-medium text-ink transition-colors hover:bg-raised/60 active:scale-[0.98] disabled:opacity-40";
  const icon = (
    <span className="grid size-8 place-items-center rounded-[10px] [&_svg]:size-4" style={{ background: `color-mix(in oklab, ${color} 12%, var(--color-card))`, color: `color-mix(in oklab, ${color} 80%, var(--color-ink))` }}>
      {glyph}
    </span>
  );
  if (href?.startsWith("/"))
    return (
      <Link href={href} className={cls}>
        {icon}
        {label}
      </Link>
    );
  if (href)
    return (
      <a href={href} className={cls}>
        {icon}
        {label}
      </a>
    );
  return (
    <button type="button" onClick={onClick} className={cls} disabled={disabled}>
      {icon}
      {label}
    </button>
  );
}

function NotStarted() {
  const run = useRun();
  return (
    <div className="mx-auto max-w-md pt-16 text-center">
      <p className="mono-label text-ink-muted">{run.route?.name}</p>
      <h1 className="mt-3 font-display text-[28px] font-medium tracking-[-0.04em]">Not started yet</h1>
      <p className="mt-2 text-[15px] text-ink-muted">Clock in and do the pre-trip check first. The route opens when the van passes.</p>
      <Button variant="primary" size="lg" href="/start" linkAs={Link} className="mt-6" arrow>
        {run.run?.clockIn ? "Finish the pre-trip" : "Clock in and start pre-trip"}
      </Button>
    </div>
  );
}

function NoRun() {
  return (
    <div className="mx-auto max-w-md pt-16 text-center">
      <h1 className="font-display text-[28px] font-medium tracking-[-0.04em]">No route today</h1>
      <p className="mt-2 text-[15px] text-ink-muted">You don&apos;t have a run today. Your schedule shows the next one.</p>
      <Button variant="outline" size="lg" href="/schedule" linkAs={Link} className="mt-6" arrow>
        My schedule
      </Button>
    </div>
  );
}

function Finished() {
  const run = useRun();
  return (
    <section className="rounded-[22px] bg-bus-card p-6 text-[#1d1a2f]">
      <p className="mono-label text-[#1d1a2f]/70">{run.phase === "closed" ? "Clocked out" : "Before you clock out"}</p>
      <h2 className="mt-3 font-display text-[32px] font-medium leading-[1.02] tracking-[-0.045em]">{run.phase === "closed" ? "Route closed" : "Walk the van"}</h2>
      <p className="mt-2 text-[15px] text-[#1d1a2f]/75">{run.phase === "closed" ? "Every rider is accounted for. Thanks." : "Check every seat and row, then clock out. The route can't close until you do."}</p>
      {run.phase !== "closed" ? (
        <Link href="/route/finish" className="mt-5 inline-flex h-12 items-center gap-2 rounded-full bg-[#1d1a2f] px-6 text-[16px] font-medium text-white">
          Empty-van check <ArrowRight className="size-4" />
        </Link>
      ) : null}
    </section>
  );
}
