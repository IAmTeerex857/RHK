"use client";

import { useMemo, useState } from "react";
import { Fuel, Gauge, Pencil, Plus, Truck, Wrench } from "lucide-react";
import { fmtDate, fmtWhen, money, todayISO, type Van } from "@rhk/data";
import { useData } from "@rhk/data/context";
import { save } from "@rhk/data/actions";
import { Avatar } from "@rhk/ui/components/avatar";
import { Badge } from "@rhk/ui/components/badge";
import { EmptyState } from "@rhk/ui/components/blocks";
import { Button } from "@rhk/ui/components/button";
import { Card, CardHeader, Panel, PanelCard } from "@rhk/ui/components/card";
import { Ring } from "@rhk/ui/components/charts";
import { Select } from "@rhk/ui/components/controls";
import { Dialog } from "@rhk/ui/components/dialog";
import { Field, TextArea } from "@rhk/ui/components/field";
import { DataTable } from "@rhk/ui/components/table";
import { toast } from "@rhk/ui/components/toast";
import { PageHeader } from "@rhk/ui/shell/app-shell";

const vanStatus = {
  in_service: { label: "In service", tone: "good" as const },
  inspection_due: { label: "Inspection due", tone: "bad" as const },
  maintenance: { label: "In the shop", tone: "warn" as const },
};

const serviceKinds = ["Inspection", "Oil change", "Tires", "Brakes", "Repair", "Other"];

type LogRow = { id: string; at: string; vanId: string; who: string; kind: string; detail: string; bad: boolean; odometer: number | null };

const blankVan = { id: "", name: "", plate: "", seats: "", odometer: "", status: "in_service" as Van["status"], next: "", notes: "" };

export function FleetView() {
  const d = useData();
  const { vans, drivers, checks, service } = d;
  const [dialog, setDialog] = useState<null | "service" | "van">(null);
  const [svc, setSvc] = useState({ van: "", kind: "Inspection", odometer: "", cost: "", detail: "" });
  const [nv, setNv] = useState(blankVan);
  const [err, setErr] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  const close = () => {
    setDialog(null);
    setErr(undefined);
  };

  const entries: LogRow[] = useMemo(
    () =>
      [
        ...checks.map((c) => {
          const failed = Object.entries(c.items).filter(([, ok]) => !ok).map(([k]) => k);
          return {
            id: c.id,
            at: c.at,
            vanId: c.vanId,
            who: d.getDriver(c.driverId)?.name ?? "Driver",
            kind: c.fuelGallons ? "Check + fuel" : "Pre-trip check",
            detail: [c.passed ? `All ${Object.keys(c.items).length} items OK` : `Failed: ${failed.join(", ") || "see notes"}`, c.fuelGallons ? `${c.fuelGallons} gal${c.fuelCost ? ` · ${money(c.fuelCost)}` : ""}` : null, c.notes || null].filter(Boolean).join(" · "),
            bad: !c.passed,
            odometer: c.odometer,
          };
        }),
        ...service.map((s) => ({ id: s.id, at: `${s.date}T12:00:00`, vanId: s.vanId, who: "Office", kind: s.kind, detail: [s.notes || "Logged by the office", s.cost != null ? money(s.cost) : null].filter(Boolean).join(" · "), bad: false, odometer: s.odometer })),
      ].sort((a, b) => b.at.localeCompare(a.at)),
    [checks, service, d],
  );

  const saveService = async () => {
    const van = d.getVan(svc.van || vans[0]?.id);
    if (!van) return setErr("Add a van first.");
    const odo = svc.odometer ? Number(svc.odometer.replace(/\D/g, "")) : null;
    if (odo != null && odo < van.mileage) return setErr(`${van.name} already shows ${van.mileage.toLocaleString()} mi.`);
    setBusy(true);
    const r = await save("van_service", { van_id: van.id, kind: svc.kind, odometer: odo, cost: svc.cost ? Number(svc.cost) : null, notes: svc.detail.trim(), created_by: d.me.id });
    if (r.ok) {
      await save(
        "vans",
        {
          ...(odo != null ? { mileage: odo } : {}),
          ...(svc.kind === "Inspection" ? { status: "in_service", last_inspection: todayISO() } : {}),
        },
        van.id,
      );
    }
    setBusy(false);
    if (!r.ok) return setErr(r.message);
    toast(`${svc.kind} logged for ${van.name}`);
    setSvc((x) => ({ ...x, odometer: "", cost: "", detail: "" }));
    close();
  };

  const saveVan = async () => {
    if (!nv.name.trim()) return setErr("Give the van a name, like Van 1.");
    const seats = Number(nv.seats);
    if (!seats || seats < 1) return setErr("Enter the number of seats for children.");
    setBusy(true);
    const r = await save(
      "vans",
      { name: nv.name.trim(), plate: nv.plate.trim().toUpperCase(), capacity: seats, mileage: Number(nv.odometer.replace(/\D/g, "")) || 0, status: nv.status, next_service: nv.next || null, notes: nv.notes.trim() },
      nv.id || undefined,
    );
    setBusy(false);
    if (!r.ok) return setErr(r.message);
    toast(nv.id ? `${nv.name.trim()} saved` : `${nv.name.trim()} added`, { body: nv.id ? undefined : "Put it on a route from Routes, and give it a driver from Drivers." });
    setNv(blankVan);
    close();
  };

  return (
    <>
      <PageHeader
        title="Fleet"
        description="Daily checks, fuel and mileage come from the driver app. Log shop visits and inspections here."
        actions={
          <>
            {vans.length ? (
              <Button variant="outline" size="sm" icon={<Wrench className="size-4" />} onClick={() => setDialog("service")}>
                Log service
              </Button>
            ) : null}
            <Button
              variant="ink"
              size="sm"
              icon={<Plus className="size-4" />}
              onClick={() => {
                setNv({ ...blankVan, name: `Van ${vans.length + 1}` });
                setDialog("van");
              }}
            >
              Add van
            </Button>
          </>
        }
      />
      {vans.length ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 2xl:grid-cols-4">
          {vans.map((v) => {
            const drv = drivers.find((x) => x.vanId === v.id);
            const s = vanStatus[v.status];
            const lastCheck = checks.find((c) => c.vanId === v.id);
            return (
              <Panel
                key={v.id}
                title={v.name}
                meta={v.plate || "No plate"}
                actions={
                  <span className="flex items-center gap-1">
                    <Badge tone={s.tone} dot>
                      {s.label}
                    </Badge>
                    <Button
                      variant="ghost"
                      size="xs"
                      icon={<Pencil />}
                      aria-label={`Edit ${v.name}`}
                      onClick={() => {
                        setNv({ id: v.id, name: v.name, plate: v.plate, seats: String(v.capacity), odometer: String(v.mileage), status: v.status, next: v.nextService ?? "", notes: v.notes });
                        setDialog("van");
                      }}
                    />
                  </span>
                }
                footer={`${v.capacity} seats · ${v.mileage.toLocaleString()} mi`}
              >
                <PanelCard className="flex items-center gap-4">
                  <Ring value={v.fuelLevel ?? 0} size={64} stroke={6} tone={v.fuelLevel != null && v.fuelLevel < 0.4 ? "warn" : "good"}>
                    <span className="font-mono text-[13px] font-medium tabular">{v.fuelLevel != null ? `${Math.round(v.fuelLevel * 100)}%` : "–"}</span>
                  </Ring>
                  <div className="min-w-0 text-[13px]">
                    <p className="flex items-center gap-1.5 text-ink-muted">
                      <Fuel className="size-3.5" /> {v.fuelLevel != null ? "Fuel at last check" : "No fuel reading yet"}
                    </p>
                    <p className="mt-1 flex items-center gap-1.5 text-ink-muted">
                      <Gauge className="size-3.5" /> Next service <span className={v.status === "inspection_due" ? "font-medium text-bad" : "text-ink"}>{v.nextService ? fmtDate(v.nextService) : "Not set"}</span>
                    </p>
                    <p className="mt-1 flex items-center gap-1.5 text-ink-muted">
                      <Wrench className="size-3.5" /> Inspected <span className="text-ink">{v.lastInspection ? fmtDate(v.lastInspection) : "not yet"}</span>
                    </p>
                  </div>
                </PanelCard>
                <PanelCard className="flex items-center gap-3 py-3.5">
                  {drv ? (
                    <>
                      <Avatar seed={drv.id} name={drv.name} photo={drv.photo} size={28} />
                      <span className="flex-1 truncate text-[14px]">{drv.name}</span>
                      <span className="font-mono text-[12px] text-ink-muted">{lastCheck ? `Checked ${fmtWhen(lastCheck.at)}` : "No checks yet"}</span>
                    </>
                  ) : (
                    <span className="text-[13px] text-ink-muted">No driver assigned</span>
                  )}
                </PanelCard>
              </Panel>
            );
          })}
        </div>
      ) : (
        <Card>
          <EmptyState
            icon={<Truck />}
            title="No vans yet"
            body="Add each van with its plate and how many children it seats. Routes and drivers use them."
            action={
              <Button
                variant="ink"
                size="sm"
                icon={<Plus className="size-4" />}
                onClick={() => {
                  setNv({ ...blankVan, name: "Van 1" });
                  setDialog("van");
                }}
              >
                Add van
              </Button>
            }
          />
        </Card>
      )}

      {vans.length ? (
        <Card flush className="mt-4">
          <div className="p-5 pb-3">
            <CardHeader title="Checks, fuel and service" subtitle="From the driver app and the shop" />
          </div>
          <DataTable
            rows={entries}
            empty={<EmptyState icon={<Wrench />} title="No checks or service yet" body="Pre-trip checks and fuel come from the driver app. Log shop visits here." />}
            rowKey={(l) => l.id}
            columns={[
              { key: "date", header: "When", cell: (l) => <span className="text-ink-soft">{fmtWhen(l.at)}</span> },
              { key: "van", header: "Van", cell: (l) => <span className="font-medium">{d.getVan(l.vanId)?.name ?? ""}</span> },
              { key: "kind", header: "Type", cell: (l) => <Badge tone={l.kind.includes("fuel") ? "info" : l.kind === "Inspection" ? "lilac" : "neutral"}>{l.kind}</Badge>, hideBelow: "sm" },
              { key: "detail", header: "Detail", cell: (l) => <span className={l.bad ? "text-bad" : "text-ink-soft"}>{l.detail}</span>, hideBelow: "md" },
              { key: "who", header: "By", cell: (l) => <span className="text-ink-muted">{l.who}</span>, hideBelow: "lg" },
              { key: "odo", header: "Odometer", align: "right", cell: (l) => <span className="font-mono tabular">{l.odometer != null ? l.odometer.toLocaleString() : "–"}</span>, hideBelow: "lg" },
            ]}
          />
        </Card>
      ) : null}

      <Dialog
        open={dialog === "service"}
        onClose={close}
        icon={<Wrench className="size-5" />}
        title="Log service"
        description="Shop visits, inspections and repairs. Daily checks and fuel come from the driver app."
        footer={
          <>
            <Button variant="soft" size="sm" onClick={close}>
              Cancel
            </Button>
            <Button variant="ink" size="sm" onClick={saveService} disabled={busy}>
              Save
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Select label="Van" value={svc.van || vans[0]?.id || ""} onChange={(e) => setSvc((x) => ({ ...x, van: e.target.value }))}>
              {vans.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name}
                  {v.plate ? ` · ${v.plate}` : ""}
                </option>
              ))}
            </Select>
            <Select label="Type" value={svc.kind} onChange={(e) => setSvc((x) => ({ ...x, kind: e.target.value }))}>
              {serviceKinds.map((k) => (
                <option key={k}>{k}</option>
              ))}
            </Select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Odometer (mi)" inputMode="numeric" value={svc.odometer} onChange={(e) => setSvc((x) => ({ ...x, odometer: e.target.value }))} />
            <Field label="Cost (optional)" inputMode="decimal" value={svc.cost} onChange={(e) => setSvc((x) => ({ ...x, cost: e.target.value }))} />
          </div>
          <TextArea label="What was done" value={svc.detail} onChange={(e) => setSvc((x) => ({ ...x, detail: e.target.value }))} />
          {err ? <p className="text-[13px] font-medium text-bad">{err}</p> : null}
        </div>
      </Dialog>

      <Dialog
        open={dialog === "van"}
        onClose={close}
        icon={nv.id ? <Pencil className="size-5" /> : <Plus className="size-5" />}
        title={nv.id ? `Edit ${nv.name}` : "Add a van"}
        description={nv.id ? undefined : "Put it on a route and give it a driver after adding it."}
        footer={
          <>
            <Button variant="soft" size="sm" onClick={close}>
              Cancel
            </Button>
            <Button variant="ink" size="sm" onClick={saveVan} disabled={busy}>
              {nv.id ? "Save" : "Add van"}
            </Button>
          </>
        }
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Name" value={nv.name} onChange={(e) => setNv((x) => ({ ...x, name: e.target.value }))} />
          <Field label="Plate" value={nv.plate} onChange={(e) => setNv((x) => ({ ...x, plate: e.target.value }))} />
          <Field label="Seats for children" inputMode="numeric" value={nv.seats} onChange={(e) => setNv((x) => ({ ...x, seats: e.target.value.replace(/\D/g, "").slice(0, 2) }))} />
          <Field label="Odometer (mi)" inputMode="numeric" value={nv.odometer} onChange={(e) => setNv((x) => ({ ...x, odometer: e.target.value }))} />
          <Select label="Status" value={nv.status} onChange={(e) => setNv((x) => ({ ...x, status: e.target.value as Van["status"] }))}>
            <option value="in_service">In service</option>
            <option value="inspection_due">Inspection due</option>
            <option value="maintenance">In the shop</option>
          </Select>
          <Field label="Next service" type="date" value={nv.next} onChange={(e) => setNv((x) => ({ ...x, next: e.target.value }))} />
        </div>
        {err ? <p className="mt-3 text-[13px] font-medium text-bad">{err}</p> : null}
      </Dialog>
    </>
  );
}
