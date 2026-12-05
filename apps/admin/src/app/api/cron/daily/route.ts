/*
 * The daily email job. Vercel Cron calls this once a morning (see vercel.json), after the database
 * has made the week's bills and marked late ones overdue. It emails:
 *   - bills made in the last three days that haven't been emailed yet
 *   - a reminder two days before the due date
 *   - a reminder on the due date
 *   - a past-due reminder once a week until the bill is paid
 * Each email is logged in reminders_sent, so running it twice in a day sends nothing new.
 */

import { addDays, todayISO } from "@rhk/data";
import { sendBillEmails } from "@rhk/data/bills";
import { serviceClient } from "@rhk/data/server";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

type Inv = { id: string; status: string; issued: string; due: string };
type Sent = { invoice_id: string; kind: string; sent_at: string };

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return Response.json({ ok: false }, { status: 401 });
  }

  const svc = serviceClient();
  const today = todayISO();
  const { data: invs, error } = await svc.from("invoices").select("id, status, issued, due").in("status", ["open", "partial", "overdue"]);
  if (error) return Response.json({ ok: false, message: error.message }, { status: 500 });
  const open = (invs ?? []) as Inv[];
  const { data: log } = open.length ? await svc.from("reminders_sent").select("invoice_id, kind, sent_at").in("invoice_id", open.map((i) => i.id)) : { data: [] };
  const sent = (log ?? []) as Sent[];
  const has = (id: string, kind: string) => sent.some((s) => s.invoice_id === id && s.kind === kind);
  const weekAgo = new Date(Date.now() - 6.5 * 86_400_000).toISOString();

  const issued = open.filter((i) => i.issued >= addDays(today, -3) && !has(i.id, "issued"));
  const issuedIds = new Set(issued.map((i) => i.id));
  const before = open.filter((i) => i.due === addDays(today, 2) && !has(i.id, "before") && !issuedIds.has(i.id));
  const due = open.filter((i) => i.due === today && !has(i.id, "due") && !issuedIds.has(i.id));
  const overdue = open.filter((i) => i.due < today && !sent.some((s) => s.invoice_id === i.id && s.kind === "overdue" && s.sent_at > weekAgo));

  const counts: Record<string, number> = {};
  const failures: string[] = [];
  for (const [kind, list] of [
    ["issued", issued],
    ["before", before],
    ["due", due],
    ["overdue", overdue],
  ] as const) {
    try {
      counts[kind] = await sendBillEmails(svc, list.map((i) => i.id), kind === "issued" ? undefined : kind, null);
    } catch (e) {
      failures.push(`${kind}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  return Response.json({ ok: failures.length === 0, date: today, emails: counts, failures }, { status: failures.length ? 500 : 200 });
}
