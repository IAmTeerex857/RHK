"use client";

import Link from "next/link";
import { useState } from "react";
import { CalendarMinus, CalendarPlus, CalendarX, Check, Clock3, MapPin, PauseCircle, Plus, X } from "lucide-react";
import { fmtDay, fmtWhen, money, WEEKDAYS, weekdayShort, type ChangeRequest } from "@rhk/data";
import { useData } from "@rhk/data/context";
import { rpc, save } from "@rhk/data/actions";
import { Avatar } from "@rhk/ui/components/avatar";
import { Badge } from "@rhk/ui/components/badge";
import { EmptyState } from "@rhk/ui/components/blocks";
import { Button } from "@rhk/ui/components/button";
import { Card, CardHeader } from "@rhk/ui/components/card";
import { Select, Switch } from "@rhk/ui/components/controls";
import { Dialog } from "@rhk/ui/components/dialog";
import { Field } from "@rhk/ui/components/field";
import { Segmented, Tabs } from "@rhk/ui/components/segmented";
import { DataTable } from "@rhk/ui/components/table";
import { toast } from "@rhk/ui/components/toast";
import { PageHeader } from "@rhk/ui/shell/app-shell";
import { cn } from "@rhk/ui/lib/cn";

const kindIcon = { drop_day: CalendarMinus, add_day: CalendarPlus, address: MapPin, pause: PauseCircle, end: X };
const kindLabel = { drop_day: "Stop a day", add_day: "Add a day", address: "Different address", pause: "Pause service", end: "End service" };

function RequestCard({ r }: { r: ChangeRequest }) {
  const d = useData();
  const [waive, setWaive] = useState(false);
  const [busy, setBusy] = useState(false);
  const c = d.getChild(r.childId);
  const Icon = kindIcon[r.kind];
  const fee = d.settings.feeLateCancel;
  if (!c) return null;
  const decide = async (status: "approved" | "declined") => {
    setBusy(true);
    const res = await save("change_requests", { status, fee_waived: r.feeApplies && waive, decided_by: d.me.id, decided_at: new Date().toISOString() }, r.id);
    setBusy(false);
    toast(res.ok ? (status === "approved" ? "Change approved" : "Change declined") : "Not saved", {
      body: res.ok ? (status === "approved" ? `The parent is told. Update ${c.first}'s days or routes on the family page if needed.` : "The parent is told.") : res.message,
      tone: res.ok ? "good" : "bad",
    });
  };
  return (
    <Card className={cn("transition-opacity", r.status !== "pending" && "opacity-70")}>
      <div className="flex items-start gap-3.5">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-raised">
          <Icon className="size-[18px]" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <Link href={`/families/${c.familyId}`} className="text-[15px] font-medium hover:underline">
              {c.first} {c.last}
            </Link>
            <Badge>{kindLabel[r.kind]}</Badge>
            {r.status === "approved" ? (
              <Badge tone="good" dot>
                Approved
              </Badge>
            ) : r.status === "declined" ? (
              <Badge dot>Declined</Badge>
            ) : null}
          </div>
          {r.summary ? <p className="mt-1 text-[14px] text-ink-soft">{r.summary}</p> : null}
          <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-ink-muted">
            <span>From {fmtDay(r.effective)}</span>
            <span>·</span>
            <span>Asked {fmtWhen(r.requestedAt)}</span>
            <span>·</span>
            <span className={r.noticeDays < 7 ? "text-bad" : undefined}>
              {r.noticeDays} {r.noticeDays === 1 ? "day's" : "days'"} notice
            </span>
          </p>
        </div>
      </div>
      {r.feeApplies && r.status === "pending" ? (
        <div className="mt-4 flex items-center justify-between gap-4 rounded-xl border border-[color-mix(in_oklab,var(--color-warn)_35%,transparent)] bg-bus-50 px-4 py-3">
          <p className="text-[14px]">
            <span className="font-medium">{money(fee, true)} fee applies.</span> <span className="text-ink-soft">Less than a week&apos;s notice. Added to the next bill.</span>
          </p>
          <Switch checked={waive} onChange={setWaive} label={<span className="text-[13px]">Waive</span>} className="shrink-0 gap-2" />
        </div>
      ) : r.feeApplies && r.status === "approved" ? (
        <p className="mt-3 text-[13px] text-ink-muted">{r.feeWaived ? "Fee waived." : `${money(fee, true)} fee on the next bill.`}</p>
      ) : null}
      {r.status === "pending" ? (
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="soft" size="xs" icon={<X />} disabled={busy} onClick={() => decide("declined")}>
            Decline
          </Button>
          <Button variant="ink" size="xs" icon={<Check />} disabled={busy} onClick={() => decide("approved")}>
            Approve{r.feeApplies && !waive ? ` + ${money(fee, true)}` : ""}
          </Button>
        </div>
      ) : null}
    </Card>
  );
}

export function SchedulesView() {
  const d = useData();
  const [tab, setTab] = useState<"requests" | "absences" | "year">("requests");
  const [show, setShow] = useState<"pending" | "all">("pending");
  const [adding, setAdding] = useState(false);
  const [na, setNa] = useState({ child: "", date: d.today, slot: "both", reason: "" });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string>();
  const pending = d.changeRequests.filter((c) => c.status === "pending");
  const requests = show === "pending" ? pending : d.changeRequests;
  const active = d.children.filter((c) => c.status === "active");
  const fee = d.settings.feeLateCancel;

  const addAbsence = async () => {
    if (!na.child) return setErr("Choose a child.");
    setBusy(true);
    const r = await rpc<{ late: boolean }>("report_absence", { p_child: na.child, p_date: na.date, p_slot: na.slot, p_reason: na.reason });
    setBusy(false);
    if (!r.ok) return setErr(r.message);
    setAdding(false);
    setErr(undefined);
    toast("Absence recorded", { body: r.data?.late ? `Less than a week's notice. Waive the ${money(fee, true)} fee below if needed.` : "The driver sees it on the run." });
    setNa((x) => ({ ...x, child: "", reason: "" }));
  };

  return (
    <>
      <PageHeader
        title="Schedules"
        description={`Schedules are set for the school year. Parents request changes and the office approves them. Under a week's notice adds the ${money(fee, true)} fee unless you waive it.`}
        actions={
          tab === "absences" ? (
            <Button variant="ink" size="sm" icon={<Plus className="size-4" />} onClick={() => setAdding(true)} disabled={!active.length}>
              Record absence
            </Button>
          ) : null
        }
      />
      <Tabs
        className="mb-5"
        value={tab}
        onChange={setTab}
        options={[
          { value: "requests", label: "Change requests", count: pending.length },
          { value: "absences", label: "Absences", count: d.absences.filter((a) => a.date >= d.today).length },
          { value: "year", label: "Year schedule" },
        ]}
      />

      {tab === "requests" ? (
        <>
          {d.changeRequests.length ? (
            <Segmented
              className="mb-4"
              size="sm"
              value={show}
              onChange={setShow}
              options={[
                { value: "pending", label: "Waiting", count: pending.length },
                { value: "all", label: "All", count: d.changeRequests.length },
              ]}
            />
          ) : null}
          {requests.length ? (
            <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
              {requests.map((r) => (
                <RequestCard key={r.id} r={r} />
              ))}
            </div>
          ) : (
            <Card>
              <EmptyState icon={<CalendarX />} title={d.changeRequests.length ? "Nothing waiting" : "No change requests yet"} body="Parents ask for schedule changes in their app. They show up here to approve or decline." />
            </Card>
          )}
        </>
      ) : tab === "absences" ? (
        <Card flush>
          <DataTable
            rows={d.absences}
            empty={<EmptyState title="No absences" body="Absences reported by parents or marked by drivers show up here." />}
            rowKey={(a) => a.id}
            columns={[
              {
                key: "child",
                header: "Child",
                cell: (a) => {
                  const c = d.getChild(a.childId);
                  if (!c) return null;
                  return (
                    <span className="flex items-center gap-3">
                      <Avatar seed={c.id} name={c.first} photo={c.photo} size={30} />
                      <span>
                        <span className="block font-medium">
                          {c.first} {c.last}
                        </span>
                        <span className="block text-[13px] text-ink-muted">{d.getSchool(c.schoolId)?.short ?? ""}</span>
                      </span>
                    </span>
                  );
                },
              },
              { key: "date", header: "Day", sort: (a) => a.date, cell: (a) => <span className="tabular">{fmtDay(a.date)}</span> },
              { key: "slot", header: "Ride", cell: (a) => <span className="text-ink-soft">{a.slot === "both" ? "Both" : a.slot === "am" ? "Morning" : "Afternoon"}</span>, hideBelow: "sm" },
              {
                key: "by",
                header: "Reported",
                cell: (a) => (
                  <span className="text-ink-soft">
                    {a.reportedBy === "driver" ? "Driver (no-show)" : a.reportedBy === "parent" ? "Parent" : "Office"} <span className="text-ink-muted">· {fmtWhen(a.reportedAt)}</span>
                  </span>
                ),
                hideBelow: "md",
              },
              { key: "reason", header: "Reason", cell: (a) => <span className="text-ink-muted">{a.reason}</span>, hideBelow: "xl" },
              {
                key: "fee",
                header: `${money(fee, true)} fee`,
                align: "right",
                cell: (a) =>
                  a.late && a.reportedBy === "parent" ? (
                    a.invoiced ? (
                      <span className="text-[13px] text-ink-muted">On a bill</span>
                    ) : (
                      <span className="inline-flex items-center gap-2.5" onClick={(e) => e.stopPropagation()}>
                        <span className={cn("font-mono text-[13px] tabular", a.feeWaived ? "text-ink-muted line-through" : "text-ink")}>{money(fee)}</span>
                        <Switch
                          checked={!a.feeWaived}
                          onChange={async (v) => {
                            const r = await save("absences", { fee_waived: !v }, a.id);
                            if (!r.ok) toast("Not saved", { body: r.message, tone: "bad" });
                          }}
                        />
                      </span>
                    )
                  ) : (
                    <span className="text-[13px] text-ink-muted">No fee</span>
                  ),
              },
            ]}
          />
          <p className="flex items-center gap-2 border-t border-line px-5 py-3 text-[13px] text-ink-muted">
            <Clock3 className="size-4" /> Parents can report a same-day absence until the van leaves for that run. After that they call the office.
          </p>
        </Card>
      ) : (
        <Card flush>
          <div className="p-5">
            <CardHeader title="School-year schedule" subtitle={`${active.length} ${active.length === 1 ? "child" : "children"} riding · each square is a ride (morning / afternoon)`} />
          </div>
          {active.length ? (
            <div className="overflow-x-auto px-5 pb-5">
              <table className="w-full min-w-[640px] border-separate border-spacing-y-1.5 text-[14px]">
                <thead>
                  <tr className="text-[13px] text-ink-muted">
                    <th className="text-left font-medium">Child</th>
                    {WEEKDAYS.map((w) => (
                      <th key={w} className="font-medium">
                        {weekdayShort[w]}
                      </th>
                    ))}
                    <th className="text-right font-medium">Rides / week</th>
                  </tr>
                </thead>
                <tbody>
                  {active.map((c) => {
                    const perDay = c.service === "both" ? 2 : 1;
                    return (
                      <tr key={c.id}>
                        <td className="pr-4">
                          <Link href={`/families/${c.familyId}`} className="flex items-center gap-2.5 hover:underline">
                            <Avatar seed={c.id} name={c.first} photo={c.photo} size={26} />
                            <span className="whitespace-nowrap font-medium">
                              {c.first} {c.last}
                            </span>
                          </Link>
                        </td>
                        {WEEKDAYS.map((w) => {
                          const on = c.days.includes(w);
                          return (
                            <td key={w} className="px-1">
                              <span className="flex gap-1">
                                <span title="Morning" className={cn("h-7 flex-1 rounded-[7px]", on && c.service !== "pm" ? "bg-data-300" : "bg-raised")} />
                                <span title="Afternoon" className={cn("h-7 flex-1 rounded-[7px]", on && c.service !== "am" ? "bg-data-500" : "bg-raised")} />
                              </span>
                            </td>
                          );
                        })}
                        <td className="text-right font-mono tabular">{c.days.length * perDay}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              <p className="mt-3 flex items-center gap-4 text-[12px] text-ink-muted">
                <span className="flex items-center gap-1.5">
                  <span className="size-3 rounded-[4px] bg-data-300" /> Morning
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="size-3 rounded-[4px] bg-data-500" /> Afternoon
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="size-3 rounded-[4px] bg-raised" /> No ride
                </span>
              </p>
            </div>
          ) : (
            <EmptyState title="No children riding yet" body="Add families and children, and their weekly rides show here." />
          )}
        </Card>
      )}

      <Dialog
        open={adding}
        onClose={() => setAdding(false)}
        icon={<CalendarX className="size-5" />}
        title="Record an absence"
        description="For a parent who called. The driver sees it on the run."
        footer={
          <>
            <Button variant="soft" size="sm" onClick={() => setAdding(false)}>
              Cancel
            </Button>
            <Button variant="ink" size="sm" onClick={addAbsence} disabled={busy}>
              Record
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-3">
          <Select label="Child" value={na.child} onChange={(e) => setNa((x) => ({ ...x, child: e.target.value }))}>
            <option value="">Choose a child</option>
            {active.map((c) => (
              <option key={c.id} value={c.id}>
                {c.first} {c.last}
              </option>
            ))}
          </Select>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Day" type="date" min={d.today} value={na.date} onChange={(e) => setNa((x) => ({ ...x, date: e.target.value }))} />
            <Select label="Ride" value={na.slot} onChange={(e) => setNa((x) => ({ ...x, slot: e.target.value }))}>
              <option value="both">Both</option>
              <option value="am">Morning</option>
              <option value="pm">Afternoon</option>
            </Select>
          </div>
          <Field label="Reason (optional)" value={na.reason} onChange={(e) => setNa((x) => ({ ...x, reason: e.target.value }))} />
          <p className="text-[12px] text-ink-muted">Absences the office records don&apos;t carry the late fee.</p>
          {err ? <p className="text-[13px] font-medium text-bad">{err}</p> : null}
        </div>
      </Dialog>
    </>
  );
}
