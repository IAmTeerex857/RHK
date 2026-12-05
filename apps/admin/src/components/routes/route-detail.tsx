"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ArrowDown, ArrowUp, Check, HeartPulse, House, MapPin, Pencil, Plus, Printer, Route as RouteIcon, School, Settings2, Trash2, Users, X } from "lucide-react";
import { fmtClock, fmtTime, routeTone, type Route, type Run, type RouteStop } from "@rhk/data";
import { useData, useVanPositions } from "@rhk/data/context";
import { remove, save } from "@rhk/data/actions";
import { saveRouteStops, type StopInput } from "@rhk/data/office-actions";
import { Avatar } from "@rhk/ui/components/avatar";
import { Badge } from "@rhk/ui/components/badge";
import { EmptyState } from "@rhk/ui/components/blocks";
import { Button } from "@rhk/ui/components/button";
import { Card, CardHeader, MoreButton, Row } from "@rhk/ui/components/card";
import { SegmentBar } from "@rhk/ui/components/charts";
import { Menu, Select, Switch } from "@rhk/ui/components/controls";
import { Dialog } from "@rhk/ui/components/dialog";
import { Field } from "@rhk/ui/components/field";
import { GeoMap } from "@rhk/ui/components/geo-map";
import { Tree, type TreeNode } from "@rhk/ui/components/flow";
import { toast } from "@rhk/ui/components/toast";
import { Crumb, PageHeader } from "@rhk/ui/shell/app-shell";
import { cn } from "@rhk/ui/lib/cn";

type Draft = StopInput & { key: string };

export function runTone(run: Run) {
  if (run.status === "done") return { tone: "good" as const, label: "Done" };
  if (run.status === "not_started") return { tone: "neutral" as const, label: run.clockIn ? "Pre-trip" : "Not started" };
  if (run.lateMinutes > 0) return { tone: "bad" as const, label: `${run.lateMinutes} min late` };
  return { tone: "good" as const, label: "On the road" };
}

export function RouteDetail({ id }: { id: string }) {
  const d = useData();
  const router = useRouter();
  const r = d.getRoute(id);
  const run = d.runToday(id);
  const positions = useVanPositions(run && run.status === "running" ? [run.id] : []);
  const [draft, setDraft] = useState<Draft[] | null>(null);
  const [adding, setAdding] = useState(false);
  const [settings, setSettings] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [riders, setRiders] = useState<string | null>(null);

  if (!r) {
    return (
      <Card>
        <EmptyState
          icon={<RouteIcon />}
          title="Route not found"
          body="It may have been removed, or the link is wrong."
          action={
            <Button href="/routes" linkAs={Link} variant="outline" size="sm">
              All routes
            </Button>
          }
        />
      </Card>
    );
  }

  const van = d.getVan(r.vanId);
  const drv = d.getDriver(r.driverId);
  const editing = draft !== null;
  const toDraft = (s: RouteStop): Draft => ({ ...s, key: s.id, childIds: [...s.childIds] });
  const stops: (RouteStop | Draft)[] = draft ?? r.stops;
  const riderIds = [...new Set(r.stops.flatMap((s) => s.childIds))];
  const schoolIds = [...new Set(r.stops.map((s) => s.schoolId).filter(Boolean))] as string[];
  const t = run ? runTone(run) : null;
  const pos = run ? positions[run.id] : undefined;
  const runStop = (sid: string) => run?.stops.find((x) => x.stopId === sid);
  const nextIdx = run && run.status === "running" ? r.stops.findIndex((s) => !runStop(s.id)?.doneAt) : -1;

  const move = (i: number, by: number) =>
    setDraft((x) => {
      if (!x) return x;
      const j = i + by;
      if (j < 0 || j >= x.length) return x;
      const next = [...x];
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });
  const patch = (key: string, p: Partial<Draft>) => setDraft((x) => x?.map((s) => (s.key === key ? { ...s, ...p } : s)) ?? x);

  const saveStops = async () => {
    if (!draft) return;
    setBusy(true);
    const res = await saveRouteStops(r.id, draft.map((s) => {
      const copy = { ...s } as Partial<typeof s>;
      delete copy.key;
      return copy as Omit<typeof s, "key">;
    }));
    setBusy(false);
    if (!res.ok) return toast("Stops not saved", { body: res.message, tone: "bad" });
    setDraft(null);
    toast("Stops saved", { body: `The driver app shows the new stops for Route ${r.number}.` });
  };

  /** Children who can be put on a stop of this route: assigned to this route, plus anyone active. */
  const candidates = d.children.filter((c) => c.status === "active" && (c.service === "both" || c.service === r.slot));

  return (
    <>
      <Crumb>{r.name}</Crumb>
      <PageHeader
        className="print:hidden"
        eyebrow={
          <span className="flex items-center gap-2">
            {t ? <Badge tone={t.tone} dot>{t.label}</Badge> : <Badge>No run today</Badge>}
            {!r.active ? <Badge tone="warn">Turned off</Badge> : null}
          </span>
        }
        title={r.name}
        description={[van ? `${van.name}${van.plate ? ` · ${van.plate}` : ""}` : "No van", drv?.name ?? "No driver", r.start ? `${fmtClock(r.start)}${r.end ? ` – ${fmtClock(r.end)}` : ""}` : null, r.miles ? `${r.miles} mi` : null]
          .filter(Boolean)
          .join(" · ")}
        actions={
          editing ? (
            <>
              <Button variant="soft" size="sm" onClick={() => setDraft(null)}>
                Cancel
              </Button>
              <Button variant="outline" size="sm" icon={<Plus className="size-4" />} onClick={() => setAdding(true)}>
                Add stop
              </Button>
              <Button variant="ink" size="sm" icon={<Check className="size-4" />} onClick={saveStops} disabled={busy}>
                {busy ? "Saving…" : "Save stops"}
              </Button>
            </>
          ) : (
            <>
              <Button variant="outline" size="sm" icon={<Printer className="size-4" />} onClick={() => window.print()} disabled={!r.stops.length}>
                Print roster
              </Button>
              <Button variant="ink" size="sm" icon={<Pencil className="size-4" />} onClick={() => setDraft(r.stops.map(toDraft))}>
                Edit stops
              </Button>
              <Menu
                trigger={({ toggle }) => <MoreButton onClick={toggle} />}
                items={[
                  { label: "Route settings", icon: <Settings2 />, onSelect: () => setSettings(true) },
                  "divider",
                  { label: "Delete route", icon: <Trash2 />, tone: "danger", onSelect: () => setDeleting(true) },
                ]}
              />
            </>
          )
        }
      />
      <PrintRoster r={r} driver={drv?.name ?? ""} van={van ? `${van.name}${van.plate ? ` · ${van.plate}` : ""}` : ""} />
      <div className="grid grid-cols-1 gap-4 print:hidden lg:grid-cols-12">
        <Card flush className="overflow-hidden lg:col-span-7">
          <GeoMap
            className="h-[420px] lg:h-full lg:min-h-[560px]"
            path
            labels={editing}
            color={routeTone(r)}
            emptyText={stops.length ? "We couldn't place these addresses on the map yet. Check the street addresses." : "Add stops to see the route on the map."}
            points={stops.map((s, i) => ({
              id: "key" in s ? s.key : s.id,
              lat: s.lat ?? null,
              lng: s.lng ?? null,
              label: s.kind === "school" ? "S" : String(i + 1),
              title: s.label,
              state: s.kind === "school" ? "school" : !editing && run && runStop(s.id as string)?.doneAt ? "done" : !editing && i === nextIdx ? "next" : "todo",
            }))}
            vans={pos && van ? [{ id: run!.id, lat: pos.lat, lng: pos.lng, label: van.name, tone: run!.lateMinutes ? "bad" : "good", color: routeTone(r) }] : []}
          />
        </Card>
        <Card flush className="lg:col-span-5">
          <div className="p-5 pb-2">
            <CardHeader title="Stops in order" subtitle={editing ? "Reorder with the arrows, set times and riders, then save" : `${r.stops.length} ${r.stops.length === 1 ? "stop" : "stops"} · ${riderIds.length} ${riderIds.length === 1 ? "rider" : "riders"}`} />
          </div>
          {!stops.length ? (
            <EmptyState
              icon={<MapPin />}
              title="No stops yet"
              body={r.slot === "am" ? "Add each home or satellite pickup in order, then the school." : "Add the school, then each home or satellite drop-off in order."}
              action={
                <Button
                  variant="ink"
                  size="sm"
                  icon={<Plus className="size-4" />}
                  onClick={() => {
                    setDraft(r.stops.map(toDraft));
                    setAdding(true);
                  }}
                >
                  Add stop
                </Button>
              }
            />
          ) : (
            <ol className="px-3 pb-3">
              {stops.map((s, i) => {
                const key = "key" in s ? s.key : s.id;
                const st = s.id ? runStop(s.id) : undefined;
                return (
                  <li key={key} className={cn("group relative flex items-start gap-3 rounded-xl px-2 py-3", editing && "border border-dashed border-line-strong bg-card [&+&]:mt-1.5")}>
                    <span
                      className={cn(
                        "grid size-7 shrink-0 place-items-center rounded-full font-mono text-[12px] font-medium",
                        s.kind === "school" ? "bg-ink text-cream" : st?.doneAt ? "bg-good text-white" : "bg-raised text-ink",
                      )}
                    >
                      {s.kind === "school" ? "S" : i + 1}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-3">
                        <p className="truncate text-[14px] font-medium">{s.label}</p>
                        {editing ? (
                          <input
                            type="time"
                            aria-label={`Time at ${s.label}`}
                            value={s.time ?? ""}
                            onChange={(e) => patch(key, { time: e.target.value || null })}
                            className="h-8 rounded-lg border border-line bg-card px-2 font-mono text-[13px]"
                          />
                        ) : (
                          <span className="shrink-0 font-mono text-[13px] text-ink-muted tabular">{st?.doneAt ? fmtTime(st.doneAt) : s.time ? fmtClock(s.time) : ""}</span>
                        )}
                      </div>
                      <p className="truncate text-[13px] text-ink-muted">
                        {s.address || "No address"}
                        {s.kind === "satellite" ? " · satellite stop" : ""}
                        {s.lat == null && s.address && !editing ? " · not on the map" : ""}
                      </p>
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {s.childIds.map((c) => {
                          const ch = d.getChild(c);
                          if (!ch) return null;
                          return (
                            <span key={c} className="inline-flex items-center gap-1.5 rounded-full border border-line bg-card py-0.5 pl-0.5 pr-2.5 text-[13px]">
                              <Avatar seed={c} name={ch.first} photo={ch.photo} size={20} />
                              {ch.first}
                              {ch.medical ? <HeartPulse className="size-3 text-bad" aria-label="Medical note" /> : null}
                              {editing ? (
                                <button type="button" aria-label={`Take ${ch.first} off this stop`} onClick={() => patch(key, { childIds: s.childIds.filter((x) => x !== c) })} className="-mr-1 text-ink-muted hover:text-bad">
                                  <X className="size-3" />
                                </button>
                              ) : null}
                            </span>
                          );
                        })}
                        {editing ? (
                          <button type="button" onClick={() => setRiders(key)} className="inline-flex h-6 items-center gap-1 rounded-full border border-dashed border-line-strong px-2.5 text-[12px] font-medium text-ink-muted hover:text-ink">
                            <Plus className="size-3" /> Riders
                          </button>
                        ) : !s.childIds.length && s.kind !== "school" ? (
                          <span className="text-[12px] text-ink-muted">No riders yet</span>
                        ) : null}
                      </div>
                    </div>
                    {editing ? (
                      <span className="flex shrink-0 flex-col gap-1">
                        <button type="button" aria-label={`Move ${s.label} up`} disabled={i === 0} onClick={() => move(i, -1)} className="grid size-7 place-items-center rounded-lg text-ink-muted hover:bg-raised hover:text-ink disabled:opacity-30">
                          <ArrowUp className="size-4" />
                        </button>
                        <button type="button" aria-label={`Move ${s.label} down`} disabled={i === stops.length - 1} onClick={() => move(i, 1)} className="grid size-7 place-items-center rounded-lg text-ink-muted hover:bg-raised hover:text-ink disabled:opacity-30">
                          <ArrowDown className="size-4" />
                        </button>
                        <button type="button" aria-label={`Remove ${s.label}`} onClick={() => setDraft((x) => x?.filter((y) => y.key !== key) ?? x)} className="grid size-7 place-items-center rounded-lg text-ink-muted hover:bg-raised hover:text-bad">
                          <Trash2 className="size-4" />
                        </button>
                      </span>
                    ) : null}
                  </li>
                );
              })}
            </ol>
          )}
        </Card>

        <Card className="lg:col-span-4">
          <CardHeader title="Van" actions={<Button variant="ghost" size="xs" icon={<Pencil />} onClick={() => setSettings(true)} aria-label="Change van" />} />
          {van ? (
            <>
              <div className="mt-2">
                <Row label="Vehicle" value={`${van.name}${van.plate ? ` · ${van.plate}` : ""}`} />
                <Row label="Capacity" value={`${van.capacity} seats`} />
                <Row label="Mileage" value={`${van.mileage.toLocaleString()} mi`} />
              </div>
              <div className="mt-4">
                <SegmentBar value={riderIds.length} total={van.capacity} color={routeTone(r)} size="sm" label="Seats used" />
                <p className="mt-2 font-mono text-[12px] text-ink-muted">
                  {riderIds.length} / {van.capacity} seats used
                </p>
              </div>
            </>
          ) : (
            <p className="mt-3 text-[14px] text-ink-muted">No van on this route yet.</p>
          )}
        </Card>
        <Card className="lg:col-span-4">
          <CardHeader title="Driver" actions={<Button variant="ghost" size="xs" icon={<Pencil />} onClick={() => setSettings(true)} aria-label="Change driver" />} />
          {drv ? (
            <div className="mt-4 flex items-center gap-3">
              <Avatar seed={drv.id} name={drv.name} photo={drv.photo} size={44} />
              <div>
                <Link href={`/drivers/${drv.id}`} className="text-[15px] font-medium hover:underline">
                  {drv.name}
                </Link>
                <p className="text-[13px] text-ink-muted">{drv.phone || drv.email}</p>
              </div>
            </div>
          ) : (
            <p className="mt-3 text-[14px] text-ink-muted">No driver on this route yet.</p>
          )}
          {run && run.driverId && run.driverId !== r.driverId ? <Row className="mt-3" label="Today" value={`${d.getDriver(run.driverId)?.name ?? "Substitute"} (covering)`} /> : null}
        </Card>
        <Card className="lg:col-span-4">
          <CardHeader title="Schools" />
          {schoolIds.length ? (
            <ul className="mt-3 flex flex-col gap-3">
              {schoolIds.map((sid) => {
                const s = d.getSchool(sid);
                if (!s) return null;
                return (
                  <li key={sid} className="rounded-xl bg-raised px-4 py-3">
                    <p className="text-[14px] font-medium">{s.name}</p>
                    <p className="mt-0.5 font-mono text-[12px] text-ink-muted">
                      Bell {s.bellAm ? fmtClock(s.bellAm) : "not set"} · release {s.bellPm ? fmtClock(s.bellPm) : "not set"}
                    </p>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="mt-3 text-[14px] text-ink-muted">Add a school stop to this route.</p>
          )}
        </Card>
        {run && r.stops.length ? (
          <Card className="lg:col-span-12">
            <CardHeader
              title="Today, stop by stop"
              subtitle="Every check-on and hand-off the driver taps, as it happens"
              actions={
                <span className="flex items-center gap-2 text-[13px] text-ink-muted">
                  <span className="size-2 rounded-[3px]" style={{ background: routeTone(r) }} aria-hidden />
                  Route {r.number}
                </span>
              }
            />
            <Tree className="mt-4" nodes={runTree(r, run, d.getChild, routeTone(r), nextIdx)} />
          </Card>
        ) : null}
      </div>

      <AddStopDialog
        open={adding}
        onClose={() => setAdding(false)}
        route={r}
        onAdd={(s) => {
          setDraft((x) => {
            const list = x ?? r.stops.map(toDraft);
            return [...list, { ...s, key: `new-${Date.now()}` }];
          });
          setAdding(false);
        }}
      />

      <RidersDialog
        key={riders ?? "none"}
        open={riders !== null}
        onClose={() => setRiders(null)}
        stop={draft?.find((s) => s.key === riders) ?? null}
        candidates={candidates}
        routeId={r.id}
        onSave={(ids) => {
          if (riders) patch(riders, { childIds: ids });
          setRiders(null);
        }}
      />

      <SettingsDialog key={settings ? "open" : "closed"} open={settings} onClose={() => setSettings(false)} route={r} />

      <Dialog
        open={deleting}
        onClose={() => setDeleting(false)}
        size="sm"
        icon={<Trash2 className="size-5" />}
        title={`Delete ${r.name}?`}
        description="Its stops and rider list are removed. Children keep their profiles; set their new route on each child. Past runs stay in reports."
        footer={
          <>
            <Button variant="soft" size="sm" onClick={() => setDeleting(false)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              size="sm"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                const res = await remove("routes", { id: r.id });
                setBusy(false);
                if (!res.ok) return toast("Not deleted", { body: res.message, tone: "bad" });
                toast(`${r.name} deleted`);
                router.push("/routes");
              }}
            >
              Delete route
            </Button>
          </>
        }
      />
    </>
  );
}

function AddStopDialog({ open, onClose, route, onAdd }: { open: boolean; onClose: () => void; route: Route; onAdd: (s: StopInput) => void }) {
  const d = useData();
  const [kind, setKind] = useState<"school" | "home" | "satellite">("home");
  const [pick, setPick] = useState("");
  const [time, setTime] = useState("");
  const [address, setAddress] = useState("");
  const [err, setErr] = useState<string>();
  const fam = d.getFamily(pick);

  const add = () => {
    if (kind === "school") {
      const s = d.getSchool(pick);
      if (!s) return setErr("Choose a school.");
      const kids = d.children.filter((c) => c.schoolId === s.id && c.status === "active" && (route.slot === "am" ? c.amRouteId === route.id : c.pmRouteId === route.id)).map((c) => c.id);
      onAdd({ kind, label: s.name, address: [s.address, s.city].filter(Boolean).join(", "), time: time || (route.slot === "am" ? s.bellAm : s.bellPm), schoolId: s.id, lat: s.lat, lng: s.lng, childIds: kids });
    } else if (kind === "satellite") {
      const s = d.getSatellite(pick);
      if (!s) return setErr("Choose a satellite stop.");
      onAdd({ kind, label: s.name, address: s.address, time: time || null, satelliteId: s.id, lat: s.lat, lng: s.lng, childIds: [] });
    } else {
      if (!fam) return setErr("Choose a family.");
      const addr = address.trim() || [fam.address, fam.city].filter(Boolean).join(", ");
      if (!addr) return setErr("This family has no address. Type the stop address.");
      const kids = d.childrenOf(fam.id).filter((c) => c.status === "active" && (c.service === "both" || c.service === route.slot)).map((c) => c.id);
      onAdd({ kind, label: `${fam.name} home`, address: addr, time: time || null, familyId: fam.id, lat: address.trim() ? null : fam.lat, lng: address.trim() ? null : fam.lng, childIds: kids });
    }
    setPick("");
    setTime("");
    setAddress("");
    setErr(undefined);
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      icon={<Plus className="size-5" />}
      title="Add a stop"
      description="It goes to the end of the list. Move it into place with the arrows."
      footer={
        <>
          <Button variant="soft" size="sm" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="ink" size="sm" onClick={add}>
            Add stop
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <div className="grid grid-cols-3 gap-2">
          {(
            [
              ["home", "Home", House],
              ["school", "School", School],
              ["satellite", "Satellite", MapPin],
            ] as const
          ).map(([k, label, Icon]) => (
            <button
              key={k}
              type="button"
              onClick={() => {
                setKind(k);
                setPick("");
              }}
              aria-pressed={kind === k}
              className={cn("flex flex-col items-center gap-1.5 rounded-xl border px-3 py-3 text-[13px] font-medium", kind === k ? "border-ink shadow-[0_0_0_1px_var(--color-ink)]" : "border-line hover:bg-raised")}
            >
              <Icon className="size-4" /> {label}
            </button>
          ))}
        </div>
        {kind === "school" ? (
          <Select label="School" value={pick} onChange={(e) => setPick(e.target.value)}>
            <option value="">{d.schools.length ? "Choose a school" : "No schools yet"}</option>
            {d.schools.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </Select>
        ) : kind === "satellite" ? (
          <Select label="Satellite stop" value={pick} onChange={(e) => setPick(e.target.value)}>
            <option value="">{d.satellites.filter((s) => s.active).length ? "Choose a stop" : "No satellite stops yet"}</option>
            {d.satellites
              .filter((s) => s.active)
              .map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
          </Select>
        ) : (
          <>
            <Select label="Family" value={pick} onChange={(e) => setPick(e.target.value)}>
              <option value="">{d.families.length ? "Choose a family" : "No families yet"}</option>
              {d.families
                .filter((f) => f.status === "active")
                .map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name} family{f.address ? ` · ${f.address}` : ""}
                  </option>
                ))}
            </Select>
            <Field label="Different address (optional)" hint="Leave empty to use the family's home address" value={address} onChange={(e) => setAddress(e.target.value)} />
          </>
        )}
        <Field label="Time" type="time" hint="When the van should be here" value={time} onChange={(e) => setTime(e.target.value)} />
        <p className="text-[12px] text-ink-muted">The family&apos;s children who ride this run are added as riders. Change them with Riders.</p>
        {err ? <p className="text-[13px] font-medium text-bad">{err}</p> : null}
      </div>
    </Dialog>
  );
}

function RidersDialog({ open, onClose, stop, candidates, routeId, onSave }: { open: boolean; onClose: () => void; stop: Draft | null; candidates: ReturnType<typeof useData>["children"]; routeId: string; onSave: (ids: string[]) => void }) {
  const d = useData();
  const [picked, setPicked] = useState<string[]>(() => stop?.childIds ?? []);
  const [q, setQ] = useState("");
  const onRoute = (c: (typeof candidates)[number]) => c.amRouteId === routeId || c.pmRouteId === routeId;
  const list = candidates
    .filter((c) => !q || `${c.first} ${c.last}`.toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => Number(b.familyId === stop?.familyId) - Number(a.familyId === stop?.familyId) || Number(onRoute(b)) - Number(onRoute(a)) || a.first.localeCompare(b.first));
  return (
    <Dialog
      open={open}
      onClose={onClose}
      icon={<Users className="size-5" />}
      title={stop ? `Riders at ${stop.label}` : "Riders"}
      description="Who gets on or off the van at this stop."
      footer={
        <>
          <Button variant="soft" size="sm" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="ink" size="sm" onClick={() => onSave(picked)}>
            Done
          </Button>
        </>
      }
    >
      <Field label="Search children" value={q} onChange={(e) => setQ(e.target.value)} />
      <ul className="mt-3 flex max-h-[50dvh] flex-col gap-1 overflow-y-auto">
        {list.map((c) => {
          const on = picked.includes(c.id);
          return (
            <li key={c.id}>
              <label className={cn("flex cursor-pointer items-center gap-3 rounded-xl border px-3 py-2", on ? "border-ink" : "border-line hover:bg-raised")}>
                <input type="checkbox" className="size-4 accent-[var(--color-ink)]" checked={on} onChange={() => setPicked((p) => (on ? p.filter((x) => x !== c.id) : [...p, c.id]))} />
                <Avatar seed={c.id} name={c.first} photo={c.photo} size={28} />
                <span className="min-w-0 flex-1 text-[14px]">
                  <span className="font-medium">
                    {c.first} {c.last}
                  </span>
                  <span className="block truncate text-[12px] text-ink-muted">
                    {d.getFamily(c.familyId)?.name} family{onRoute(c) ? " · assigned to this route" : ""}
                  </span>
                </span>
              </label>
            </li>
          );
        })}
        {!list.length ? <li className="py-6 text-center text-[14px] text-ink-muted">No children to add yet.</li> : null}
      </ul>
    </Dialog>
  );
}

function SettingsDialog({ open, onClose, route }: { open: boolean; onClose: () => void; route: Route }) {
  const d = useData();
  const [f, setF] = useState({ number: String(route.number), vanId: route.vanId ?? "", driverId: route.driverId ?? "", start: route.start ?? "", end: route.end ?? "", miles: route.miles ? String(route.miles) : "", active: route.active });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string>();
  const submit = async () => {
    const n = Number(f.number);
    if (!(n > 0)) return setErr("Give the route a number.");
    setBusy(true);
    const r = await save(
      "routes",
      {
        number: n,
        name: `Route ${n} · ${route.slot === "am" ? "Morning" : "Afternoon"}`,
        van_id: f.vanId || null,
        driver_id: f.driverId || null,
        start_time: f.start || null,
        end_time: f.end || null,
        miles: Number(f.miles) || 0,
        active: f.active,
      },
      route.id,
    );
    setBusy(false);
    if (!r.ok) return setErr(r.message);
    toast("Route saved");
    onClose();
  };
  return (
    <Dialog
      open={open}
      onClose={onClose}
      icon={<Settings2 className="size-5" />}
      title="Route settings"
      footer={
        <>
          <Button variant="soft" size="sm" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="ink" size="sm" onClick={submit} disabled={busy}>
            Save
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <div className="grid grid-cols-2 gap-3">
          <Field label="Number" inputMode="numeric" value={f.number} onChange={(e) => setF((x) => ({ ...x, number: e.target.value.replace(/\D/g, "").slice(0, 2) }))} />
          <Field label="Miles" inputMode="decimal" value={f.miles} onChange={(e) => setF((x) => ({ ...x, miles: e.target.value }))} />
        </div>
        <Select label="Van" value={f.vanId} onChange={(e) => setF((x) => ({ ...x, vanId: e.target.value }))}>
          <option value="">No van</option>
          {d.vans.map((v) => (
            <option key={v.id} value={v.id}>
              {v.name} · {v.capacity} seats
            </option>
          ))}
        </Select>
        <Select label="Driver" value={f.driverId} onChange={(e) => setF((x) => ({ ...x, driverId: e.target.value }))}>
          <option value="">No driver</option>
          {d.drivers.map((x) => (
            <option key={x.id} value={x.id}>
              {x.name}
            </option>
          ))}
        </Select>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Leaves at" type="time" value={f.start} onChange={(e) => setF((x) => ({ ...x, start: e.target.value }))} />
          <Field label="Ends about" type="time" value={f.end} onChange={(e) => setF((x) => ({ ...x, end: e.target.value }))} />
        </div>
        <Switch checked={f.active} onChange={(v) => setF((x) => ({ ...x, active: v }))} label="Runs on school days" description="Turn off to stop making daily runs for this route." />
        {err ? <p className="text-[13px] font-medium text-bad">{err}</p> : null}
      </div>
    </Dialog>
  );
}

/** Paper roster for the van: stops in order with riders and medical notes. No family phone numbers. */
function PrintRoster({ r, driver, van }: { r: Route; driver: string; van: string }) {
  const d = useData();
  return (
    <section className="hidden text-[12px] text-black print:block">
      <h2 className="text-[18px] font-semibold">{r.name} roster</h2>
      <p className="mt-1">{[van, driver, r.start ? `${fmtClock(r.start)}${r.end ? ` – ${fmtClock(r.end)}` : ""}` : null].filter(Boolean).join(" · ")}</p>
      <table className="mt-4 w-full border-collapse">
        <thead>
          <tr className="border-b border-black text-left">
            <th className="py-1.5 pr-2">#</th>
            <th className="py-1.5 pr-2">Time</th>
            <th className="py-1.5 pr-2">Stop</th>
            <th className="py-1.5 pr-2">Children</th>
            <th className="py-1.5">Medical and notes</th>
          </tr>
        </thead>
        <tbody>
          {r.stops.map((s, i) => {
            const kids = s.childIds.map((c) => d.getChild(c)).filter((x): x is NonNullable<typeof x> => Boolean(x));
            return (
              <tr key={s.id} className="border-b border-black/30 align-top">
                <td className="py-1.5 pr-2">{s.kind === "school" ? "S" : i + 1}</td>
                <td className="py-1.5 pr-2">{fmtClock(s.time)}</td>
                <td className="py-1.5 pr-2">
                  {s.label}
                  <br />
                  {s.address}
                </td>
                <td className="py-1.5 pr-2">{kids.length ? kids.map((k) => `${k.first} ${k.last}${k.dropOffAlone ? " (OK alone)" : ""}`).join(", ") : "None"}</td>
                <td className="py-1.5">{kids.filter((k) => k.medical || k.notes).map((k) => `${k.first}: ${[k.medical, k.notes].filter(Boolean).join(". ")}`).join(" / ") || "None"}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </section>
  );
}

/** Stops as branches, children as leaves, with what happened to each child today. */
function runTree(r: Route, run: Run, getChild: ReturnType<typeof useData>["getChild"], color: string, nextIdx: number): TreeNode[] {
  return r.stops.map((s, i) => {
    const st = run.stops.find((x) => x.stopId === s.id);
    const state = st?.doneAt ? "done" : i === nextIdx ? "next" : "todo";
    const icon =
      s.kind === "school" ? (
        <span className="grid size-6 place-items-center rounded-md bg-ink font-mono text-[11px] font-medium text-cream">S</span>
      ) : state === "done" ? (
        <span className="grid size-5 place-items-center rounded-full bg-good text-white">
          <Check className="!size-3 stroke-[3]" />
        </span>
      ) : state === "next" ? (
        <span className="grid size-5 place-items-center rounded-full border-2 bg-card" style={{ borderColor: color }}>
          <span className="size-1.5 rounded-full" style={{ background: color }} />
        </span>
      ) : (
        <span className="size-4 rounded-full border border-line-strong bg-card" />
      );
    return {
      id: s.id,
      icon,
      title: s.label,
      detail: s.address,
      meta: st?.doneAt ? fmtTime(st.doneAt) : st?.arrivedAt ? `here ${fmtTime(st.arrivedAt)}` : fmtClock(s.time),
      tone: state === "todo" ? "muted" : "default",
      children: s.childIds.map((cid) => {
        const c = getChild(cid);
        const rc = run.children.find((x) => x.childId === cid);
        const detail =
          !rc
            ? "Not riding today"
            : rc.state === "on"
              ? `On board${rc.at ? ` since ${fmtTime(rc.at)}` : ""}`
              : rc.state === "off"
                ? `${rc.receivedBy === "alone" || rc.receivedBy?.startsWith("No adult needed") ? "Dropped off, no adult needed" : rc.receivedBy === "School" ? "Checked in at school" : rc.receivedBy ? `Handed to ${rc.receivedBy}` : "Dropped off"}${rc.at ? ` · ${fmtTime(rc.at)}` : ""}`
                : rc.state === "absent"
                  ? "Absent"
                  : rc.state === "held"
                    ? "No approved adult · kept on the van"
                    : "Expected";
        return {
          id: `${s.id}-${cid}`,
          icon: <Avatar seed={cid} name={c?.first ?? "?"} photo={c?.photo} size={22} />,
          title: (
            <span className="inline-flex items-center gap-1.5">
              {c ? `${c.first} ${c.last}` : "Removed child"}
              {c?.medical ? <HeartPulse className="size-3.5 text-bad" aria-label={c.medical} /> : null}
            </span>
          ),
          detail,
          tone: rc && rc.state !== "waiting" ? "default" : "muted",
        } satisfies TreeNode;
      }),
    } satisfies TreeNode;
  });
}
