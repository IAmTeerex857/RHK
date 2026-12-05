"use client";

import { useState } from "react";
import { Baby } from "lucide-react";
import { WEEKDAYS, weekdayShort, type Child, type Weekday } from "@rhk/data";
import { useData } from "@rhk/data/context";
import { save, upsert } from "@rhk/data/actions";
import { Button } from "@rhk/ui/components/button";
import { Select, Switch } from "@rhk/ui/components/controls";
import { Sheet } from "@rhk/ui/components/dialog";
import { Field, TextArea, ToggleChip } from "@rhk/ui/components/field";
import { toast } from "@rhk/ui/components/toast";

type Form = {
  first: string;
  last: string;
  age: string;
  grade: string;
  school: string;
  teacher: string;
  service: "both" | "am" | "pm";
  days: Weekday[];
  am: string;
  pm: string;
  start: string;
  medical: string;
  notes: string;
  alone: boolean;
  price: string;
  note: string;
  status: Child["status"];
};

const fromChild = (c?: Child): Form => ({
  first: c?.first ?? "",
  last: c?.last ?? "",
  age: c?.age != null ? String(c.age) : "",
  grade: c?.grade ?? "",
  school: c?.schoolId ?? "",
  teacher: c?.teacher ?? "",
  service: c?.service ?? "both",
  days: c?.days ?? [...WEEKDAYS],
  am: c?.amRouteId ?? "",
  pm: c?.pmRouteId ?? "",
  start: c?.startDate ?? "",
  medical: c?.medical ?? "",
  notes: c?.notes ?? "",
  alone: c?.dropOffAlone ?? false,
  price: c?.price != null ? String(c.price) : "",
  note: c?.priceNote ?? "",
  status: c?.status ?? "active",
});

/** Add a child to a family, or edit one. Prices only for owners. */
export function ChildSheet({ open, onClose, familyId, child, lastName }: { open: boolean; onClose: () => void; familyId: string; child?: Child; lastName?: string }) {
  const { schools, routes, owner, getFamily } = useData();
  const [f, setF] = useState<Form>(() => ({ ...fromChild(child), last: child?.last ?? lastName ?? "" }));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const cadence = getFamily(familyId)?.cadence ?? "weekly";
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setF((x) => ({ ...x, [k]: v }));

  const submit = async () => {
    if (!f.first.trim() || !f.last.trim()) return setError("Enter the child's first and last name.");
    if (!f.days.length) return setError("Choose at least one day.");
    if (f.age && !(Number(f.age) >= 2 && Number(f.age) <= 19)) return setError("Enter an age between 2 and 19.");
    if (owner && f.price && !(Number(f.price) >= 0)) return setError("Enter the price as a number, like 95.");
    setError(undefined);
    setBusy(true);
    const values = {
      family_id: familyId,
      first: f.first.trim(),
      last: f.last.trim(),
      age: f.age ? Number(f.age) : null,
      grade: f.grade.trim(),
      school_id: f.school || null,
      teacher: f.teacher.trim(),
      service: f.service,
      days: f.days,
      am_route_id: f.service !== "pm" ? f.am || null : null,
      pm_route_id: f.service !== "am" ? f.pm || null : null,
      start_date: f.start || null,
      medical: f.medical.trim(),
      notes: f.notes.trim(),
      drop_off_alone: f.alone,
      status: f.status,
    };
    const r = await save("children", values, child?.id);
    if (!r.ok) {
      setBusy(false);
      return setError(r.message);
    }
    const id = child?.id ?? r.id;
    if (owner && id && (f.price !== (child?.price != null ? String(child.price) : "") || f.note !== (child?.priceNote ?? ""))) {
      const p = await upsert("child_prices", { child_id: id, price: Number(f.price || 0), note: f.note.trim() }, "child_id");
      if (!p.ok) toast("Price not saved", { body: p.message, tone: "bad" });
    }
    setBusy(false);
    toast(child ? `${f.first.trim()} updated` : `${f.first.trim()} added`, { body: "Logged in the change history." });
    onClose();
  };

  const amRoutes = routes.filter((r) => r.slot === "am");
  const pmRoutes = routes.filter((r) => r.slot === "pm");

  return (
    <Sheet
      open={open}
      onClose={onClose}
      icon={<Baby className="size-5" />}
      title={child ? `Edit ${child.first}` : "Add a child"}
      description={child ? "Route and day changes apply from the next run." : "The child shows on the routes you choose from their start date."}
      footer={
        <>
          <Button variant="soft" size="sm" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="ink" size="sm" onClick={submit} disabled={busy}>
            {busy ? "Saving…" : child ? "Save changes" : "Add child"}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="First name" value={f.first} onChange={(e) => set("first", e.target.value)} />
          <Field label="Last name" value={f.last} onChange={(e) => set("last", e.target.value)} />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Age" inputMode="numeric" value={f.age} onChange={(e) => set("age", e.target.value.replace(/\D/g, "").slice(0, 2))} />
          <Field label="Grade" value={f.grade} onChange={(e) => set("grade", e.target.value)} />
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Select label="School" value={f.school} onChange={(e) => set("school", e.target.value)}>
            <option value="">{schools.length ? "Choose a school" : "No schools yet (add them under Routes)"}</option>
            {schools.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </Select>
          <Field label="Teacher" value={f.teacher} onChange={(e) => set("teacher", e.target.value)} />
        </div>

        <p className="mt-3 text-[13px] font-medium text-ink-muted">Rides</p>
        <Select label="Service" value={f.service} onChange={(e) => set("service", e.target.value as Form["service"])}>
          <option value="both">Before and after school</option>
          <option value="pm">After school only</option>
          <option value="am">Before school only</option>
        </Select>
        <div>
          <p className="mb-2 text-[13px] text-ink-muted">Days</p>
          <div className="flex flex-wrap gap-2">
            {WEEKDAYS.map((d) => (
              <ToggleChip key={d} pressed={f.days.includes(d)} onChange={(on) => set("days", on ? WEEKDAYS.filter((x) => x === d || f.days.includes(x)) : f.days.filter((x) => x !== d))}>
                {weekdayShort[d]}
              </ToggleChip>
            ))}
          </div>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {f.service !== "pm" ? (
            <Select label="Morning route" value={f.am} onChange={(e) => set("am", e.target.value)}>
              <option value="">{amRoutes.length ? "Not on a route yet" : "No morning routes yet"}</option>
              {amRoutes.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </Select>
          ) : null}
          {f.service !== "am" ? (
            <Select label="Afternoon route" value={f.pm} onChange={(e) => set("pm", e.target.value)}>
              <option value="">{pmRoutes.length ? "Not on a route yet" : "No afternoon routes yet"}</option>
              {pmRoutes.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </Select>
          ) : null}
        </div>
        <p className="-mt-1 text-[12px] text-ink-muted">Put the child on a stop in the route&apos;s stop list too, so the driver sees them.</p>
        <Field label="First day" type="date" value={f.start} onChange={(e) => set("start", e.target.value)} />

        {owner ? (
          <>
            <p className="mt-3 text-[13px] font-medium text-ink-muted">Price</p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label={`Price per ${cadence === "weekly" ? "week" : "month"}`} inputMode="decimal" value={f.price} onChange={(e) => set("price", e.target.value)} />
              <Field label="Price note" hint="Optional. For example: sibling half off" value={f.note} onChange={(e) => set("note", e.target.value)} />
            </div>
          </>
        ) : null}

        <p className="mt-3 text-[13px] font-medium text-ink-muted">For the driver</p>
        <TextArea label="Medical note" rows={2} hint="Allergies, conditions. Drivers see this on their route." value={f.medical} onChange={(e) => set("medical", e.target.value)} />
        <TextArea label="Notes" rows={2} value={f.notes} onChange={(e) => set("notes", e.target.value)} />
        <div className="rounded-xl border border-line px-3.5 py-3">
          <Switch checked={f.alone} onChange={(v) => set("alone", v)} label="OK to drop off without an adult" description="The driver can leave this child at home with no one there." />
        </div>
        {child ? (
          <Select label="Status" value={f.status} onChange={(e) => set("status", e.target.value as Form["status"])}>
            <option value="active">Active</option>
            <option value="paused">Paused (off routes, no bills)</option>
            <option value="ended">Ended</option>
          </Select>
        ) : null}
        {error ? <p className="text-[13px] font-medium text-bad">{error}</p> : null}
      </div>
    </Sheet>
  );
}
