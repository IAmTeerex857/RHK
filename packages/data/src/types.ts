/* Shapes the three apps read. Built from the database by the loaders in snapshot.ts. Dates are ISO strings. */

export type ID = string;
export type Role = "owner" | "staff" | "driver" | "parent";
export type Slot = "am" | "pm";
export type Weekday = "mon" | "tue" | "wed" | "thu" | "fri";
export type Cadence = "weekly" | "monthly";
export type Service = "both" | "am" | "pm";
export type PaymentMethod = "zelle" | "cash_app" | "cash" | "card";

export type Settings = {
  businessName: string;
  officePhone: string;
  officeEmail: string;
  address: string;
  zelle: string;
  cashApp: string;
  feeApplication: number;
  feeLateCancel: number;
  waitMinutes: number;
};

export type Person = {
  id: ID;
  role: Role;
  name: string;
  email: string;
  phone: string;
  photo?: string;
  photoPath?: string | null;
  active: boolean;
  lastActive: string | null;
  invitedAt: string | null;
  passwordSet: boolean;
};

export type Me = Person;

export type Driver = Person & {
  vanId: ID | null;
  status: "active" | "substitute" | "off";
  since: string;
  licenseNumber: string;
  licenseExpires: string | null;
};

export type Van = {
  id: ID;
  name: string;
  plate: string;
  capacity: number;
  mileage: number;
  status: "in_service" | "inspection_due" | "maintenance";
  nextService: string | null;
  fuelLevel: number | null;
  lastInspection: string | null;
  notes: string;
};

export type School = { id: ID; name: string; short: string; address: string; city: string; lat: number | null; lng: number | null; bellAm: string | null; bellPm: string | null };

export type Satellite = { id: ID; name: string; address: string; lat: number | null; lng: number | null; windowAm: string; windowPm: string; active: boolean };

export type Guardian = Person & { relationship: string; isPrimary: boolean };

export type Family = {
  id: ID;
  name: string;
  address: string;
  city: string;
  area: string;
  lat: number | null;
  lng: number | null;
  cadence: Cadence;
  status: "pending" | "active" | "paused" | "ended";
  joined: string;
  emergency: { name: string; relationship: string; phone: string };
  preferredPayment: PaymentMethod;
  officeNotes: string;
  guardians: Guardian[];
};

export type ApprovedAdult = { id: ID; childId: ID; name: string; relationship: string; phone: string; photo?: string; addedOn: string };

export type ChildStatus = "applied" | "pending_fee" | "active" | "paused" | "ended";

export type Child = {
  id: ID;
  familyId: ID;
  first: string;
  last: string;
  age: number | null;
  grade: string;
  schoolId: ID | null;
  teacher: string;
  status: ChildStatus;
  medical: string;
  notes: string;
  photo?: string;
  photoPath: string | null;
  service: Service;
  days: Weekday[];
  amRouteId: ID | null;
  pmRouteId: ID | null;
  dropOffAlone: boolean;
  startDate: string | null;
  /** null when the viewer can't see money (staff, drivers). */
  price: number | null;
  priceNote: string;
  approvedAdults: ApprovedAdult[];
};

export type StopKind = "school" | "home" | "satellite";

export type RouteStop = {
  id: ID;
  routeId: ID;
  position: number;
  kind: StopKind;
  label: string;
  address: string;
  lat: number | null;
  lng: number | null;
  /** "HH:MM" (24h) or null */
  time: string | null;
  schoolId: ID | null;
  satelliteId: ID | null;
  familyId: ID | null;
  childIds: ID[];
};

export type Route = {
  id: ID;
  name: string;
  number: number;
  slot: Slot;
  vanId: ID | null;
  driverId: ID | null;
  start: string | null;
  end: string | null;
  miles: number;
  active: boolean;
  stops: RouteStop[];
};

export type RunChildState = "waiting" | "on" | "off" | "absent" | "held";

export type Run = {
  id: ID;
  routeId: ID;
  date: string;
  driverId: ID | null;
  status: "not_started" | "running" | "done";
  currentStop: number;
  lateMinutes: number;
  lateNote: string;
  clockIn: string | null;
  clockOut: string | null;
  checkPassedAt: string | null;
  startedAt: string | null;
  endedAt: string | null;
  emptyVanCheckedAt: string | null;
  startMiles: number | null;
  endMiles: number | null;
  last: { lat: number; lng: number; heading: number | null; at: string } | null;
  quietAlertedAt: string | null;
  /** Set while the driver app is in the background (closed, another app open, or the phone locked). */
  appLeftAt: string | null;
  appLeftReason: "directions" | null;
  appLeftAlertedAt: string | null;
  stops: { stopId: ID; arrivedAt: string | null; doneAt: string | null }[];
  children: { childId: ID; state: RunChildState; at: string | null; onAt: string | null; receivedBy: string }[];
  events: { at: string; text: string; tone: string }[];
};

export type ApplicationStatus = "submitted" | "route_confirmed" | "fee_paid" | "approved" | "declined";

export type Application = {
  id: ID;
  ref: string;
  submittedAt: string;
  parent: { name: string; email: string; phone: string };
  address: string;
  city: string;
  child: { name: string; age: number | null; grade: string; school: string; schoolAddress: string; teacher: string };
  schoolId: ID | null;
  startDate: string | null;
  amDays: Weekday[];
  pmDays: Weekday[];
  emergency: { name?: string; phone?: string; email?: string; address?: string };
  medical: string;
  signatureImage: string;
  signatureName: string;
  status: ApplicationStatus;
  routeSuggestion: ID | null;
  officeNotes: string;
  declineReason: string;
  feeToken: string | null;
  feeRequestedAt: string | null;
  feePaidAt: string | null;
  feeMethod: PaymentMethod | null;
  familyId: ID | null;
  childId: ID | null;
};

export type InvoiceStatus = "open" | "partial" | "paid" | "overdue" | "void";

export type InvoiceLine = { id: ID; label: string; childId: ID | null; amount: number; kind: "service" | "fee" | "credit" };

export type Invoice = {
  id: ID;
  number: string;
  familyId: ID;
  periodStart: string;
  periodEnd: string;
  periodLabel: string;
  cadence: Cadence;
  issued: string;
  due: string;
  status: InvoiceStatus;
  total: number;
  paid: number;
  lines: InvoiceLine[];
};

export type Payment = { id: ID; invoiceId: ID | null; familyId: ID | null; applicationId: ID | null; method: PaymentMethod; amount: number; receivedAt: string; reference: string; recordedBy: string };

export type ChangeRequest = {
  id: ID;
  childId: ID;
  kind: "drop_day" | "add_day" | "address" | "pause" | "end";
  summary: string;
  effective: string;
  requestedAt: string;
  noticeDays: number;
  feeApplies: boolean;
  feeWaived: boolean;
  status: "pending" | "approved" | "declined";
};

export type Absence = {
  id: ID;
  childId: ID;
  date: string;
  slot: Slot | "both";
  reportedBy: "parent" | "driver" | "office";
  reportedAt: string;
  reason: string;
  late: boolean;
  feeWaived: boolean;
  invoiced: boolean;
};

export type Incident = {
  id: ID;
  title: string;
  kind: "safety" | "vehicle" | "behavior" | "medical" | "no_adult" | "other";
  severity: "low" | "medium" | "high";
  at: string;
  runId: ID | null;
  routeId: ID | null;
  driverId: ID | null;
  childIds: ID[];
  childrenSafe: boolean | null;
  status: "open" | "following_up" | "closed";
  summary: string;
  location: string;
  lat: number | null;
  lng: number | null;
  photos: string[];
  timeline: { at: string; who: string; text: string }[];
};

export type Message = { id: ID; side: "office" | "parent" | "driver"; author: string; body: string; at: string; mine: boolean };

export type Conversation = {
  id: ID;
  familyId: ID | null;
  driverId: ID | null;
  name: string;
  updatedAt: string;
  unread: number;
  messages: Message[];
};

export type Announcement = { id: ID; title: string; body: string; audienceKind: string; audienceValue: string; audience: string; sentAt: string; sentBy: string; reach: number; opened: number; read?: boolean };

export type Program = { id: ID; name: string; kind: "field_trip" | "summer" | "camp"; startDate: string | null; endDate: string | null; leave: string | null; back: string | null; place: string; status: "planned" | "confirmed" | "done"; notes: string; childIds: ID[]; vanIds: ID[] };

export type Course = {
  id: ID;
  slug: string;
  title: string;
  minutes: number;
  required: boolean;
  status: "draft" | "approved";
  summary: string;
  lessons: { title: string; body?: string }[];
  quiz: { q: string; options: string[]; answer: number; why: string } | null;
  position: number;
  completedBy: ID[];
};

export type Shift = { runId: ID; routeId: ID; driverId: ID; date: string; slot: Slot; in: string; out: string | null; hours: number; miles: number | null };

export type TimeOff = { id: ID; driverId: ID; from: string; to: string; reason: string; status: "pending" | "approved" | "declined"; coverId: ID | null; createdAt: string };

export type AuditEntry = { id: number; at: string; who: string; action: string; target: string; detail: string; table: string | null };

export type Notice = { id: ID; title: string; body: string; time: string; at: string; tone: "alert" | "info" | "good"; unread: boolean; href: string; safety: boolean };

export type VehicleCheck = { id: ID; runId: ID | null; vanId: ID; driverId: ID | null; passed: boolean; odometer: number | null; fuelLevel: number | null; fuelGallons: number | null; fuelCost: number | null; notes: string; items: Record<string, boolean>; at: string };

export type VanService = { id: ID; vanId: ID; date: string; kind: string; odometer: number | null; cost: number | null; notes: string };
