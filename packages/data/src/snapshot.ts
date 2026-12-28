/*
 * Loads everything a portal shows, in one round of parallel queries, as the signed-in person.
 * Row-level security decides what comes back: the same loader serves the office, a driver and a parent.
 * Server-only.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import { addDays, hoursBetween, todayISO } from "./format";
import { serverClient, getSession } from "./server";
import type {
  Absence,
  Announcement,
  Application,
  ApprovedAdult,
  AuditEntry,
  ChangeRequest,
  Child,
  Conversation,
  Course,
  Driver,
  Family,
  Guardian,
  ID,
  Incident,
  Invoice,
  Me,
  Notice,
  Payment,
  Person,
  Program,
  Route,
  Run,
  Satellite,
  School,
  Settings,
  Shift,
  TimeOff,
  Van,
  VanService,
  VehicleCheck,
} from "./types";

export type Snapshot = {
  me: Me;
  today: string;
  settings: Settings;
  staff: Person[];
  drivers: Driver[];
  vans: Van[];
  schools: School[];
  satellites: Satellite[];
  families: Family[];
  children: Child[];
  routes: Route[];
  runs: Run[];
  shifts: Shift[];
  applications: Application[];
  invoices: Invoice[];
  payments: Payment[];
  changeRequests: ChangeRequest[];
  absences: Absence[];
  incidents: Incident[];
  conversations: Conversation[];
  announcements: Announcement[];
  programs: Program[];
  courses: Course[];
  timeOff: TimeOff[];
  audit: AuditEntry[];
  notices: Notice[];
  checks: VehicleCheck[];
  service: VanService[];
};

type Part = Exclude<keyof Snapshot, "me" | "today" | "settings" | "notices" | "shifts">;
type Row = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));
const hhmm = (t: string | null) => (t ? t.slice(0, 5) : null);

/* ------------------------------------------------------------------ mappers */

const person = (p: Row): Person => ({
  id: p.id,
  role: p.role,
  name: p.name,
  email: p.email,
  phone: p.phone ?? "",
  photoPath: p.photo_path ?? null,
  active: p.active,
  lastActive: p.last_active_at ?? null,
  invitedAt: p.invited_at ?? null,
  passwordSet: Boolean(p.password_set_at),
});

const settingsOf = (s: Row): Settings => ({
  businessName: s.business_name,
  officePhone: s.office_phone,
  officeEmail: s.office_email,
  address: s.address,
  zelle: s.zelle,
  cashApp: s.cash_app,
  feeApplication: Number(s.fee_application),
  feeLateCancel: Number(s.fee_late_cancel),
  waitMinutes: s.wait_minutes,
});

const DEFAULT_SETTINGS: Settings = {
  businessName: "Rush Hour Kids Transportation",
  officePhone: "(404) 427-6780",
  officeEmail: "",
  address: "3379 GA-5 Ste h, Douglasville, GA 30135",
  zelle: "(404) 427-6780",
  cashApp: "$RushHourKids",
  feeApplication: 25,
  feeLateCancel: 35,
  waitMinutes: 5,
};

function runOf(r: Row): Run {
  return {
    id: r.id,
    routeId: r.route_id,
    date: r.date,
    driverId: r.driver_id,
    status: r.status,
    currentStop: r.current_stop,
    lateMinutes: r.late_minutes,
    lateNote: r.late_note ?? "",
    clockIn: r.clock_in,
    clockOut: r.clock_out,
    checkPassedAt: r.check_passed_at,
    startedAt: r.started_at,
    endedAt: r.ended_at,
    emptyVanCheckedAt: r.empty_van_checked_at,
    startMiles: r.start_miles,
    endMiles: r.end_miles,
    last: r.last_lat != null && r.last_lng != null ? { lat: r.last_lat, lng: r.last_lng, heading: r.last_heading, at: r.last_seen_at } : null,
    quietAlertedAt: r.quiet_alerted_at,
    appLeftAt: r.app_left_at ?? null,
    appLeftReason: r.app_left_reason ?? null,
    appLeftAlertedAt: r.app_left_alerted_at ?? null,
    stops: (r.run_stops ?? []).map((s: Row) => ({ stopId: s.stop_id, arrivedAt: s.arrived_at, doneAt: s.done_at })),
    children: (r.run_children ?? []).map((c: Row) => ({ childId: c.child_id, state: c.state, at: c.at, onAt: c.on_at ?? null, receivedBy: c.received_by ?? "" })),
    events: (r.run_events ?? []).map((e: Row) => ({ at: e.at, text: e.text, tone: e.tone })).sort((a: { at: string }, b: { at: string }) => a.at.localeCompare(b.at)),
  };
}

/* ------------------------------------------------------------------ queries */

const sinceDays = (n: number) => addDays(todayISO(), -n);

function queries(sb: SupabaseClient, me: string): Record<Part, () => PromiseLike<{ data: unknown; error: unknown }>> {
  return {
    staff: () => sb.from("profiles").select("*").in("role", ["owner", "staff"]).order("name"),
    drivers: () => sb.from("drivers").select("*, profiles!drivers_id_fkey(*)"),
    vans: () => sb.from("vans").select("*").order("name"),
    schools: () => sb.from("schools").select("*").order("name"),
    satellites: () => sb.from("satellite_stops").select("*").order("name"),
    families: () => sb.from("families").select("*, family_members(relationship, is_primary, profiles(*))").order("name"),
    children: () => sb.from("children").select("*, approved_adults(*), child_prices(price, note)").order("first"),
    routes: () => sb.from("routes").select("*, route_stops(*, route_stop_children(child_id))").order("slot").order("number"),
    runs: () =>
      sb
        .from("runs")
        .select("*, run_stops(*), run_children(*), run_events(at, text, tone)")
        .gte("date", sinceDays(56))
        .order("date", { ascending: false }),
    applications: () => sb.from("applications").select("*").order("submitted_at", { ascending: false }),
    invoices: () => sb.from("invoices").select("*, invoice_lines(*)").order("period_start", { ascending: false }).limit(1000),
    payments: () => sb.from("payments").select("*, profiles(name)").order("received_at", { ascending: false }).limit(1000),
    changeRequests: () => sb.from("change_requests").select("*").order("requested_at", { ascending: false }),
    absences: () => sb.from("absences").select("*").gte("date", sinceDays(120)).order("date", { ascending: false }),
    incidents: () => sb.from("incidents").select("*, incident_events(*)").order("at", { ascending: false }).limit(300),
    conversations: () =>
      sb
        .from("conversations")
        .select("*, families(name), drivers(id, profiles!drivers_id_fkey(name)), messages(*)")
        .order("updated_at", { ascending: false }),
    announcements: () => sb.from("announcements").select("*, announcement_recipients(profile_id, read_at)").order("sent_at", { ascending: false }).limit(200),
    programs: () => sb.from("programs").select("*, program_children(child_id), program_vans(van_id)").order("start_date", { ascending: false }),
    courses: () => sb.from("courses").select("*, course_completions(driver_id)").order("position"),
    timeOff: () => sb.from("time_off").select("*").order("from_date", { ascending: false }),
    audit: () => sb.from("audit_log").select("id, at, actor_name, action, target, detail, table_name").order("at", { ascending: false }).limit(400),
    checks: () => sb.from("vehicle_checks").select("*").gte("created_at", sinceDays(90)).order("created_at", { ascending: false }),
    service: () => sb.from("van_service").select("*").order("date", { ascending: false }),
  };
  void me;
}

/** Load the snapshot for the current person. `parts` limits which collections are fetched. */
export async function loadSnapshot(parts: Part[], opts: { prepareToday?: boolean } = {}): Promise<Snapshot> {
  const sb = await serverClient();
  const session = await getSession(sb);
  if (!session?.codeOk) throw new Error("Not signed in");
  const meId = session.userId;
  const q = queries(sb, meId);
  if (opts.prepareToday) {
    // Today's runs are made on first look. Only the runs query has to wait for that.
    const runs = q.runs;
    q.runs = async () => {
      await sb.rpc("prepare_today");
      return runs();
    };
  }
  const [meRes, settingsRes, noticesRes, ...rest] = await Promise.all([
    sb.from("profiles").select("*").eq("id", meId).single(),
    sb.from("settings").select("*").eq("id", 1).maybeSingle(),
    sb.from("notifications").select("*").eq("profile_id", meId).order("created_at", { ascending: false }).limit(50),
    ...parts.map((p) => q[p]()),
  ]);
  const got: Partial<Record<Part, Row[]>> = {};
  parts.forEach((p, i) => {
    const r = rest[i] as { data: Row[] | null; error: { message: string } | null };
    if (r.error) console.error(`snapshot ${p}:`, r.error.message);
    got[p] = r.data ?? [];
  });
  const rows = (p: Part) => got[p] ?? [];
  const me = person(meRes.data as Row);

  /* photos: one batch of short-lived signed URLs */
  const paths = new Set<string>();
  if (me.photoPath) paths.add(me.photoPath);
  for (const c of rows("children")) {
    if (c.photo_path) paths.add(c.photo_path);
    for (const a of c.approved_adults ?? []) if (a.photo_path) paths.add(a.photo_path);
  }
  for (const d of rows("drivers")) if (d.profiles?.photo_path) paths.add(d.profiles.photo_path);
  for (const s of rows("staff")) if (s.photo_path) paths.add(s.photo_path);
  for (const f of rows("families")) for (const m of f.family_members ?? []) if (m.profiles?.photo_path) paths.add(m.profiles.photo_path);
  const signed = new Map<string, string>();
  if (paths.size) {
    const { data } = await sb.storage.from("photos").createSignedUrls([...paths], 60 * 60 * 6);
    for (const s of data ?? []) if (s.signedUrl && s.path) signed.set(s.path, s.signedUrl);
  }
  const photo = (p: string | null | undefined) => (p ? signed.get(p) : undefined);
  const withPhoto = <T extends Person>(x: T): T => ({ ...x, photo: photo(x.photoPath) });

  /* people */
  const staff = rows("staff").map((p) => withPhoto(person(p)));
  const drivers: Driver[] = rows("drivers")
    .filter((d) => d.profiles)
    .map((d) => ({
      ...withPhoto(person(d.profiles)),
      vanId: d.van_id,
      status: d.status,
      since: d.since,
      licenseNumber: d.license_number ?? "",
      licenseExpires: d.license_expires,
    }))
    .sort((a, b) => a.name.localeCompare(b.name));

  const families: Family[] = rows("families").map((f) => ({
    id: f.id,
    name: f.name,
    address: f.address,
    city: f.city,
    area: f.area,
    lat: f.lat,
    lng: f.lng,
    cadence: f.cadence,
    status: f.status,
    joined: f.joined,
    emergency: { name: f.emergency_name, relationship: f.emergency_relationship, phone: f.emergency_phone },
    preferredPayment: f.preferred_payment,
    officeNotes: f.office_notes ?? "",
    guardians: (f.family_members ?? [])
      .filter((m: Row) => m.profiles)
      .map((m: Row): Guardian => ({ ...withPhoto(person(m.profiles)), relationship: m.relationship, isPrimary: m.is_primary }))
      .sort((a: Guardian, b: Guardian) => Number(b.isPrimary) - Number(a.isPrimary)),
  }));

  /* routes, and which route each child rides */
  const routes: Route[] = rows("routes").map((r) => ({
    id: r.id,
    name: r.name,
    number: r.number,
    slot: r.slot,
    vanId: r.van_id,
    driverId: r.driver_id,
    start: hhmm(r.start_time),
    end: hhmm(r.end_time),
    miles: Number(r.miles ?? 0),
    active: r.active,
    stops: (r.route_stops ?? [])
      .map((s: Row) => ({
        id: s.id,
        routeId: r.id,
        position: s.position,
        kind: s.kind,
        label: s.label,
        address: s.address,
        lat: s.lat,
        lng: s.lng,
        time: hhmm(s.time),
        schoolId: s.school_id,
        satelliteId: s.satellite_id,
        familyId: s.family_id,
        childIds: (s.route_stop_children ?? []).map((x: Row) => x.child_id),
      }))
      .sort((a: { position: number }, b: { position: number }) => a.position - b.position),
  }));

  const children: Child[] = rows("children").map((c) => {
    const price = Array.isArray(c.child_prices) ? c.child_prices[0] : c.child_prices;
    return {
      id: c.id,
      familyId: c.family_id,
      first: c.first,
      last: c.last,
      age: c.age,
      grade: c.grade,
      schoolId: c.school_id,
      teacher: c.teacher,
      status: c.status,
      medical: c.medical ?? "",
      notes: c.notes ?? "",
      photoPath: c.photo_path,
      photo: photo(c.photo_path),
      service: c.service,
      days: c.days ?? [],
      amRouteId: c.am_route_id,
      pmRouteId: c.pm_route_id,
      dropOffAlone: c.drop_off_alone,
      startDate: c.start_date,
      price: price ? Number(price.price) : null,
      priceNote: price?.note ?? "",
      approvedAdults: (c.approved_adults ?? [])
        .map((a: Row): ApprovedAdult => ({ id: a.id, childId: c.id, name: a.name, relationship: a.relationship, phone: a.phone, photo: photo(a.photo_path), addedOn: a.created_at }))
        .sort((a: ApprovedAdult, b: ApprovedAdult) => a.addedOn.localeCompare(b.addedOn)),
    };
  });

  const runs = rows("runs").map(runOf);
  const routeSlot = new Map(routes.map((r) => [r.id, r.slot] as const));
  const shifts: Shift[] = runs
    .filter((r) => r.clockIn && r.driverId)
    .map((r) => ({
      runId: r.id,
      routeId: r.routeId,
      driverId: r.driverId!,
      date: r.date,
      slot: routeSlot.get(r.routeId) ?? "am",
      in: r.clockIn!,
      out: r.clockOut,
      hours: hoursBetween(r.clockIn!, r.clockOut),
      miles: r.startMiles != null && r.endMiles != null ? Math.max(0, r.endMiles - r.startMiles) : null,
    }));

  const applications: Application[] = rows("applications").map((a) => ({
    id: a.id,
    ref: a.ref,
    submittedAt: a.submitted_at,
    parent: { name: a.parent_name, email: a.parent_email, phone: a.parent_phone },
    address: a.address,
    city: a.city,
    child: { name: a.child_name, age: a.child_age, grade: a.child_grade, school: a.school_name, schoolAddress: a.school_address, teacher: a.teacher },
    schoolId: a.school_id,
    startDate: a.start_date,
    amDays: a.am_days ?? [],
    pmDays: a.pm_days ?? [],
    emergency: a.emergency ?? {},
    medical: a.medical ?? "",
    signatureImage: a.signature_image ?? "",
    signatureName: a.signature_name ?? "",
    status: a.status,
    routeSuggestion: a.route_suggestion,
    officeNotes: a.office_notes ?? "",
    declineReason: a.decline_reason ?? "",
    feeToken: a.fee_token,
    feeRequestedAt: a.fee_requested_at,
    feePaidAt: a.fee_paid_at,
    feeMethod: a.fee_method,
    familyId: a.family_id,
    childId: a.child_id,
  }));

  const invoices: Invoice[] = rows("invoices").map((i) => ({
    id: i.id,
    number: i.number,
    familyId: i.family_id,
    periodStart: i.period_start,
    periodEnd: i.period_end,
    periodLabel: i.period_label,
    cadence: i.cadence,
    issued: i.issued,
    due: i.due,
    status: i.status,
    total: Number(i.total),
    paid: Number(i.paid),
    lines: (i.invoice_lines ?? [])
      .sort((a: Row, b: Row) => String(a.created_at).localeCompare(String(b.created_at)))
      .map((l: Row) => ({ id: l.id, label: l.label, childId: l.child_id, amount: Number(l.amount), kind: l.kind })),
  }));

  const payments: Payment[] = rows("payments").map((p) => ({
    id: p.id,
    invoiceId: p.invoice_id,
    familyId: p.family_id,
    applicationId: p.application_id,
    method: p.method,
    amount: Number(p.amount),
    receivedAt: p.received_at,
    reference: p.reference ?? "",
    recordedBy: p.profiles?.name ?? "",
  }));

  const changeRequests: ChangeRequest[] = rows("changeRequests").map((c) => ({
    id: c.id,
    childId: c.child_id,
    kind: c.kind,
    summary: c.summary,
    effective: c.effective,
    requestedAt: c.requested_at,
    noticeDays: c.notice_days,
    feeApplies: c.fee_applies,
    feeWaived: c.fee_waived,
    status: c.status,
  }));

  const absences: Absence[] = rows("absences").map((a) => ({
    id: a.id,
    childId: a.child_id,
    date: a.date,
    slot: a.slot,
    reportedBy: a.reported_by,
    reportedAt: a.reported_at,
    reason: a.reason ?? "",
    late: a.late,
    feeWaived: a.fee_waived,
    invoiced: a.invoiced,
  }));

  const incidents: Incident[] = rows("incidents").map((i) => ({
    id: i.id,
    title: i.title,
    kind: i.kind,
    severity: i.severity,
    at: i.at,
    runId: i.run_id,
    routeId: i.route_id,
    driverId: i.driver_id,
    childIds: i.child_ids ?? [],
    childrenSafe: i.children_safe,
    status: i.status,
    summary: i.summary,
    location: i.location,
    lat: i.lat,
    lng: i.lng,
    photos: i.photo_paths ?? [],
    timeline: (i.incident_events ?? []).map((e: Row) => ({ at: e.at, who: e.who, text: e.text })).sort((a: { at: string }, b: { at: string }) => a.at.localeCompare(b.at)),
  }));

  const office = me.role === "owner" || me.role === "staff";
  const conversations: Conversation[] = rows("conversations").map((c) => {
    const msgs = (c.messages ?? []).sort((a: Row, b: Row) => String(a.created_at).localeCompare(String(b.created_at)));
    const readAt = office ? c.office_read_at : c.member_read_at;
    const unread = msgs.filter((m: Row) => (office ? m.sender_side !== "office" : m.sender_side === "office") && (!readAt || m.created_at > readAt)).length;
    return {
      id: c.id,
      familyId: c.family_id,
      driverId: c.driver_id,
      name: c.families?.name ? `${c.families.name} family` : c.drivers?.profiles?.name ?? "Office",
      updatedAt: c.updated_at,
      unread,
      messages: msgs.map((m: Row) => ({ id: m.id, side: m.sender_side, author: m.author, body: m.body, at: m.created_at, mine: m.sender_id === meId })),
    };
  });

  const announcements: Announcement[] = rows("announcements").map((a) => {
    const rec = (a.announcement_recipients ?? []) as Row[];
    const mine = rec.find((r) => r.profile_id === meId);
    return {
      id: a.id,
      title: a.title,
      body: a.body,
      audienceKind: a.audience_kind,
      audienceValue: a.audience_value,
      audience: a.audience_label,
      sentAt: a.sent_at,
      sentBy: a.sent_by_name,
      reach: a.reach,
      opened: rec.filter((r) => r.read_at).length,
      read: mine ? Boolean(mine.read_at) : undefined,
    };
  });

  const programs: Program[] = rows("programs").map((p) => ({
    id: p.id,
    name: p.name,
    kind: p.kind,
    startDate: p.start_date,
    endDate: p.end_date,
    leave: hhmm(p.leave_time),
    back: hhmm(p.return_time),
    place: p.place,
    status: p.status,
    notes: p.notes,
    childIds: (p.program_children ?? []).map((x: Row) => x.child_id),
    vanIds: (p.program_vans ?? []).map((x: Row) => x.van_id),
  }));

  const courses: Course[] = rows("courses").map((c) => ({
    id: c.id,
    slug: c.slug ?? c.id,
    title: c.title,
    minutes: c.minutes,
    required: c.required,
    status: c.status,
    summary: c.summary,
    lessons: c.lessons ?? [],
    quiz: c.quiz && c.quiz.q ? c.quiz : null,
    position: c.position,
    completedBy: (c.course_completions ?? []).map((x: Row) => x.driver_id),
  }));

  const timeOff: TimeOff[] = rows("timeOff").map((t) => ({ id: t.id, driverId: t.driver_id, from: t.from_date, to: t.to_date, reason: t.reason, status: t.status, coverId: t.cover_id, createdAt: t.created_at }));

  const audit: AuditEntry[] = rows("audit").map((a) => ({ id: a.id, at: a.at, who: a.actor_name, action: a.action, target: a.target, detail: a.detail, table: a.table_name }));

  const notices: Notice[] = ((noticesRes.data ?? []) as Row[]).map((n) => ({
    id: n.id,
    title: n.title,
    body: n.body,
    time: n.created_at,
    at: n.created_at,
    tone: n.tone,
    unread: !n.read_at,
    href: n.href || "#",
    safety: n.safety,
  }));

  const checks: VehicleCheck[] = rows("checks").map((c) => ({
    id: c.id,
    runId: c.run_id,
    vanId: c.van_id,
    driverId: c.driver_id,
    passed: c.passed,
    odometer: c.odometer,
    fuelLevel: num(c.fuel_level),
    fuelGallons: num(c.fuel_gallons),
    fuelCost: num(c.fuel_cost),
    notes: c.notes ?? "",
    items: c.items ?? {},
    at: c.created_at,
  }));

  const service: VanService[] = rows("service").map((s) => ({ id: s.id, vanId: s.van_id, date: s.date, kind: s.kind, odometer: s.odometer, cost: num(s.cost), notes: s.notes ?? "" }));

  const vans: Van[] = rows("vans").map((v) => ({
    id: v.id,
    name: v.name,
    plate: v.plate,
    capacity: v.capacity,
    mileage: v.mileage,
    status: v.status,
    nextService: v.next_service,
    fuelLevel: num(v.fuel_level),
    lastInspection: v.last_inspection,
    notes: v.notes ?? "",
  }));

  const schools: School[] = rows("schools").map((s) => ({ id: s.id, name: s.name, short: s.short, address: s.address, city: s.city, lat: s.lat, lng: s.lng, bellAm: hhmm(s.bell_am), bellPm: hhmm(s.bell_pm) }));
  const satellites: Satellite[] = rows("satellites").map((s) => ({ id: s.id, name: s.name, address: s.address, lat: s.lat, lng: s.lng, windowAm: s.window_am, windowPm: s.window_pm, active: s.active }));

  return {
    me: { ...me, photo: photo(me.photoPath) },
    today: todayISO(),
    settings: settingsRes.data ? settingsOf(settingsRes.data as Row) : DEFAULT_SETTINGS,
    staff,
    drivers,
    vans,
    schools,
    satellites,
    families,
    children,
    routes,
    runs,
    shifts,
    applications,
    invoices,
    payments,
    changeRequests,
    absences,
    incidents,
    conversations,
    announcements,
    programs,
    courses,
    timeOff,
    audit,
    notices,
    checks,
    service,
  };
}

export type { ID };
