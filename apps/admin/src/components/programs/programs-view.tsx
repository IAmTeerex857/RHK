"use client";

import { useState } from "react";
import { CalendarDays, Clock3, MapPin, Pencil, Plus, Sun, Tent, Ticket, Trash2 } from "lucide-react";
import { fmtClock, fmtDate, type Program } from "@rhk/data";
import { useData } from "@rhk/data/context";
import { remove, save } from "@rhk/data/actions";
import { Avatar, AvatarStack } from "@rhk/ui/components/avatar";
import { Badge } from "@rhk/ui/components/badge";
import { EmptyState } from "@rhk/ui/components/blocks";
import { Button } from "@rhk/ui/components/button";
import { Card } from "@rhk/ui/components/card";
import { Select } from "@rhk/ui/components/controls";
import { Dialog, Sheet } from "@rhk/ui/components/dialog";
import { Field, TextArea, ToggleChip } from "@rhk/ui/components/field";
import { toast } from "@rhk/ui/components/toast";
import { PageHeader } from "@rhk/ui/shell/app-shell";
import { cn } from "@rhk/ui/lib/cn";

const kind = {
  field_trip: { label: "Field trip", icon: Ticket },
  camp: { label: "Camp shuttle", icon: Tent },
  summer: { label: "Summer program", icon: Sun },
};
const status = { planned: { label: "Planned", tone: "neutral" as const }, confirmed: { label: "Confirmed", tone: "good" as const }, done: { label: "Done", tone: "neutral" as const } };

const dates = (p: Program) => (p.startDate ? (p.endDate && p.endDate !== p.startDate ? `${fmtDate(p.startDate)} – ${fmtDate(p.endDate)}` : fmtDate(p.startDate)) : "Dates to follow");

function ProgramCard({ p, onEdit }: { p: Program; onEdit: () => void }) {
  const d = useData();
  const k = kind[p.kind];
  return (
    <Card className="flex flex-col">
      <div className="flex items-center justify-between">
        <span className="grid size-10 place-items-center rounded-xl bg-raised">
          <k.icon className="size-[18px]" />
        </span>
        <span className="flex items-center gap-1">
          <Badge tone={status[p.status].tone} dot>
            {status[p.status].label}
          </Badge>
          <Button variant="ghost" size="xs" icon={<Pencil />} onClick={onEdit} aria-label={`Edit ${p.name}`} />
        </span>
      </div>
      <p className="mt-4 text-[13px] font-medium text-ink-muted">{k.label}</p>
      <h3 className="mt-0.5 font-display text-[18px] font-medium tracking-[-0.02em]">{p.name}</h3>
      <div className="mt-3 flex flex-col gap-1.5 text-[14px] text-ink-soft">
        <span className="flex items-center gap-2">
          <CalendarDays className="size-4 text-ink-muted" /> {dates(p)}
        </span>
        {p.leave || p.back ? (
          <span className="flex items-center gap-2">
            <Clock3 className="size-4 text-ink-muted" /> {[p.leave ? `Leaves ${fmtClock(p.leave)}` : null, p.back ? `back by ${fmtClock(p.back)}` : null].filter(Boolean).join(", ")}
          </span>
        ) : null}
        {p.place ? (
          <span className="flex items-center gap-2">
            <MapPin className="size-4 text-ink-muted" /> {p.place}
          </span>
        ) : null}
      </div>
      {p.notes ? <p className="mt-3 text-[14px] text-ink-muted">{p.notes}</p> : null}
      <div className="mt-auto flex items-center justify-between border-t border-line pt-4">
        {p.childIds.length ? (
          <span className="flex items-center gap-2 text-[13px] text-ink-muted">
            <AvatarStack size={26} people={p.childIds.map((c) => ({ seed: c, name: d.getChild(c)?.first ?? "?", photo: d.getChild(c)?.photo }))} />
            {p.childIds.length} {p.childIds.length === 1 ? "child" : "children"}
          </span>
        ) : (
          <span className="text-[13px] text-ink-muted">No children added yet</span>
        )}
        <span className="font-mono text-[12px] text-ink-muted">{p.vanIds.length ? p.vanIds.map((v) => d.getVan(v)?.name).filter(Boolean).join(" + ") : "No vans yet"}</span>
      </div>
    </Card>
  );
}

const blank = { id: "", kind: "field_trip" as Program["kind"], name: "", place: "", start: "", end: "", leave: "", back: "", notes: "", status: "planned" as Program["status"], children: [] as string[], vans: [] as string[] };

export function ProgramsView() {
  const d = useData();
  const [open, setOpen] = useState(false);
  const [f, setF] = useState(blank);
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string>();
  const [deleting, setDeleting] = useState(false);
  const active = d.children.filter((c) => c.status === "active");

  const edit = (p?: Program) => {
    setF(p ? { id: p.id, kind: p.kind, name: p.name, place: p.place, start: p.startDate ?? "", end: p.endDate ?? "", leave: p.leave ?? "", back: p.back ?? "", notes: p.notes, status: p.status, children: [...p.childIds], vans: [...p.vanIds] } : blank);
    setErr(undefined);
    setQ("");
    setOpen(true);
  };

  const submit = async () => {
    if (!f.name.trim()) return setErr("Give it a name.");
    setBusy(true);
    const r = await save(
      "programs",
      { kind: f.kind, name: f.name.trim(), place: f.place.trim(), start_date: f.start || null, end_date: f.end || f.start || null, leave_time: f.leave || null, return_time: f.back || null, notes: f.notes.trim(), status: f.status },
      f.id || undefined,
    );
    if (!r.ok || !(f.id || r.id)) {
      setBusy(false);
      return setErr(r.ok ? "Something went wrong." : r.message);
    }
    const id = f.id || r.id!;
    const before = d.getProgram(id);
    const addKids = f.children.filter((c) => !before?.childIds.includes(c));
    const dropKids = (before?.childIds ?? []).filter((c) => !f.children.includes(c));
    const addVans = f.vans.filter((v) => !before?.vanIds.includes(v));
    const dropVans = (before?.vanIds ?? []).filter((v) => !f.vans.includes(v));
    for (const c of addKids) await save("program_children", { program_id: id, child_id: c });
    for (const c of dropKids) await remove("program_children", { program_id: id, child_id: c });
    for (const v of addVans) await save("program_vans", { program_id: id, van_id: v });
    for (const v of dropVans) await remove("program_vans", { program_id: id, van_id: v });
    setBusy(false);
    setOpen(false);
    toast(f.id ? `${f.name.trim()} saved` : `${f.name.trim()} created`, { body: addKids.length ? `${addKids.length} ${addKids.length === 1 ? "family was" : "families were"} told in their app.` : undefined });
  };

  return (
    <>
      <PageHeader
        title="Trips & programs"
        description="Field trips, camp shuttles and summer programs are set up by the office. Parents see them in their app; they don't book them."
        actions={
          <Button variant="ink" size="sm" icon={<Plus className="size-4" />} onClick={() => edit()}>
            New trip or program
          </Button>
        }
      />
      {d.programs.length ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {d.programs.map((p) => (
            <ProgramCard key={p.id} p={p} onEdit={() => edit(p)} />
          ))}
        </div>
      ) : (
        <Card>
          <EmptyState
            icon={<Ticket />}
            title="No trips or programs yet"
            body="Set up a field trip, camp shuttle or summer program and add the children going. Their parents see it in the app."
            action={
              <Button variant="ink" size="sm" icon={<Plus className="size-4" />} onClick={() => edit()}>
                New trip or program
              </Button>
            }
          />
        </Card>
      )}
      <Sheet
        open={open}
        onClose={() => setOpen(false)}
        icon={<Ticket className="size-5" />}
        title={f.id ? `Edit ${f.name}` : "New trip or program"}
        description="Parents of the children you add see it in their app and get a notice."
        footer={
          <>
            {f.id ? (
              <Button variant="ghost" size="sm" icon={<Trash2 className="size-4" />} className="mr-auto text-bad" onClick={() => setDeleting(true)}>
                Delete
              </Button>
            ) : null}
            <Button variant="soft" size="sm" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button variant="ink" size="sm" onClick={submit} disabled={busy}>
              {busy ? "Saving…" : f.id ? "Save" : "Create and notify parents"}
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Select label="Type" value={f.kind} onChange={(e) => setF((x) => ({ ...x, kind: e.target.value as Program["kind"] }))}>
              <option value="field_trip">Field trip</option>
              <option value="camp">Camp shuttle</option>
              <option value="summer">Summer program</option>
            </Select>
            <Select label="Status" value={f.status} onChange={(e) => setF((x) => ({ ...x, status: e.target.value as Program["status"] }))}>
              <option value="planned">Planned</option>
              <option value="confirmed">Confirmed</option>
              <option value="done">Done</option>
            </Select>
          </div>
          <Field label="Name" value={f.name} onChange={(e) => setF((x) => ({ ...x, name: e.target.value }))} />
          <Field label="Place and address" value={f.place} onChange={(e) => setF((x) => ({ ...x, place: e.target.value }))} />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="First day" type="date" value={f.start} onChange={(e) => setF((x) => ({ ...x, start: e.target.value }))} />
            <Field label="Last day" type="date" value={f.end} onChange={(e) => setF((x) => ({ ...x, end: e.target.value }))} />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="Leave at" type="time" value={f.leave} onChange={(e) => setF((x) => ({ ...x, leave: e.target.value }))} />
            <Field label="Back by" type="time" value={f.back} onChange={(e) => setF((x) => ({ ...x, back: e.target.value }))} />
          </div>
          <TextArea label="Notes for parents" hint="For example: pack a lunch" value={f.notes} onChange={(e) => setF((x) => ({ ...x, notes: e.target.value }))} />
          <div>
            <p className="mb-2 text-[13px] font-medium text-ink-muted">Vans</p>
            {d.vans.length ? (
              <div className="flex flex-wrap gap-2">
                {d.vans.map((v) => (
                  <ToggleChip key={v.id} pressed={f.vans.includes(v.id)} onChange={(on) => setF((x) => ({ ...x, vans: on ? [...x.vans, v.id] : x.vans.filter((y) => y !== v.id) }))}>
                    {v.name}
                  </ToggleChip>
                ))}
              </div>
            ) : (
              <p className="text-[13px] text-ink-muted">No vans yet.</p>
            )}
          </div>
          <div>
            <p className="mb-2 text-[13px] font-medium text-ink-muted">Children ({f.children.length})</p>
            {active.length ? (
              <>
                <Field label="Search children" value={q} onChange={(e) => setQ(e.target.value)} />
                <ul className="mt-2 flex max-h-[34dvh] flex-col gap-1 overflow-y-auto">
                  {active
                    .filter((c) => !q || `${c.first} ${c.last}`.toLowerCase().includes(q.toLowerCase()))
                    .map((c) => {
                      const on = f.children.includes(c.id);
                      return (
                        <li key={c.id}>
                          <label className={cn("flex cursor-pointer items-center gap-3 rounded-xl border px-3 py-2", on ? "border-ink" : "border-line hover:bg-raised")}>
                            <input type="checkbox" className="size-4 accent-[var(--color-ink)]" checked={on} onChange={() => setF((x) => ({ ...x, children: on ? x.children.filter((y) => y !== c.id) : [...x.children, c.id] }))} />
                            <Avatar seed={c.id} name={c.first} photo={c.photo} size={26} />
                            <span className="text-[14px]">
                              {c.first} {c.last}
                            </span>
                          </label>
                        </li>
                      );
                    })}
                </ul>
              </>
            ) : (
              <p className="text-[13px] text-ink-muted">No children yet.</p>
            )}
          </div>
          {err ? <p className="text-[13px] font-medium text-bad">{err}</p> : null}
        </div>
      </Sheet>
      <Dialog
        open={deleting}
        onClose={() => setDeleting(false)}
        size="sm"
        icon={<Trash2 className="size-5" />}
        title={`Delete ${f.name}?`}
        description="Parents no longer see it in their app."
        footer={
          <>
            <Button variant="soft" size="sm" onClick={() => setDeleting(false)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              size="sm"
              onClick={async () => {
                const r = await remove("programs", { id: f.id });
                setDeleting(false);
                setOpen(false);
                toast(r.ok ? `${f.name} deleted` : "Not deleted", { body: r.ok ? undefined : r.message, tone: r.ok ? "good" : "bad" });
              }}
            >
              Delete
            </Button>
          </>
        }
      />
    </>
  );
}
