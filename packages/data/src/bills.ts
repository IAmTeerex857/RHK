/* Bill emails, shared by the owner's "send" button and the daily job. Server-only (not an action). */

import type { SupabaseClient } from "@supabase/supabase-js";
import { APP_URL } from "./env";
import { billEmail, sendEmail } from "./email";
import { fmtDay, money } from "./format";
import { serviceClient } from "./server";

export async function guardiansOf(familyId: string) {
  const svc = serviceClient();
  const { data } = await svc.from("family_members").select("profiles(name, email, active)").eq("family_id", familyId);
  return ((data ?? []) as unknown as { profiles: { name: string; email: string; active: boolean } | null }[]).map((r) => r.profiles).filter((p): p is { name: string; email: string; active: boolean } => Boolean(p?.active));
}

/** Shared by the owner's button and the daily job. `sb` must be able to read the invoices. */
export async function sendBillEmails(
  sb: SupabaseClient,
  invoiceIds: string[],
  reminder: "before" | "due" | "overdue" | undefined,
  by: string | null,
): Promise<number> {
  if (!invoiceIds.length) return 0;
  const { data: invs } = await sb.from("invoices").select("*").in("id", invoiceIds);
  const { data: s } = await sb.from("settings").select("zelle, cash_app").eq("id", 1).single();
  let sent = 0;
  for (const inv of invs ?? []) {
    if (inv.status === "paid" || inv.status === "void") continue;
    const owed = Math.max(0, Number(inv.total) - Number(inv.paid));
    for (const g of await guardiansOf(inv.family_id)) {
      await sendEmail(billEmail(g.email, g.name, inv.period_label, money(owed), fmtDay(inv.due), `${APP_URL.parents}/bills`, s?.zelle ?? "", s?.cash_app ?? "", reminder));
      sent++;
    }
    await serviceClient().from("reminders_sent").insert({ invoice_id: inv.id, kind: reminder ?? "issued", sent_by: by });
  }
  return sent;
}

