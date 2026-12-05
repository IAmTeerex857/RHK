"use server";

/*
 * Actions for people without an account: the application-fee page. They use the secret key, so
 * each one finds its row by an unguessable token and returns only what that page shows.
 */

import { serviceClient } from "./server";

export type FeeApplication = {
  ref: string;
  status: "submitted" | "route_confirmed" | "fee_paid" | "approved" | "declined";
  parentFirst: string;
  child: string;
  grade: string;
  school: string;
  route: string | null;
  amDays: string[];
  pmDays: string[];
  startDate: string | null;
  feePaidAt: string | null;
  fee: number;
  zelle: string;
  cashApp: string;
  officePhone: string;
};

const TOKEN = /^[A-Za-z0-9_-]{16,64}$/;

export async function loadFeeApplication(token: string): Promise<FeeApplication | null> {
  if (!TOKEN.test(token)) return null;
  const svc = serviceClient();
  const { data: a } = await svc
    .from("applications")
    .select("ref, status, parent_name, child_name, child_grade, school_name, school_id, route_suggestion, am_days, pm_days, start_date, fee_requested_at, fee_paid_at, schools(name), routes(name)")
    .eq("fee_token", token)
    .maybeSingle();
  if (!a || !a.fee_requested_at || a.status === "declined") return null;
  const { data: s } = await svc.from("settings").select("fee_application, zelle, cash_app, office_phone").eq("id", 1).single();
  const one = <T,>(v: T | T[] | null) => (Array.isArray(v) ? (v[0] ?? null) : v);
  const school = one(a.schools as { name: string } | { name: string }[] | null);
  const route = one(a.routes as { name: string } | { name: string }[] | null);
  return {
    ref: a.ref,
    status: a.status,
    parentFirst: String(a.parent_name).split(" ")[0],
    child: a.child_name,
    grade: a.child_grade ?? "",
    school: school?.name ?? a.school_name ?? "",
    route: route?.name ? route.name.split(" · ")[0] : null,
    amDays: a.am_days ?? [],
    pmDays: a.pm_days ?? [],
    startDate: a.start_date,
    feePaidAt: a.fee_paid_at,
    fee: Number(s?.fee_application ?? 25),
    zelle: s?.zelle ?? "",
    cashApp: s?.cash_app ?? "",
    officePhone: s?.office_phone || "(404) 427-6780",
  };
}

/** The family says they sent the fee. Tells the office once per hour at most; the office still marks it paid. */
export async function reportFeeSent(token: string): Promise<{ ok: boolean }> {
  if (!TOKEN.test(token)) return { ok: false };
  const svc = serviceClient();
  const { data: a } = await svc.from("applications").select("id, ref, status, parent_name, child_name").eq("fee_token", token).maybeSingle();
  if (!a || a.status !== "route_confirmed") return { ok: false };
  const href = `/applications/${a.id}`;
  const since = new Date(Date.now() - 3_600_000).toISOString();
  const { count } = await svc.from("notifications").select("id", { count: "exact", head: true }).eq("href", href).like("title", "%sent the application fee%").gte("created_at", since);
  if (count) return { ok: true };
  const { data: office } = await svc.from("profiles").select("id").in("role", ["owner", "staff"]).eq("active", true);
  await svc.from("notifications").insert(
    (office ?? []).map((p) => ({
      profile_id: p.id,
      title: `${a.parent_name} sent the application fee`,
      body: `${a.child_name} · ${a.ref}. Check Zelle or Cash App for it, then mark it paid.`,
      tone: "info",
      href,
    })),
  );
  return { ok: true };
}
