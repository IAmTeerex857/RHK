"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Layers, Map as MapIcon, MessageSquare, Phone, Users } from "lucide-react";
import { ago, fmtClock, fmtTime, routeTone, runSignal } from "@rhk/data";
import { useData, useVanPositions } from "@rhk/data/context";
import { Avatar, AvatarStack } from "@rhk/ui/components/avatar";
import { Badge, StatusDot } from "@rhk/ui/components/badge";
import { EmptyState, Steps } from "@rhk/ui/components/blocks";
import { Button } from "@rhk/ui/components/button";
import { Card } from "@rhk/ui/components/card";
import { IconButton, Menu } from "@rhk/ui/components/controls";
import { GeoMap } from "@rhk/ui/components/geo-map";
import { Segmented } from "@rhk/ui/components/segmented";
import { PageHeader } from "@rhk/ui/shell/app-shell";
import { cn } from "@rhk/ui/lib/cn";
import { runTone } from "../routes/route-detail";

export function LiveView() {
  const d = useData();
  const router = useRouter();
  const [filter, setFilter] = useState<"road" | "all" | "late">("road");
  const [layers, setLayers] = useState({ vans: true, names: false });
  const runs = d.todayRuns.filter((r) => d.getRoute(r.routeId)).sort((a, b) => (d.getRoute(a.routeId)!.slot + d.getRoute(a.routeId)!.number).localeCompare(d.getRoute(b.routeId)!.slot + d.getRoute(b.routeId)!.number));
  const onRoad = runs.filter((r) => r.status === "running");
  const positions = useVanPositions(onRoad.map((r) => r.id));
  const list = filter === "late" ? runs.filter((r) => r.lateMinutes > 0 || r.quietAlertedAt) : filter === "road" ? onRoad : runs;
  const [sel, setSel] = useState<string | null>(null);
  const run = runs.find((r) => r.id === sel) ?? list[0] ?? runs[0];

  if (!runs.length) {
    return (
      <>
        <PageHeader title="Live map" description="Vans show here while a driver is running a route." />
        <Card>
          <EmptyState
            icon={<MapIcon />}
            title="No runs today"
            body={d.routes.length ? "Today's runs appear here on school days. Vans move on the map once a driver starts a route." : "Create routes first. Each school day's runs then appear here."}
            action={
              <Button href="/routes" linkAs={Link} variant="outline" size="sm">
                Routes
              </Button>
            }
          />
        </Card>
      </>
    );
  }

  const route = d.getRoute(run.routeId)!;
  const driver = d.getDriver(run.driverId);
  const van = d.getVan(route.vanId);
  const pos = positions[run.id];
  const runStop = (id: string) => run.stops.find((x) => x.stopId === id);
  const nextIdx = run.status === "running" ? route.stops.findIndex((s) => !runStop(s.id)?.doneAt) : -1;
  const onBoard = run.children.filter((c) => c.state === "on");

  return (
    <>
      <PageHeader
        title="Live map"
        description={`${onRoad.length} ${onRoad.length === 1 ? "van" : "vans"} on the road · positions update as the driver's phone sends them`}
        actions={
          <Segmented
            aria-label="Filter"
            value={filter}
            onChange={setFilter}
            options={[
              { value: "road", label: "On the road", count: onRoad.length },
              { value: "all", label: "All today", count: runs.length },
              { value: "late", label: "Needs a look", count: runs.filter((r) => r.lateMinutes > 0 || r.quietAlertedAt).length },
            ]}
          />
        }
      />
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[340px_1fr]">
        <div className="order-2 flex flex-col gap-2 xl:order-1">
          {list.length ? (
            list.map((r) => {
              const rt = d.getRoute(r.routeId)!;
              const dr = d.getDriver(r.driverId);
              const t = runTone(r);
              const on = r.id === run.id;
              const done = r.stops.filter((s) => s.doneAt).length;
              const p = positions[r.id];
              return (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => setSel(r.id)}
                  className={cn("rounded-2xl border p-4 text-left transition-colors", on ? "border-ink/20 bg-card shadow-[0_0_0_1px_var(--color-ink)]" : "border-line bg-card hover:border-line-strong")}
                >
                  <div className="flex items-center gap-3">
                    <Avatar seed={dr?.id ?? rt.id} name={dr?.name ?? rt.name} photo={dr?.photo} size={34} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[14px] font-medium">{rt.name}</p>
                      <p className="truncate text-[13px] text-ink-muted">{[d.getVan(rt.vanId)?.name, dr?.name].filter(Boolean).join(" · ")}</p>
                    </div>
                    <Badge tone={runSignal(r) ? "bad" : t.tone} dot>
                      {runSignal(r) ?? t.label}
                    </Badge>
                  </div>
                  <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-raised">
                    <div className="h-full rounded-full" style={{ width: `${Math.max(4, (done / Math.max(rt.stops.length, 1)) * 100)}%`, background: routeTone(rt) }} />
                  </div>
                  <p className="mt-2 flex justify-between font-mono text-[12px] text-ink-muted tabular">
                    <span>
                      {done}/{rt.stops.length} stops
                    </span>
                    <span>{r.status === "running" ? (p ? `seen ${ago(p.at)}` : "no position yet") : `${r.children.filter((c) => c.state === "on").length} on board`}</span>
                  </p>
                </button>
              );
            })
          ) : (
            <Card>
              <p className="text-[14px] text-ink-muted">{filter === "road" ? "No van is on the road right now." : "Nothing needs a look."}</p>
            </Card>
          )}
        </div>

        <Card flush className="order-1 overflow-hidden xl:order-2">
          <div className="relative pt-[300px] sm:h-[56vh] sm:min-h-[360px] sm:pt-0 xl:h-[calc(100dvh-220px)]">
            <GeoMap
              className="absolute inset-x-0 top-0 h-[300px] sm:inset-0 sm:h-auto"
              path
              color={routeTone(route)}
              labels={layers.names}
              emptyText="This route's stops can't be placed on the map yet. Check their addresses on the route page."
              points={route.stops.map((s, i) => ({
                id: s.id,
                lat: s.lat,
                lng: s.lng,
                label: s.kind === "school" ? "S" : String(i + 1),
                title: s.label,
                state: s.kind === "school" ? "school" : runStop(s.id)?.doneAt ? "done" : i === nextIdx ? "next" : "todo",
              }))}
              vans={[
                ...(pos && run.status === "running" ? [{ id: run.id, lat: pos.lat, lng: pos.lng, label: van?.name ?? "Van", tone: (run.lateMinutes ? "bad" : "data") as "bad" | "data", color: routeTone(route) }] : []),
                ...(layers.vans
                  ? onRoad
                      .filter((r) => r.id !== run.id && positions[r.id])
                      .map((r) => ({ id: r.id, lat: positions[r.id].lat, lng: positions[r.id].lng, label: d.getVan(d.getRoute(r.routeId)?.vanId)?.name ?? "Van", tone: (r.lateMinutes ? "bad" : "data") as "bad" | "data", color: routeTone(d.getRoute(r.routeId)) }))
                  : []),
              ]}
            />
            <div className="absolute left-3 top-3 flex flex-col gap-1.5">
              <Menu
                align="start"
                trigger={({ toggle }) => (
                  <IconButton label="Map layers" size="sm" onClick={toggle}>
                    <Layers className="size-4" />
                  </IconButton>
                )}
                items={[
                  { label: "Other vans", hint: layers.vans ? "On" : "Off", onSelect: () => setLayers((l) => ({ ...l, vans: !l.vans })) },
                  { label: "Stop names", hint: layers.names ? "On" : "Off", onSelect: () => setLayers((l) => ({ ...l, names: !l.names })) },
                ]}
              />
            </div>
            <div className="relative border-t border-line sm:absolute sm:bottom-3 sm:left-3 sm:w-[380px] sm:border-0">
              <div className="bg-card p-4 sm:rounded-2xl sm:border sm:border-line sm:bg-card/95 sm:shadow-float sm:backdrop-blur-md">
                <div className="flex items-center gap-3">
                  <Avatar seed={driver?.id ?? route.id} name={driver?.name ?? route.name} photo={driver?.photo} size={40} />
                  <div className="min-w-0 flex-1">
                    <p className="text-[15px] font-medium">{driver?.name ?? "No driver"}</p>
                    <p className="text-[13px] text-ink-muted">
                      {[van?.name, van?.plate, run.startedAt ? `started ${fmtTime(run.startedAt)}` : route.start ? `leaves ${fmtClock(route.start)}` : "not started yet"].filter(Boolean).join(" · ")}
                    </p>
                  </div>
                  {driver?.phone ? (
                    <IconButton label={`Call ${driver.name}`} size="sm" onClick={() => (window.location.href = `tel:${driver.phone}`)}>
                      <Phone className="size-4" />
                    </IconButton>
                  ) : null}
                  {driver ? (
                    <IconButton label={`Message ${driver.name}`} size="sm" variant="ink" onClick={() => router.push(`/messages?driver=${driver.id}`)}>
                      <MessageSquare className="size-4" />
                    </IconButton>
                  ) : null}
                </div>
                {runSignal(run) ? (
                  <p className="mt-3 rounded-xl bg-coral-soft px-3 py-2 text-[13px] text-ink">
                    {run.appLeftAlertedAt && run.appLeftAt
                      ? run.appLeftReason === "directions"
                        ? `${driver?.name.split(" ")[0] ?? "The driver"} opened directions in another app ${ago(run.appLeftAt)}. The van's position is paused until they come back.`
                        : `${driver?.name.split(" ")[0] ?? "The driver"} left the driver app ${ago(run.appLeftAt)}. The van's position is paused. Check in with them.`
                      : `Location stopped updating ${pos ? ago(pos.at) : ""}. The app may be closed or the phone off.`}
                  </p>
                ) : null}
                <div className="mt-4 max-h-[200px] overflow-y-auto pr-1">
                  {route.stops.length ? (
                    <Steps
                      dense
                      steps={route.stops.map((s, i) => {
                        const st = runStop(s.id);
                        return {
                          title: s.label,
                          detail: s.childIds.length ? s.childIds.map((c) => d.getChild(c)?.first).filter(Boolean).join(", ") : s.address,
                          meta: st?.doneAt ? fmtTime(st.doneAt) : st?.arrivedAt ? `here ${fmtTime(st.arrivedAt)}` : fmtClock(s.time),
                          state: st?.doneAt ? "done" : i === nextIdx ? "current" : "todo",
                        };
                      })}
                    />
                  ) : (
                    <p className="text-[13px] text-ink-muted">This route has no stops yet.</p>
                  )}
                </div>
                <div className="mt-4 flex items-center justify-between border-t border-line pt-3">
                  <span className="flex items-center gap-2 text-[13px] text-ink-muted">
                    <Users className="size-4" /> {onBoard.length} on board
                    {onBoard.length ? <AvatarStack size={22} people={onBoard.map((c) => ({ seed: c.childId, name: d.getChild(c.childId)?.first ?? "?", photo: d.getChild(c.childId)?.photo }))} /> : null}
                  </span>
                  <Button variant="ghost" size="xs" href={`/routes/${route.id}`} linkAs={Link}>
                    Route details
                  </Button>
                </div>
              </div>
            </div>
            {onRoad.length > 1 ? (
              <div className="absolute left-3 top-3 hidden items-center gap-3 rounded-full border border-line bg-card/95 px-3.5 py-2 text-[12px] shadow-subtle backdrop-blur sm:flex">
                {onRoad.map((r) => {
                  const rt = d.getRoute(r.routeId)!;
                  return (
                    <span key={r.id} className="inline-flex items-center gap-1.5 text-ink">
                      <span className="size-2 rounded-[3px]" style={{ background: routeTone(rt) }} aria-hidden />
                      Route {rt.number}
                    </span>
                  );
                })}
                <span className="h-3 w-px bg-line-strong" aria-hidden />
                <StatusDot tone="bad">Behind</StatusDot>
              </div>
            ) : null}
          </div>
        </Card>
      </div>
    </>
  );
}
