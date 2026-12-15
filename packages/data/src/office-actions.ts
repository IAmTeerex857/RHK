"use server";

/*
 * Office flows that need more than one table or send email: accounts and invites, applications,
 * and bills. Each checks the caller's role first, then uses the secret key where Auth requires it.
 */

import { randomBytes } from "node:crypto";
import { refresh } from "next/cache";
import { APP_LABEL, APP_URL, ROLE_APP, type Role } from "./env";
import { declineEmail, feeRequestEmail, receiptEmail, sendEmail, setPasswordEmail } from "./email";
import { money } from "./format";
import { sendBillEmails } from "./bills";
import { requireSession, serviceClient } from "./server";
import type { Result } from "./actions";

/** Success: reload the page data on the screen that called the action, so lists update without a manual reload. */
function done<T>(r: T): T {
  refresh();
  return r;
}

const err = (e: unknown): { ok: false; message: string } => ({ ok: false, message: e instanceof Error ? e.message : "Something went wrong." });
const clean = (s: unknown) => String(s ?? "").trim();
const emailOk = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v);

/* ------------------------------------------------------------------ accounts */

async function passwordLink(email: string, role: Role, kind: "invite" | "reset") {
  const svc = serviceClient();
  const { data, error } = await svc.auth.admin.generateLink({ type: "recovery", email });
  if (error || !data.properties?.hashed_token) throw new Error("We couldn't make a password link. Try again.");
  const app = ROLE_APP[role];
  return `${APP_URL[app]}/set-password?token=${encodeURIComponent(data.properties.hashed_token)}${kind === "reset" ? "&type=reset" : ""}`;
}

async function sendPasswordEmail(profileId: string, kind: "invite" | "reset") {
  const svc = serviceClient();
  const { data: p } = await svc.from("profiles").select("id, name, email, role").eq("id", profileId).single();
  if (!p) throw new Error("No such person.");
  const link = await passwordLink(p.email, p.role, kind);
  await sendEmail(setPasswordEmail(p.email, p.name, link, APP_LABEL[ROLE_APP[p.role as Role]], kind));
  await svc.from("profiles").update({ invited_at: new Date().toISOString() }).eq("id", profileId);
}

/** Make a sign-in account (no password yet). Returns the new profile id. */
async function makeAccount(role: Role, name: string, email: string, phone: string): Promise<string> {
  const svc = serviceClient();
  const { data: existing } = await svc.from("profiles").select("id").ilike("email", email).maybeSingle();
  if (existing) throw new Error(`${email} already has an account.`);
  const { data, error } = await svc.auth.admin.createUser({ email, email_confirm: true, user_metadata: { name } });
  if (error || !data.user) throw new Error(error?.message.includes("already") ? `${email} already has an account.` : "We couldn't create the account.");
  const { error: pe } = await svc.from("profiles").insert({ id: data.user.id, role, name, email, phone });
  if (pe) {
    await svc.auth.admin.deleteUser(data.user.id);
    throw new Error("We couldn't create the account.");
  }
  return data.user.id;
}

export async function createStaff(input: { name: string; email: string; phone?: string; role: "owner" | "staff" }): Promise<Result> {
  try {
    await requireSession(["owner"]);
    const name = clean(input.name);
    const email = clean(input.email).toLowerCase();
    if (!name) return { ok: false, message: "Enter their name." };
    if (!emailOk(email)) return { ok: false, message: "Enter a valid email." };
    const id = await makeAccount(input.role, name, email, clean(input.phone));
    await sendPasswordEmail(id, "invite");
    return done({ ok: true, id });
  } catch (e) {
    return err(e);
  }
}

export async function createDriver(input: { name: string; email: string; phone: string; vanId?: string | null; licenseNumber?: string; licenseExpires?: string | null; status?: string }): Promise<Result> {
  try {
    await requireSession(["owner", "staff"]);
    const name = clean(input.name);
    const email = clean(input.email).toLowerCase();
    if (!name) return { ok: false, message: "Enter the driver's name." };
    if (!emailOk(email)) return { ok: false, message: "Enter a valid email." };
    const id = await makeAccount("driver", name, email, clean(input.phone));
    const svc = serviceClient();
    const { error } = await svc.from("drivers").insert({
      id,
      van_id: input.vanId || null,
      license_number: clean(input.licenseNumber),
      license_expires: input.licenseExpires || null,
      status: input.status || "active",
    });
    if (error) throw new Error("We couldn't save the driver.");
    await sendPasswordEmail(id, "invite");
    return done({ ok: true, id });
  } catch (e) {
    return err(e);
  }
}

/** Office sends a set-password link (first time) or a reset link. Owners only for office accounts. */
export async function sendPasswordLink(profileId: string, kind: "invite" | "reset"): Promise<Result> {
  try {
    const { session } = await requireSession(["owner", "staff"]);
    const svc = serviceClient();
    const { data: p } = await svc.from("profiles").select("role").eq("id", profileId).single();
    if (!p) return { ok: false, message: "No such person." };
    if ((p.role === "owner" || p.role === "staff") && session.role !== "owner") return { ok: false, message: "Only an owner can reset an office password." };
    await sendPasswordEmail(profileId, kind);
    return done({ ok: true });
  } catch (e) {
    return err(e);
  }
}

export async function setActive(profileId: string, active: boolean): Promise<Result> {
  try {
    const { session } = await requireSession(["owner", "staff"]);
    const svc = serviceClient();
    const { data: p } = await svc.from("profiles").select("role").eq("id", profileId).single();
    if (!p) return { ok: false, message: "No such person." };
    if ((p.role === "owner" || p.role === "staff") && session.role !== "owner") return { ok: false, message: "Only an owner can change office accounts." };
    if (profileId === session.userId) return { ok: false, message: "You can't turn off your own account." };
    if (!active && p.role === "owner") {
      const { count } = await svc.from("profiles").select("id", { count: "exact", head: true }).eq("role", "owner").eq("active", true);
      if ((count ?? 0) <= 1) return { ok: false, message: "There must always be at least one owner." };
    }
    await svc.from("profiles").update({ active }).eq("id", profileId);
    if (!active) await svc.from("verified_sessions").delete().eq("user_id", profileId);
    return done({ ok: true });
  } catch (e) {
    return err(e);
  }
}

export async function setOfficeRole(profileId: string, role: "owner" | "staff"): Promise<Result> {
  try {
    const { session } = await requireSession(["owner"]);
    const svc = serviceClient();
    if (role === "staff") {
      const { count } = await svc.from("profiles").select("id", { count: "exact", head: true }).eq("role", "owner").eq("active", true);
      if ((count ?? 0) <= 1 && profileId === session.userId) return { ok: false, message: "There must always be at least one owner." };
    }
    const { data: p } = await svc.from("profiles").select("role").eq("id", profileId).single();
    if (!p || !["owner", "staff"].includes(p.role)) return { ok: false, message: "Only office accounts have these roles." };
    await svc.from("profiles").update({ role }).eq("id", profileId);
    return done({ ok: true });
  } catch (e) {
    return err(e);
  }
}

export async function updateEmail(profileId: string, emailRaw: string): Promise<Result> {
  try {
    await requireSession(["owner", "staff"]);
    const email = clean(emailRaw).toLowerCase();
    if (!emailOk(email)) return { ok: false, message: "Enter a valid email." };
    const svc = serviceClient();
    const { error } = await svc.auth.admin.updateUserById(profileId, { email, email_confirm: true });
    if (error) return { ok: false, message: error.message.includes("already") ? "Another account uses that email." : "We couldn't change the email." };
    await svc.from("profiles").update({ email }).eq("id", profileId);
    return done({ ok: true });
  } catch (e) {
    return err(e);
  }
}

/* ------------------------------------------------------------------ families */

type GuardianInput = { name: string; email: string; phone: string; relationship?: string };

/** Adds a parent account to a family and emails them a link to set a password. */
async function addGuardianTo(familyId: string, g: GuardianInput, primary: boolean, invite: boolean) {
  const name = clean(g.name);
  const email = clean(g.email).toLowerCase();
  if (!name) throw new Error("Enter the parent's name.");
  if (!emailOk(email)) throw new Error("Enter a valid email for the parent.");
  const svc = serviceClient();
  const { data: existing } = await svc.from("profiles").select("id, role").ilike("email", email).maybeSingle();
  let id = existing?.id as string | undefined;
  if (existing && existing.role !== "parent") throw new Error(`${email} is already used by a ${existing.role} account.`);
  if (!id) id = await makeAccount("parent", name, email, clean(g.phone));
  const { error } = await svc.from("family_members").upsert({ family_id: familyId, profile_id: id, relationship: clean(g.relationship) || "Parent", is_primary: primary });
  if (error) throw new Error("We couldn't add the parent to the family.");
  if (invite && !existing) await sendPasswordEmail(id, "invite");
  return id;
}

export async function createFamily(input: {
  name: string;
  address: string;
  city: string;
  area?: string;
  cadence: "weekly" | "monthly";
  emergency?: { name?: string; relationship?: string; phone?: string };
  guardian: GuardianInput;
  invite: boolean;
}): Promise<Result> {
  try {
    await requireSession(["owner", "staff"]);
    if (!clean(input.name)) return { ok: false, message: "Enter the family name." };
    const svc = serviceClient();
    const { data: fam, error } = await svc
      .from("families")
      .insert({
        name: clean(input.name),
        address: clean(input.address),
        city: clean(input.city),
        area: clean(input.area),
        cadence: input.cadence,
        emergency_name: clean(input.emergency?.name),
        emergency_relationship: clean(input.emergency?.relationship),
        emergency_phone: clean(input.emergency?.phone),
      })
      .select("id")
      .single();
    if (error || !fam) return { ok: false, message: "We couldn't save the family." };
    try {
      await addGuardianTo(fam.id, input.guardian, true, input.invite);
    } catch (e) {
      await svc.from("families").delete().eq("id", fam.id);
      throw e;
    }
    return done({ ok: true, id: fam.id });
  } catch (e) {
    return err(e);
  }
}

export async function addGuardian(familyId: string, g: GuardianInput): Promise<Result> {
  try {
    await requireSession(["owner", "staff"]);
    const id = await addGuardianTo(familyId, g, false, true);
    return done({ ok: true, id });
  } catch (e) {
    return err(e);
  }
}

export async function removeGuardian(familyId: string, profileId: string): Promise<Result> {
  try {
    await requireSession(["owner", "staff"]);
    const svc = serviceClient();
    const { count } = await svc.from("family_members").select("profile_id", { count: "exact", head: true }).eq("family_id", familyId);
    if ((count ?? 0) <= 1) return { ok: false, message: "A family needs at least one parent on the account." };
    await svc.from("family_members").delete().eq("family_id", familyId).eq("profile_id", profileId);
    const { count: left } = await svc.from("family_members").select("profile_id", { count: "exact", head: true }).eq("profile_id", profileId);
    if (!left) await svc.from("profiles").update({ active: false }).eq("id", profileId);
    return done({ ok: true });
  } catch (e) {
    return err(e);
  }
}

/* ------------------------------------------------------------------ applications */

export async function confirmRoute(applicationId: string, routeId: string | null, notes?: string): Promise<Result> {
  try {
    const { sb } = await requireSession(["owner", "staff"]);
    const { data: a } = await sb.from("applications").select("*").eq("id", applicationId).single();
    if (!a) return { ok: false, message: "No such application." };
    const token = a.fee_token ?? randomBytes(18).toString("base64url");
    const { error } = await sb
      .from("applications")
      .update({ status: "route_confirmed", route_suggestion: routeId, fee_token: token, fee_requested_at: new Date().toISOString(), ...(notes !== undefined ? { office_notes: notes } : {}) })
      .eq("id", applicationId);
    if (error) return { ok: false, message: "We couldn't update the application." };
    const { data: s } = await sb.from("settings").select("fee_application").eq("id", 1).single();
    await sendEmail(feeRequestEmail(a.parent_email, a.parent_name, a.child_name.split(" ")[0], `${APP_URL.parents}/fee/${token}`, money(Number(s?.fee_application ?? 25), true)));
    return done({ ok: true });
  } catch (e) {
    return err(e);
  }
}

export async function resendFeeLink(applicationId: string): Promise<Result> {
  try {
    const { sb } = await requireSession(["owner", "staff"]);
    const { data: a } = await sb.from("applications").select("*").eq("id", applicationId).single();
    if (!a?.fee_token) return { ok: false, message: "Confirm a route first." };
    const { data: s } = await sb.from("settings").select("fee_application").eq("id", 1).single();
    await sendEmail(feeRequestEmail(a.parent_email, a.parent_name, a.child_name.split(" ")[0], `${APP_URL.parents}/fee/${a.fee_token}`, money(Number(s?.fee_application ?? 25), true)));
    await sb.from("applications").update({ fee_requested_at: new Date().toISOString() }).eq("id", applicationId);
    return done({ ok: true });
  } catch (e) {
    return err(e);
  }
}

/** The $25 came in by Zelle, Cash App or cash. Owner only (money). */
export async function markFeePaid(applicationId: string, method: "zelle" | "cash_app" | "cash", reference: string): Promise<Result> {
  try {
    const { sb, session } = await requireSession(["owner"]);
    const { data: a } = await sb.from("applications").select("id, status").eq("id", applicationId).single();
    if (!a) return { ok: false, message: "No such application." };
    const { data: s } = await sb.from("settings").select("fee_application").eq("id", 1).single();
    const { error } = await sb.from("payments").insert({ application_id: applicationId, method, amount: Number(s?.fee_application ?? 25), reference: clean(reference), recorded_by: session.userId });
    if (error) return { ok: false, message: "We couldn't record the payment." };
    await sb.from("applications").update({ status: "fee_paid", fee_paid_at: new Date().toISOString(), fee_method: method }).eq("id", applicationId);
    return done({ ok: true });
  } catch (e) {
    return err(e);
  }
}

export async function declineApplication(applicationId: string, reason: string): Promise<Result> {
  try {
    const { sb } = await requireSession(["owner", "staff"]);
    if (!clean(reason)) return { ok: false, message: "Write a short reason for the record." };
    const { data: a } = await sb.from("applications").select("parent_email, parent_name, child_name").eq("id", applicationId).single();
    const { error } = await sb.from("applications").update({ status: "declined", decline_reason: clean(reason) }).eq("id", applicationId);
    if (error || !a) return { ok: false, message: "We couldn't update the application." };
    await sendEmail(declineEmail(a.parent_email, a.parent_name, a.child_name.split(" ")[0], clean(reason)));
    return done({ ok: true });
  } catch (e) {
    return err(e);
  }
}

/**
 * Approve: makes (or reuses) the family and the parent's account, adds the child, and emails the parent
 * a link to set their password. Price is set here by an owner, or later.
 */
export async function approveApplication(
  applicationId: string,
  input: {
    familyId?: string | null;
    familyName: string;
    cadence: "weekly" | "monthly";
    first: string;
    last: string;
    schoolId: string | null;
    service: "both" | "am" | "pm";
    days: string[];
    amRouteId?: string | null;
    pmRouteId?: string | null;
    price?: number | null;
    priceNote?: string;
    startDate?: string | null;
  },
): Promise<Result> {
  try {
    const { sb, session } = await requireSession(["owner", "staff"]);
    const svc = serviceClient();
    const { data: a } = await sb.from("applications").select("*").eq("id", applicationId).single();
    if (!a) return { ok: false, message: "No such application." };
    if (a.status === "approved") return { ok: false, message: "Already approved." };
    if (!clean(input.first) || !clean(input.last)) return { ok: false, message: "Enter the child's first and last name." };
    if (!input.days.length) return { ok: false, message: "Choose at least one day." };

    let familyId = input.familyId ?? null;
    if (!familyId) {
      const { data: fam, error } = await svc
        .from("families")
        .insert({
          name: clean(input.familyName) || clean(input.last),
          address: a.address,
          city: a.city,
          cadence: input.cadence,
          emergency_name: clean(a.emergency?.name),
          emergency_phone: clean(a.emergency?.phone),
        })
        .select("id")
        .single();
      if (error || !fam) return { ok: false, message: "We couldn't make the family." };
      familyId = fam.id as string;
      try {
        await addGuardianTo(familyId, { name: a.parent_name, email: a.parent_email, phone: a.parent_phone }, true, true);
      } catch (e) {
        await svc.from("families").delete().eq("id", familyId);
        throw e;
      }
    }

    const { data: child, error: ce } = await svc
      .from("children")
      .insert({
        family_id: familyId,
        first: clean(input.first),
        last: clean(input.last),
        age: a.child_age,
        grade: a.child_grade,
        school_id: input.schoolId,
        teacher: a.teacher,
        medical: a.medical ?? "",
        service: input.service,
        days: input.days,
        am_route_id: input.service !== "pm" ? input.amRouteId || null : null,
        pm_route_id: input.service !== "am" ? input.pmRouteId || null : null,
        start_date: input.startDate || a.start_date,
        status: "active",
      })
      .select("id")
      .single();
    if (ce || !child) return { ok: false, message: "We couldn't add the child." };
    if (session.role === "owner" && input.price != null) {
      await svc.from("child_prices").upsert({ child_id: child.id, price: input.price, note: clean(input.priceNote) });
    }
    await svc.from("applications").update({ status: "approved", family_id: familyId, child_id: child.id }).eq("id", applicationId);
    return done({ ok: true, id: familyId });
  } catch (e) {
    return err(e);
  }
}

/* ------------------------------------------------------------------ bills */

/** Email bills (or reminders) to every parent on each family. Owner only. */
export async function emailBills(invoiceIds: string[], reminder?: "before" | "due" | "overdue"): Promise<Result<{ sent: number }>> {
  try {
    const { sb, session } = await requireSession(["owner"]);
    return done({ ok: true, data: { sent: await sendBillEmails(sb, invoiceIds, reminder, session.userId) } });
  } catch (e) {
    return err(e);
  }
}

/** Make this period's bills now (normally automatic), then email them. Owner only. */
export async function generateBillsNow(cadence: "weekly" | "monthly", start: string): Promise<Result<{ made: number }>> {
  try {
    const { sb, session } = await requireSession(["owner"]);
    const before = new Date().toISOString();
    const { data, error } = await sb.rpc("generate_bills", { p_cadence: cadence, p_start: start });
    if (error) return { ok: false, message: error.message };
    const { data: fresh } = await sb.from("invoices").select("id").gte("created_at", before);
    await sendBillEmails(sb, (fresh ?? []).map((r) => r.id as string), undefined, session.userId);
    return done({ ok: true, data: { made: Number(data ?? 0) } });
  } catch (e) {
    return err(e);
  }
}

/* ------------------------------------------------------------------ spreadsheet import */

type ImportRow = Record<string, string>;
const DAY_WORDS: Record<string, string> = { mon: "mon", monday: "mon", tue: "tue", tues: "tue", tuesday: "tue", wed: "wed", wednesday: "wed", thu: "thu", thur: "thu", thurs: "thu", thursday: "thu", fri: "fri", friday: "fri" };

/**
 * Existing families from a spreadsheet (one row per child). Rows with the same parent email become one
 * family. Imported families skip the application and the fee. Returns counts and the rows that failed.
 */
export async function importFamilies(rows: ImportRow[], invite: boolean): Promise<Result<{ families: number; children: number; failed: { row: number; reason: string }[] }>> {
  try {
    const { session } = await requireSession(["owner", "staff"]);
    const svc = serviceClient();
    const { data: schools } = await svc.from("schools").select("id, name, short");
    const findSchool = (name: string) => {
      const n = name.trim().toLowerCase();
      if (!n) return null;
      return (schools ?? []).find((s) => s.name.toLowerCase() === n || s.short.toLowerCase() === n)?.id ?? null;
    };
    const failed: { row: number; reason: string }[] = [];
    const famByEmail = new Map<string, string>();
    let families = 0;
    let children = 0;
    for (let i = 0; i < rows.length; i++) {
      const r = Object.fromEntries(Object.entries(rows[i]).map(([k, v]) => [k.trim().toLowerCase(), String(v ?? "").trim()]));
      const line = i + 2;
      const email = (r.parent_email ?? "").toLowerCase();
      if (!r.parent_name || !emailOk(email)) {
        failed.push({ row: line, reason: "Parent name or email missing" });
        continue;
      }
      if (!r.child_first || !r.child_last) {
        failed.push({ row: line, reason: "Child's first or last name missing" });
        continue;
      }
      try {
        let familyId = famByEmail.get(email);
        if (!familyId) {
          const { data: existing } = await svc.from("profiles").select("id, family_members(family_id)").ilike("email", email).maybeSingle();
          familyId = (existing?.family_members as { family_id: string }[] | undefined)?.[0]?.family_id;
          if (!familyId) {
            const [street, ...rest] = (r.address ?? "").split(",");
            const { data: fam, error } = await svc
              .from("families")
              .insert({ name: r.parent_name.split(" ").slice(-1)[0], address: street?.trim() ?? "", city: rest.join(",").trim(), cadence: r.plan === "monthly" ? "monthly" : "weekly" })
              .select("id")
              .single();
            if (error || !fam) throw new Error("Couldn't save the family");
            familyId = fam.id as string;
            await addGuardianTo(familyId, { name: r.parent_name, email, phone: r.parent_phone ?? "" }, true, invite);
            families++;
          }
          famByEmail.set(email, familyId);
        }
        const service = ["both", "am", "pm"].includes(r.service) ? r.service : "both";
        const days = (r.days || "mon tue wed thu fri")
          .toLowerCase()
          .split(/[\s,;/]+/)
          .map((w) => DAY_WORDS[w])
          .filter(Boolean);
        const { data: child, error: ce } = await svc
          .from("children")
          .insert({
            family_id: familyId,
            first: r.child_first,
            last: r.child_last,
            age: Number(r.age) || null,
            grade: r.grade ?? "",
            school_id: findSchool(r.school ?? ""),
            service,
            days: days.length ? [...new Set(days)] : ["mon", "tue", "wed", "thu", "fri"],
            status: "active",
          })
          .select("id")
          .single();
        if (ce || !child) throw new Error("Couldn't save the child");
        if (session.role === "owner" && Number(r.price) > 0) await svc.from("child_prices").upsert({ child_id: child.id, price: Number(r.price), note: r.price_note ?? "" });
        children++;
      } catch (e) {
        failed.push({ row: line, reason: e instanceof Error ? e.message : "Couldn't import" });
      }
    }
    return done({ ok: true, data: { families, children, failed } });
  } catch (e) {
    return err(e);
  }
}

/* ------------------------------------------------------------------ route stops */

export type StopInput = {
  id?: string;
  kind: "school" | "home" | "satellite";
  label: string;
  address: string;
  time: string | null;
  schoolId?: string | null;
  satelliteId?: string | null;
  familyId?: string | null;
  lat?: number | null;
  lng?: number | null;
  childIds: string[];
};

/** Replace a route's stops (order = array order) and who gets on or off at each. */
export async function saveRouteStops(routeId: string, stops: StopInput[]): Promise<Result> {
  try {
    const { sb } = await requireSession(["owner", "staff"]);
    const { geocode } = await import("./geo");
    const { data: existing } = await sb.from("route_stops").select("id, address, lat, lng").eq("route_id", routeId);
    const keep = new Set(stops.map((s) => s.id).filter(Boolean));
    const gone = (existing ?? []).filter((s) => !keep.has(s.id)).map((s) => s.id as string);
    if (gone.length) {
      const { error } = await sb.from("route_stops").delete().in("id", gone);
      if (error) return { ok: false, message: "We couldn't remove a stop. It may be in today's run." };
    }
    const known = new Map((existing ?? []).map((s) => [s.id as string, s]));
    for (let i = 0; i < stops.length; i++) {
      const s = stops[i];
      let lat = s.lat ?? null;
      let lng = s.lng ?? null;
      const prev = s.id ? known.get(s.id) : undefined;
      if ((lat == null || lng == null || (prev && prev.address !== s.address)) && s.address) {
        const hit = await geocode(s.address);
        lat = hit?.lat ?? null;
        lng = hit?.lng ?? null;
      }
      const row = {
        route_id: routeId,
        position: i,
        kind: s.kind,
        label: clean(s.label) || "Stop",
        address: clean(s.address),
        time: s.time || null,
        school_id: s.schoolId || null,
        satellite_id: s.satelliteId || null,
        family_id: s.familyId || null,
        lat,
        lng,
      };
      const res = s.id ? await sb.from("route_stops").update(row).eq("id", s.id).select("id").single() : await sb.from("route_stops").insert(row).select("id").single();
      if (res.error || !res.data) return { ok: false, message: "We couldn't save the stops." };
      const stopId = res.data.id as string;
      await sb.from("route_stop_children").delete().eq("stop_id", stopId);
      if (s.childIds.length) {
        const { error } = await sb.from("route_stop_children").insert(s.childIds.map((c) => ({ stop_id: stopId, child_id: c })));
        if (error) return { ok: false, message: "We couldn't save who rides from a stop." };
      }
    }
    return done({ ok: true });
  } catch (e) {
    return err(e);
  }
}

/* ------------------------------------------------------------------ payments */

/** Log a Zelle, Cash App or cash payment against a bill and email the family a receipt. Owner only. */
export async function recordPayment(invoiceId: string, method: "zelle" | "cash_app" | "cash", amount: number, reference: string): Promise<Result> {
  try {
    const { sb, session } = await requireSession(["owner"]);
    if (!(amount > 0)) return { ok: false, message: "Enter the amount received." };
    const { data: inv } = await sb.from("invoices").select("*").eq("id", invoiceId).single();
    if (!inv) return { ok: false, message: "No such bill." };
    const { error } = await sb.from("payments").insert({ invoice_id: invoiceId, family_id: inv.family_id, method, amount, reference: clean(reference), recorded_by: session.userId });
    if (error) return { ok: false, message: "We couldn't record the payment." };
    const { data: after } = await sb.from("invoices").select("total, paid").eq("id", invoiceId).single();
    const { data: s } = await sb.from("settings").select("business_name, address").eq("id", 1).single();
    const { guardiansOf } = await import("./bills");
    const label = { zelle: "Zelle", cash_app: "Cash App", cash: "Cash" }[method];
    for (const g of await guardiansOf(inv.family_id)) {
      await sendEmail(receiptEmail(g.email, g.name, money(amount), label, inv.number, inv.period_label, money(Math.max(0, Number(after?.total ?? 0) - Number(after?.paid ?? 0))), s?.business_name ?? "", s?.address ?? ""));
    }
    return done({ ok: true });
  } catch (e) {
    return err(e);
  }
}

/* ------------------------------------------------------------------ announcements */

/** Send an announcement: in the app for everyone in the audience, and by email. */
export async function sendAnnouncement(title: string, body: string, kind: string, value: string, label: string): Promise<Result<{ reach: number }>> {
  try {
    const { sb } = await requireSession(["owner", "staff"]);
    if (!clean(title) || !clean(body)) return { ok: false, message: "Add a title and a message." };
    const { data, error } = await sb.rpc("send_announcement", { p_title: clean(title), p_body: clean(body), p_kind: kind, p_value: value, p_label: label });
    if (error) return { ok: false, message: error.message };
    const id = (data as { id: string; reach: number }).id;
    const svc = serviceClient();
    const { data: rec } = await svc.from("announcement_recipients").select("profiles(name, email)").eq("announcement_id", id);
    const { announcementEmail } = await import("./email");
    for (const r of (rec ?? []) as unknown as { profiles: { name: string; email: string } | null }[]) {
      if (r.profiles?.email) await sendEmail(announcementEmail(r.profiles.email, r.profiles.name, clean(title), clean(body)));
    }
    return done({ ok: true, data: { reach: (data as { reach: number }).reach } });
  } catch (e) {
    return err(e);
  }
}
