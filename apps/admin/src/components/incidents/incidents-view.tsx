"use client";

import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { Camera, CheckCircle2, HeartPulse, MapPin, RotateCcw, ShieldAlert, Truck, UserX, X } from "lucide-react";
import { fmtWhen } from "@rhk/data";
import { useData } from "@rhk/data/context";
import { save } from "@rhk/data/actions";
import { browserClient, uploadIncidentPhoto } from "@rhk/data/browser";
import { Avatar } from "@rhk/ui/components/avatar";
import { Badge } from "@rhk/ui/components/badge";
import { EmptyState, Steps } from "@rhk/ui/components/blocks";
import { Button } from "@rhk/ui/components/button";
import { Card, CardHeader, Row } from "@rhk/ui/components/card";
import { TextArea } from "@rhk/ui/components/field";
import { Segmented } from "@rhk/ui/components/segmented";
import { toast } from "@rhk/ui/components/toast";
import { PageHeader } from "@rhk/ui/shell/app-shell";
import { cn } from "@rhk/ui/lib/cn";
import { incidentStatus, StatusBadge } from "../status";

const kindIcon = { safety: ShieldAlert, vehicle: Truck, behavior: ShieldAlert, medical: HeartPulse, no_adult: UserX, other: ShieldAlert };
const sev = { low: "neutral", medium: "warn", high: "bad" } as const;

export function IncidentsView() {
  const d = useData();
  const params = useSearchParams();
  const [filter, setFilter] = useState<"open" | "all">("open");
  const list = d.incidents.filter((i) => (filter === "open" ? i.status !== "closed" : true));
  const [sel, setSel] = useState<string | null>(params.get("i"));
  const [note, setNote] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [urls, setUrls] = useState<Record<string, string>>({});
  const inc = d.getIncident(sel) ?? list[0] ?? d.incidents[0];

  useEffect(() => {
    if (!inc?.photos.length) return;
    browserClient()
      .storage.from("incidents")
      .createSignedUrls(inc.photos, 3600)
      .then(({ data }) => setUrls((u) => ({ ...u, ...Object.fromEntries((data ?? []).filter((x) => x.signedUrl && x.path).map((x) => [x.path!, x.signedUrl as string])) })));
  }, [inc?.id, inc?.photos]);

  if (!inc) {
    return (
      <>
        <PageHeader title="Incidents" description="Drivers report from the van in four taps. Everything here is kept in the change history." />
        <Card>
          <EmptyState icon={<CheckCircle2 />} title="No incidents" body="When a driver reports something, or nobody is home for a drop-off, it shows up here straight away." />
        </Card>
      </>
    );
  }

  const setStatus = async (status: "open" | "following_up" | "closed", text: string) => {
    setBusy(true);
    const a = await save("incidents", { status }, inc.id);
    if (a.ok) await save("incident_events", { incident_id: inc.id, who: d.me.name, text });
    setBusy(false);
    toast(a.ok ? text : "Not changed", { body: a.ok ? undefined : a.message, tone: a.ok ? "good" : "bad" });
  };

  const addNote = async () => {
    setBusy(true);
    try {
      const paths: string[] = [];
      for (const f of files) paths.push(await uploadIncidentPhoto(d.me.id, f));
      const r = await save("incident_events", { incident_id: inc.id, who: d.me.name, text: `${note.trim()}${paths.length ? ` (${paths.length} photo${paths.length === 1 ? "" : "s"})` : ""}` });
      if (!r.ok) throw new Error(r.message);
      await save("incidents", { ...(paths.length ? { photo_paths: [...inc.photos, ...paths] } : {}), ...(inc.status === "open" ? { status: "following_up" } : {}) }, inc.id);
      setNote("");
      setFiles([]);
      toast("Note added", { body: "Saved to the incident and the change history." });
    } catch (e) {
      toast("Note not saved", { body: e instanceof Error ? e.message : undefined, tone: "bad" });
    }
    setBusy(false);
  };

  const route = d.getRoute(inc.routeId);
  const driver = d.getDriver(inc.driverId);

  return (
    <>
      <PageHeader
        title="Incidents"
        description="Drivers report from the van in four taps. Everything here is kept in the change history."
        actions={
          <Segmented
            value={filter}
            onChange={setFilter}
            options={[
              { value: "open", label: "Open", count: d.incidents.filter((i) => i.status !== "closed").length },
              { value: "all", label: "All", count: d.incidents.length },
            ]}
          />
        }
      />
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,380px)_1fr]">
        <div className="flex flex-col gap-2">
          {!list.length ? (
            <Card>
              <EmptyState icon={<CheckCircle2 />} title="No open incidents" body="When a driver reports something, it shows up here straight away." />
            </Card>
          ) : null}
          {list.map((i) => {
            const Icon = kindIcon[i.kind];
            return (
              <button
                key={i.id}
                type="button"
                onClick={() => setSel(i.id)}
                className={cn("flex items-start gap-3 rounded-2xl border bg-card p-4 text-left transition-colors", inc.id === i.id ? "border-ink/25 shadow-[0_0_0_1px_var(--color-ink)]" : "border-line hover:border-line-strong")}
              >
                <span className={cn("grid size-10 shrink-0 place-items-center rounded-full", i.severity === "low" ? "bg-raised" : "bg-coral-soft text-bad")}>
                  <Icon className="size-[18px]" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center justify-between gap-2">
                    <span className="truncate text-[14px] font-medium">{i.title}</span>
                    <StatusBadge map={incidentStatus} value={i.status} />
                  </span>
                  <span className="mt-1 block truncate text-[13px] text-ink-muted">
                    {fmtWhen(i.at)} · {d.getDriver(i.driverId)?.name ?? "Office"}
                  </span>
                </span>
              </button>
            );
          })}
        </div>

        <Card>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="font-display text-[24px] font-medium tracking-[-0.03em]">{inc.title}</h2>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <StatusBadge map={incidentStatus} value={inc.status} />
                <Badge tone={sev[inc.severity]}>{inc.severity === "low" ? "Low" : inc.severity === "medium" ? "Medium" : "High"} severity</Badge>
              </div>
            </div>
            {inc.status !== "closed" ? (
              <Button variant="ink" size="sm" icon={<CheckCircle2 className="size-4" />} disabled={busy} onClick={() => setStatus("closed", "Closed")}>
                Close incident
              </Button>
            ) : (
              <Button variant="outline" size="sm" icon={<RotateCcw className="size-4" />} disabled={busy} onClick={() => setStatus("following_up", "Reopened")}>
                Reopen
              </Button>
            )}
          </div>
          {inc.summary ? <p className="mt-5 text-[15px] leading-relaxed text-ink-soft">{inc.summary}</p> : null}
          <div className="mt-5 grid grid-cols-1 gap-x-8 md:grid-cols-2">
            <div>
              <Row label="When" value={fmtWhen(inc.at)} />
              <Row label="Route" value={route?.name ?? "Not on a route"} />
              <Row label="Driver" value={driver?.name ?? "Not a driver report"} />
            </div>
            <div>
              <Row
                label="Children"
                value={
                  inc.childIds.length ? (
                    <span className="flex flex-wrap items-center justify-end gap-2">
                      {inc.childIds.map((c) => {
                        const ch = d.getChild(c);
                        return ch ? (
                          <span key={c} className="inline-flex items-center gap-1.5">
                            <Avatar seed={c} name={ch.first} photo={ch.photo} size={20} /> {ch.first}
                          </span>
                        ) : null;
                      })}
                    </span>
                  ) : (
                    "None named"
                  )
                }
              />
              <Row
                label="Children safe"
                value={
                  inc.childrenSafe === false ? (
                    <span className="font-medium text-bad">Not confirmed</span>
                  ) : inc.childrenSafe ? (
                    <span className="inline-flex items-center gap-1.5 text-good">
                      <CheckCircle2 className="size-4" /> Confirmed by driver
                    </span>
                  ) : (
                    "Not asked"
                  )
                }
              />
              <Row
                label="Location"
                value={
                  inc.lat != null && inc.lng != null ? (
                    <a href={`https://www.google.com/maps?q=${inc.lat},${inc.lng}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 hover:underline">
                      <MapPin className="size-3.5" />
                      {inc.location || "Open in Maps"}
                    </a>
                  ) : (
                    inc.location || "Not sent"
                  )
                }
              />
            </div>
          </div>
          {inc.photos.length ? (
            <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
              {inc.photos.map((p) =>
                urls[p] ? (
                  <a key={p} href={urls[p]} target="_blank" rel="noreferrer">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={urls[p]} alt="Incident photo" className="aspect-[4/3] w-full rounded-xl border border-line object-cover" />
                  </a>
                ) : (
                  <div key={p} className="aspect-[4/3] animate-pulse rounded-xl border border-line bg-raised" />
                ),
              )}
            </div>
          ) : null}
          <div className="mt-6 border-t border-line pt-5">
            <CardHeader title="Timeline" />
            <Steps className="mt-4" dense steps={inc.timeline.map((t) => ({ title: t.text, detail: t.who, meta: fmtWhen(t.at), state: "done" as const }))} />
          </div>
          {inc.status !== "closed" ? (
            <div className="mt-6">
              <TextArea label="Add a follow-up note" value={note} onChange={(e) => setNote(e.target.value)} />
              {files.length ? (
                <ul className="mt-3 flex flex-wrap gap-2">
                  {files.map((f, i) => (
                    <li key={i} className="relative">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={URL.createObjectURL(f)} alt={f.name} className="size-16 rounded-xl border border-line object-cover" />
                      <button type="button" aria-label={`Remove ${f.name}`} onClick={() => setFiles((l) => l.filter((_, k) => k !== i))} className="absolute -right-1.5 -top-1.5 grid size-5 place-items-center rounded-full bg-ink text-cream">
                        <X className="size-3" />
                      </button>
                    </li>
                  ))}
                </ul>
              ) : null}
              <div className="mt-3 flex justify-between">
                <label className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg px-3 text-[13px] font-medium text-ink transition-colors hover:bg-raised [&_svg]:size-4">
                  <Camera />
                  Attach photo
                  <input
                    type="file"
                    accept="image/*"
                    multiple
                    className="sr-only"
                    onChange={(e) => {
                      const picked = Array.from(e.target.files ?? []);
                      setFiles((l) => [...l, ...picked]);
                      e.target.value = "";
                    }}
                  />
                </label>
                <Button variant="outline" size="xs" disabled={!note.trim() || busy} onClick={addNote}>
                  {busy ? "Saving…" : "Add note"}
                </Button>
              </div>
            </div>
          ) : null}
        </Card>
      </div>
    </>
  );
}
