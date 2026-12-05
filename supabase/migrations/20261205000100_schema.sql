-- Rush Hour Kids: core schema.
-- Everything the admin, driver and parent apps read and write. Row-level security is in a later migration;
-- every table here gets RLS turned on there. All dates and times are America/New_York.

create extension if not exists pgcrypto with schema extensions;

-- ------------------------------------------------------------------ helpers schema

create schema if not exists app;

create or replace function app.today() returns date
language sql stable as $$ select (now() at time zone 'America/New_York')::date $$;

create or replace function app.touch() returns trigger
language plpgsql as $$ begin new.updated_at := now(); return new; end $$;

-- ------------------------------------------------------------------ enums

create type public.app_role as enum ('owner', 'staff', 'driver', 'parent');
create type public.slot as enum ('am', 'pm');
create type public.weekday as enum ('mon', 'tue', 'wed', 'thu', 'fri');
create type public.cadence as enum ('weekly', 'monthly');
create type public.service_kind as enum ('both', 'am', 'pm');
create type public.child_status as enum ('applied', 'pending_fee', 'active', 'paused', 'ended');
create type public.family_status as enum ('pending', 'active', 'paused', 'ended');
create type public.payment_method as enum ('zelle', 'cash_app', 'cash', 'card');
create type public.van_status as enum ('in_service', 'inspection_due', 'maintenance');
create type public.driver_status as enum ('active', 'substitute', 'off');
create type public.stop_kind as enum ('school', 'home', 'satellite');
create type public.run_status as enum ('not_started', 'running', 'done');
create type public.run_child_state as enum ('waiting', 'on', 'off', 'absent', 'held');
create type public.application_status as enum ('submitted', 'route_confirmed', 'fee_paid', 'approved', 'declined');
create type public.invoice_status as enum ('open', 'partial', 'paid', 'overdue', 'void');
create type public.line_kind as enum ('service', 'fee', 'credit');
create type public.change_kind as enum ('drop_day', 'add_day', 'address', 'pause', 'end');
create type public.request_status as enum ('pending', 'approved', 'declined');
create type public.reporter as enum ('parent', 'driver', 'office');
create type public.incident_kind as enum ('safety', 'vehicle', 'behavior', 'medical', 'no_adult', 'other');
create type public.severity as enum ('low', 'medium', 'high');
create type public.incident_status as enum ('open', 'following_up', 'closed');
create type public.program_kind as enum ('field_trip', 'summer', 'camp');
create type public.program_status as enum ('planned', 'confirmed', 'done');
create type public.course_status as enum ('draft', 'approved');

-- ------------------------------------------------------------------ business settings (one row)

create table public.settings (
  id smallint primary key default 1 check (id = 1),
  business_name text not null default 'Rush Hour Kids Transportation',
  office_phone text not null default '(404) 427-6780',
  office_email text not null default '',
  address text not null default '3379 GA-5 Ste h, Douglasville, GA 30135',
  zelle text not null default '(404) 427-6780',
  cash_app text not null default '$RushHourKids',
  fee_application numeric(10, 2) not null default 25,
  fee_late_cancel numeric(10, 2) not null default 35,
  wait_minutes int not null default 5,
  updated_at timestamptz not null default now()
);
insert into public.settings (id) values (1);

-- ------------------------------------------------------------------ people

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  role public.app_role not null,
  name text not null,
  email text not null,
  phone text not null default '',
  photo_path text,
  active boolean not null default true,
  invited_at timestamptz,
  password_set_at timestamptz,
  last_active_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index profiles_email_key on public.profiles (lower(email));

create table public.notification_prefs (
  profile_id uuid primary key references public.profiles (id) on delete cascade,
  prefs jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

-- ------------------------------------------------------------------ places

create table public.schools (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  short text not null,
  address text not null default '',
  city text not null default '',
  lat double precision,
  lng double precision,
  bell_am time,
  bell_pm time,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.satellite_stops (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  address text not null default '',
  lat double precision,
  lng double precision,
  window_am text not null default '',
  window_pm text not null default '',
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ------------------------------------------------------------------ fleet and drivers

create table public.vans (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  plate text not null default '',
  capacity int not null default 12 check (capacity > 0),
  mileage int not null default 0,
  status public.van_status not null default 'in_service',
  next_service date,
  fuel_level numeric(4, 3),
  last_inspection date,
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.drivers (
  id uuid primary key references public.profiles (id) on delete cascade,
  van_id uuid references public.vans (id) on delete set null,
  status public.driver_status not null default 'active',
  since date not null default app.today(),
  license_number text not null default '',
  license_expires date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ------------------------------------------------------------------ families and children

create table public.families (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  address text not null default '',
  city text not null default '',
  area text not null default '',
  lat double precision,
  lng double precision,
  cadence public.cadence not null default 'weekly',
  status public.family_status not null default 'active',
  joined date not null default app.today(),
  emergency_name text not null default '',
  emergency_relationship text not null default '',
  emergency_phone text not null default '',
  preferred_payment public.payment_method not null default 'zelle',
  office_notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Guardians: parent accounts on a family. A family can have more than one.
create table public.family_members (
  family_id uuid not null references public.families (id) on delete cascade,
  profile_id uuid not null references public.profiles (id) on delete cascade,
  relationship text not null default 'Parent',
  is_primary boolean not null default false,
  created_at timestamptz not null default now(),
  primary key (family_id, profile_id)
);
create index family_members_profile_idx on public.family_members (profile_id);

create table public.routes (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  number int not null default 1,
  slot public.slot not null,
  van_id uuid references public.vans (id) on delete set null,
  driver_id uuid references public.drivers (id) on delete set null,
  start_time time,
  end_time time,
  miles numeric(6, 1) not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.children (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families (id) on delete cascade,
  first text not null,
  last text not null,
  age int check (age between 2 and 19),
  grade text not null default '',
  school_id uuid references public.schools (id) on delete set null,
  teacher text not null default '',
  status public.child_status not null default 'active',
  medical text not null default '',
  notes text not null default '',
  photo_path text,
  service public.service_kind not null default 'both',
  days public.weekday[] not null default '{mon,tue,wed,thu,fri}',
  am_route_id uuid references public.routes (id) on delete set null,
  pm_route_id uuid references public.routes (id) on delete set null,
  drop_off_alone boolean not null default false,
  start_date date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index children_family_idx on public.children (family_id);

-- Prices live apart from children so staff (who can't see money) can still read children.
create table public.child_prices (
  child_id uuid primary key references public.children (id) on delete cascade,
  price numeric(10, 2) not null default 0 check (price >= 0),
  note text not null default '',
  updated_at timestamptz not null default now()
);

create table public.approved_adults (
  id uuid primary key default gen_random_uuid(),
  child_id uuid not null references public.children (id) on delete cascade,
  name text not null,
  relationship text not null default '',
  phone text not null default '',
  photo_path text,
  added_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
create index approved_adults_child_idx on public.approved_adults (child_id);

-- ------------------------------------------------------------------ routes

create table public.route_stops (
  id uuid primary key default gen_random_uuid(),
  route_id uuid not null references public.routes (id) on delete cascade,
  position int not null,
  kind public.stop_kind not null,
  label text not null,
  address text not null default '',
  lat double precision,
  lng double precision,
  time time,
  school_id uuid references public.schools (id) on delete set null,
  satellite_id uuid references public.satellite_stops (id) on delete set null,
  family_id uuid references public.families (id) on delete set null,
  created_at timestamptz not null default now()
);
create index route_stops_route_idx on public.route_stops (route_id, position);

create table public.route_stop_children (
  stop_id uuid not null references public.route_stops (id) on delete cascade,
  child_id uuid not null references public.children (id) on delete cascade,
  primary key (stop_id, child_id)
);
create index route_stop_children_child_idx on public.route_stop_children (child_id);

-- ------------------------------------------------------------------ ride days

create table public.runs (
  id uuid primary key default gen_random_uuid(),
  route_id uuid not null references public.routes (id) on delete cascade,
  date date not null default app.today(),
  driver_id uuid references public.drivers (id) on delete set null,
  status public.run_status not null default 'not_started',
  current_stop int not null default 0,
  late_minutes int not null default 0,
  late_note text not null default '',
  clock_in timestamptz,
  clock_out timestamptz,
  check_passed_at timestamptz,
  started_at timestamptz,
  ended_at timestamptz,
  empty_van_checked_at timestamptz,
  start_miles int,
  end_miles int,
  last_lat double precision,
  last_lng double precision,
  last_heading double precision,
  last_seen_at timestamptz,
  quiet_alerted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (route_id, date)
);
create index runs_date_idx on public.runs (date);

create table public.run_stops (
  run_id uuid not null references public.runs (id) on delete cascade,
  stop_id uuid not null references public.route_stops (id) on delete cascade,
  arrived_at timestamptz,
  done_at timestamptz,
  primary key (run_id, stop_id)
);

create table public.run_children (
  run_id uuid not null references public.runs (id) on delete cascade,
  child_id uuid not null references public.children (id) on delete cascade,
  state public.run_child_state not null default 'waiting',
  at timestamptz,
  received_by text not null default '',
  primary key (run_id, child_id)
);

create table public.run_events (
  id bigint generated always as identity primary key,
  run_id uuid not null references public.runs (id) on delete cascade,
  at timestamptz not null default now(),
  text text not null,
  tone text not null default 'info'
);
create index run_events_run_idx on public.run_events (run_id, at);

create table public.van_locations (
  id bigint generated always as identity primary key,
  run_id uuid not null references public.runs (id) on delete cascade,
  lat double precision not null,
  lng double precision not null,
  heading double precision,
  speed double precision,
  accuracy double precision,
  recorded_at timestamptz not null default now()
);
create index van_locations_run_idx on public.van_locations (run_id, recorded_at desc);

create table public.vehicle_checks (
  id uuid primary key default gen_random_uuid(),
  run_id uuid references public.runs (id) on delete set null,
  van_id uuid not null references public.vans (id) on delete cascade,
  driver_id uuid references public.drivers (id) on delete set null,
  items jsonb not null default '{}'::jsonb,
  passed boolean not null,
  odometer int,
  fuel_level numeric(4, 3),
  fuel_gallons numeric(6, 2),
  fuel_cost numeric(8, 2),
  notes text not null default '',
  created_at timestamptz not null default now()
);

create table public.van_service (
  id uuid primary key default gen_random_uuid(),
  van_id uuid not null references public.vans (id) on delete cascade,
  date date not null default app.today(),
  kind text not null,
  odometer int,
  cost numeric(10, 2),
  notes text not null default '',
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);

create table public.time_off (
  id uuid primary key default gen_random_uuid(),
  driver_id uuid not null references public.drivers (id) on delete cascade,
  from_date date not null,
  to_date date not null,
  reason text not null default '',
  status public.request_status not null default 'pending',
  cover_id uuid references public.drivers (id) on delete set null,
  decided_by uuid references public.profiles (id) on delete set null,
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  check (to_date >= from_date)
);

-- ------------------------------------------------------------------ intake

create table public.applications (
  id uuid primary key default gen_random_uuid(),
  ref text not null unique default ('APP-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6))),
  submitted_at timestamptz not null default now(),
  parent_name text not null,
  parent_email text not null,
  parent_phone text not null,
  address text not null,
  city text not null default '',
  child_name text not null,
  child_age int,
  child_grade text not null default '',
  school_name text not null default '',
  school_address text not null default '',
  school_id uuid references public.schools (id) on delete set null,
  teacher text not null default '',
  start_date date,
  am_days public.weekday[] not null default '{}',
  pm_days public.weekday[] not null default '{}',
  emergency jsonb not null default '{}'::jsonb,
  medical text not null default '',
  signature_image text not null default '',
  signature_name text not null default '',
  status public.application_status not null default 'submitted',
  route_suggestion uuid references public.routes (id) on delete set null,
  office_notes text not null default '',
  decline_reason text not null default '',
  fee_token text unique,
  fee_requested_at timestamptz,
  fee_paid_at timestamptz,
  fee_method public.payment_method,
  family_id uuid references public.families (id) on delete set null,
  child_id uuid references public.children (id) on delete set null,
  updated_at timestamptz not null default now()
);

-- ------------------------------------------------------------------ schedules and absences

create table public.change_requests (
  id uuid primary key default gen_random_uuid(),
  child_id uuid not null references public.children (id) on delete cascade,
  kind public.change_kind not null,
  summary text not null default '',
  effective date not null,
  requested_by uuid references public.profiles (id) on delete set null,
  requested_at timestamptz not null default now(),
  notice_days int not null default 0,
  fee_applies boolean not null default false,
  fee_waived boolean not null default false,
  status public.request_status not null default 'pending',
  decided_by uuid references public.profiles (id) on delete set null,
  decided_at timestamptz
);

create table public.absences (
  id uuid primary key default gen_random_uuid(),
  child_id uuid not null references public.children (id) on delete cascade,
  date date not null,
  slot text not null check (slot in ('am', 'pm', 'both')),
  reported_by public.reporter not null,
  reporter_id uuid references public.profiles (id) on delete set null,
  reported_at timestamptz not null default now(),
  reason text not null default '',
  late boolean not null default false,
  fee_waived boolean not null default false,
  invoiced boolean not null default false,
  unique (child_id, date, slot)
);

-- ------------------------------------------------------------------ programs

create table public.programs (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  kind public.program_kind not null default 'field_trip',
  start_date date,
  end_date date,
  place text not null default '',
  status public.program_status not null default 'planned',
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table public.program_children (
  program_id uuid not null references public.programs (id) on delete cascade,
  child_id uuid not null references public.children (id) on delete cascade,
  primary key (program_id, child_id)
);
create table public.program_vans (
  program_id uuid not null references public.programs (id) on delete cascade,
  van_id uuid not null references public.vans (id) on delete cascade,
  primary key (program_id, van_id)
);

-- ------------------------------------------------------------------ money

create sequence public.invoice_number_seq start 1001;

create table public.invoices (
  id uuid primary key default gen_random_uuid(),
  number text not null unique default ('RHK-' || nextval('public.invoice_number_seq')),
  family_id uuid not null references public.families (id) on delete cascade,
  period_start date not null,
  period_end date not null,
  period_label text not null,
  cadence public.cadence not null,
  issued date not null default app.today(),
  due date not null,
  status public.invoice_status not null default 'open',
  total numeric(10, 2) not null default 0,
  paid numeric(10, 2) not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (family_id, period_start, cadence)
);

create table public.invoice_lines (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid not null references public.invoices (id) on delete cascade,
  label text not null,
  child_id uuid references public.children (id) on delete set null,
  amount numeric(10, 2) not null,
  kind public.line_kind not null default 'service',
  absence_id uuid references public.absences (id) on delete set null,
  created_at timestamptz not null default now()
);

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid references public.invoices (id) on delete set null,
  family_id uuid references public.families (id) on delete cascade,
  application_id uuid references public.applications (id) on delete set null,
  method public.payment_method not null,
  amount numeric(10, 2) not null check (amount > 0),
  received_at timestamptz not null default now(),
  reference text not null default '',
  recorded_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);

create table public.reminders_sent (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid not null references public.invoices (id) on delete cascade,
  kind text not null,
  sent_at timestamptz not null default now(),
  sent_by uuid references public.profiles (id) on delete set null
);

-- ------------------------------------------------------------------ safety

create table public.incidents (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  kind public.incident_kind not null,
  severity public.severity not null default 'medium',
  at timestamptz not null default now(),
  run_id uuid references public.runs (id) on delete set null,
  route_id uuid references public.routes (id) on delete set null,
  driver_id uuid references public.drivers (id) on delete set null,
  child_ids uuid[] not null default '{}',
  children_safe boolean,
  status public.incident_status not null default 'open',
  summary text not null default '',
  location text not null default '',
  lat double precision,
  lng double precision,
  photo_paths text[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.incident_events (
  id bigint generated always as identity primary key,
  incident_id uuid not null references public.incidents (id) on delete cascade,
  at timestamptz not null default now(),
  who text not null,
  text text not null
);

-- ------------------------------------------------------------------ messages

create table public.conversations (
  id uuid primary key default gen_random_uuid(),
  family_id uuid references public.families (id) on delete cascade,
  driver_id uuid references public.drivers (id) on delete cascade,
  subject text not null default '',
  updated_at timestamptz not null default now(),
  office_read_at timestamptz,
  member_read_at timestamptz,
  check ((family_id is null) <> (driver_id is null))
);
create unique index conversations_family_key on public.conversations (family_id) where family_id is not null;
create unique index conversations_driver_key on public.conversations (driver_id) where driver_id is not null;

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  sender_id uuid references public.profiles (id) on delete set null,
  sender_side text not null check (sender_side in ('office', 'parent', 'driver')),
  author text not null,
  body text not null check (length(body) between 1 and 4000),
  created_at timestamptz not null default now()
);
create index messages_conversation_idx on public.messages (conversation_id, created_at);

create table public.announcements (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  body text not null,
  audience_kind text not null check (audience_kind in ('everyone', 'area', 'school', 'route', 'drivers')),
  audience_value text not null default '',
  audience_label text not null,
  sent_at timestamptz not null default now(),
  sent_by uuid references public.profiles (id) on delete set null,
  sent_by_name text not null default '',
  reach int not null default 0
);

create table public.announcement_recipients (
  announcement_id uuid not null references public.announcements (id) on delete cascade,
  profile_id uuid not null references public.profiles (id) on delete cascade,
  read_at timestamptz,
  primary key (announcement_id, profile_id)
);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles (id) on delete cascade,
  title text not null,
  body text not null default '',
  tone text not null default 'info' check (tone in ('alert', 'info', 'good')),
  href text not null default '',
  safety boolean not null default false,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index notifications_profile_idx on public.notifications (profile_id, created_at desc);

create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles (id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  user_agent text not null default '',
  created_at timestamptz not null default now()
);

-- ------------------------------------------------------------------ training

create table public.courses (
  id uuid primary key default gen_random_uuid(),
  slug text unique,
  title text not null,
  minutes int not null default 10,
  required boolean not null default true,
  status public.course_status not null default 'draft',
  summary text not null default '',
  lessons jsonb not null default '[]'::jsonb,
  quiz jsonb not null default '{}'::jsonb,
  position int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.course_completions (
  course_id uuid not null references public.courses (id) on delete cascade,
  driver_id uuid not null references public.drivers (id) on delete cascade,
  completed_at timestamptz not null default now(),
  primary key (course_id, driver_id)
);

-- ------------------------------------------------------------------ change history

create table public.audit_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  actor_id uuid,
  actor_name text not null default 'System',
  action text not null,
  target text not null default '',
  detail text not null default '',
  table_name text,
  row_id text,
  before jsonb,
  after jsonb
);
create index audit_log_at_idx on public.audit_log (at desc);

-- ------------------------------------------------------------------ updated_at triggers

do $$
declare t text;
begin
  foreach t in array array['settings','profiles','schools','satellite_stops','vans','drivers','families','routes','children',
                           'runs','applications','programs','invoices','incidents','courses','child_prices','notification_prefs']
  loop
    execute format('create trigger touch before update on public.%I for each row execute function app.touch()', t);
  end loop;
end $$;
