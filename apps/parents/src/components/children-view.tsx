"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowRight, Camera, HeartPulse, House, Plus, Trash2, UserPlus } from "lucide-react";
import { fmtClock, fmtDate, money, plural, serviceLabel, weekdayShort, WEEKDAYS, type ApprovedAdult, type Route } from "@rhk/data";
import { rpc } from "@rhk/data/actions";
import { uploadPhoto } from "@rhk/data/browser";
import { useAction } from "@rhk/data/context";
import { Avatar } from "@rhk/ui/components/avatar";
import { Badge } from "@rhk/ui/components/badge";
import { Button } from "@rhk/ui/components/button";
import { Card, CardHeader, Row } from "@rhk/ui/components/card";
import { Dialog } from "@rhk/ui/components/dialog";
import { Field, TextArea } from "@rhk/ui/components/field";
import { EmptyState } from "@rhk/ui/components/blocks";
import { toast } from "@rhk/ui/components/toast";
import { Crumb, PageHeader } from "@rhk/ui/shell/app-shell";
import { cn } from "@rhk/ui/lib/cn";
import { useFamily } from "./family";

export function ChildrenView() {
  const { d, kids } = useFamily();
  return (
    <>
      <PageHeader title="Children" description="Profiles, schedules and who may receive each child at home." />
      {kids.length === 0 ? (
        <Card>
          <EmptyState icon={<UserPlus />} title="No children yet" body={`The office adds children once an application is approved. Questions? Call ${d.settings.officePhone}.`} />
        </Card>
      ) : null}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {kids.map((k) => (
          <Link key={k.id} href={`/children/${k.id}`} className="group rounded-[22px] border border-line bg-card p-5 transition-colors hover:border-line-strong">
            <div className="flex items-center gap-4">
              <Avatar seed={k.id} name={k.first} photo={k.photo} size={64} />
              <div className="min-w-0 flex-1">
                <p className="font-display text-[24px] font-medium tracking-[-0.03em]">
                  {k.first} {k.last}
                </p>
                <p className="text-[14px] text-ink-muted">{[k.age ? `Age ${k.age}` : null, k.grade ? `${k.grade} grade` : null, d.getSchool(k.schoolId)?.short].filter(Boolean).join(" · ")}</p>
              </div>
              <ArrowRight className="size-4 text-ink-muted transition-transform group-hover:translate-x-0.5" />
            </div>
            <dl className="mt-5 grid grid-cols-3 gap-3 border-t border-line pt-4 text-[13px]">
              <div>
                <dt className="text-ink-muted">Service</dt>
                <dd className="mt-0.5 font-medium">{k.service === "both" ? "AM + PM" : k.service === "pm" ? "PM only" : "AM only"}</dd>
              </div>
              <div>
                <dt className="text-ink-muted">Days</dt>
                <dd className="mt-0.5 font-medium">{k.days.length === 5 ? "Mon to Fri" : k.days.length ? k.days.map((x) => weekdayShort[x]).join(", ") : "None set"}</dd>
              </div>
              <div>
                <dt className="text-ink-muted">Approved</dt>
                <dd className="mt-0.5 font-medium">{plural(k.approvedAdults.length, "adult")}</dd>
              </div>
            </dl>
          </Link>
        ))}
      </div>
    </>
  );
}

export function ChildView({ id }: { id: string }) {
  const { kids } = useFamily();
  const c = kids.find((k) => k.id === id);
  if (!c) {
    return (
      <Card className="mx-auto mt-10 max-w-md">
        <EmptyState
          title="Child not found"
          body="This child isn't on your family's account."
          action={
            <Button variant="ink" size="sm" href="/children" linkAs={Link}>
              All children
            </Button>
          }
        />
      </Card>
    );
  }
  return <ChildDetail key={c.id} id={c.id} />;
}

function ChildDetail({ id }: { id: string }) {
  const { d, family, me, kids } = useFamily();
  const c = kids.find((k) => k.id === id)!;
  const { run, pending } = useAction();
  const am = d.getRoute(c.amRouteId);
  const pm = d.getRoute(c.pmRouteId);
  const adults = c.approvedAdults;
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<ApprovedAdult | null>(null);
  const [photo, setPhoto] = useState<string | undefined>();
  const [note, setNote] = useState(c.notes ?? "");
  const school = d.getSchool(c.schoolId);
  const stopTime = (r: Route | undefined) => r?.stops.find((s) => s.kind !== "school" && s.childIds.includes(c.id))?.time;
  const vanName = (r: Route | undefined) => d.getVan(r?.vanId)?.name;

  const savePhoto = async (f: File) => {
    setPhoto(URL.createObjectURL(f));
    try {
      const path = await uploadPhoto("children", c.id, f);
      await run(async () => {
        const r = await rpc("set_child_photo", { p_child: c.id, p_path: path });
        toast(r.ok ? "Photo updated" : "The photo didn't save", { body: r.ok ? "The driver sees it on the route." : r.message, tone: r.ok ? "good" : "bad" });
      });
    } catch {
      setPhoto(undefined);
      toast("The photo didn't upload", { body: "Try again, or pick a smaller photo.", tone: "bad" });
    }
  };
  const saveNotes = () =>
    run(async () => {
      const r = await rpc("set_child_notes", { p_child: c.id, p_notes: note.trim() });
      toast(r.ok ? "Notes saved" : "That didn't save", { body: r.ok ? "The driver sees them on the route." : r.message, tone: r.ok ? "good" : "bad" });
    });

  return (
    <>
      <Crumb>{`${c.first} ${c.last}`}</Crumb>
      <div className="flex flex-col gap-5 pb-6 pt-4 sm:flex-row sm:items-center lg:pt-6">
        <label className="group relative w-fit cursor-pointer">
          <Avatar seed={c.id} name={c.first} photo={photo ?? c.photo} size={88} />
          <span className="absolute -bottom-1 -right-1 grid size-8 place-items-center rounded-full border-2 border-canvas bg-ink text-cream transition-transform group-hover:scale-105">
            <Camera className="size-3.5" />
          </span>
          <input
            type="file"
            accept="image/*"
            className="sr-only"
            aria-label={`Change ${c.first}'s photo`}
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) void savePhoto(f);
            }}
          />
        </label>
        <div>
          <h1 className="font-display text-[28px] font-medium leading-[1.08] tracking-[-0.04em] sm:text-[32px]">
            {c.first} {c.last}
          </h1>
          <p className="mt-1.5 text-[15px] text-ink-muted">{[c.age ? `Age ${c.age}` : null, c.grade ? `${c.grade} grade` : null, c.teacher, school?.name].filter(Boolean).join(" · ")}</p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="flex flex-col gap-4 lg:col-span-7">
          <Card>
            <CardHeader
              title="Approved adults"
              subtitle="Who may receive the child at home, besides you. Changes apply straight away and the office is told."
              actions={
                <Button variant="ink" size="xs" icon={<UserPlus className="size-4" />} onClick={() => setAdding(true)}>
                  Add
                </Button>
              }
            />
            <ul className="mt-4 flex flex-col gap-2">
              <li className="flex items-center gap-3 rounded-2xl bg-raised/60 p-3">
                <Avatar seed={d.me.id} name={d.me.name} photo={d.me.photo} size={40} />
                <span className="min-w-0 flex-1">
                  <span className="block text-[15px] font-medium">{d.me.name}</span>
                  <span className="block text-[13px] text-ink-muted">{me?.relationship || "Parent"} · you</span>
                </span>
                <Badge>Guardian</Badge>
              </li>
              {family?.guardians
                .filter((g) => g.id !== d.me.id)
                .map((g) => (
                  <li key={g.id} className="flex items-center gap-3 rounded-2xl bg-raised/60 p-3">
                    <Avatar seed={g.id} name={g.name} photo={g.photo} size={40} />
                    <span className="min-w-0 flex-1">
                      <span className="block text-[15px] font-medium">{g.name}</span>
                      <span className="block text-[13px] text-ink-muted">{g.relationship || "Guardian"}</span>
                    </span>
                    <Badge>Guardian</Badge>
                  </li>
                ))}
              {adults.map((a) => (
                <li key={a.id} className="flex items-center gap-3 rounded-2xl border border-line p-3">
                  <Avatar seed={a.id} name={a.name} photo={a.photo} size={40} />
                  <span className="min-w-0 flex-1">
                    <span className="block text-[15px] font-medium">{a.name}</span>
                    <span className="block truncate text-[13px] text-ink-muted">{[a.relationship, a.phone, `added ${fmtDate(a.addedOn.slice(0, 10))}`].filter(Boolean).join(" · ")}</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setRemoving(a)}
                    aria-label={`Remove ${a.name}`}
                    className="grid size-8 place-items-center rounded-lg text-ink-muted transition-colors hover:bg-raised hover:text-bad"
                  >
                    <Trash2 className="size-4" />
                  </button>
                </li>
              ))}
            </ul>
            {c.dropOffAlone ? (
              <p className="mt-3 flex items-start gap-2.5 rounded-xl bg-raised p-3 text-[13px] text-ink-soft">
                <House className="mt-0.5 size-4 shrink-0" />
                <span>
                  The office has OK&apos;d dropping {c.first} off with no adult home. To change this, <Link href="/messages" className="font-medium text-ink underline-offset-2 hover:underline">message the office</Link>.
                </span>
              </p>
            ) : !adults.length ? (
              <p className="mt-3 text-[14px] text-ink-muted">No one else yet. If you can&apos;t be home, add someone so the driver can hand {c.first} over.</p>
            ) : null}
          </Card>

          <Card>
            <CardHeader title="Health and notes for the driver" subtitle="Drivers see this on their route. The office can see it too." />
            {c.medical ? (
              <div className="mt-4 flex items-start gap-3 rounded-2xl border border-[color-mix(in_oklab,var(--color-bad)_30%,transparent)] bg-coral-soft p-4">
                <HeartPulse className="mt-0.5 size-4 shrink-0 text-bad" />
                <div className="text-[14px]">
                  <p className="font-medium">{c.medical}</p>
                  <p className="mt-0.5 text-ink-soft">To change a medical note, message the office so they can brief the driver.</p>
                </div>
              </div>
            ) : null}
            <TextArea
              className="mt-4"
              label="Notes"
              rows={3}
              value={note}
              hint="Anything the driver should know, like where to wait or a nickname."
              onChange={(e) => setNote(e.target.value)}
            />
            <div className="mt-3 flex items-center justify-end gap-3">
              <Button variant="outline" size="sm" disabled={note.trim() === (c.notes ?? "").trim() || pending} onClick={() => void saveNotes()}>
                Save notes
              </Button>
            </div>
          </Card>
        </div>

        <div className="flex flex-col gap-4 lg:col-span-5">
          <Card>
            <CardHeader title="Rides" subtitle="Set for the school year" actions={<Link href="/schedule" className="text-[13px] font-medium text-ink-muted hover:text-ink">Request a change</Link>} />
            <div className="mt-3">
              <Row label="Service" value={serviceLabel[c.service]} />
              <Row
                label="Days"
                value={
                  <span className="flex gap-1">
                    {WEEKDAYS.map((wd) => (
                      <span key={wd} className={cn("grid h-6 w-9 place-items-center rounded-md text-[12px]", c.days.includes(wd) ? "bg-raised font-medium text-ink ring-1 ring-inset ring-line-strong" : "text-ink-muted/50")}>
                        {weekdayShort[wd]}
                      </span>
                    ))}
                  </span>
                }
              />
              {am && c.service !== "pm" ? <Row label="Morning pickup" value={[stopTime(am) ? `About ${fmtClock(stopTime(am))}` : null, vanName(am)].filter(Boolean).join(" · ") || am.name} /> : null}
              {pm && c.service !== "am" ? <Row label="Afternoon drop-off" value={[stopTime(pm) ? `About ${fmtClock(stopTime(pm))}` : null, vanName(pm)].filter(Boolean).join(" · ") || pm.name} /> : null}
              {!am && !pm ? <Row label="Route" value="The office is placing them on a route" /> : null}
              {family?.address ? <Row label="Home" value={[family.address, family.city].filter(Boolean).join(", ")} /> : null}
            </div>
          </Card>
          {c.price !== null ? (
            <Card>
              <CardHeader title="Price" />
              <div className="mt-3">
                <Row label={serviceLabel[c.service]} value={`${money(c.price)} a ${family?.cadence === "monthly" ? "month" : "week"}`} />
                {c.priceNote ? <Row label="Note" value={c.priceNote} /> : null}
                <Row label="Billed" value={family?.cadence === "monthly" ? "Monthly, due the second Friday" : "Weekly, due Fridays"} />
              </div>
            </Card>
          ) : null}
        </div>
      </div>

      <AddAdultDialog key={String(adding)} open={adding} childId={c.id} name={c.first} onClose={() => setAdding(false)} />
      <Dialog
        open={Boolean(removing)}
        onClose={() => setRemoving(null)}
        size="sm"
        icon={<Trash2 className="size-5" />}
        title={removing ? `Remove ${removing.name}?` : ""}
        description={`The driver won't hand ${c.first} to them from now on. The office is told.`}
        footer={
          <>
            <Button variant="soft" size="sm" onClick={() => setRemoving(null)}>
              Keep
            </Button>
            <Button
              variant="danger"
              size="sm"
              disabled={pending}
              onClick={() =>
                void run(async () => {
                  if (!removing) return;
                  const r = await rpc("remove_approved_adult", { p_id: removing.id });
                  toast(r.ok ? `${removing.name} removed` : "That didn't save", { body: r.ok ? undefined : r.message, tone: r.ok ? "good" : "bad" });
                  setRemoving(null);
                })
              }
            >
              Remove
            </Button>
          </>
        }
      />
    </>
  );
}

function AddAdultDialog({ open, childId, name, onClose }: { open: boolean; childId: string; name: string; onClose: () => void }) {
  const [form, setForm] = useState({ name: "", relationship: "", phone: "" });
  const [photo, setPhoto] = useState<{ url: string; file: File }>();
  const { run, pending } = useAction();
  const ok = form.name.trim().split(/\s+/).length > 1 && form.relationship.trim() && form.phone.replace(/\D/g, "").length >= 10;
  const add = () =>
    run(async () => {
      let path: string | null = null;
      if (photo) {
        try {
          path = await uploadPhoto("adults", childId, photo.file);
        } catch {
          toast("The photo didn't upload", { body: "They're added without one. You can try again later.", tone: "info" });
        }
      }
      const r = await rpc("add_approved_adult", { p_child: childId, p_name: form.name.trim(), p_relationship: form.relationship.trim(), p_phone: form.phone.trim(), p_photo: path });
      if (!r.ok) return toast("That didn't save", { body: r.message, tone: "bad" });
      toast(`${form.name.trim().split(" ")[0]} added`, { body: `They can receive ${name} from now on. The office has been told.` });
      onClose();
    });
  return (
    <Dialog
      open={open}
      onClose={onClose}
      size="sm"
      icon={<UserPlus className="size-5" />}
      title="Add an approved adult"
      description={`They can receive ${name} at home. They should carry photo ID: the driver may ask.`}
      footer={
        <>
          <Button variant="soft" size="sm" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="ink"
            size="sm"
            disabled={!ok || pending}
            onClick={() => void add()}
          >
            Add {form.name.split(" ")[0] || "them"}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <label className="flex cursor-pointer items-center gap-3 rounded-2xl border border-dashed border-line-strong p-3 transition-colors hover:bg-raised/60">
          <span className="grid size-12 place-items-center overflow-hidden rounded-full bg-raised">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {photo ? <img src={photo.url} alt="" className="size-full object-cover" /> : <Plus className="size-5 text-ink-muted" />}
          </span>
          <span className="text-[14px]">
            <span className="block font-medium">Add a photo</span>
            <span className="block text-[13px] text-ink-muted">Helps the driver recognize them</span>
          </span>
          <input
            type="file"
            accept="image/*"
            className="sr-only"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) setPhoto({ url: URL.createObjectURL(f), file: f });
            }}
          />
        </label>
        <Field label="Full name" value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} />
        <div className="grid grid-cols-2 gap-3">
          <Field label="Relationship" value={form.relationship} onChange={(e) => setForm((f) => ({ ...f, relationship: e.target.value }))} />
          <Field label="Phone" type="tel" inputMode="tel" value={form.phone} onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))} />
        </div>
      </div>
    </Dialog>
  );
}
