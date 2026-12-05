"use client";

import { useMemo, useState } from "react";
import { AlertCircle, BellRing, CalendarClock, CalendarDays, FilePlus2, Gift, Lock, Plus, Receipt, Send, Wallet } from "lucide-react";
import { addDays, fmtDate, fmtDay, fmtWhen, methodLabel, money, mondayOf, owed, primaryGuardian, serviceLabel, type Invoice } from "@rhk/data";
import { useData } from "@rhk/data/context";
import { save, upsert } from "@rhk/data/actions";
import { emailBills, generateBillsNow, recordPayment } from "@rhk/data/office-actions";
import { Avatar } from "@rhk/ui/components/avatar";
import { Badge, Delta } from "@rhk/ui/components/badge";
import { EmptyState, Stat } from "@rhk/ui/components/blocks";
import { Button } from "@rhk/ui/components/button";
import { Card, CardHeader, Row } from "@rhk/ui/components/card";
import { Sparkline } from "@rhk/ui/components/charts";
import { SearchField, Select } from "@rhk/ui/components/controls";
import { Dialog, RadioCard, Sheet } from "@rhk/ui/components/dialog";
import { Field } from "@rhk/ui/components/field";
import { Segmented, Tabs } from "@rhk/ui/components/segmented";
import { DataTable, TableToolbar } from "@rhk/ui/components/table";
import { toast } from "@rhk/ui/components/toast";
import { PageHeader } from "@rhk/ui/shell/app-shell";
import { invoiceStatus, StatusBadge } from "../status";

/** The next Friday on or after a date. */
const fridayFrom = (iso: string) => {
  const m = mondayOf(iso);
  const f = addDays(m, 4);
  return f >= iso ? f : addDays(f, 7);
};
/** The 2nd Friday of the month after `iso`'s month (or this month if still ahead). */
const secondFriday = (iso: string) => {
  const calc = (first: string) => {
    const fri = fridayFrom(first);
    return addDays(fri, 7);
  };
  const thisMonth = calc(`${iso.slice(0, 7)}-01`);
  if (thisMonth >= iso) return thisMonth;
  const [y, m] = iso.split("-").map(Number);
  const next = m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, "0")}-01`;
  return calc(next);
};

export function BillingView() {
  const d = useData();
  const { invoices, payments, today } = d;
  const [tab, setTab] = useState<"bills" | "payments" | "prices">("bills");
  const [billFilter, setBillFilter] = useState<"due" | "overdue" | "all">("due");
  const [record, setRecord] = useState(false);
  const [billId, setBillId] = useState<string | null>(null);
  const [method, setMethod] = useState<"zelle" | "cash_app" | "cash">("zelle");
  const [q, setQ] = useState("");
  const [remind, setRemind] = useState(false);
  const [priceDraft, setPriceDraft] = useState<Record<string, string>>({});
  const [credit, setCredit] = useState(false);
  const [cr, setCr] = useState({ amount: "", reason: "" });
  const [err, setErr] = useState<string | undefined>();
  const [payBill, setPayBill] = useState("");
  const [payAmount, setPayAmount] = useState("");
  const [payRef, setPayRef] = useState("");
  const [skip, setSkip] = useState<Record<string, boolean>>({});
  const [make, setMake] = useState(false);
  const [busy, setBusy] = useState(false);
  const bill = d.getInvoice(billId);

  const nextMonday = addDays(mondayOf(today), 7);
  const firstOfMonth = `${today.slice(0, 7)}-01`;
  const [mk, setMk] = useState<{ cadence: "weekly" | "monthly"; start: string }>({ cadence: "weekly", start: nextMonday });

  const familyName = (id: string) => d.getFamily(id)?.name ?? "Family";
  const due = invoices.filter((i) => i.status === "open" || i.status === "partial");
  const overdue = invoices.filter((i) => i.status === "overdue");
  const sum = (l: Invoice[]) => l.reduce((s, i) => s + owed(i), 0);
  const toRemind = [...overdue, ...due];
  const num = (v: string) => Number(v.replace(/[^0-9.]/g, ""));
  const rows = invoices
    .filter((i) => (billFilter === "due" ? i.status === "open" || i.status === "partial" : billFilter === "overdue" ? i.status === "overdue" : true))
    .filter((i) => !q || `${familyName(i.familyId)} ${i.number}`.toLowerCase().includes(q.toLowerCase()));

  const weekStart = mondayOf(today);
  const collected = (from: string, to: string) => payments.filter((p) => p.receivedAt.slice(0, 10) >= from && p.receivedAt.slice(0, 10) < to).reduce((n, p) => n + p.amount, 0);
  const thisWeek = collected(weekStart, addDays(weekStart, 7));
  const lastWeek = collected(addDays(weekStart, -7), weekStart);
  const spark = useMemo(() => Array.from({ length: 8 }, (_, i) => collected(addDays(weekStart, -7 * (7 - i)), addDays(weekStart, -7 * (6 - i)))), [payments, weekStart]); // eslint-disable-line react-hooks/exhaustive-deps
  const priced = d.children.filter((c) => c.status === "active" || c.status === "paused");
  const missing = d.children.filter((c) => c.status === "active" && (c.price == null || c.price === 0));

  if (!d.owner) {
    return (
      <>
        <PageHeader title="Billing" />
        <Card>
          <EmptyState icon={<Lock />} title="Billing is for owners" body="Staff accounts can't see bills, payments or prices. Ask an owner if you need something here." />
        </Card>
      </>
    );
  }

  const openRecord = (inv?: Invoice) => {
    const target = inv ?? toRemind[0];
    setPayBill(target?.id ?? "");
    setPayAmount(target ? owed(target).toFixed(2) : "");
    setErr(undefined);
    setRecord(true);
  };

  return (
    <>
      <PageHeader
        title="Billing"
        description="One bill per family, paid in advance. Weekly bills are due Friday for the next week; monthly bills by the second Friday. Bills are made automatically."
        actions={
          <>
            <Button variant="outline" size="sm" icon={<FilePlus2 className="size-4" />} onClick={() => setMake(true)}>
              Make bills now
            </Button>
            <Button variant="outline" size="sm" icon={<BellRing className="size-4" />} onClick={() => setRemind(true)} disabled={!toRemind.length}>
              Send reminders
            </Button>
            <Button variant="ink" size="sm" icon={<Receipt className="size-4" />} onClick={() => openRecord()} disabled={!toRemind.length}>
              Record payment
            </Button>
          </>
        }
      />

      {missing.length ? (
        <div className="mb-4 flex flex-col gap-3 rounded-2xl border border-[color-mix(in_oklab,var(--color-warn)_35%,transparent)] bg-bus-50 p-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-[14px]">
            <span className="font-medium">{missing.length} {missing.length === 1 ? "child has" : "children have"} no price yet,</span> <span className="text-ink-soft">so they won&apos;t be on a bill. Set prices below.</span>
          </p>
          <Button variant="outline" size="xs" onClick={() => setTab("prices")}>
            Set prices
          </Button>
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Card>
          <div className="flex items-start justify-between">
            <Stat icon={<Wallet />} iconTone="green" label="Collected this week" value={money(thisWeek, true)} delta={lastWeek ? <Delta value={Math.round(((thisWeek - lastWeek) / lastWeek) * 1000) / 10} /> : undefined} note={lastWeek ? "vs last week" : "Since Monday"} />
            {spark.some((v) => v > 0) ? <Sparkline values={spark} width={96} height={40} /> : null}
          </div>
        </Card>
        <Card>
          <Stat icon={<CalendarClock />} iconTone="yellow" label="Due, not paid" value={money(sum(due))} note={`${due.length} ${due.length === 1 ? "bill" : "bills"}`} />
        </Card>
        <Card>
          <Stat icon={<AlertCircle />} iconTone="coral" label="Overdue" value={<span className={overdue.length ? "text-bad" : undefined}>{money(sum(overdue))}</span>} note={`${new Set(overdue.map((i) => i.familyId)).size} families · reminders weekly`} />
        </Card>
        <Card>
          <Stat icon={<CalendarDays />} iconTone="blue" label="Next due dates" value={fmtDate(fridayFrom(today))} note={`Weekly · ${fmtDate(secondFriday(today))} for monthly`} />
        </Card>
      </div>

      <Tabs
        className="mb-4 mt-6"
        value={tab}
        onChange={setTab}
        options={[
          { value: "bills", label: "Bills", count: invoices.length },
          { value: "payments", label: "Payments", count: payments.length },
          { value: "prices", label: "Prices", count: priced.length },
        ]}
      />

      {tab === "bills" ? (
        <Card flush>
          <TableToolbar
            left={
              <Segmented
                value={billFilter}
                onChange={setBillFilter}
                options={[
                  { value: "due", label: "Due", count: due.length },
                  { value: "overdue", label: "Overdue", count: overdue.length },
                  { value: "all", label: "All", count: invoices.length },
                ]}
              />
            }
            right={<SearchField size="sm" placeholder="Search family or bill" value={q} onChange={setQ} className="w-full sm:w-64" />}
          />
          <DataTable
            rows={rows}
            empty={
              <EmptyState
                icon={<Receipt />}
                title={billFilter === "overdue" ? "No overdue bills" : billFilter === "due" ? "Nothing due right now" : "No bills yet"}
                body={q ? "Try another family name or bill number." : "Weekly bills are made each Monday for the next week, monthly bills on the 1st, from each child's price."}
              />
            }
            rowKey={(i) => i.id}
            onRowClick={(i) => setBillId(i.id)}
            columns={[
              {
                key: "family",
                header: "Family",
                sort: (i) => familyName(i.familyId),
                cell: (i) => {
                  const f = d.getFamily(i.familyId);
                  const g = primaryGuardian(f);
                  return (
                    <span className="flex items-center gap-3">
                      <Avatar seed={g?.id ?? i.familyId} name={f?.name ?? "?"} photo={g?.photo} size={30} />
                      <span>
                        <span className="block font-medium">{f?.name}</span>
                        <span className="block font-mono text-[12px] text-ink-muted">{i.number}</span>
                      </span>
                    </span>
                  );
                },
              },
              { key: "period", header: "Period", cell: (i) => <span className="text-ink-soft">{i.periodLabel}</span>, hideBelow: "sm" },
              { key: "due", header: "Due", sort: (i) => i.due, cell: (i) => <span className="text-ink-soft">{fmtDay(i.due)}</span>, hideBelow: "md" },
              { key: "total", header: "Total", align: "right", sort: (i) => i.total, cell: (i) => <span className="font-mono tabular">{money(i.total)}</span>, hideBelow: "lg" },
              { key: "owed", header: "Owed", align: "right", sort: (i) => owed(i), cell: (i) => <span className="font-mono tabular">{owed(i) ? money(owed(i)) : <span className="text-ink-muted">Paid</span>}</span> },
              { key: "status", header: "Status", align: "right", cell: (i) => <StatusBadge map={invoiceStatus} value={i.status} /> },
            ]}
          />
        </Card>
      ) : tab === "payments" ? (
        <Card flush>
          <DataTable
            rows={payments}
            empty={<EmptyState icon={<Wallet />} title="No payments yet" body="Zelle and Cash App payments show here once you record them." />}
            rowKey={(p) => p.id}
            columns={[
              { key: "family", header: "Family", cell: (p) => <span className="font-medium">{p.familyId ? familyName(p.familyId) : p.applicationId ? `${d.getApplication(p.applicationId)?.parent.name ?? "Applicant"} (application fee)` : ""}</span> },
              { key: "method", header: "Method", cell: (p) => <Badge>{methodLabel[p.method]}</Badge> },
              { key: "ref", header: "Reference", cell: (p) => <span className="font-mono text-[13px] text-ink-muted">{p.reference}</span>, hideBelow: "md" },
              { key: "by", header: "Recorded by", cell: (p) => <span className="text-ink-soft">{p.recordedBy}</span>, hideBelow: "lg" },
              { key: "at", header: "When", cell: (p) => <span className="text-ink-muted">{fmtWhen(p.receivedAt)}</span>, hideBelow: "sm" },
              { key: "amount", header: "Amount", align: "right", cell: (p) => <span className="font-mono tabular">{money(p.amount)}</span> },
            ]}
          />
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <Card flush className="lg:col-span-8">
            <div className="flex items-center justify-between p-5">
              <CardHeader title="Child prices" subtitle="There's no set price list. Each child has their own price, set when they join." />
              {Object.keys(priceDraft).length ? (
                <Button
                  variant="ink"
                  size="xs"
                  disabled={busy}
                  onClick={async () => {
                    setBusy(true);
                    const rowsToSave = Object.entries(priceDraft).map(([child_id, v]) => ({ child_id, price: num(v), note: d.getChild(child_id)?.priceNote ?? "" }));
                    const r = await upsert("child_prices", rowsToSave, "child_id");
                    setBusy(false);
                    if (!r.ok) return toast("Prices not saved", { body: r.message, tone: "bad" });
                    setPriceDraft({});
                    toast("Prices saved", { body: "New bills use them. Bills already made stay the same." });
                  }}
                >
                  Save prices
                </Button>
              ) : null}
            </div>
            <DataTable
              rows={priced}
              empty={<EmptyState icon={<Plus />} title="No children yet" body="Add a family and its children first." />}
              rowKey={(c) => c.id}
              columns={[
                {
                  key: "child",
                  header: "Child",
                  cell: (c) => (
                    <span className="flex min-w-0 flex-col">
                      <span className="font-medium">
                        {c.first} {c.last}
                      </span>
                      <span className="text-[13px] text-ink-muted">
                        {familyName(c.familyId)} · {serviceLabel[c.service]}
                      </span>
                    </span>
                  ),
                },
                { key: "note", header: "Note", cell: (c) => (c.priceNote ? <Badge tone="lilac">{c.priceNote}</Badge> : <span className="text-ink-muted">None</span>), hideBelow: "md" },
                { key: "plan", header: "Billed", cell: (c) => <span className="text-ink-soft">{d.getFamily(c.familyId)?.cadence === "monthly" ? "Per month" : "Per week"}</span>, hideBelow: "sm" },
                {
                  key: "price",
                  header: "Price",
                  align: "right",
                  cell: (c) => (
                    <input
                      aria-label={`${c.first} ${c.last} price`}
                      inputMode="decimal"
                      placeholder="0.00"
                      value={priceDraft[c.id] ?? (c.price != null ? c.price.toFixed(2) : "")}
                      onChange={(e) => setPriceDraft((x) => ({ ...x, [c.id]: e.target.value }))}
                      className="h-9 w-24 rounded-lg border border-line-strong bg-card px-2.5 text-right font-mono text-[14px] tabular outline-none focus:border-ink/40"
                    />
                  ),
                },
              ]}
            />
            <p className="border-t border-line px-5 py-3 text-[13px] text-ink-muted">A new price applies to the next bill. Bills already made stay as they are. Add a price note from the child&apos;s card on the family page.</p>
          </Card>
          <Card className="lg:col-span-4">
            <CardHeader title="Fees" subtitle="Change them in Settings, Business" />
            <div className="mt-2">
              <Row label="Application fee" value={<span className="font-mono">{money(d.settings.feeApplication)} / child</span>} />
              <Row label="Late cancellation" value={<span className="font-mono">{money(d.settings.feeLateCancel)}</span>} />
            </div>
            <p className="mt-3 text-[13px] text-ink-muted">The application fee is non-refundable once paid. The late-cancellation fee is added to the next bill when a ride is cancelled with less than a week&apos;s notice, unless you waive it.</p>
          </Card>
        </div>
      )}

      <Sheet
        open={bill != null}
        onClose={() => setBillId(null)}
        icon={<Receipt className="size-5" />}
        title={bill ? `${familyName(bill.familyId)} · ${bill.periodLabel}` : ""}
        description={bill ? `${bill.number} · due ${fmtDay(bill.due)}` : ""}
        footer={
          <>
            <Button
              variant="outline"
              size="sm"
              icon={<Send className="size-4" />}
              disabled={!bill || owed(bill) <= 0 || busy}
              onClick={async () => {
                if (!bill) return;
                setBusy(true);
                const r = await emailBills([bill.id], bill.status === "overdue" ? "overdue" : bill.due === today ? "due" : "before");
                setBusy(false);
                toast(r.ok ? "Reminder sent" : "Not sent", { body: r.ok ? `${r.data?.sent ?? 0} email${r.data?.sent === 1 ? "" : "s"} · ${bill.number}` : r.message, tone: r.ok ? "good" : "bad" });
              }}
            >
              Send reminder
            </Button>
            <Button
              variant="ink"
              size="sm"
              icon={<Receipt className="size-4" />}
              disabled={!bill || owed(bill) <= 0}
              onClick={() => {
                if (bill) openRecord(bill);
                setBillId(null);
              }}
            >
              Record payment
            </Button>
          </>
        }
      >
        {bill ? (
          <>
            <div className="flex items-center justify-between">
              <StatusBadge map={invoiceStatus} value={bill.status} />
              <span className="font-mono text-[13px] capitalize text-ink-muted">
                {bill.cadence} · made {fmtDate(bill.issued)}
              </span>
            </div>
            <ul className="mt-5 divide-y divide-line rounded-2xl border border-line">
              {bill.lines.map((l) => (
                <li key={l.id} className="flex items-center justify-between gap-4 px-4 py-3 text-[14px]">
                  <span className="min-w-0">
                    {l.label}
                    {l.kind === "fee" ? (
                      <Badge className="ml-2" tone="warn">
                        Fee
                      </Badge>
                    ) : l.kind === "credit" ? (
                      <Badge className="ml-2" tone="good">
                        Credit
                      </Badge>
                    ) : null}
                  </span>
                  <span className="font-mono tabular">{l.amount < 0 ? `−${money(-l.amount)}` : money(l.amount)}</span>
                </li>
              ))}
              <li className="flex items-center justify-between bg-raised/60 px-4 py-3 text-[14px]">
                <span className="text-ink-muted">Paid</span>
                <span className="font-mono tabular text-ink-muted">−{money(bill.paid)}</span>
              </li>
              <li className="flex items-center justify-between px-4 py-3.5">
                <span className="font-medium">Owed</span>
                <span className="font-mono text-[18px] font-medium tabular">{money(owed(bill))}</span>
              </li>
            </ul>
            {bill.status !== "paid" && bill.status !== "void" ? (
              <button type="button" onClick={() => setCredit(true)} className="mt-4 inline-flex items-center gap-2 text-[14px] font-medium text-ink-soft hover:text-ink">
                <Gift className="size-4" /> Add a credit
              </button>
            ) : null}
            {d.paymentsOf(bill.familyId).filter((p) => p.invoiceId === bill.id).length ? (
              <div className="mt-5">
                <p className="text-[13px] font-medium text-ink-muted">Payments on this bill</p>
                <ul className="mt-2 divide-y divide-line">
                  {d
                    .paymentsOf(bill.familyId)
                    .filter((p) => p.invoiceId === bill.id)
                    .map((p) => (
                      <li key={p.id} className="flex justify-between py-2 text-[14px]">
                        <span>
                          {methodLabel[p.method]} <span className="text-ink-muted">· {fmtWhen(p.receivedAt)}</span>
                        </span>
                        <span className="font-mono tabular">{money(p.amount)}</span>
                      </li>
                    ))}
                </ul>
              </div>
            ) : null}
            <div className="mt-6 rounded-2xl bg-raised p-4 text-[13px] text-ink-soft">
              <p className="font-medium text-ink">Reminders</p>
              <p className="mt-1">Emailed 2 days before the due date and on the due day. While overdue, a reminder goes out every week. There&apos;s no late fee.</p>
            </div>
          </>
        ) : null}
      </Sheet>

      <Dialog
        open={record}
        onClose={() => setRecord(false)}
        icon={<Receipt className="size-5" />}
        title="Record a payment"
        description="Families pay by Zelle or Cash App. Log cash here too if a family ever pays that way."
        footer={
          <>
            <Button variant="soft" size="sm" onClick={() => setRecord(false)}>
              Cancel
            </Button>
            <Button
              variant="ink"
              size="sm"
              disabled={busy || !payBill}
              onClick={async () => {
                if (!(num(payAmount) > 0)) return setErr("Enter the amount received.");
                setBusy(true);
                const r = await recordPayment(payBill, method, num(payAmount), payRef);
                setBusy(false);
                if (!r.ok) return setErr(r.message);
                const inv = d.getInvoice(payBill);
                setErr(undefined);
                setRecord(false);
                setPayRef("");
                toast(`${money(num(payAmount))} recorded`, { body: `${inv ? `${familyName(inv.familyId)} · ${inv.number}. ` : ""}Receipt emailed.` });
              }}
            >
              {busy ? "Saving…" : "Record and send receipt"}
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-4">
          <Select
            label="Bill"
            value={payBill}
            onChange={(e) => {
              setPayBill(e.target.value);
              const inv = d.getInvoice(e.target.value);
              if (inv) setPayAmount(owed(inv).toFixed(2));
            }}
          >
            {toRemind.map((i) => (
              <option key={i.id} value={i.id}>
                {familyName(i.familyId)} · {i.periodLabel} · {money(owed(i))} owed
              </option>
            ))}
          </Select>
          <div>
            <p className="mb-1.5 text-[13px] font-medium text-ink-soft">Paid by</p>
            <div className="grid grid-cols-1 gap-1 sm:grid-cols-2">
              <RadioCard name="m" checked={method === "zelle"} onChange={() => setMethod("zelle")} title="Zelle" description="Check the Zelle app" />
              <RadioCard name="m" checked={method === "cash_app"} onChange={() => setMethod("cash_app")} title="Cash App" description={d.settings.cashApp} />
              <RadioCard name="m" checked={method === "cash"} onChange={() => setMethod("cash")} title="Cash" description="Only if a family pays this way" />
            </div>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="Amount" inputMode="decimal" value={payAmount} onChange={(e) => setPayAmount(e.target.value)} error={err} />
            <Field label="Reference" hint="Zelle confirmation or Cash App ID" value={payRef} onChange={(e) => setPayRef(e.target.value)} />
          </div>
        </div>
      </Dialog>

      <Dialog
        open={remind}
        onClose={() => setRemind(false)}
        icon={<BellRing className="size-5" />}
        title="Send reminders now"
        description="Reminders also go out on their own: 2 days before the due date, on the due day, and every week while overdue."
        footer={
          <>
            <Button variant="soft" size="sm" onClick={() => setRemind(false)}>
              Cancel
            </Button>
            <Button
              variant="ink"
              size="sm"
              icon={<Send className="size-4" />}
              disabled={busy || toRemind.every((i) => skip[i.id])}
              onClick={async () => {
                const list = toRemind.filter((i) => !skip[i.id]);
                setBusy(true);
                let sent = 0;
                for (const i of list) {
                  const r = await emailBills([i.id], i.status === "overdue" ? "overdue" : i.due === today ? "due" : "before");
                  if (r.ok) sent += r.data?.sent ?? 0;
                }
                setBusy(false);
                setRemind(false);
                toast(`${sent} reminder${sent === 1 ? "" : "s"} sent`, { body: "By email." });
              }}
            >
              {busy ? "Sending…" : `Send ${toRemind.filter((i) => !skip[i.id]).length}`}
            </Button>
          </>
        }
      >
        <ul className="flex flex-col gap-1">
          {toRemind.map((i) => {
            const f = d.getFamily(i.familyId);
            return (
              <li key={i.id}>
                <label className="flex cursor-pointer items-center gap-3 rounded-xl px-2 py-2.5 hover:bg-raised">
                  <input type="checkbox" checked={!skip[i.id]} onChange={(e) => setSkip((x) => ({ ...x, [i.id]: !e.target.checked }))} className="size-4 accent-[var(--color-ink)]" />
                  <Avatar seed={primaryGuardian(f)?.id ?? i.familyId} name={f?.name ?? "?"} size={28} />
                  <span className="min-w-0 flex-1">
                    <span className="block text-[14px] font-medium">{f?.name}</span>
                    <span className="block truncate text-[13px] text-ink-muted">
                      {i.number} · due {fmtDay(i.due)}
                    </span>
                  </span>
                  <span className="font-mono text-[14px] tabular">{money(owed(i))}</span>
                  <StatusBadge map={invoiceStatus} value={i.status} />
                </label>
              </li>
            );
          })}
        </ul>
      </Dialog>

      <Dialog
        open={make}
        onClose={() => setMake(false)}
        icon={<FilePlus2 className="size-5" />}
        title="Make bills now"
        description="Bills are made automatically. Use this to make a period's bills early. Families who already have one for that period are skipped. Each new bill is emailed."
        footer={
          <>
            <Button variant="soft" size="sm" onClick={() => setMake(false)}>
              Cancel
            </Button>
            <Button
              variant="ink"
              size="sm"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                const r = await generateBillsNow(mk.cadence, mk.start);
                setBusy(false);
                setMake(false);
                toast(r.ok ? `${r.data?.made ?? 0} ${r.data?.made === 1 ? "bill" : "bills"} made` : "No bills made", { body: r.ok ? (r.data?.made ? "Emailed to each family." : "Every family already has one, or no children have a price.") : r.message, tone: r.ok ? "good" : "bad" });
              }}
            >
              {busy ? "Making…" : "Make bills"}
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-1">
          <RadioCard name="mk" checked={mk.cadence === "weekly" && mk.start === nextMonday} onChange={() => setMk({ cadence: "weekly", start: nextMonday })} title={`Weekly: week of ${fmtDate(nextMonday)}`} description={`Due ${fmtDay(addDays(nextMonday, -3) < today ? today : addDays(nextMonday, -3))}`} />
          <RadioCard name="mk" checked={mk.cadence === "weekly" && mk.start === mondayOf(today)} onChange={() => setMk({ cadence: "weekly", start: mondayOf(today) })} title={`Weekly: this week (${fmtDate(mondayOf(today))})`} description="For families who joined late" />
          <RadioCard name="mk" checked={mk.cadence === "monthly"} onChange={() => setMk({ cadence: "monthly", start: firstOfMonth })} title={`Monthly: ${new Date(`${firstOfMonth}T12:00:00Z`).toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" })}`} description={`Due ${fmtDay(secondFriday(firstOfMonth) < today ? today : secondFriday(firstOfMonth))}`} />
        </div>
      </Dialog>

      <Dialog
        open={credit}
        onClose={() => {
          setCredit(false);
          setErr(undefined);
        }}
        size="sm"
        icon={<Gift className="size-5" />}
        title="Add a credit"
        description={bill ? `Comes off ${familyName(bill.familyId)}'s ${bill.number}.` : undefined}
        footer={
          <>
            <Button
              variant="soft"
              size="sm"
              onClick={() => {
                setCredit(false);
                setErr(undefined);
              }}
            >
              Cancel
            </Button>
            <Button
              variant="ink"
              size="sm"
              disabled={busy}
              onClick={async () => {
                if (!bill) return;
                const amount = num(cr.amount);
                if (!(amount > 0)) return setErr("Enter an amount.");
                if (!cr.reason.trim()) return setErr("Add a reason. The family sees it on the bill.");
                setBusy(true);
                const r = await save("invoice_lines", { invoice_id: bill.id, label: cr.reason.trim(), amount: -amount, kind: "credit" });
                setBusy(false);
                if (!r.ok) return setErr(r.message);
                toast(`${money(amount)} credit added`, { body: bill.number });
                setCr({ amount: "", reason: "" });
                setErr(undefined);
                setCredit(false);
              }}
            >
              Add credit
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-3">
          <Field label="Amount" inputMode="decimal" value={cr.amount} onChange={(e) => setCr((x) => ({ ...x, amount: e.target.value }))} />
          <Field label="Reason" hint="Shown to the family on the bill" value={cr.reason} onChange={(e) => setCr((x) => ({ ...x, reason: e.target.value }))} error={err} />
        </div>
      </Dialog>
    </>
  );
}
