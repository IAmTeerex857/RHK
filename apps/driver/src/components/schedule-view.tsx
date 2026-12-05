"use client";

import { useState } from "react";
import { CalendarOff, CalendarPlus, MapPin, Megaphone, Moon, Sunrise, Sunset } from "lucide-react";
import { addDays, fmtClock, fmtDate, fmtDayLong, fmtWhen, plural, weekdayOf, type Route, type TimeOff } from "@rhk/data";
import { rpc } from "@rhk/data/actions";
import { useAction, useData } from "@rhk/data/context";
import { Badge } from "@rhk/ui/components/badge";
import { EmptyState, WeekStrip } from "@rhk/ui/components/blocks";
import { Button } from "@rhk/ui/components/button";
import { Card, CardHeader } from "@rhk/ui/components/card";
import { ChoiceChips } from "@rhk/ui/components/controls";
import { Dialog } from "@rhk/ui/components/dialog";
import { Field, TextArea } from "@rhk/ui/components/field";
import { toast } from "@rhk/ui/components/toast";
import { PageHeader } from "@rhk/ui/shell/app-shell";

/** The next ten school days, starting today (or the next weekday). */
function schoolDays(today: string) {
  const out: string[] = [];
  let d = today;
  while (out.length < 10) {
    if (weekdayOf(d)) out.push(d);
    d = addDays(d, 1);
  }
  return out;
}

export function ScheduleView() {
  const d = useData();
  const days = schoolDays(d.today);
  const [day, setDay] = useState(days[0]);
  const [ask, setAsk] = useState(false);
  const mine = d.timeOff.filter((t) => t.driverId === d.me.id);
  const myRoutes = d.routesFor(d.me.id).filter((r) => r.active);
  const offOn = (iso: string) => mine.find((t) => t.status === "approved" && iso >= t.from && iso <= t.to);

  /* Today's real runs (they include any run you cover); later days follow your regular routes. */
  const routesOn = (iso: string): Route[] => {
    if (iso === d.today) {
      const ids = d.todayRuns.filter((r) => r.driverId === d.me.id).map((r) => r.routeId);
      return ids.map((id) => d.getRoute(id)).filter((r): r is Route => Boolean(r));
    }
    return offOn(iso) ? [] : myRoutes;
  };
  const ridersOn = (route: Route, iso: string) => {
    if (iso === d.today) {
      const run = d.runToday(route.id);
      if (run) return run.children.filter((c) => c.state !== "absent").length;
    }
    const wd = weekdayOf(iso);
    const ids = new Set(route.stops.flatMap((s) => s.childIds));
    return [...ids].filter((id) => {
      const c = d.getChild(id);
      const absent = d.absences.some((a) => a.childId === id && a.date === iso && (a.slot === "both" || a.slot === route.slot));
      return c && c.status === "active" && wd && c.days.includes(wd) && (c.service === "both" || c.service === route.slot) && !absent;
    }).length;
  };

  const selected = routesOn(day).sort((a, b) => (a.slot === b.slot ? a.number - b.number : a.slot === "am" ? -1 : 1));
  const off = offOn(day);

  return (
    <>
      <PageHeader
        title="Schedule"
        description="Your runs for the next two weeks. Ask for time off here and the office finds cover."
        actions={
          <Button variant="outline" size="sm" icon={<CalendarPlus className="size-4" />} onClick={() => setAsk(true)}>
            Ask for time off
          </Button>
        }
      />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <Card className="lg:col-span-7">
          <WeekStrip
            days={days.map((iso) => ({
              key: iso,
              dow: fmtDayLong(iso).slice(0, 3),
              date: String(Number(iso.slice(8))),
              dots: routesOn(iso).length,
              off: Boolean(offOn(iso)),
            }))}
            value={day}
            onChange={setDay}
          />
          <div className="mt-5 border-t border-line pt-5">
            <p className="text-[15px] font-medium">{day === d.today ? `Today, ${fmtDayLong(day)}` : fmtDayLong(day)}</p>
            {off ? (
              <EmptyState className="py-8" icon={<Moon />} title="Time off" body={`Approved${off.reason ? ` · ${off.reason}` : ""}. The office has your runs covered.`} />
            ) : selected.length === 0 ? (
              <EmptyState
                className="py-8"
                icon={<Moon />}
                title="No runs"
                body={myRoutes.length ? "Nothing booked for you this day." : "The office hasn't given you a route yet. Cover runs show up here on the day."}
              />
            ) : (
              <ul className="mt-4 flex flex-col gap-2.5">
                {selected.map((r) => {
                  const run = day === d.today ? d.runToday(r.id) : undefined;
                  return (
                    <li key={r.id} className="flex items-center gap-3.5 rounded-2xl border border-line p-4">
                      <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-raised">{r.slot === "am" ? <Sunrise className="size-4" /> : <Sunset className="size-4" />}</span>
                      <div className="min-w-0 flex-1">
                        <p className="text-[15px] font-medium">{r.name}</p>
                        <p className="mt-0.5 flex items-center gap-1.5 truncate text-[13px] text-ink-muted">
                          <MapPin className="size-3.5 shrink-0" /> {plural(r.stops.length, "stop")} · {plural(ridersOn(r, day), "rider")}
                          {r.miles ? ` · ${r.miles} mi` : ""}
                        </p>
                      </div>
                      {r.start ? (
                        <div className="text-right">
                          <p className="font-mono text-[14px] tabular">{fmtClock(r.start)}</p>
                          {r.end ? <p className="font-mono text-[12px] text-ink-muted tabular">{fmtClock(r.end)}</p> : null}
                        </div>
                      ) : null}
                      {run?.status === "done" ? (
                        <Badge tone="good">Done</Badge>
                      ) : run?.status === "running" ? (
                        <Badge tone="info" dot>
                          Live
                        </Badge>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </Card>

        <div className="flex flex-col gap-4 lg:col-span-5">
          <Card>
            <CardHeader title="Time off" subtitle="Ask at least a week ahead" icon={<CalendarOff className="size-4" />} />
            {mine.length === 0 ? (
              <p className="mt-4 text-[14px] text-ink-muted">No requests yet.</p>
            ) : (
              <ul className="mt-4 flex flex-col gap-2">
                {mine.slice(0, 8).map((t) => (
                  <TimeOffRow key={t.id} t={t} />
                ))}
              </ul>
            )}
          </Card>
          <Card>
            <CardHeader title="From the office" icon={<Megaphone className="size-4" />} />
            {d.announcements.length === 0 ? (
              <p className="mt-3 text-[14px] text-ink-muted">Announcements from the office show up here.</p>
            ) : (
              <div className="mt-3 flex flex-col">
                {d.announcements.slice(0, 3).map((a) => (
                  <div key={a.id} className="border-b border-line py-3 last:border-0">
                    <p className="text-[14px] font-medium">{a.title}</p>
                    <p className="mt-0.5 text-[14px] text-ink-muted">{a.body}</p>
                    <p className="mt-1 text-[12px] text-ink-muted">{fmtWhen(a.sentAt)}</p>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      </div>

      <TimeOffDialog key={String(ask)} open={ask} today={d.today} onClose={() => setAsk(false)} />
    </>
  );
}

function TimeOffRow({ t }: { t: TimeOff }) {
  const d = useData();
  const { run, pending } = useAction();
  const cover = t.coverId ? d.getDriver(t.coverId)?.name.split(" ")[0] : undefined;
  return (
    <li className="flex items-center gap-3 rounded-xl border border-line px-3.5 py-3">
      <div className="min-w-0 flex-1">
        <p className="text-[15px] font-medium">
          {fmtDate(t.from)}
          {t.to !== t.from ? ` to ${fmtDate(t.to)}` : ""}
        </p>
        <p className="truncate text-[13px] text-ink-muted">
          {t.reason || "No reason given"}
          {cover ? ` · ${cover} covers` : ""}
        </p>
      </div>
      {t.status === "pending" ? (
        <Button
          variant="ghost"
          size="sm"
          disabled={pending}
          onClick={() =>
            void run(async () => {
              const r = await rpc("cancel_time_off", { p_id: t.id });
              toast(r.ok ? "Request withdrawn" : "That didn't save", { body: r.ok ? undefined : r.message, tone: r.ok ? "good" : "bad" });
            })
          }
        >
          Withdraw
        </Button>
      ) : null}
      <Badge tone={t.status === "approved" ? "good" : t.status === "pending" ? "warn" : "bad"} dot>
        {t.status === "approved" ? "Approved" : t.status === "pending" ? "Waiting" : "Declined"}
      </Badge>
    </li>
  );
}

function TimeOffDialog({ open, today, onClose }: { open: boolean; today: string; onClose: () => void }) {
  const start = addDays(today, 7);
  const [from, setFrom] = useState(start);
  const [to, setTo] = useState(start);
  const [runs, setRuns] = useState<"both" | "am" | "pm">("both");
  const [reason, setReason] = useState("");
  const { run, pending } = useAction();
  const send = () =>
    run(async () => {
      const r = await rpc("request_time_off", {
        p_from: from,
        p_to: to < from ? from : to,
        p_reason: `${reason.trim()}${runs === "both" ? "" : runs === "am" ? " · morning only" : " · afternoon only"}`,
      });
      if (!r.ok) return toast("That didn't send", { body: r.message, tone: "bad" });
      toast("Request sent", { body: "The office will answer here." });
      onClose();
    });
  return (
    <Dialog
      open={open}
      onClose={onClose}
      size="sm"
      icon={<CalendarPlus className="size-5" />}
      title="Ask for time off"
      description="The office approves it and books a cover driver. The answer shows here."
      footer={
        <>
          <Button variant="soft" size="sm" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="ink" size="sm" disabled={!from || !to || reason.trim().length < 3 || pending} onClick={() => void send()}>
            {pending ? "Sending…" : "Send request"}
          </Button>
        </>
      }
    >
      <div className="grid grid-cols-2 gap-3">
        <Field label="From" type="date" min={today} value={from} onChange={(e) => setFrom(e.target.value)} />
        <Field label="To" type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} />
      </div>
      <p className="mb-2.5 mt-5 text-[13px] font-medium text-ink-soft">Which runs?</p>
      <ChoiceChips
        aria-label="Runs"
        value={runs}
        onChange={setRuns}
        options={[
          { value: "both", label: "Both runs" },
          { value: "am", label: "Morning only" },
          { value: "pm", label: "Afternoon only" },
        ]}
      />
      <TextArea className="mt-5" label="Reason" rows={2} value={reason} onChange={(e) => setReason(e.target.value)} />
    </Dialog>
  );
}
