/* Formatting and date helpers shared by all apps. Everything is shown in America/New_York. */

import type { PaymentMethod, Service, Weekday } from "./types";

export const TZ = "America/New_York";

const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const usd0 = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });

/** $142.50, or $3,415 with `whole` (whole only drops cents when there are none). */
export const money = (n: number, whole = false) => (whole && Number.isInteger(n) ? usd0 : usd).format(n);

export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export const initials = (name: string) =>
  name
    .split(/\s+/)
    .map((p) => p[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();

export const WEEKDAYS: Weekday[] = ["mon", "tue", "wed", "thu", "fri"];
export const weekdayShort = { mon: "Mon", tue: "Tue", wed: "Wed", thu: "Thu", fri: "Fri" } as const;
export const weekdayLong = { mon: "Monday", tue: "Tuesday", wed: "Wednesday", thu: "Thursday", fri: "Friday" } as const;

export const serviceLabel: Record<Service, string> = { both: "Before and after school", pm: "After school only", am: "Before school only" };
export const methodLabel: Record<PaymentMethod, string> = { zelle: "Zelle", cash_app: "Cash App", cash: "Cash", card: "Card" };
export const slotLabel = { am: "Morning", pm: "Afternoon" } as const;

/** "Maya", "Maya and Eli", "Maya, Eli and Zoe" */
export const joinNames = (names: string[]) => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`);

/* ------------------------------------------------------------------ dates (ISO in, words out) */

/** Today's date in New York as YYYY-MM-DD. */
export function todayISO(now = new Date()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

/** A date-only ISO string as a Date at noon UTC (safe from time-zone shifts). */
const d = (iso: string) => new Date(`${iso.slice(0, 10)}T12:00:00Z`);

export function addDays(iso: string, n: number) {
  const x = d(iso);
  x.setUTCDate(x.getUTCDate() + n);
  return x.toISOString().slice(0, 10);
}

export const daysBetween = (from: string, to: string) => Math.round((d(to).getTime() - d(from).getTime()) / 86_400_000);

export function weekdayOf(iso: string): Weekday | null {
  const n = d(iso).getUTCDay();
  return n >= 1 && n <= 5 ? WEEKDAYS[n - 1] : null;
}

/** "Nov 20" */
export const fmtDate = (iso: string | null | undefined) => (iso ? d(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" }) : "");
/** "Fri, Nov 20" */
export const fmtDay = (iso: string | null | undefined) => (iso ? d(iso).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" }) : "");
/** "Friday, November 20" */
export const fmtDayLong = (iso: string | null | undefined) => (iso ? d(iso).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" }) : "");
/** "Nov 20, 2026" */
export const fmtDateYear = (iso: string | null | undefined) => (iso ? d(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" }) : "");

/** A timestamp's time in New York: "3:24 PM" */
export const fmtTime = (ts: string | null | undefined) => (ts ? new Date(ts).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: TZ }) : "");

/** A timestamp as "Nov 20, 3:24 PM", or "3:24 PM" when it's today. */
export function fmtWhen(ts: string | null | undefined) {
  if (!ts) return "";
  const t = new Date(ts);
  if (todayISO(t) === todayISO()) return fmtTime(ts);
  return `${t.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: TZ })}, ${fmtTime(ts)}`;
}

/** The New York date (YYYY-MM-DD) of a timestamp. */
export const dateOf = (ts: string) => todayISO(new Date(ts));

/** A wall-clock time "14:30" or "14:30:00" as "2:30 PM". */
export function fmtClock(hhmm: string | null | undefined) {
  if (!hhmm) return "";
  const [h, m] = hhmm.split(":").map(Number);
  const ap = h >= 12 ? "PM" : "AM";
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${ap}`;
}

/** "just now", "5 min ago", "2 h ago", then the date. */
export function ago(ts: string | null | undefined, now = Date.now()) {
  if (!ts) return "";
  const s = Math.max(0, Math.round((now - new Date(ts).getTime()) / 1000));
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return fmtWhen(ts);
}

/** Hours between two timestamps, one decimal. */
export const hoursBetween = (a: string, b: string | null) => (b ? Math.round(((new Date(b).getTime() - new Date(a).getTime()) / 3_600_000) * 10) / 10 : 0);

/** Monday (YYYY-MM-DD) of the week holding `iso`. */
export function mondayOf(iso: string) {
  const n = d(iso).getUTCDay() || 7;
  return addDays(iso, 1 - n);
}

/** "Good morning" etc. by the New York clock. */
export function greeting(now = new Date()) {
  const h = Number(new Intl.DateTimeFormat("en-US", { hour: "numeric", hourCycle: "h23", timeZone: TZ }).format(now));
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}

/** A US number as (470) 555-0142; anything that isn't 10 digits comes back as typed. */
export function fmtPhone(s: string | null | undefined) {
  const n = (s ?? "").replace(/\D/g, "").replace(/^1(?=\d{10}$)/, "");
  return n.length === 10 ? `(${n.slice(0, 3)}) ${n.slice(3, 6)}-${n.slice(6)}` : (s ?? "");
}

/** What the office sees when a running van stops reporting: null while all is well. */
export function runSignal(r: { status: string; quietAlertedAt: string | null; appLeftAlertedAt: string | null; appLeftReason: string | null }) {
  if (r.status !== "running") return null;
  if (r.appLeftAlertedAt) return r.appLeftReason === "directions" ? ("Directions open" as const) : ("Left the app" as const);
  return r.quietAlertedAt ? ("No signal" as const) : null;
}
