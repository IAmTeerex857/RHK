"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { Check, Copy, FileText, Mail, MapPin, Phone, Send, ShieldCheck, UserPlus, X } from "lucide-react";
import { fmtDate, fmtDateYear, fmtWhen, methodLabel, money, WEEKDAYS, weekdayShort, type Route, type Weekday } from "@rhk/data";
import { useData } from "@rhk/data/context";
import { approveApplication, confirmRoute, declineApplication, markFeePaid, resendFeeLink } from "@rhk/data/office-actions";
import { Avatar } from "@rhk/ui/components/avatar";
import { Badge } from "@rhk/ui/components/badge";
import { EmptyState, Steps, type Step } from "@rhk/ui/components/blocks";
import { Button } from "@rhk/ui/components/button";
import { Card, CardHeader, Panel, PanelCard, Row } from "@rhk/ui/components/card";
import { SegmentBar } from "@rhk/ui/components/charts";
import { Select } from "@rhk/ui/components/controls";
import { Dialog, RadioCard, Sheet } from "@rhk/ui/components/dialog";
import { Field, TextArea, ToggleChip } from "@rhk/ui/components/field";
import { toast } from "@rhk/ui/components/toast";
import { APP_URLS } from "@rhk/ui/lib/apps";
import { Crumb, PageHeader } from "@rhk/ui/shell/app-shell";
import { applicationStatus, StatusBadge } from "../status";
import { appService } from "./applications-view";

export function ApplicationDetail({ id }: { id: string }) {
  const d = useData();
  const router = useRouter();
  const app = d.getApplication(id);
  const [dialog, setDialog] = useState<null | "route" | "paid" | "approve" | "decline">(null);
  const [routeId, setRouteId] = useState<string>(app?.routeSuggestion ?? "");
  const [method, setMethod] = useState<"zelle" | "cash_app" | "cash">("zelle");
  const [reference, setReference] = useState("");
  const [reason, setReason] = useState("");
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);

  /** Seats taken on a route: active children assigned to it. */
  const seats = useMemo(() => {
    const m = new Map<string, number>();
    for (const c of d.children) {
      if (c.status !== "active") continue;
      for (const r of [c.amRouteId, c.pmRouteId]) if (r) m.set(r, (m.get(r) ?? 0) + 1);
    }
    return m;
  }, [d.children]);

  if (!app) {
    return (
      <Card>
        <EmptyState
          icon={<FileText />}
          title="Application not found"
          body="It may have been removed, or the link is wrong."
          action={
            <Button href="/applications" linkAs={Link} variant="outline" size="sm">
              All applications
            </Button>
          }
        />
      </Card>
    );
  }

  const fee = d.settings.feeApplication;
  const first = app.parent.name.split(" ")[0];
  const route = d.getRoute(routeId || app.routeSuggestion);
  const status = app.status;
  const step = applicationStatus[status].step;
  const feePayment = d.payments.find((p) => p.applicationId === app.id);

  const steps: Step[] =
    status === "declined"
      ? [
          { title: "Application received", meta: fmtWhen(app.submittedAt), state: "done" },
          { title: "Declined", detail: app.declineReason, state: "alert" },
        ]
      : [
          { title: "Application received", detail: "From the website form, signed by the parent", meta: fmtWhen(app.submittedAt), state: "done" },
          {
            title: "Call and confirm a route",
            detail: status !== "submitted" ? (route ? route.name : "Confirmed") : "Check there's a seat on the route",
            state: status !== "submitted" ? "done" : "current",
          },
          {
            title: `Send the ${money(fee, true)} fee link`,
            detail: app.feeRequestedAt ? `Emailed ${fmtWhen(app.feeRequestedAt)}` : "Non-refundable once paid",
            state: app.feeRequestedAt ? "done" : "todo",
          },
          {
            title: "Fee paid",
            detail: app.feePaidAt ? `${app.feeMethod ? methodLabel[app.feeMethod] : "Paid"} · ${fmtWhen(app.feePaidAt)}` : "By Zelle or Cash App",
            state: step >= 3 ? "done" : app.feeRequestedAt ? "current" : "todo",
          },
          { title: "Approve and create the account", detail: step >= 4 ? "Invite sent to set a password" : "Adds the child to the family's account", state: step >= 4 ? "done" : step === 3 ? "current" : "todo" },
        ];

  const primary =
    status === "submitted"
      ? { label: "Confirm route", icon: <Check className="size-4" />, open: "route" as const }
      : status === "route_confirmed" && d.owner
        ? { label: "Record fee payment", icon: <Check className="size-4" />, open: "paid" as const }
        : status === "fee_paid"
          ? { label: "Approve family", icon: <UserPlus className="size-4" />, open: "approve" as const }
          : null;

  const done = (title: string, body?: string, ok = true) => toast(title, { body, tone: ok ? "good" : "bad" });

  const routeChoice = (r: Route) => {
    const v = d.getVan(r.vanId);
    const used = seats.get(r.id) ?? 0;
    const schools = [...new Set(r.stops.filter((s) => s.schoolId).map((s) => d.getSchool(s.schoolId)?.short || d.getSchool(s.schoolId)?.name))].filter(Boolean).join(", ");
    return (
      <RadioCard
        key={r.id}
        name="route"
        checked={routeId === r.id}
        onChange={() => setRouteId(r.id)}
        title={`${r.name}${v ? ` · ${v.name}` : ""}`}
        description={[schools || "No schools on it yet", v ? `${Math.max(0, v.capacity - used)} of ${v.capacity} seats free` : `${used} riding`, d.getDriver(r.driverId)?.name].filter(Boolean).join(" · ")}
      />
    );
  };

  return (
    <>
      <Crumb>{app.ref}</Crumb>
      <PageHeader
        eyebrow={
          <span className="flex items-center gap-2">
            <span className="font-mono text-[13px] text-ink-muted">{app.ref}</span>
            <StatusBadge map={applicationStatus} value={status} />
          </span>
        }
        title={app.parent.name}
        description={`${app.child.name} · ${appService(app)}${app.startDate ? ` · wants to start ${fmtDateYear(app.startDate)}` : ""}`}
        actions={
          status !== "approved" && status !== "declined" ? (
            <>
              <Button variant="danger" size="sm" icon={<X className="size-4" />} onClick={() => setDialog("decline")}>
                Decline
              </Button>
              {primary ? (
                <Button variant="ink" size="sm" icon={primary.icon} onClick={() => setDialog(primary.open)}>
                  {primary.label}
                </Button>
              ) : null}
            </>
          ) : app.familyId ? (
            <Button variant="outline" size="sm" href={`/families/${app.familyId}`} linkAs={Link}>
              Open family
            </Button>
          ) : null
        }
      />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="flex flex-col gap-4 lg:col-span-8">
          <Card>
            <CardHeader title="Parent" subtitle="Who we'll call and email" />
            <div className="mt-4 flex flex-wrap items-start gap-4 sm:items-center">
              <Avatar seed={app.id} name={app.parent.name} size={48} />
              <div className="min-w-0 flex-1">
                <p className="text-[15px] font-medium">{app.parent.name}</p>
                <p className="mt-0.5 flex flex-wrap gap-x-4 gap-y-1 text-[14px] text-ink-muted">
                  <span className="inline-flex items-center gap-1.5">
                    <Phone className="size-3.5" /> {app.parent.phone}
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <Mail className="size-3.5" /> {app.parent.email}
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <MapPin className="size-3.5" /> {[app.address, app.city].filter(Boolean).join(", ")}
                  </span>
                </p>
              </div>
              <Button variant="outline" size="xs" href={`tel:${app.parent.phone}`} icon={<Phone />} className="max-sm:w-full">
                Call
              </Button>
            </div>
          </Card>

          <Card>
            <CardHeader title="Child" subtitle="As entered on the form" />
            <div className="mt-4 rounded-xl border border-line p-4">
              <div className="flex items-center gap-3">
                <Avatar seed={app.id + "c"} name={app.child.name} size={38} />
                <div>
                  <p className="text-[15px] font-medium">{app.child.name}</p>
                  <p className="text-[13px] text-ink-muted">{[app.child.age != null ? `Age ${app.child.age}` : null, app.child.grade ? `${app.child.grade} grade` : null].filter(Boolean).join(" · ")}</p>
                </div>
              </div>
              <Row className="mt-2" label="School" value={app.child.school || "Not given"} />
              {app.child.schoolAddress ? <Row label="School address" value={app.child.schoolAddress} /> : null}
              {app.child.teacher ? <Row label="Teacher" value={app.child.teacher} /> : null}
            </div>
          </Card>

          <Card>
            <CardHeader title="Service requested" />
            <div className="mt-2 grid grid-cols-1 gap-x-8 sm:grid-cols-2">
              <div>
                <Row label="Service" value={appService(app)} />
                <Row label="Start date" value={app.startDate ? fmtDateYear(app.startDate) : "Not given"} />
                <Row label="Plan" value="Chosen at approval" />
              </div>
              <div>
                {(["am", "pm"] as const).map((slot) => {
                  const days = slot === "am" ? app.amDays : app.pmDays;
                  return (
                    <Row
                      key={slot}
                      label={slot === "am" ? "Before school" : "After school"}
                      value={
                        <span className="flex justify-end gap-1">
                          {WEEKDAYS.map((x) => (
                            <span key={x} className={`grid h-6 w-9 place-items-center rounded-md text-[12px] ${days.includes(x) ? "bg-ink text-cream" : "bg-raised text-ink-muted"}`}>
                              {weekdayShort[x]}
                            </span>
                          ))}
                        </span>
                      }
                    />
                  );
                })}
                <Row
                  label="Signed"
                  value={
                    <span className="inline-flex items-center gap-1.5">
                      <ShieldCheck className="size-4 text-good" /> {app.signatureName || "Typed name"} + signature
                    </span>
                  }
                />
              </div>
            </div>
            {app.medical ? <p className="mt-4 rounded-xl bg-coral-soft px-4 py-3 text-[14px] text-ink">Medical: {app.medical}</p> : null}
            {app.emergency?.name ? (
              <p className="mt-3 text-[14px] text-ink-soft">
                Emergency contact: <span className="font-medium text-ink">{app.emergency.name}</span> {app.emergency.phone ? `· ${app.emergency.phone}` : ""}
              </p>
            ) : null}
            {app.signatureImage ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={app.signatureImage} alt={`Signature of ${app.signatureName || app.parent.name}`} className="mt-4 h-20 rounded-xl border border-line bg-white p-2" />
            ) : null}
          </Card>
        </div>

        <div className="flex flex-col gap-4 lg:col-span-4">
          <Panel
            title="Progress"
            meta={status === "declined" ? "Closed" : `Step ${Math.max(1, Math.min(5, step + 2))} of 5`}
            footer={status === "approved" ? "Account created" : status === "declined" ? "Closed" : status === "route_confirmed" && !d.owner ? "An owner records the fee" : "Waiting on the office"}
            footerAction={
              primary ? (
                <Button variant="ink" size="xs" onClick={() => setDialog(primary.open)}>
                  {primary.label}
                </Button>
              ) : undefined
            }
          >
            <PanelCard>
              <Steps steps={steps} />
            </PanelCard>
          </Panel>

          {status === "route_confirmed" && app.feeToken ? (
            <Card>
              <CardHeader title="Fee link" subtitle={`Emailed to ${app.parent.email}`} />
              <div className="mt-3 flex flex-wrap gap-2">
                <Button
                  variant="outline"
                  size="xs"
                  icon={copied ? <Check className="text-good" /> : <Copy />}
                  onClick={() => {
                    navigator.clipboard?.writeText(`${APP_URLS.Parents}/fee/${app.feeToken}`);
                    setCopied(true);
                  }}
                >
                  {copied ? "Link copied" : "Copy link"}
                </Button>
                <Button
                  variant="outline"
                  size="xs"
                  icon={<Send />}
                  disabled={busy}
                  onClick={async () => {
                    setBusy(true);
                    const r = await resendFeeLink(app.id);
                    setBusy(false);
                    done(r.ok ? "Fee link sent again" : "Not sent", r.ok ? `Emailed to ${app.parent.email}` : r.message, r.ok);
                  }}
                >
                  Send again
                </Button>
              </div>
            </Card>
          ) : null}

          {route ? (
            <Card>
              <CardHeader title="Route" subtitle={status === "submitted" ? "Suggested" : "Confirmed"} />
              <div className="mt-4 flex items-center gap-3">
                <Avatar seed={route.driverId ?? route.id} name={d.getDriver(route.driverId)?.name ?? route.name} photo={d.getDriver(route.driverId)?.photo} size={36} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[14px] font-medium">{route.name}</p>
                  <p className="text-[13px] text-ink-muted">{[d.getVan(route.vanId)?.name, d.getDriver(route.driverId)?.name].filter(Boolean).join(" · ") || "No van or driver yet"}</p>
                </div>
                {d.getVan(route.vanId) ? (
                  <Badge tone={d.getVan(route.vanId)!.capacity - (seats.get(route.id) ?? 0) >= 1 ? "good" : "bad"}>{Math.max(0, d.getVan(route.vanId)!.capacity - (seats.get(route.id) ?? 0))} seats left</Badge>
                ) : null}
              </div>
              {d.getVan(route.vanId) ? <SegmentBar className="mt-4" value={seats.get(route.id) ?? 0} total={d.getVan(route.vanId)!.capacity} tone="ink" size="sm" label="Seats used" /> : null}
            </Card>
          ) : null}
          {feePayment ? (
            <Card>
              <CardHeader title="Fee payment" />
              <Row className="mt-2" label="Amount" value={money(feePayment.amount)} />
              <Row label="Method" value={methodLabel[feePayment.method]} />
              {feePayment.reference ? <Row label="Reference" value={feePayment.reference} /> : null}
              <Row label="Recorded" value={`${fmtDate(feePayment.receivedAt.slice(0, 10))}${feePayment.recordedBy ? ` by ${feePayment.recordedBy}` : ""}`} />
            </Card>
          ) : null}
        </div>
      </div>

      {/* confirm route + send fee link */}
      <Dialog
        open={dialog === "route"}
        onClose={() => setDialog(null)}
        icon={<Check className="size-5" />}
        title="Confirm a route and send the fee link"
        description={`You've called ${first} and there's room. We'll email ${app.parent.email} a link to pay the ${money(fee, true)} fee by Zelle or Cash App.`}
        footer={
          <>
            <Button variant="soft" size="sm" onClick={() => setDialog(null)}>
              Cancel
            </Button>
            <Button
              variant="ink"
              size="sm"
              icon={<Send className="size-4" />}
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                const r = await confirmRoute(app.id, routeId || null);
                setBusy(false);
                setDialog(null);
                done(r.ok ? "Route confirmed, fee link sent" : "Not sent", r.ok ? `Emailed to ${app.parent.email}` : r.message, r.ok);
              }}
            >
              {busy ? "Sending…" : "Confirm and send"}
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-1">
          {d.routes.filter((r) => r.slot === "pm").length ? (
            d.routes.filter((r) => r.slot === "pm").map(routeChoice)
          ) : d.routes.length ? (
            d.routes.map(routeChoice)
          ) : (
            <p className="rounded-xl bg-raised p-3 text-[14px] text-ink-soft">No routes yet. You can still confirm and send the link, and pick the route when you approve.</p>
          )}
        </div>
      </Dialog>

      <Dialog
        open={dialog === "paid"}
        onClose={() => setDialog(null)}
        icon={<Check className="size-5" />}
        title="Record the fee payment"
        description={`${money(fee)} · ${app.ref}`}
        footer={
          <>
            <Button variant="soft" size="sm" onClick={() => setDialog(null)}>
              Cancel
            </Button>
            <Button
              variant="ink"
              size="sm"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                const r = await markFeePaid(app.id, method, reference);
                setBusy(false);
                setDialog(null);
                done(r.ok ? "Fee recorded" : "Not recorded", r.ok ? "Approve the family next." : r.message, r.ok);
              }}
            >
              Record payment
            </Button>
          </>
        }
      >
        {(
          [
            ["zelle", "Zelle", d.settings.zelle],
            ["cash_app", "Cash App", d.settings.cashApp],
            ["cash", "Cash", "Only if a family pays this way"],
          ] as const
        ).map(([v, t, desc]) => (
          <RadioCard key={v} name="method" checked={method === v} onChange={() => setMethod(v)} title={t} description={desc} />
        ))}
        <Field className="mt-3" label="Reference (optional)" hint="The note or confirmation on the payment" value={reference} onChange={(e) => setReference(e.target.value)} />
      </Dialog>

      <ApproveSheet
        open={dialog === "approve"}
        onClose={() => setDialog(null)}
        appId={app.id}
        onDone={(familyId) => {
          setDialog(null);
          done(`${app.parent.name.split(" ").slice(-1)[0]} family approved`, `Set-password email sent to ${app.parent.email}`);
          router.push(`/families/${familyId}`);
        }}
      />

      <Dialog
        open={dialog === "decline"}
        onClose={() => setDialog(null)}
        icon={<X className="size-5" />}
        title="Decline application"
        description="The parent gets this reason by email. Be kind and specific."
        footer={
          <>
            <Button variant="soft" size="sm" onClick={() => setDialog(null)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              size="sm"
              disabled={reason.trim().length < 10 || busy}
              onClick={async () => {
                setBusy(true);
                const r = await declineApplication(app.id, reason);
                setBusy(false);
                setDialog(null);
                done(r.ok ? "Application declined" : "Not declined", r.ok ? `Emailed to ${app.parent.email}` : r.message, r.ok);
              }}
            >
              Decline and email
            </Button>
          </>
        }
      >
        <TextArea label="Reason" value={reason} onChange={(e) => setReason(e.target.value)} hint="For example: Our routes to this school are full this year." />
      </Dialog>
    </>
  );
}

function ApproveSheet({ open, onClose, appId, onDone }: { open: boolean; onClose: () => void; appId: string; onDone: (familyId: string) => void }) {
  const d = useData();
  const app = d.getApplication(appId)!;
  const parts = app.child.name.trim().split(/\s+/);
  const existing = d.families.find((f) => f.guardians.some((g) => g.email.toLowerCase() === app.parent.email.toLowerCase()));
  const schoolGuess = d.schools.find((s) => s.name.toLowerCase() === app.child.school.toLowerCase() || s.short.toLowerCase() === app.child.school.toLowerCase());
  const days = [...new Set([...app.amDays, ...app.pmDays])] as Weekday[];
  const [f, setF] = useState({
    family: existing?.id ?? "",
    familyName: app.parent.name.split(" ").slice(-1)[0],
    cadence: (existing?.cadence ?? "weekly") as "weekly" | "monthly",
    first: parts[0] ?? "",
    last: parts.slice(1).join(" ") || app.parent.name.split(" ").slice(-1)[0],
    school: schoolGuess?.id ?? "",
    service: (app.amDays.length && app.pmDays.length ? "both" : app.amDays.length ? "am" : "pm") as "both" | "am" | "pm",
    days: days.length ? days : (["mon", "tue", "wed", "thu", "fri"] as Weekday[]),
    am: "",
    pm: app.routeSuggestion ?? "",
    price: "",
    note: "",
    start: app.startDate ?? "",
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((x) => ({ ...x, [k]: v }));

  const submit = async () => {
    setBusy(true);
    const r = await approveApplication(appId, {
      familyId: f.family || null,
      familyName: f.familyName,
      cadence: f.cadence,
      first: f.first,
      last: f.last,
      schoolId: f.school || null,
      service: f.service,
      days: f.days,
      amRouteId: f.am || null,
      pmRouteId: f.pm || null,
      price: d.owner && f.price ? Number(f.price) : null,
      priceNote: f.note,
      startDate: f.start || null,
    });
    setBusy(false);
    if (!r.ok) return setError(r.message);
    onDone(r.id!);
  };

  return (
    <Sheet
      open={open}
      onClose={onClose}
      icon={<UserPlus className="size-5" />}
      title={`Approve ${app.child.name}`}
      description={existing ? `${app.parent.name} already has an account. The child is added to the ${existing.name} family.` : `This creates the family's account and emails ${app.parent.email} a link to set a password.`}
      footer={
        <>
          <Button variant="soft" size="sm" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="ink" size="sm" disabled={busy} onClick={submit}>
            {busy ? "Approving…" : existing ? "Approve" : "Approve and send invite"}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <Select label="Family" value={f.family} onChange={(e) => set("family", e.target.value)}>
          <option value="">New family</option>
          {d.families.map((x) => (
            <option key={x.id} value={x.id}>
              {x.name} family (existing)
            </option>
          ))}
        </Select>
        {!f.family ? (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="Family name" value={f.familyName} onChange={(e) => set("familyName", e.target.value)} />
            <Select label="Plan" value={f.cadence} onChange={(e) => set("cadence", e.target.value as "weekly" | "monthly")}>
              <option value="weekly">Weekly · due Fridays</option>
              <option value="monthly">Monthly · due 2nd Friday</option>
            </Select>
          </div>
        ) : null}
        <p className="mt-2 text-[13px] font-medium text-ink-muted">Child</p>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="First name" value={f.first} onChange={(e) => set("first", e.target.value)} />
          <Field label="Last name" value={f.last} onChange={(e) => set("last", e.target.value)} />
        </div>
        <Select label="School" value={f.school} onChange={(e) => set("school", e.target.value)}>
          <option value="">{d.schools.length ? `Choose (form says: ${app.child.school || "not given"})` : "No schools yet (add them under Routes)"}</option>
          {d.schools.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </Select>
        <Select label="Service" value={f.service} onChange={(e) => set("service", e.target.value as typeof f.service)}>
          <option value="both">Before and after school</option>
          <option value="pm">After school only</option>
          <option value="am">Before school only</option>
        </Select>
        <div>
          <p className="mb-2 text-[13px] text-ink-muted">Days</p>
          <div className="flex flex-wrap gap-2">
            {WEEKDAYS.map((x) => (
              <ToggleChip key={x} pressed={f.days.includes(x)} onChange={(on) => set("days", on ? WEEKDAYS.filter((y) => y === x || f.days.includes(y)) : f.days.filter((y) => y !== x))}>
                {weekdayShort[x]}
              </ToggleChip>
            ))}
          </div>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {f.service !== "pm" ? (
            <Select label="Morning route" value={f.am} onChange={(e) => set("am", e.target.value)}>
              <option value="">Choose later</option>
              {d.routes
                .filter((r) => r.slot === "am")
                .map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
            </Select>
          ) : null}
          {f.service !== "am" ? (
            <Select label="Afternoon route" value={f.pm} onChange={(e) => set("pm", e.target.value)}>
              <option value="">Choose later</option>
              {d.routes
                .filter((r) => r.slot === "pm")
                .map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
            </Select>
          ) : null}
        </div>
        <Field label="First day" type="date" value={f.start} onChange={(e) => set("start", e.target.value)} />
        {d.owner ? (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="Price" hint={`Per ${(d.getFamily(f.family)?.cadence ?? f.cadence) === "weekly" ? "week" : "month"}`} inputMode="decimal" value={f.price} onChange={(e) => set("price", e.target.value)} />
            <Field label="Price note" hint="Optional" value={f.note} onChange={(e) => set("note", e.target.value)} />
          </div>
        ) : (
          <p className="text-[13px] text-ink-muted">An owner sets the price from the family page.</p>
        )}
        <p className="text-[13px] text-ink-muted">After approving, add the child to a stop on each route so the driver sees them.</p>
        {error ? <p className="text-[13px] font-medium text-bad">{error}</p> : null}
      </div>
    </Sheet>
  );
}
