"use client";

import Link from "next/link";
import { useState } from "react";
import { Clock3, Gauge, MapPin, Pencil, Plus, Route as RouteIcon, School as SchoolIcon, Trash2 } from "lucide-react";
import { fmtClock, routeTone, type Satellite, type School } from "@rhk/data";
import { useData } from "@rhk/data/context";
import { remove, save } from "@rhk/data/actions";
import { Avatar } from "@rhk/ui/components/avatar";
import { Badge } from "@rhk/ui/components/badge";
import { EmptyState } from "@rhk/ui/components/blocks";
import { Button } from "@rhk/ui/components/button";
import { Card, CardHeader } from "@rhk/ui/components/card";
import { FlowRouter } from "@rhk/ui/components/flow";
import { SegmentBar } from "@rhk/ui/components/charts";
import { ChoiceChips, Menu, Select, Switch } from "@rhk/ui/components/controls";
import { Dialog } from "@rhk/ui/components/dialog";
import { Field } from "@rhk/ui/components/field";
import { toast } from "@rhk/ui/components/toast";
import { Segmented, Tabs } from "@rhk/ui/components/segmented";
import { DataTable } from "@rhk/ui/components/table";
import { PageHeader } from "@rhk/ui/shell/app-shell";
import { MoreButton } from "@rhk/ui/components/card";

const emptySchool = { id: "", name: "", short: "", address: "", city: "", bellAm: "", bellPm: "" };
const emptyStop = { id: "", name: "", address: "", windowAm: "", windowPm: "" };

export function RoutesView() {
  const d = useData();
  const { routes, schools, satellites, vans, drivers, children } = d;
  const [tab, setTab] = useState<"routes" | "schools" | "stops">(routes.length || !schools.length ? "routes" : "routes");
  const [slot, setSlot] = useState<"am" | "pm">(routes.some((r) => r.slot === "pm") || !routes.length ? "pm" : "am");
  const [dialog, setDialog] = useState<null | "route" | "school" | "stop">(null);
  const [deleting, setDeleting] = useState<null | { kind: "school" | "stop"; id: string; name: string }>(null);
  const [err, setErr] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  const nextNo = Math.max(0, ...routes.map((r) => r.number)) + 1;
  const [nr, setNr] = useState({ number: String(nextNo), slot: "pm" as "am" | "pm", vanId: "", driverId: "", start: "", end: "" });
  const [ns, setNs] = useState(emptySchool);
  const [nst, setNst] = useState(emptyStop);
  const close = () => {
    setDialog(null);
    setErr(undefined);
  };
  const ok = (title: string, body?: string) => toast(title, { body });
  const bad = (msg: string) => setErr(msg);

  const createRoute = async () => {
    const n = Number(nr.number);
    if (!(n > 0)) return bad("Give the route a number, like 1.");
    if (routes.some((r) => r.number === n && r.slot === nr.slot)) return bad(`There's already a ${nr.slot === "am" ? "morning" : "afternoon"} Route ${n}.`);
    setBusy(true);
    const r = await save("routes", {
      name: `Route ${n} · ${nr.slot === "am" ? "Morning" : "Afternoon"}`,
      number: n,
      slot: nr.slot,
      van_id: nr.vanId || null,
      driver_id: nr.driverId || null,
      start_time: nr.start || null,
      end_time: nr.end || null,
    });
    setBusy(false);
    if (!r.ok) return bad(r.message);
    ok(`Route ${n} created`, "Open it to add stops and children.");
    setSlot(nr.slot);
    setNr((x) => ({ ...x, number: String(n + 1) }));
    close();
  };

  const saveSchool = async () => {
    if (!ns.name.trim()) return bad("Enter the school's name.");
    setBusy(true);
    const r = await save(
      "schools",
      { name: ns.name.trim(), short: ns.short.trim() || ns.name.trim().split(" ")[0], address: ns.address.trim(), city: ns.city.trim(), bell_am: ns.bellAm || null, bell_pm: ns.bellPm || null },
      ns.id || undefined,
    );
    setBusy(false);
    if (!r.ok) return bad(r.message);
    ok(ns.id ? `${ns.name.trim()} saved` : `${ns.name.trim()} added`);
    setNs(emptySchool);
    close();
  };

  const saveStop = async () => {
    if (!nst.name.trim() || !nst.address.trim()) return bad("A name and an address are needed.");
    setBusy(true);
    const r = await save("satellite_stops", { name: nst.name.trim(), address: nst.address.trim(), window_am: nst.windowAm.trim(), window_pm: nst.windowPm.trim() }, nst.id || undefined);
    setBusy(false);
    if (!r.ok) return bad(r.message);
    ok(nst.id ? `${nst.name.trim()} saved` : `${nst.name.trim()} added`, nst.id ? undefined : "Add it to a route from the route's stop list.");
    setNst(emptyStop);
    close();
  };

  const stopUses = (s: Satellite) => routes.filter((r) => r.stops.some((x) => x.satelliteId === s.id));
  const toggleStop = async (s: Satellite, on: boolean) => {
    if (!on && stopUses(s).length) return toast(`${s.name} is on a route`, { body: `Remove it from ${stopUses(s).map((r) => r.name).join(", ")} first.`, tone: "bad" });
    const r = await save("satellite_stops", { active: on }, s.id);
    toast(r.ok ? (on ? `${s.name} is in use again` : `${s.name} turned off`) : "Not changed", { body: r.ok ? undefined : r.message, tone: r.ok ? "good" : "bad" });
  };

  const schoolKids = (s: School) => children.filter((c) => c.schoolId === s.id && c.status === "active").length;
  const schoolRoutes = (s: School) => [...new Set(routes.filter((r) => r.stops.some((x) => x.schoolId === s.id)).map((r) => `Route ${r.number}`))].join(", ");

  return (
    <>
      <PageHeader
        title="Routes"
        description="Each van runs a morning and an afternoon route. Add schools and satellite stops, then build each route's stops and riders."
        actions={
          <Button
            variant="ink"
            size="sm"
            icon={<Plus className="size-4" />}
            onClick={() => {
              setErr(undefined);
              if (tab === "schools") setNs(emptySchool);
              if (tab === "stops") setNst(emptyStop);
              setDialog(tab === "routes" ? "route" : tab === "schools" ? "school" : "stop");
            }}
          >
            {tab === "routes" ? "New route" : tab === "schools" ? "Add school" : "Add satellite stop"}
          </Button>
        }
      />
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <Tabs
          value={tab}
          onChange={setTab}
          options={[
            { value: "routes", label: "Routes", count: routes.length },
            { value: "schools", label: "Schools", count: schools.length },
            { value: "stops", label: "Satellite stops", count: satellites.length },
          ]}
        />
        {tab === "routes" && routes.length ? (
          <Segmented
            size="sm"
            value={slot}
            onChange={setSlot}
            options={[
              { value: "am", label: "Morning", count: routes.filter((r) => r.slot === "am").length },
              { value: "pm", label: "Afternoon", count: routes.filter((r) => r.slot === "pm").length },
            ]}
          />
        ) : null}
      </div>

      {tab === "routes" ? (
        !routes.length ? (
          <Card>
            <EmptyState
              icon={<RouteIcon />}
              title="No routes yet"
              body={
                schools.length
                  ? "Create a route for each van's morning and afternoon run, then add its stops."
                  : "Start by adding the schools you serve under Schools. Then create a route for each van's morning and afternoon run."
              }
              action={
                schools.length ? (
                  <Button variant="ink" size="sm" icon={<Plus className="size-4" />} onClick={() => setDialog("route")}>
                    New route
                  </Button>
                ) : (
                  <Button variant="outline" size="sm" icon={<SchoolIcon className="size-4" />} onClick={() => setTab("schools")}>
                    Go to Schools
                  </Button>
                )
              }
            />
          </Card>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
            {routes
              .filter((r) => r.slot === slot)
              .map((r) => {
                const van = d.getVan(r.vanId);
                const drv = d.getDriver(r.driverId);
                const riders = new Set(r.stops.flatMap((s) => s.childIds)).size;
                const schoolNames = [...new Set(r.stops.filter((s) => s.schoolId).map((s) => d.getSchool(s.schoolId)?.short || d.getSchool(s.schoolId)?.name))].filter(Boolean);
                return (
                  <Link key={r.id} href={`/routes/${r.id}`} className="group">
                    <Card className="h-full transition-[border-color,box-shadow] group-hover:border-line-strong group-hover:shadow-card">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <p className="flex items-center gap-2 font-display text-[18px] font-medium tracking-[-0.02em]">
                            <span className="size-2.5 rounded-[3px]" style={{ background: routeTone(r) }} aria-hidden />
                            Route {r.number}
                          </p>
                          <p className="mt-0.5 text-[13px] text-ink-muted">{schoolNames.join(", ") || "No schools yet"}</p>
                        </div>
                        {van ? <Badge tone={van.status === "in_service" ? "neutral" : "warn"}>{van.name}</Badge> : <Badge tone="warn">No van</Badge>}
                      </div>
                      <div className="mt-5 flex items-center gap-2.5">
                        {drv ? (
                          <>
                            <Avatar seed={drv.id} name={drv.name} photo={drv.photo} size={28} />
                            <span className="text-[14px]">{drv.name}</span>
                          </>
                        ) : (
                          <span className="text-[14px] text-ink-muted">No driver yet</span>
                        )}
                      </div>
                      <div className="mt-5">
                        <div className="mb-2 flex justify-between text-[13px] text-ink-muted">
                          <span>Seats</span>
                          <span className="font-mono tabular">
                            {riders}
                            {van ? `/${van.capacity}` : ""}
                          </span>
                        </div>
                        <SegmentBar value={riders} total={van?.capacity ?? Math.max(riders, 1)} color={routeTone(r)} size="sm" label="Seats used" />
                      </div>
                      <dl className="mt-5 grid grid-cols-[0.7fr_1.4fr_0.8fr] gap-3 border-t border-line pt-4 text-[13px]">
                        <div>
                          <dt className="flex items-center gap-1 text-ink-muted">
                            <MapPin className="size-3.5" /> Stops
                          </dt>
                          <dd className="mt-1 font-mono text-[14px] tabular">{r.stops.length}</dd>
                        </div>
                        <div>
                          <dt className="flex items-center gap-1 text-ink-muted">
                            <Clock3 className="size-3.5" /> Window
                          </dt>
                          <dd className="mt-1 whitespace-nowrap font-mono text-[14px] tabular">{r.start ? `${fmtClock(r.start)}${r.end ? `–${fmtClock(r.end)}` : ""}` : "Not set"}</dd>
                        </div>
                        <div>
                          <dt className="flex items-center gap-1 text-ink-muted">
                            <Gauge className="size-3.5" /> Miles
                          </dt>
                          <dd className="mt-1 font-mono text-[14px] tabular">{r.miles || "–"}</dd>
                        </div>
                      </dl>
                    </Card>
                  </Link>
                );
              })}
            {!routes.some((r) => r.slot === slot) ? (
              <Card className="border-dashed md:col-span-2 xl:col-span-4">
                <EmptyState
                  title={`No ${slot === "am" ? "morning" : "afternoon"} routes yet`}
                  action={
                    <Button
                      variant="outline"
                      size="sm"
                      icon={<Plus className="size-4" />}
                      onClick={() => {
                        setNr((x) => ({ ...x, slot }));
                        setDialog("route");
                      }}
                    >
                      New {slot === "am" ? "morning" : "afternoon"} route
                    </Button>
                  }
                />
              </Card>
            ) : (
              <Dispatch slot={slot} />
            )}
          </div>
        )
      ) : tab === "schools" ? (
        <Card flush>
          <DataTable
            rows={schools}
            empty={
              <EmptyState
                icon={<SchoolIcon />}
                title="No schools yet"
                body="Add the schools your routes serve, with their bell times."
                action={
                  <Button variant="ink" size="sm" icon={<Plus className="size-4" />} onClick={() => setDialog("school")}>
                    Add school
                  </Button>
                }
              />
            }
            rowKey={(s) => s.id}
            columns={[
              {
                key: "name",
                header: "School",
                cell: (s) => (
                  <span className="flex items-center gap-3">
                    <span className="grid size-8 place-items-center rounded-lg bg-raised">
                      <SchoolIcon className="size-4" />
                    </span>
                    <span>
                      <span className="block font-medium">{s.name}</span>
                      <span className="block text-[13px] text-ink-muted">{[s.address, s.city].filter(Boolean).join(", ") || "No address yet"}</span>
                    </span>
                  </span>
                ),
              },
              { key: "am", header: "Morning bell", cell: (s) => <span className="font-mono tabular">{s.bellAm ? fmtClock(s.bellAm) : "Not set"}</span>, hideBelow: "sm" },
              { key: "pm", header: "Release", cell: (s) => <span className="font-mono tabular">{s.bellPm ? fmtClock(s.bellPm) : "Not set"}</span>, hideBelow: "sm" },
              { key: "routes", header: "Routes", cell: (s) => schoolRoutes(s) || <span className="text-ink-muted">None yet</span>, hideBelow: "md" },
              { key: "kids", header: "Children", align: "right", cell: (s) => <span className="font-mono tabular">{schoolKids(s)}</span> },
              {
                key: "more",
                header: "",
                align: "right",
                width: "48px",
                cell: (s) => (
                  <Menu
                    trigger={({ toggle }) => <MoreButton onClick={toggle} />}
                    items={[
                      {
                        label: "Edit",
                        icon: <Pencil />,
                        onSelect: () => {
                          setNs({ id: s.id, name: s.name, short: s.short, address: s.address, city: s.city, bellAm: s.bellAm ?? "", bellPm: s.bellPm ?? "" });
                          setDialog("school");
                        },
                      },
                      { label: "Remove", icon: <Trash2 />, tone: "danger", onSelect: () => setDeleting({ kind: "school", id: s.id, name: s.name }) },
                    ]}
                  />
                ),
              },
            ]}
          />
        </Card>
      ) : (
        <Card flush>
          <DataTable
            rows={satellites}
            empty={
              <EmptyState
                icon={<MapPin />}
                title="No satellite stops"
                body="Add a meeting point families can use instead of home."
                action={
                  <Button variant="ink" size="sm" icon={<Plus className="size-4" />} onClick={() => setDialog("stop")}>
                    Add satellite stop
                  </Button>
                }
              />
            }
            rowKey={(s) => s.id}
            columns={[
              {
                key: "name",
                header: "Stop",
                cell: (s) => (
                  <span>
                    <span className="block font-medium">{s.name}</span>
                    <span className="block text-[13px] text-ink-muted">{s.address}</span>
                  </span>
                ),
              },
              { key: "am", header: "Morning", cell: (s) => <span className="font-mono text-[13px] tabular">{s.windowAm || "Not used"}</span>, hideBelow: "md" },
              { key: "pm", header: "Afternoon", cell: (s) => <span className="font-mono text-[13px] tabular">{s.windowPm || "Not used"}</span>, hideBelow: "md" },
              { key: "routes", header: "On routes", cell: (s) => stopUses(s).map((r) => `Route ${r.number}`).join(", ") || <span className="text-ink-muted">None</span>, hideBelow: "sm" },
              { key: "on", header: "In use", align: "right", cell: (s) => <Switch checked={s.active} onChange={(v) => toggleStop(s, v)} /> },
              {
                key: "more",
                header: "",
                align: "right",
                width: "48px",
                cell: (s) => (
                  <Menu
                    trigger={({ toggle }) => <MoreButton onClick={toggle} />}
                    items={[
                      {
                        label: "Edit",
                        icon: <Pencil />,
                        onSelect: () => {
                          setNst({ id: s.id, name: s.name, address: s.address, windowAm: s.windowAm, windowPm: s.windowPm });
                          setDialog("stop");
                        },
                      },
                      { label: "Remove", icon: <Trash2 />, tone: "danger", onSelect: () => setDeleting({ kind: "stop", id: s.id, name: s.name }) },
                    ]}
                  />
                ),
              },
            ]}
          />
          <p className="border-t border-line px-5 py-3 text-[13px] text-ink-muted">To turn a stop off, take it off its routes first so no child is left without a stop.</p>
        </Card>
      )}

      <Dialog
        open={dialog === "route"}
        onClose={close}
        icon={<Plus className="size-5" />}
        title="New route"
        description="Pick the run, van and driver. Add stops and riders on the route's page."
        footer={
          <>
            <Button variant="soft" size="sm" onClick={close}>
              Cancel
            </Button>
            <Button variant="ink" size="sm" onClick={createRoute} disabled={busy}>
              {busy ? "Creating…" : "Create route"}
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-4">
          <div className="grid grid-cols-[96px_1fr] items-end gap-3">
            <Field label="Number" inputMode="numeric" value={nr.number} onChange={(e) => setNr((x) => ({ ...x, number: e.target.value.replace(/\D/g, "").slice(0, 2) }))} />
            <ChoiceChips
              size="sm"
              value={nr.slot}
              onChange={(v) => setNr((x) => ({ ...x, slot: v }))}
              options={[
                { value: "am", label: "Morning" },
                { value: "pm", label: "Afternoon" },
              ]}
            />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Select label="Van" value={nr.vanId} onChange={(e) => setNr((x) => ({ ...x, vanId: e.target.value }))}>
              <option value="">{vans.length ? "Choose a van" : "No vans yet (add them under Fleet)"}</option>
              {vans.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name} · {v.capacity} seats
                </option>
              ))}
            </Select>
            <Select label="Driver" value={nr.driverId} onChange={(e) => setNr((x) => ({ ...x, driverId: e.target.value }))}>
              <option value="">{drivers.length ? "Choose a driver" : "No drivers yet (add them under Drivers)"}</option>
              {drivers.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name}
                </option>
              ))}
            </Select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Leaves at" type="time" value={nr.start} onChange={(e) => setNr((x) => ({ ...x, start: e.target.value }))} />
            <Field label="Ends about" type="time" value={nr.end} onChange={(e) => setNr((x) => ({ ...x, end: e.target.value }))} />
          </div>
          <p className="-mt-1 text-[12px] text-ink-muted">Parents can report a same-day absence until the leave time.</p>
          {err ? <p className="text-[13px] font-medium text-bad">{err}</p> : null}
        </div>
      </Dialog>

      <Dialog
        open={dialog === "school"}
        onClose={close}
        icon={<SchoolIcon className="size-5" />}
        title={ns.id ? `Edit ${ns.name}` : "Add a school"}
        description="Bell times set when vans need to arrive and leave."
        footer={
          <>
            <Button variant="soft" size="sm" onClick={close}>
              Cancel
            </Button>
            <Button variant="ink" size="sm" onClick={saveSchool} disabled={busy}>
              {ns.id ? "Save" : "Add school"}
            </Button>
          </>
        }
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="School name" className="sm:col-span-2" value={ns.name} onChange={(e) => setNs((x) => ({ ...x, name: e.target.value }))} />
          <Field label="Short name" hint="Shown on route cards" value={ns.short} onChange={(e) => setNs((x) => ({ ...x, short: e.target.value }))} />
          <Field label="City" value={ns.city} onChange={(e) => setNs((x) => ({ ...x, city: e.target.value }))} />
          <Field label="Street address" className="sm:col-span-2" value={ns.address} onChange={(e) => setNs((x) => ({ ...x, address: e.target.value }))} />
          <Field label="Morning bell" type="time" value={ns.bellAm} onChange={(e) => setNs((x) => ({ ...x, bellAm: e.target.value }))} />
          <Field label="Release" type="time" value={ns.bellPm} onChange={(e) => setNs((x) => ({ ...x, bellPm: e.target.value }))} />
        </div>
        {err ? <p className="mt-3 text-[13px] font-medium text-bad">{err}</p> : null}
      </Dialog>

      <Dialog
        open={dialog === "stop"}
        onClose={close}
        icon={<MapPin className="size-5" />}
        title={nst.id ? `Edit ${nst.name}` : "Add a satellite stop"}
        description="A meeting point families can use instead of home pickup or drop-off."
        footer={
          <>
            <Button variant="soft" size="sm" onClick={close}>
              Cancel
            </Button>
            <Button variant="ink" size="sm" onClick={saveStop} disabled={busy}>
              {nst.id ? "Save" : "Add stop"}
            </Button>
          </>
        }
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Name" className="sm:col-span-2" value={nst.name} onChange={(e) => setNst((x) => ({ ...x, name: e.target.value }))} />
          <Field label="Address" className="sm:col-span-2" value={nst.address} onChange={(e) => setNst((x) => ({ ...x, address: e.target.value }))} />
          <Field label="Morning window" hint="For example 6:50 to 7:00 AM" value={nst.windowAm} onChange={(e) => setNst((x) => ({ ...x, windowAm: e.target.value }))} />
          <Field label="Afternoon window" hint="Leave empty if not used" value={nst.windowPm} onChange={(e) => setNst((x) => ({ ...x, windowPm: e.target.value }))} />
        </div>
        {err ? <p className="mt-3 text-[13px] font-medium text-bad">{err}</p> : null}
      </Dialog>

      <Dialog
        open={Boolean(deleting)}
        onClose={() => setDeleting(null)}
        size="sm"
        icon={<Trash2 className="size-5" />}
        title={deleting ? `Remove ${deleting.name}?` : ""}
        description={deleting?.kind === "school" ? "Children at this school keep their profile but lose the school. Route stops for it are kept without a school link." : "Route stops at this point are kept without the link."}
        footer={
          <>
            <Button variant="soft" size="sm" onClick={() => setDeleting(null)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              size="sm"
              disabled={busy}
              onClick={async () => {
                if (!deleting) return;
                setBusy(true);
                const r = await remove(deleting.kind === "school" ? "schools" : "satellite_stops", { id: deleting.id });
                setBusy(false);
                toast(r.ok ? `${deleting.name} removed` : "Not removed", { body: r.ok ? undefined : r.message, tone: r.ok ? "good" : "bad" });
                setDeleting(null);
              }}
            >
              Remove
            </Button>
          </>
        }
      />
    </>
  );
}

/** Riders fanning out from the schools (afternoon) or into them (morning), one curve per route. */
function Dispatch({ slot }: { slot: "am" | "pm" }) {
  const d = useData();
  const list = d.routes.filter((r) => r.slot === slot);
  const total = new Set(list.flatMap((r) => r.stops.flatMap((s) => s.childIds))).size;
  const status = (id: string) => {
    const run = d.runToday(id);
    if (!run) return "No run today";
    if (run.status === "done") return "Done";
    if (run.status === "not_started") return "Not started";
    return run.lateMinutes ? `${run.lateMinutes} min late` : "On the road";
  };
  if (!total) return null;
  return (
    <Card className="md:col-span-2 xl:col-span-4">
      <CardHeader
        title={slot === "pm" ? "Afternoon dispatch" : "Morning dispatch"}
        subtitle={`${total} ${total === 1 ? "rider" : "riders"} on ${list.length} ${list.length === 1 ? "van" : "vans"}`}
      />
      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-[1fr_360px]">
        <FlowRouter
          height={Math.max(160, list.length * 60)}
          labelWidth={210}
          source={{ label: slot === "pm" ? "Schools" : "Homes", sub: slot === "pm" ? "After release" : "Morning pickups" }}
          targets={list.map((r) => {
            const riders = new Set(r.stops.flatMap((s) => s.childIds)).size;
            const run = d.runToday(r.id);
            const on = run ? run.children.filter((c) => c.state === "on").length : 0;
            return {
              id: r.id,
              label: `Route ${r.number}`,
              sub: [d.getVan(r.vanId)?.name, d.getDriver(r.driverId)?.name.split(" ")[0]].filter(Boolean).join(" · ") || "No van or driver",
              value: Math.max(riders, 0.0001),
              valueLabel: run?.status === "running" ? `${on}/${riders} on` : `${riders} riders`,
              color: routeTone(r),
              muted: !run || run.status === "not_started",
            };
          })}
        />
        <div className="rounded-2xl bg-raised/60 p-4">
          <div className="grid grid-cols-[1fr_72px_64px] gap-3 pb-2 text-[12px] text-ink-muted">
            <span>Route</span>
            <span>Share</span>
            <span className="text-right">Stops</span>
          </div>
          {list.map((r) => {
            const riders = new Set(r.stops.flatMap((s) => s.childIds)).size;
            const run = d.runToday(r.id);
            const done = run?.stops.filter((x) => x.doneAt).length ?? 0;
            return (
              <Link key={r.id} href={`/routes/${r.id}`} className="grid grid-cols-[1fr_72px_64px] items-center gap-3 border-t border-line py-2.5 text-[14px] transition-colors hover:text-ink">
                <span className="flex min-w-0 items-center gap-2">
                  <span className="size-2 shrink-0 rounded-full" style={{ background: routeTone(r) }} aria-hidden />
                  <span className="truncate">Route {r.number}</span>
                  <span className="truncate text-[13px] text-ink-muted">{status(r.id)}</span>
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="h-1.5 flex-1 rounded-full bg-line">
                    <span className="block h-full rounded-full" style={{ width: `${total ? (riders / total) * 100 : 0}%`, background: routeTone(r) }} />
                  </span>
                </span>
                <span className="text-right font-mono text-[13px] text-ink-muted tabular">
                  {done}/{r.stops.length}
                </span>
              </Link>
            );
          })}
        </div>
      </div>
    </Card>
  );
}
