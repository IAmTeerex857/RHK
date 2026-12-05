-- Sign-in with a 6-digit emailed code on every sign-in, role claims in the JWT, and change history.
--
-- How sign-in works:
--   1. Email + password through Supabase Auth. The session exists but `code_ok` in the JWT is false,
--      so every policy below denies it.
--   2. The server emails a code (hash stored in auth_codes). The person enters it.
--   3. The server records the session in verified_sessions and refreshes the token. The access-token hook
--      then sets code_ok = true until the session's time box runs out (12 hours office, 30 days others).

-- ------------------------------------------------------------------ codes and verified sessions (service role only)

create table public.auth_codes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  session_id uuid not null,
  code_hash text not null,
  attempts int not null default 0,
  expires_at timestamptz not null default now() + interval '10 minutes',
  used_at timestamptz,
  created_at timestamptz not null default now()
);
create index auth_codes_user_idx on public.auth_codes (user_id, created_at desc);
alter table public.auth_codes enable row level security;

create table public.verified_sessions (
  session_id uuid primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  verified_at timestamptz not null default now()
);
alter table public.verified_sessions enable row level security;

-- One-time links (set a password, $25 fee page) are tokens we mint ourselves.
create table public.sign_in_attempts (
  id bigint generated always as identity primary key,
  email text not null,
  ip text not null default '',
  ok boolean not null,
  at timestamptz not null default now()
);
create index sign_in_attempts_email_idx on public.sign_in_attempts (lower(email), at desc);
alter table public.sign_in_attempts enable row level security;

-- ------------------------------------------------------------------ access token hook

create or replace function public.custom_access_token_hook(event jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  claims jsonb := event -> 'claims';
  uid uuid := (event ->> 'user_id')::uuid;
  sid uuid := nullif(claims ->> 'session_id', '')::uuid;
  r public.app_role;
  ok boolean := false;
begin
  select p.role into r from public.profiles p where p.id = uid and p.active;
  if r is not null and sid is not null then
    select exists (
      select 1 from public.verified_sessions v
      where v.session_id = sid and v.user_id = uid
        and v.verified_at > now() - case when r in ('owner', 'staff') then interval '12 hours' else interval '30 days' end
    ) into ok;
  end if;
  claims := jsonb_set(claims, '{app_role}', coalesce(to_jsonb(r::text), 'null'::jsonb));
  claims := jsonb_set(claims, '{code_ok}', to_jsonb(ok));
  return jsonb_set(event, '{claims}', claims);
end;
$$;

grant execute on function public.custom_access_token_hook to supabase_auth_admin;
revoke execute on function public.custom_access_token_hook from authenticated, anon, public;

-- ------------------------------------------------------------------ claim helpers used by every policy

grant usage on schema app to authenticated, anon, service_role;

create or replace function app.ok() returns boolean
language sql stable as $$ select coalesce((auth.jwt() ->> 'code_ok')::boolean, false) $$;

create or replace function app.role() returns public.app_role
language sql stable as $$
  select case when app.ok() then nullif(auth.jwt() ->> 'app_role', '')::public.app_role end
$$;

create or replace function app.is_office() returns boolean
language sql stable as $$ select coalesce(app.role() in ('owner', 'staff'), false) $$;

create or replace function app.is_owner() returns boolean
language sql stable as $$ select coalesce(app.role() = 'owner', false) $$;

create or replace function app.is_driver() returns boolean
language sql stable as $$ select coalesce(app.role() = 'driver', false) $$;

create or replace function app.is_parent() returns boolean
language sql stable as $$ select coalesce(app.role() = 'parent', false) $$;

-- Families the signed-in parent belongs to.
create or replace function app.my_families() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select fm.family_id from public.family_members fm where fm.profile_id = auth.uid() and app.is_parent()
$$;

create or replace function app.my_children() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select c.id from public.children c where c.family_id in (select app.my_families())
$$;

-- Routes the signed-in driver drives: their own routes, plus any run they cover as a substitute today.
create or replace function app.driver_routes() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select r.id from public.routes r where r.driver_id = auth.uid() and app.is_driver()
  union
  select ru.route_id from public.runs ru where ru.driver_id = auth.uid() and ru.date = app.today() and app.is_driver()
$$;

-- Children the signed-in driver carries.
create or replace function app.driver_children() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select distinct rsc.child_id
  from public.route_stop_children rsc
  join public.route_stops s on s.id = rsc.stop_id
  where s.route_id in (select app.driver_routes())
$$;

-- Routes a parent's children ride (for the live map: van, driver name, school stop).
create or replace function app.parent_routes() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select distinct s.route_id
  from public.route_stop_children rsc
  join public.route_stops s on s.id = rsc.stop_id
  where rsc.child_id in (select app.my_children())
$$;

grant execute on all functions in schema app to authenticated, service_role;

-- ------------------------------------------------------------------ change history (every table, by trigger)

create or replace function app.actor_name() returns text
language sql stable security definer set search_path = '' as $$
  select coalesce((select p.name from public.profiles p where p.id = auth.uid()), 'System')
$$;

create or replace function app.audit() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  old_j jsonb := case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end;
  new_j jsonb := case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end;
  row_j jsonb := coalesce(new_j, old_j);
  quiet text[] := array['updated_at', 'last_lat', 'last_lng', 'last_heading', 'last_seen_at', 'quiet_alerted_at', 'last_active_at', 'current_stop'];
  changed text[];
  thing text := replace(tg_table_name, '_', ' ');
  target text;
begin
  if tg_op = 'UPDATE' then
    select array_agg(k order by k) into changed
    from jsonb_object_keys(new_j) k
    where (new_j -> k) is distinct from (old_j -> k) and not (k = any (quiet));
    if changed is null then return null; end if;
  end if;

  target := coalesce(
    nullif(trim(coalesce(row_j ->> 'first', '') || ' ' || coalesce(row_j ->> 'last', '')), ''),
    row_j ->> 'name', row_j ->> 'title', row_j ->> 'number', row_j ->> 'ref', row_j ->> 'label', row_j ->> 'id', '');

  insert into public.audit_log (actor_id, actor_name, action, target, detail, table_name, row_id, before, after)
  values (
    auth.uid(),
    app.actor_name(),
    case tg_op when 'INSERT' then 'Added ' when 'UPDATE' then 'Changed ' else 'Removed ' end || thing,
    target,
    case when tg_op = 'UPDATE' then 'Changed ' || array_to_string(array(select replace(x, '_', ' ') from unnest(changed) x), ', ') else '' end,
    tg_table_name,
    row_j ->> 'id',
    old_j,
    new_j
  );
  return null;
end;
$$;

do $$
declare t text;
begin
  foreach t in array array['settings','profiles','schools','satellite_stops','vans','drivers','families','family_members',
    'children','child_prices','approved_adults','routes','route_stops','route_stop_children','runs','vehicle_checks','van_service',
    'time_off','applications','change_requests','absences','programs','program_children','program_vans','invoices',
    'invoice_lines','payments','incidents','announcements','courses','course_completions']
  loop
    execute format('create trigger audit after insert or update or delete on public.%I for each row execute function app.audit()', t);
  end loop;
end $$;
