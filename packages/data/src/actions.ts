"use server";

/*
 * Small, general server actions used by every app. They run as the signed-in person, so row-level
 * security and the database functions decide what is allowed; the allowlists below only keep the
 * surface small.
 */

import { refresh } from "next/cache";
import { requireSession } from "./server";

export type Result<T = unknown> = { ok: true; data?: T; id?: string } | { ok: false; message: string };

const TABLES = new Set([
  "settings",
  "schools",
  "satellite_stops",
  "vans",
  "van_service",
  "drivers",
  "families",
  "family_members",
  "children",
  "child_prices",
  "routes",
  "route_stops",
  "route_stop_children",
  "applications",
  "change_requests",
  "absences",
  "programs",
  "program_children",
  "program_vans",
  "invoices",
  "invoice_lines",
  "payments",
  "reminders_sent",
  "incidents",
  "incident_events",
  "courses",
  "time_off",
  "notification_prefs",
  "push_subscriptions",
  "profiles",
  "runs",
]);

/** Reads, GPS pings and mark-as-read calls: these don't reload the page (they run often or change nothing on screen). */
const QUIET_RPCS = new Set(["run_location", "run_app_state", "my_ride_history", "my_ride_progress", "driver_receivers", "mark_announcement_read", "mark_conversation_read", "mark_notifications_read"]);

/** Success: reload the page data on the screen that called the action, so lists update without a manual reload. */
function done<T>(r: T): T {
  refresh();
  return r;
}

const RPCS = new Set([
  "report_absence",
  "cancel_absence",
  "request_change",
  "add_approved_adult",
  "remove_approved_adult",
  "set_child_notes",
  "set_child_photo",
  "set_my_photo",
  "set_my_phone",
  "send_message",
  "mark_conversation_read",
  "mark_announcement_read",
  "mark_notifications_read",
  "send_announcement",
  "driver_receivers",
  "prepare_today",
  "run_clock_in",
  "run_pretrip",
  "run_start",
  "run_location",
  "run_app_state",
  "run_arrive",
  "run_depart",
  "run_child",
  "run_late",
  "run_finish",
  "run_clock_out",
  "report_incident",
  "complete_course",
  "request_time_off",
  "cancel_time_off",
  "generate_bills",
  "touch_last_active",
]);

/** Turn database errors into something a person can act on. */
function friendly(e: { message?: string; code?: string } | null | undefined) {
  const m = e?.message ?? "Something went wrong.";
  if (e?.code === "42501" || /row-level security|permission denied/i.test(m)) return "You don't have access to do that.";
  if (e?.code === "23505") return "That already exists.";
  if (e?.code === "23503") return "Something this depends on is missing or still in use.";
  if (e?.code === "23514") return "One of the values isn't allowed.";
  if (e?.code === "22P02") return "One of the values isn't in the right format.";
  return m.replace(/^.*?ERROR:\s*/, "");
}

export async function save(table: string, values: Record<string, unknown>, id?: string): Promise<Result> {
  if (!TABLES.has(table)) return { ok: false, message: "Not allowed." };
  try {
    const { sb } = await requireSession();
    const q = id ? sb.from(table).update(values).eq("id", id).select("*").maybeSingle() : sb.from(table).insert(values).select("*").maybeSingle();
    const { data, error } = await q;
    if (error) return { ok: false, message: friendly(error) };
    if (id && !data) return { ok: false, message: "You don't have access to change that." };
    return done({ ok: true, data, id: (data as { id?: string } | null)?.id });
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : "Something went wrong." };
  }
}

/** Insert or update on a natural key (e.g. child_prices by child_id). */
export async function upsert(table: string, values: Record<string, unknown> | Record<string, unknown>[], onConflict: string): Promise<Result> {
  if (!TABLES.has(table)) return { ok: false, message: "Not allowed." };
  try {
    const { sb } = await requireSession();
    const { error } = await sb.from(table).upsert(values, { onConflict });
    return error ? { ok: false, message: friendly(error) } : done({ ok: true });
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : "Something went wrong." };
  }
}

export async function remove(table: string, match: Record<string, string>): Promise<Result> {
  if (!TABLES.has(table) || !Object.keys(match).length) return { ok: false, message: "Not allowed." };
  try {
    const { sb } = await requireSession();
    let q = sb.from(table).delete();
    for (const [k, v] of Object.entries(match)) q = q.eq(k, v);
    const { error } = await q;
    return error ? { ok: false, message: friendly(error) } : done({ ok: true });
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : "Something went wrong." };
  }
}

export async function rpc<T = unknown>(name: string, args: Record<string, unknown> = {}): Promise<Result<T>> {
  if (!RPCS.has(name)) return { ok: false, message: "Not allowed." };
  try {
    const { sb } = await requireSession();
    const { data, error } = await sb.rpc(name, args);
    if (error) return { ok: false, message: friendly(error) };
    const out = { ok: true as const, data: data as T };
    return QUIET_RPCS.has(name) ? out : done(out);
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : "Something went wrong." };
  }
}
