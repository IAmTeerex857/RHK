"use client";

import { useState } from "react";
import { CalendarX2, Info, Moon, Repeat } from "lucide-react";
import { addDays, daysBetween, fmtClock, fmtDate, fmtDayLong, money, weekdayOf, type Child, type ChangeRequest, type Route } from "@rhk/data";
import { rpc } from "@rhk/data/actions";
import { useAction } from "@rhk/data/context";
import { Avatar } from "@rhk/ui/components/avatar";
import { Badge } from "@rhk/ui/components/badge";
import { EmptyState, WeekStrip } from "@rhk/ui/components/blocks";
import { Button } from "@rhk/ui/components/button";
import { Card, CardHeader } from "@rhk/ui/components/card";
import { ChoiceChips } from "@rhk/ui/components/controls";
import { Dialog } from "@rhk/ui/components/dialog";
import { Field, TextArea } from "@rhk/ui/components/field";
import { toast } from "@rhk/ui/components/toast";
import { PageHeader } from "@rhk/ui/shell/app-shell";
import { cn } from "@rhk/ui/lib/cn";
import { useFamily } from "./family";

type Slot = "am" | "pm" | "both";
type CellState = "rode" | "live" | "scheduled" | "absent" | "none";

/** Today (or the next weekday) and the nine school days after it. */
function schoolDays(today: string, n = 10) {
  const out: string[] = [];
  let d = today;
  while (out.length < n) {
    if (weekdayOf(d)) out.push(d);
    d = addDays(d, 1);
  }
  return out;
}

const changeLabel: Record<ChangeRequest["kind"], string> = {
  drop_day: "Stop a day",
  add_day: "Add a day",
  address: "Different address",
  pause: "Pause service",
  end: "End service",
};

export function ScheduleView() {
  const { d, kids, rides } = useFamily();
  const days = schoolDays(d.today);
  const [day, setDay] = useState(days[0]);
  const [absOpen, setAbsOpen] = useState(false);
  const [chgOpen, setChgOpen] = useState(false);
  const { run, pending } = useAction();
  const kidIds = new Set(kids.map((k) => k.id));
  const myAbsences = d.absences.filter((a) => kidIds.has(a.childId) && a.date >= d.today).sort((a, b) => a.date.localeCompare(b.date));
  const myChanges = d.changeRequests.filter((c) => kidIds.has(c.childId)).slice(0, 8);
  const fee = d.settings.feeLateCancel;

  const rides_ = (k: Child, slot: "am" | "pm", iso: string) => {
    const wd = weekdayOf(iso);
    return k.status === "active" && wd !== null && k.days.includes(wd) && (k.service === "both" || k.service === slot) && Boolean(slot === "am" ? k.amRouteId : k.pmRouteId);
  };
  const state = (k: Child, slot: "am" | "pm", iso: string): CellState => {
    if (d.absences.some((a) => a.childId === k.id && a.date === iso && (a.slot === slot || a.slot === "both"))) return "absent";
    if (iso === d.today) {
      const ride = rides.find((r) => r.route.slot === slot && r.kids.some((x) => x.id === k.id));
      const c = ride?.run.children.find((x) => x.childId === k.id);
      if (c?.state === "absent") return "absent";
      if (c?.state === "off") return "rode";
      if (c?.state === "on" || c?.state === "held") return "live";
    }
    return rides_(k, slot, iso) ? "scheduled" : "none";
  };
  const stopTime = (r: Route | undefined, k: Child) => r?.stops.find((s) => s.kind !== "school" && s.childIds.includes(k.id))?.time;

  return (
    <>
      <PageHeader
        title="Schedule"
        description="Rides are set for the school year. Report an absence any time before the van leaves; changes are requests the office approves."
        actions={
          kids.length ? (
            <>
              <Button variant="outline" size="sm" icon={<Repeat className="size-4" />} onClick={() => setChgOpen(true)}>
                Request a change
              </Button>
              <Button variant="ink" size="sm" icon={<CalendarX2 className="size-4" />} onClick={() => setAbsOpen(true)}>
                Report an absence
              </Button>
            </>
          ) : undefined
        }
      />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <Card className="lg:col-span-7">
          <WeekStrip
            days={days.map((iso) => ({
              key: iso,
              dow: fmtDayLong(iso).slice(0, 3),
              date: String(Number(iso.slice(8))),
              dots: kids.reduce((n, k) => n + (["am", "pm"] as const).filter((s) => state(k, s, iso) === "scheduled" || state(k, s, iso) === "live").length, 0) ? 2 : 0,
            }))}
            value={day}
            onChange={setDay}
          />
          <div className="mt-5 border-t border-line pt-5">
            <p className="text-[15px] font-medium">{day === d.today ? `Today, ${fmtDayLong(day)}` : fmtDayLong(day)}</p>
            {kids.length === 0 ? (
              <EmptyState className="py-8" icon={<Moon />} title="No rides yet" body="Your children's rides show up here once the office sets them up." />
            ) : (
              <ul className="mt-4 flex flex-col gap-2.5">
                {kids.map((k) => {
                  const am = d.getRoute(k.amRouteId);
                  const pm = d.getRoute(k.pmRouteId);
                  return (
                    <li key={k.id} className="rounded-2xl border border-line p-4">
                      <div className="flex items-center gap-3">
                        <Avatar seed={k.id} name={k.first} photo={k.photo} size={32} />
                        <p className="flex-1 text-[15px] font-medium">{k.first}</p>
                      </div>
                      <div className="mt-3 grid grid-cols-2 gap-2">
                        <SlotCell label="Morning" time={stopTime(am, k) ? `${fmtClock(stopTime(am, k))} pickup` : "Pickup"} state={state(k, "am", day)} />
                        <SlotCell label="Afternoon" time={stopTime(pm, k) ? `About ${fmtClock(stopTime(pm, k))} home` : "Drop-off"} state={state(k, "pm", day)} />
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </Card>

        <div className="flex flex-col gap-4 lg:col-span-5">
          <Card>
            <CardHeader title="How absences work" icon={<Info className="size-4" />} />
            <ul className="mt-3 flex flex-col gap-2.5 text-[14px] text-ink-soft">
              <li>
                <span className="font-medium text-ink">A week or more ahead:</span> free.
              </li>
              <li>
                <span className="font-medium text-ink">Less than a week:</span> a {money(fee, true)} fee per child, per day, added to your next bill.
              </li>
              <li>
                <span className="font-medium text-ink">Same day:</span> until the van leaves. After that, call the office at {d.settings.officePhone}.
              </li>
            </ul>
          </Card>

          <Card>
            <CardHeader title="Your requests" subtitle="Absences coming up and changes you've asked for" />
            {myAbsences.length || myChanges.length ? (
              <ul className="mt-4 flex flex-col gap-2">
                {myAbsences.map((a) => {
                  const k = d.getChild(a.childId);
                  return (
                    <li key={a.id} className="flex items-start gap-3 rounded-xl border border-line px-3.5 py-3">
                      <CalendarX2 className="mt-0.5 size-4 shrink-0 text-ink-muted" />
                      <div className="min-w-0 flex-1">
                        <p className="text-[14px] font-medium">
                          {k?.first} · {fmtDayLong(a.date)}
                        </p>
                        <p className="text-[13px] text-ink-muted">
                          {a.slot === "both" ? "Both rides" : a.slot === "am" ? "Morning ride" : "Afternoon ride"}
                          {a.late && !a.feeWaived ? ` · ${money(fee, true)} fee on your next bill` : " · no fee"}
                        </p>
                      </div>
                      {!a.invoiced ? (
                        <button
                          type="button"
                          disabled={pending}
                          onClick={() =>
                            void run(async () => {
                              const r = await rpc("cancel_absence", { p_absence: a.id });
                              toast(r.ok ? `${k?.first ?? "They"} will ride after all` : "That didn't save", { body: r.ok ? "The driver has been told." : r.message, tone: r.ok ? "good" : "bad" });
                            })
                          }
                          className="h-8 shrink-0 rounded-lg px-2.5 text-[13px] font-medium text-ink-muted transition-colors hover:bg-raised hover:text-ink disabled:opacity-50"
                        >
                          Undo
                        </button>
                      ) : (
                        <Badge tone="good">Driver told</Badge>
                      )}
                    </li>
                  );
                })}
                {myChanges.map((c) => (
                  <li key={c.id} className="flex items-start gap-3 rounded-xl border border-line px-3.5 py-3">
                    <Repeat className="mt-0.5 size-4 shrink-0 text-ink-muted" />
                    <div className="min-w-0 flex-1">
                      <p className="text-[14px] font-medium">
                        {d.getChild(c.childId)?.first} · {changeLabel[c.kind]}
                      </p>
                      <p className="truncate text-[13px] text-ink-muted">
                        From {fmtDate(c.effective)}
                        {c.summary ? ` · ${c.summary}` : ""}
                        {c.feeApplies && !c.feeWaived ? ` · ${money(fee, true)} fee` : ""}
                      </p>
                    </div>
                    <Badge tone={c.status === "approved" ? "good" : c.status === "declined" ? "bad" : "warn"} dot>
                      {c.status === "approved" ? "Approved" : c.status === "declined" ? "Declined" : "Waiting"}
                    </Badge>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-3 text-[14px] text-ink-muted">Nothing sent yet.</p>
            )}
          </Card>
        </div>
      </div>

      {kids.length ? (
        <>
          <AbsenceDialog
            key={`a-${absOpen}`}
            open={absOpen}
            days={days}
            onClose={() => setAbsOpen(false)}
            onSent={(iso) => {
              setAbsOpen(false);
              if (days.includes(iso)) setDay(iso);
            }}
          />
          <ChangeDialog key={`c-${chgOpen}`} open={chgOpen} onClose={() => setChgOpen(false)} />
        </>
      ) : null}
    </>
  );
}

function SlotCell({ label, time, state }: { label: string; time: string; state: CellState }) {
  const badge = {
    rode: <Badge tone="good">Done</Badge>,
    live: (
      <Badge tone="info" dot>
        On the way
      </Badge>
    ),
    scheduled: <Badge>Scheduled</Badge>,
    absent: <Badge tone="warn">Absent</Badge>,
    none: <Badge>No ride</Badge>,
  }[state];
  return (
    <div className={cn("rounded-xl bg-raised/60 px-3 py-2.5", (state === "absent" || state === "none") && "opacity-80")}>
      <p className="text-[13px] text-ink-muted">{label}</p>
      <p className={cn("mt-0.5 text-[14px] font-medium", state === "absent" && "line-through decoration-ink-muted", state === "none" && "text-ink-muted")}>{state === "none" ? "Not booked" : time}</p>
      <div className="mt-2">{badge}</div>
    </div>
  );
}

function AbsenceDialog({ open, days, onClose, onSent }: { open: boolean; days: string[]; onClose: () => void; onSent: (iso: string) => void }) {
  const { d, kids } = useFamily();
  const { run, pending } = useAction();
  const [who, setWho] = useState<string[]>(kids.length === 1 ? [kids[0].id] : []);
  const [day, setDay] = useState(days.find((x) => x !== d.today) ?? days[0]);
  const [slot, setSlot] = useState<Slot>("both");
  const [reason, setReason] = useState("");
  const notice = daysBetween(d.today, day);
  const late = notice < 7;
  const fee = late ? d.settings.feeLateCancel * who.length : 0;
  const choices = [...days, ...schoolDays(addDays(days.at(-1)!, 1), 10)];

  const send = () =>
    run(async () => {
      const errors: string[] = [];
      for (const id of who) {
        const r = await rpc("report_absence", { p_child: id, p_date: day, p_slot: slot, p_reason: reason.trim() });
        if (!r.ok) errors.push(r.message);
      }
      if (errors.length) return toast("That didn't save", { body: errors[0], tone: "bad" });
      toast("Absence reported", { body: "The driver and the office can see it now." });
      onSent(day);
    });

  return (
    <Dialog
      open={open}
      onClose={onClose}
      icon={<CalendarX2 className="size-5" />}
      title="Report an absence"
      description="The driver and the office see it straight away."
      footer={
        <>
          <Button variant="soft" size="sm" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="ink" size="sm" disabled={!who.length || pending} onClick={() => void send()}>
            {pending ? "Sending…" : fee ? `Report absence · ${money(fee, true)}` : "Report absence"}
          </Button>
        </>
      }
    >
      <p className="mb-2.5 text-[13px] font-medium text-ink-soft">Who&apos;s staying home?</p>
      <div className="flex flex-wrap gap-2">
        {kids.map((k) => {
          const on = who.includes(k.id);
          return (
            <button
              key={k.id}
              type="button"
              aria-pressed={on}
              onClick={() => setWho((w) => (on ? w.filter((x) => x !== k.id) : [...w, k.id]))}
              className={cn("flex h-11 items-center gap-2 rounded-full border pl-1.5 pr-4 text-[14px] font-medium transition-colors", on ? "border-ink bg-ink text-cream" : "border-line-strong bg-card hover:bg-raised")}
            >
              <Avatar seed={k.id} name={k.first} photo={k.photo} size={30} />
              {k.first}
            </button>
          );
        })}
      </div>

      <p className="mb-2.5 mt-6 text-[13px] font-medium text-ink-soft">Which day?</p>
      <div className="scrollbar-none -mx-6 flex gap-2 overflow-x-auto px-6 sm:-mx-7 sm:px-7">
        {choices.map((iso) => {
          const on = iso === day;
          return (
            <button
              key={iso}
              type="button"
              aria-pressed={on}
              onClick={() => setDay(iso)}
              className={cn("flex w-[68px] shrink-0 flex-col items-center gap-0.5 rounded-2xl border py-2.5 transition-colors", on ? "border-ink bg-ink text-cream" : "border-line bg-card hover:bg-raised")}
            >
              <span className={cn("text-[12px]", on ? "text-cream/70" : "text-ink-muted")}>{iso === d.today ? "Today" : fmtDayLong(iso).slice(0, 3)}</span>
              <span className="font-display text-[18px] font-medium tabular">{Number(iso.slice(8))}</span>
              <span className={cn("h-1.5 w-1.5 rounded-full", daysBetween(d.today, iso) < 7 ? "bg-warn" : "bg-transparent")} />
            </button>
          );
        })}
      </div>

      <p className="mb-2.5 mt-6 text-[13px] font-medium text-ink-soft">Which rides?</p>
      <ChoiceChips
        aria-label="Rides"
        value={slot}
        onChange={setSlot}
        options={[
          { value: "both", label: "Both" },
          { value: "am", label: "Morning" },
          { value: "pm", label: "Afternoon" },
        ]}
      />

      {day === d.today ? (
        <Notice tone="warn" title={`Today · ${money(d.settings.feeLateCancel, true)} fee per child`}>
          This works until the van leaves. If it already has, call the office at {d.settings.officePhone}.
        </Notice>
      ) : late ? (
        <Notice tone="warn" title={who.length ? `${money(fee, true)} late-cancellation fee` : "Late-cancellation fee"}>
          {fmtDayLong(day)} is {notice} {notice === 1 ? "day" : "days"} away, less than a week. That&apos;s {money(d.settings.feeLateCancel, true)} for each child, added to your next bill.
        </Notice>
      ) : (
        <Notice tone="good" title="No fee">
          {fmtDayLong(day)} is a week or more away.
        </Notice>
      )}

      <TextArea className="mt-4" label="Reason (optional)" rows={2} value={reason} onChange={(e) => setReason(e.target.value)} />
    </Dialog>
  );
}

function Notice({ tone, title, children }: { tone: "good" | "warn" | "bad"; title: string; children: React.ReactNode }) {
  return (
    <div
      className={cn(
        "mt-6 rounded-2xl border p-4 text-[14px]",
        tone === "bad" && "border-[color-mix(in_oklab,var(--color-bad)_30%,transparent)] bg-coral-soft",
        tone === "warn" && "border-[color-mix(in_oklab,var(--color-warn)_35%,transparent)] bg-bus-100",
        tone === "good" && "border-[color-mix(in_oklab,var(--color-good)_30%,transparent)] bg-mint-soft",
      )}
    >
      <p className="text-[14px] font-medium text-ink">{title}</p>
      <p className="mt-0.5 text-ink-soft">{children}</p>
    </div>
  );
}

function ChangeDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { d, kids } = useFamily();
  const { run, pending } = useAction();
  const [kid, setKid] = useState(kids[0]?.id ?? "");
  const [kind, setKind] = useState<ChangeRequest["kind"]>("drop_day");
  const [detail, setDetail] = useState("");
  const [from, setFrom] = useState(addDays(d.today, 7));
  const notice = daysBetween(d.today, from);
  const fee = notice < 7 && (kind === "drop_day" || kind === "pause" || kind === "end");
  const k = kids.find((x) => x.id === kid);

  const send = () =>
    run(async () => {
      const r = await rpc("request_change", { p_child: kid, p_kind: kind, p_summary: detail.trim(), p_effective: from });
      if (!r.ok) return toast("That didn't send", { body: r.message, tone: "bad" });
      toast("Request sent", { body: "The office reviews it and you'll see the answer here." });
      onClose();
    });

  return (
    <Dialog
      open={open}
      onClose={onClose}
      icon={<Repeat className="size-5" />}
      title="Request a schedule change"
      description="The office reviews it and lets you know."
      footer={
        <>
          <Button variant="soft" size="sm" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="ink" size="sm" disabled={!kid || detail.trim().length < 3 || notice < 1 || pending} onClick={() => void send()}>
            {pending ? "Sending…" : "Send request"}
          </Button>
        </>
      }
    >
      {kids.length > 1 ? (
        <>
          <p className="mb-2.5 text-[13px] font-medium text-ink-soft">For</p>
          <ChoiceChips aria-label="Child" value={kid} onChange={setKid} options={kids.map((x) => ({ value: x.id, label: x.first }))} />
        </>
      ) : null}
      <p className={cn("mb-2.5 text-[13px] font-medium text-ink-soft", kids.length > 1 && "mt-6")}>What&apos;s changing{k && kids.length === 1 ? ` for ${k.first}` : ""}?</p>
      <ChoiceChips aria-label="Change" size="sm" value={kind} onChange={setKind} options={(Object.keys(changeLabel) as ChangeRequest["kind"][]).map((x) => ({ value: x, label: changeLabel[x] }))} />
      <TextArea className="mt-5" label="Details" rows={2} value={detail} onChange={(e) => setDetail(e.target.value)} />
      <Field className="mt-3" label="Starting" type="date" min={addDays(d.today, 1)} value={from} onChange={(e) => setFrom(e.target.value)} />
      {notice >= 1 ? (
        fee ? (
          <Notice tone="warn" title={`${money(d.settings.feeLateCancel, true)} fee may apply`}>
            That&apos;s {notice} {notice === 1 ? "day's" : "days'"} notice, less than a week. If the office approves it, {money(d.settings.feeLateCancel, true)} goes on your next bill.
          </Notice>
        ) : (
          <Notice tone="good" title="No fee">
            {notice} days&apos; notice.
          </Notice>
        )
      ) : (
        <Notice tone="bad" title="Pick a day after today">
          Changes start from tomorrow at the earliest.
        </Notice>
      )}
    </Dialog>
  );
}
