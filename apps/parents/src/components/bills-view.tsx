"use client";

import { useState } from "react";
import { Check, Copy, FileText, Printer, Send } from "lucide-react";
import { daysBetween, fmtDate, fmtDateYear, methodLabel, money, owed, type Invoice } from "@rhk/data";
import { rpc } from "@rhk/data/actions";
import { useAction } from "@rhk/data/context";
import { Badge } from "@rhk/ui/components/badge";
import { EmptyState } from "@rhk/ui/components/blocks";
import { Button } from "@rhk/ui/components/button";
import { Card, CardHeader } from "@rhk/ui/components/card";
import { Dialog } from "@rhk/ui/components/dialog";
import { PageHeader } from "@rhk/ui/shell/app-shell";
import { toast } from "@rhk/ui/components/toast";
import { cn } from "@rhk/ui/lib/cn";
import { useFamily } from "./family";

export function BillsView() {
  const { d, family, me, bills, openBills, balance, conv } = useFamily();
  const { run, pending } = useAction();
  const [sent, setSent] = useState<string[]>([]);
  const [receipt, setReceipt] = useState<Invoice | null>(null);
  const openBill = [...openBills].sort((a, b) => a.due.localeCompare(b.due))[0];
  const past = bills.filter((b) => !openBills.includes(b) && b.status !== "void");
  const paymentsFor = (id: string) => d.payments.filter((p) => p.invoiceId === id);
  const dueIn = openBill ? daysBetween(d.today, openBill.due) : 0;
  const memo = openBills.map((b) => b.number).join(", ");
  const alreadySent = openBills.length > 0 && openBills.every((b) => sent.includes(b.id));

  const tellOffice = (method: "Zelle" | "Cash App") =>
    run(async () => {
      const body = `I've sent ${money(balance)} by ${method} for ${memo}.`;
      const r = await rpc("send_message", conv ? { p_body: body, p_conversation: conv.id } : { p_body: body });
      if (!r.ok) return toast("That didn't send", { body: r.message, tone: "bad" });
      setSent(openBills.map((b) => b.id));
      toast("The office has been told", { body: "They mark it paid once it arrives and email you a receipt." });
    });

  return (
    <>
      <PageHeader
        title="Bills"
        description={
          family?.cadence === "monthly" ? "One bill a month for the whole family, paid in advance." : "One bill a week for the whole family, paid in advance. Due Fridays for the week after."
        }
      />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {openBill ? (
          <Card className="lg:col-span-7">
            <div className="flex items-center justify-between gap-3">
              <span className="font-mono text-[13px] text-ink-muted">{openBill.number}</span>
              {sent.includes(openBill.id) ? (
                <Badge tone="info" dot>
                  Payment sent · office confirming
                </Badge>
              ) : openBill.status === "overdue" || dueIn < 0 ? (
                <Badge tone="bad" dot>
                  Overdue
                </Badge>
              ) : (
                <Badge tone={dueIn <= 2 ? "warn" : "neutral"} dot>
                  {dueIn === 0 ? "Due today" : dueIn === 1 ? "Due tomorrow" : `Due ${fmtDate(openBill.due)}`}
                </Badge>
              )}
            </div>
            <p className="mt-4 text-[14px] text-ink-muted">{openBill.periodLabel}</p>
            <p className="mt-1 font-display text-[48px] font-medium leading-none tracking-[-0.05em] tabular">{money(owed(openBill))}</p>
            <p className="mt-2 text-[14px] text-ink-muted">
              Due {fmtDateYear(openBill.due)}
              {openBill.paid > 0 ? ` · ${money(openBill.paid)} already paid` : ""}
            </p>
            <ul className="mt-6 border-t border-line">
              {openBill.lines.map((l) => (
                <li key={l.id} className="flex items-baseline justify-between gap-4 border-b border-line py-3 text-[14px] last:border-0">
                  <span className="text-ink-soft">{l.label}</span>
                  <span className="font-mono tabular">{money(l.amount)}</span>
                </li>
              ))}
            </ul>
            {openBills.length > 1 ? (
              <p className="mt-4 rounded-xl bg-raised p-3 text-[13px] text-ink-soft">
                You have {openBills.length} open bills, {money(balance)} in all: {openBills.map((b) => `${b.number} (${money(owed(b))})`).join(", ")}.
              </p>
            ) : null}
          </Card>
        ) : (
          <Card className="lg:col-span-7">
            <EmptyState icon={<Check />} title="You're all paid up" body={family?.cadence === "monthly" ? "Your next bill shows up here at the start of the month." : "Your next bill shows up here on Monday."} />
          </Card>
        )}

        <Card className="lg:col-span-5">
          <CardHeader title="How to pay" subtitle={openBill ? `Zelle or Cash App. Put ${memo} in the memo so the office can match it.` : "Zelle or Cash App"} />
          <div className="mt-4 flex flex-col gap-2">
            {d.settings.zelle ? <PayRow icon={<span className="font-display text-[15px] font-medium">Z</span>} title="Zelle" value={d.settings.zelle} /> : null}
            {d.settings.cashApp ? <PayRow icon={<span className="font-display text-[15px] font-medium">$</span>} title="Cash App" value={d.settings.cashApp} /> : null}
          </div>
          {openBill && !alreadySent ? (
            <div className="mt-4">
              <p className="mb-2 text-[13px] text-ink-muted">Sent it? Tell the office so they can look out for it.</p>
              <div className="grid grid-cols-2 gap-2">
                <Button variant="ink" size="md" icon={<Send className="size-4" />} disabled={pending} onClick={() => void tellOffice("Zelle")}>
                  Sent by Zelle
                </Button>
                <Button variant="outline" size="md" icon={<Send className="size-4" />} disabled={pending} onClick={() => void tellOffice("Cash App")}>
                  Sent by Cash App
                </Button>
              </div>
            </div>
          ) : openBill ? (
            <p className="mt-4 rounded-xl bg-raised p-3 text-[13px] text-ink-soft">Thanks. The office marks it paid once it arrives, and you&apos;ll get a receipt by email.</p>
          ) : null}
        </Card>

        <Card flush className="lg:col-span-12">
          <div className="p-5 pb-2">
            <CardHeader title="Past bills" subtitle="Receipts for every payment" />
          </div>
          {!past.length ? <EmptyState icon={<FileText />} title="No past bills yet" body="Receipts for paid bills show up here." /> : null}
          <ul>
            {past.map((b) => {
              const pay = paymentsFor(b.id).at(0);
              const fee = b.lines.filter((l) => l.kind === "fee").reduce((n, l) => n + l.amount, 0);
              return (
                <li key={b.id} className="flex items-center gap-3 border-t border-line px-5 py-3.5">
                  <span className="grid size-9 shrink-0 place-items-center rounded-full bg-mint-soft text-good">
                    <Check className="size-4 stroke-[2.5]" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[15px] font-medium">{b.periodLabel}</span>
                    <span className="block truncate text-[13px] text-ink-muted">
                      {b.number} · {pay ? `${methodLabel[pay.method]} · ${fmtDate(pay.receivedAt.slice(0, 10))}` : `Paid · due ${fmtDate(b.due)}`}
                      {fee ? ` · includes ${money(fee)} in fees` : ""}
                    </span>
                  </span>
                  <span className="font-mono text-[14px] tabular">{money(b.total)}</span>
                  <button
                    type="button"
                    onClick={() => setReceipt(b)}
                    aria-label={`Receipt for ${b.number}`}
                    className="grid size-8 place-items-center rounded-lg text-ink-muted transition-colors hover:bg-raised hover:text-ink"
                  >
                    <FileText className="size-4" />
                  </button>
                </li>
              );
            })}
          </ul>
        </Card>
      </div>

      <Dialog
        open={Boolean(receipt)}
        onClose={() => setReceipt(null)}
        size="sm"
        icon={<FileText className="size-5" />}
        title={receipt ? `Receipt · ${receipt.number}` : ""}
        footer={
          <Button variant="outline" size="sm" icon={<Printer className="size-4" />} onClick={() => window.print()}>
            Print or save PDF
          </Button>
        }
      >
        {receipt ? (
          <div className="text-[14px]">
            <p className="font-medium">{d.settings.businessName}</p>
            <p className="text-ink-muted">{d.settings.address}</p>
            <div className="mt-4 grid grid-cols-2 gap-3 rounded-xl bg-raised p-3 text-[13px]">
              <div>
                <p className="text-ink-muted">Billed to</p>
                <p className="font-medium">{me?.name ?? d.me.name}</p>
                <p className="text-ink-muted">{[family?.address, family?.city].filter(Boolean).join(", ")}</p>
              </div>
              <div>
                <p className="text-ink-muted">Period</p>
                <p className="font-medium">{receipt.periodLabel}</p>
                <p className="text-ink-muted">{paymentsFor(receipt.id).length ? `Paid ${fmtDate(paymentsFor(receipt.id)[0].receivedAt.slice(0, 10))}` : `Due ${fmtDate(receipt.due)}`}</p>
              </div>
            </div>
            <ul className="mt-4">
              {receipt.lines.map((l) => (
                <li key={l.id} className="flex justify-between gap-4 border-b border-line py-2.5 text-[14px]">
                  <span className="text-ink-soft">{l.label}</span>
                  <span className="font-mono tabular">{money(l.amount)}</span>
                </li>
              ))}
              <li className="flex justify-between pt-3 font-medium">
                <span>Paid</span>
                <span className="font-mono tabular">{money(receipt.paid || receipt.total)}</span>
              </li>
            </ul>
          </div>
        ) : null}
      </Dialog>
    </>
  );
}

export function PayRow({ icon, title, value }: { icon: React.ReactNode; title: string; value: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="grid grid-cols-[40px_1fr_auto] items-center gap-x-3 rounded-2xl border border-line p-3">
      <span className="grid size-10 place-items-center rounded-xl bg-raised">{icon}</span>
      <span className="text-[15px] font-medium">{title}</span>
      <button
        type="button"
        onClick={() => {
          navigator.clipboard?.writeText(value).catch(() => {});
          setCopied(true);
          setTimeout(() => setCopied(false), 1600);
        }}
        className={cn("inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[13px] font-medium transition-colors", copied ? "text-good" : "text-ink-muted hover:bg-raised hover:text-ink")}
      >
        {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
        {copied ? "Copied" : "Copy"}
      </button>
      <span className="col-span-3 mt-2.5 rounded-xl bg-raised px-3 py-2 text-[14px] text-ink [overflow-wrap:anywhere]">
        {value.includes("@") ? (
          <>
            {value.slice(0, value.indexOf("@") + 1)}
            <wbr />
            {value.slice(value.indexOf("@") + 1)}
          </>
        ) : (
          value
        )}
      </span>
    </div>
  );
}
