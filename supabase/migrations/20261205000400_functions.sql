-- Business rules as database functions. Parents and drivers write only through these; each one checks
-- who is calling and what they may touch. All are SECURITY DEFINER with an empty search_path.

-- ------------------------------------------------------------------ notifications

create or replace function app.notify(p_profile uuid, p_title text, p_body text default '', p_tone text default 'info', p_href text default '', p_safety boolean default false)
returns void language sql security definer set search_path = '' as $$
  insert into public.notifications (profile_id, title, body, tone, href, safety)
  values (p_profile, p_title, coalesce(p_body, ''), p_tone, coalesce(p_href, ''), p_safety)
$$;

-- Everyone in the office. Non-safety alerts respect each person's preference key (default on).
create or replace function app.notify_office(p_title text, p_body text default '', p_tone text default 'info', p_href text default '', p_safety boolean default false, p_pref text default null, p_owner_only boolean default false)
returns void language plpgsql security definer set search_path = '' as $$
begin
  insert into public.notifications (profile_id, title, body, tone, href, safety)
  select p.id, p_title, coalesce(p_body, ''), p_tone, coalesce(p_href, ''), p_safety
  from public.profiles p
  left join public.notification_prefs np on np.profile_id = p.id
  where p.active and p.role in ('owner', 'staff')
    and (not p_owner_only or p.role = 'owner')
    and (p_safety or p_pref is null or coalesce((np.prefs ->> p_pref)::boolean, true));
end $$;

create or replace function app.notify_family(p_family uuid, p_title text, p_body text default '', p_tone text default 'info', p_href text default '', p_safety boolean default false, p_pref text default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  insert into public.notifications (profile_id, title, body, tone, href, safety)
  select p.id, p_title, coalesce(p_body, ''), p_tone, coalesce(p_href, ''), p_safety
  from public.family_members fm
  join public.profiles p on p.id = fm.profile_id and p.active
  left join public.notification_prefs np on np.profile_id = p.id
  where fm.family_id = p_family
    and (p_safety or p_pref is null or coalesce((np.prefs ->> p_pref)::boolean, true));
end $$;

create or replace function public.mark_notifications_read(p_ids uuid[] default null)
returns void language sql security definer set search_path = '' as $$
  update public.notifications set read_at = now()
  where profile_id = auth.uid() and app.ok() and read_at is null and (p_ids is null or id = any (p_ids))
$$;

-- ------------------------------------------------------------------ small helpers

create or replace function app.child_name(p_child uuid) returns text
language sql stable security definer set search_path = '' as $$ select c.first from public.children c where c.id = p_child $$;

create or replace function app.weekday_of(d date) returns public.weekday
language sql immutable as $$
  select (array['mon','tue','wed','thu','fri'])[extract(isodow from d)::int]::public.weekday
$$;

-- When the van leaves for a slot today: the route's start time, or 6:40 / 2:30 when not set.
create or replace function app.van_left(p_child uuid, p_slot public.slot) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.children c
    join public.routes r on r.id = case p_slot when 'am' then c.am_route_id else c.pm_route_id end
    left join public.runs ru on ru.route_id = r.id and ru.date = app.today()
    where c.id = p_child
      and (ru.status in ('running', 'done')
           or (now() at time zone 'America/New_York')::time > coalesce(r.start_time, case p_slot when 'am' then time '06:40' else time '14:30' end))
  )
$$;

-- ------------------------------------------------------------------ the day's runs (built on demand, idempotent)

create or replace function app.ensure_runs(d date) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if extract(isodow from d) > 5 then return; end if;

  insert into public.runs (route_id, date, driver_id)
  select r.id, d, coalesce(
           (select t.cover_id from public.time_off t
             where t.driver_id = r.driver_id and t.status = 'approved' and d between t.from_date and t.to_date and t.cover_id is not null
             limit 1),
           r.driver_id)
  from public.routes r
  where r.active
  on conflict (route_id, date) do nothing;

  insert into public.run_stops (run_id, stop_id)
  select ru.id, s.id from public.runs ru join public.route_stops s on s.route_id = ru.route_id
  where ru.date = d
  on conflict do nothing;

  insert into public.run_children (run_id, child_id, state)
  select distinct on (ru.id, c.id) ru.id, c.id,
         case when exists (select 1 from public.absences a where a.child_id = c.id and a.date = d and (a.slot = 'both' or a.slot = r.slot::text))
              then 'absent'::public.run_child_state else 'waiting'::public.run_child_state end
  from public.runs ru
  join public.routes r on r.id = ru.route_id
  join public.route_stops s on s.route_id = r.id
  join public.route_stop_children rsc on rsc.stop_id = s.id
  join public.children c on c.id = rsc.child_id
  where ru.date = d and ru.status = 'not_started'
    and c.status = 'active'
    and app.weekday_of(d) = any (c.days)
    and (c.service = 'both' or c.service::text = r.slot::text)
    and (c.start_date is null or c.start_date <= d)
  on conflict do nothing;
end $$;

create or replace function public.prepare_today() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not (app.is_office() or app.is_driver()) then raise exception 'not allowed'; end if;
  perform app.ensure_runs(app.today());
end $$;

-- ------------------------------------------------------------------ parents

create or replace function public.report_absence(p_child uuid, p_date date, p_slot text, p_reason text default '')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  c public.children;
  notice int := p_date - app.today();
  late boolean;
  fee numeric := (select fee_late_cancel from public.settings where id = 1);
  aid uuid;
begin
  if not (p_child in (select app.my_children()) or app.is_office()) then raise exception 'not allowed'; end if;
  if p_slot not in ('am', 'pm', 'both') then raise exception 'bad slot'; end if;
  if p_date < app.today() then raise exception 'That day has passed.'; end if;
  select * into c from public.children where id = p_child;

  if p_date = app.today() and app.is_parent() then
    if (p_slot in ('am', 'both') and c.service in ('both', 'am') and app.van_left(p_child, 'am'))
       and (p_slot = 'am' or not (c.service in ('both', 'pm')) or app.van_left(p_child, 'pm')) then
      raise exception 'The van has already left. Call the office.';
    end if;
    if p_slot = 'pm' and app.van_left(p_child, 'pm') then
      raise exception 'The van has already left. Call the office.';
    end if;
  end if;

  late := notice < 7;
  insert into public.absences (child_id, date, slot, reported_by, reporter_id, reason, late)
  values (p_child, p_date, p_slot, case when app.is_parent() then 'parent'::public.reporter else 'office'::public.reporter end, auth.uid(), coalesce(p_reason, ''), late)
  on conflict (child_id, date, slot) do update set reason = excluded.reason
  returning id into aid;

  update public.run_children rc set state = 'absent', at = now()
  from public.runs ru join public.routes r on r.id = ru.route_id
  where rc.run_id = ru.id and rc.child_id = p_child and ru.date = p_date and rc.state = 'waiting'
    and (p_slot = 'both' or r.slot::text = p_slot);

  if app.is_parent() then
    perform app.notify_office(
      c.first || ' ' || c.last || ' won''t ride ' || to_char(p_date, 'Dy, Mon FMDD'),
      case when late then 'Less than a week''s notice, so the $' || trim(to_char(fee, 'FM999990.00')) || ' fee applies unless you waive it.' else 'Reported by the parent.' end,
      case when late then 'alert' else 'info' end, '/schedules');
  end if;
  return jsonb_build_object('id', aid, 'late', late, 'fee', case when late then fee else 0 end);
end $$;

create or replace function public.cancel_absence(p_absence uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare a public.absences;
begin
  select * into a from public.absences where id = p_absence;
  if a.id is null or not (a.child_id in (select app.my_children()) or app.is_office()) then raise exception 'not allowed'; end if;
  if a.date < app.today() or a.invoiced then raise exception 'This absence can no longer be changed.'; end if;
  delete from public.absences where id = p_absence;
  update public.run_children rc set state = 'waiting', at = null
  from public.runs ru where rc.run_id = ru.id and rc.child_id = a.child_id and ru.date = a.date and ru.status = 'not_started' and rc.state = 'absent';
end $$;

create or replace function public.request_change(p_child uuid, p_kind public.change_kind, p_summary text, p_effective date)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  notice int := p_effective - app.today();
  fee boolean;
  rid uuid;
  c public.children;
begin
  if not (p_child in (select app.my_children())) then raise exception 'not allowed'; end if;
  if p_effective <= app.today() then raise exception 'Pick a day after today.'; end if;
  select * into c from public.children where id = p_child;
  fee := notice < 7 and p_kind in ('drop_day', 'pause', 'end');
  insert into public.change_requests (child_id, kind, summary, effective, requested_by, notice_days, fee_applies)
  values (p_child, p_kind, coalesce(p_summary, ''), p_effective, auth.uid(), notice, fee)
  returning id into rid;
  perform app.notify_office('Change request: ' || c.first || ' ' || c.last, coalesce(nullif(p_summary, ''), replace(p_kind::text, '_', ' ')), 'info', '/schedules', false, 'changes');
  return jsonb_build_object('id', rid, 'notice', notice, 'fee', fee);
end $$;

create or replace function public.add_approved_adult(p_child uuid, p_name text, p_relationship text, p_phone text, p_photo text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare aid uuid; c public.children;
begin
  if not (p_child in (select app.my_children()) or app.is_office()) then raise exception 'not allowed'; end if;
  if length(trim(p_name)) < 2 then raise exception 'Enter their full name.'; end if;
  select * into c from public.children where id = p_child;
  insert into public.approved_adults (child_id, name, relationship, phone, photo_path, added_by)
  values (p_child, trim(p_name), trim(coalesce(p_relationship, '')), trim(coalesce(p_phone, '')), p_photo, auth.uid())
  returning id into aid;
  if app.is_parent() then
    perform app.notify_office('New approved adult for ' || c.first, trim(p_name) || coalesce(' · ' || nullif(trim(p_relationship), ''), ''), 'info', '/families/' || c.family_id);
  end if;
  return aid;
end $$;

create or replace function public.remove_approved_adult(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare a public.approved_adults; c public.children;
begin
  select * into a from public.approved_adults where id = p_id;
  if a.id is null or not (a.child_id in (select app.my_children()) or app.is_office()) then raise exception 'not allowed'; end if;
  select * into c from public.children where id = a.child_id;
  delete from public.approved_adults where id = p_id;
  if app.is_parent() then
    perform app.notify_office('Approved adult removed for ' || c.first, a.name, 'info', '/families/' || c.family_id);
  end if;
end $$;

create or replace function public.set_child_notes(p_child uuid, p_notes text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not (p_child in (select app.my_children()) or app.is_office()) then raise exception 'not allowed'; end if;
  update public.children set notes = left(coalesce(p_notes, ''), 1000) where id = p_child;
end $$;

create or replace function public.set_child_photo(p_child uuid, p_path text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not (p_child in (select app.my_children()) or app.is_office()) then raise exception 'not allowed'; end if;
  if p_path is not null and p_path not like 'children/' || p_child::text || '/%' then raise exception 'bad path'; end if;
  update public.children set photo_path = p_path where id = p_child;
end $$;

create or replace function public.set_my_photo(p_path text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not app.ok() then raise exception 'not allowed'; end if;
  if p_path is not null and p_path not like 'people/' || auth.uid()::text || '/%' then raise exception 'bad path'; end if;
  update public.profiles set photo_path = p_path where id = auth.uid();
end $$;

-- Drivers change their own phone; the office is told. Parents ask the office.
create or replace function public.set_my_phone(p_phone text) returns void
language plpgsql security definer set search_path = '' as $$
declare old text; n text;
begin
  if not app.is_driver() then raise exception 'Ask the office to change your phone number.'; end if;
  select phone, name into old, n from public.profiles where id = auth.uid();
  update public.profiles set phone = trim(p_phone) where id = auth.uid();
  perform app.notify_office(n || ' changed their phone number', coalesce(nullif(old, ''), 'none') || ' → ' || trim(p_phone), 'info', '/drivers/' || auth.uid());
end $$;

create or replace function public.touch_last_active() returns void
language sql security definer set search_path = '' as $$
  update public.profiles set last_active_at = now() where id = auth.uid() and app.ok()
$$;

-- ------------------------------------------------------------------ messages

create or replace function public.send_message(p_body text, p_conversation uuid default null, p_family uuid default null, p_driver uuid default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  conv uuid := p_conversation;
  side text;
  me public.profiles;
  fam uuid;
  mid uuid;
  conv_row public.conversations;
begin
  select * into me from public.profiles where id = auth.uid();
  if trim(coalesce(p_body, '')) = '' then raise exception 'Write a message first.'; end if;

  if app.is_office() then
    side := 'office';
    if conv is null and p_family is not null then
      insert into public.conversations (family_id, subject) values (p_family, '') on conflict (family_id) where family_id is not null do update set updated_at = now() returning id into conv;
    elsif conv is null and p_driver is not null then
      insert into public.conversations (driver_id, subject) values (p_driver, '') on conflict (driver_id) where driver_id is not null do update set updated_at = now() returning id into conv;
    end if;
  elsif app.is_parent() then
    side := 'parent';
    select family_id into fam from public.family_members where profile_id = auth.uid() limit 1;
    insert into public.conversations (family_id, subject) values (fam, '') on conflict (family_id) where family_id is not null do update set updated_at = now() returning id into conv;
  elsif app.is_driver() then
    side := 'driver';
    insert into public.conversations (driver_id, subject) values (auth.uid(), '') on conflict (driver_id) where driver_id is not null do update set updated_at = now() returning id into conv;
  else
    raise exception 'not allowed';
  end if;
  if conv is null then raise exception 'No conversation.'; end if;

  insert into public.messages (conversation_id, sender_id, sender_side, author, body)
  values (conv, auth.uid(), side, me.name, left(trim(p_body), 4000)) returning id into mid;

  select * into conv_row from public.conversations where id = conv;
  if side = 'office' then
    update public.conversations set updated_at = now(), office_read_at = now() where id = conv;
    if conv_row.family_id is not null then
      perform app.notify_family(conv_row.family_id, 'New message from the office', left(trim(p_body), 140), 'info', '/messages', false, 'messages');
    else
      perform app.notify(conv_row.driver_id, 'New message from the office', left(trim(p_body), 140), 'info', '/messages');
    end if;
  else
    update public.conversations set updated_at = now(), member_read_at = now() where id = conv;
    perform app.notify_office('Message from ' || me.name, left(trim(p_body), 140), 'info', '/messages?c=' || conv, false, 'messages');
  end if;
  return mid;
end $$;

create or replace function public.mark_conversation_read(p_conversation uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if app.is_office() then
    update public.conversations set office_read_at = now() where id = p_conversation;
  else
    update public.conversations set member_read_at = now()
    where id = p_conversation and (family_id in (select app.my_families()) or driver_id = auth.uid());
  end if;
end $$;

create or replace function public.mark_announcement_read(p_announcement uuid) returns void
language sql security definer set search_path = '' as $$
  update public.announcement_recipients set read_at = coalesce(read_at, now())
  where announcement_id = p_announcement and profile_id = auth.uid() and app.ok()
$$;

-- Office sends an announcement: recipients are resolved here so reach is exact.
create or replace function public.send_announcement(p_title text, p_body text, p_kind text, p_value text, p_label text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare aid uuid; n int;
begin
  if not app.is_office() then raise exception 'not allowed'; end if;
  insert into public.announcements (title, body, audience_kind, audience_value, audience_label, sent_by, sent_by_name)
  values (trim(p_title), trim(p_body), p_kind, coalesce(p_value, ''), p_label, auth.uid(), app.actor_name())
  returning id into aid;

  insert into public.announcement_recipients (announcement_id, profile_id)
  select distinct aid, x.pid from (
    select fm.profile_id as pid
    from public.family_members fm
    join public.families f on f.id = fm.family_id and f.status = 'active'
    where p_kind = 'everyone'
       or (p_kind = 'area' and f.area = p_value)
       or (p_kind = 'school' and exists (select 1 from public.children c where c.family_id = f.id and c.status = 'active' and c.school_id::text = p_value))
       or (p_kind = 'route' and exists (
             select 1 from public.children c
             join public.route_stop_children rsc on rsc.child_id = c.id
             join public.route_stops s on s.id = rsc.stop_id
             where c.family_id = f.id and s.route_id::text = p_value))
    union
    select d.id from public.drivers d join public.profiles p on p.id = d.id and p.active
    where p_kind in ('drivers', 'everyone')
  ) x
  join public.profiles p on p.id = x.pid and p.active;

  get diagnostics n = row_count;
  update public.announcements set reach = n where id = aid;

  insert into public.notifications (profile_id, title, body, tone, href)
  select r.profile_id, trim(p_title), left(trim(p_body), 140), 'info', '/messages'
  from public.announcement_recipients r where r.announcement_id = aid;
  return jsonb_build_object('id', aid, 'reach', n);
end $$;

-- ------------------------------------------------------------------ drivers: names of who may receive a child (no phone numbers)

create or replace function public.driver_receivers(p_child uuid)
returns table (id uuid, name text, relationship text, photo_path text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not (app.is_office() or p_child in (select app.driver_children())) then raise exception 'not allowed'; end if;
  return query
    select p.id, p.name, coalesce(nullif(fm.relationship, ''), 'Parent'), p.photo_path
    from public.children c
    join public.family_members fm on fm.family_id = c.family_id
    join public.profiles p on p.id = fm.profile_id and p.active
    where c.id = p_child
    union all
    select a.id, a.name, a.relationship, a.photo_path from public.approved_adults a where a.child_id = p_child;
end $$;

-- ------------------------------------------------------------------ drivers: the run

create or replace function app.my_run(p_run uuid) returns public.runs
language plpgsql security definer set search_path = '' as $$
declare r public.runs;
begin
  select * into r from public.runs where id = p_run;
  if r.id is null then raise exception 'No such run.'; end if;
  if not (app.is_office() or (app.is_driver() and r.driver_id = auth.uid())) then raise exception 'This run belongs to another driver.'; end if;
  return r;
end $$;

create or replace function app.run_log(p_run uuid, p_text text, p_tone text default 'info') returns void
language sql security definer set search_path = '' as $$
  insert into public.run_events (run_id, text, tone) values (p_run, p_text, p_tone)
$$;

create or replace function public.run_clock_in(p_run uuid, p_lat double precision default null, p_lng double precision default null)
returns void language plpgsql security definer set search_path = '' as $$
declare r public.runs := app.my_run(p_run);
begin
  if r.date <> app.today() then raise exception 'You can only clock in for today''s runs.'; end if;
  if r.clock_in is not null then return; end if;
  update public.runs set clock_in = now(), last_lat = coalesce(p_lat, last_lat), last_lng = coalesce(p_lng, last_lng) where id = p_run;
  perform app.run_log(p_run, 'Clocked in');
end $$;

create or replace function public.run_pretrip(p_run uuid, p_items jsonb, p_passed boolean, p_odometer int default null, p_fuel_level numeric default null,
  p_fuel_gallons numeric default null, p_fuel_cost numeric default null, p_notes text default '')
returns void language plpgsql security definer set search_path = '' as $$
declare r public.runs := app.my_run(p_run); rt public.routes;
begin
  if r.clock_in is null then raise exception 'Clock in first.'; end if;
  select * into rt from public.routes where id = r.route_id;
  insert into public.vehicle_checks (run_id, van_id, driver_id, items, passed, odometer, fuel_level, fuel_gallons, fuel_cost, notes)
  values (p_run, rt.van_id, auth.uid(), coalesce(p_items, '{}'::jsonb), p_passed, p_odometer, p_fuel_level, p_fuel_gallons, p_fuel_cost, coalesce(p_notes, ''));
  if p_odometer is not null then
    update public.vans set mileage = greatest(mileage, p_odometer) where id = rt.van_id;
    update public.runs set start_miles = p_odometer where id = p_run;
  end if;
  if p_fuel_level is not null then update public.vans set fuel_level = p_fuel_level where id = rt.van_id; end if;
  if p_passed then
    update public.runs set check_passed_at = now() where id = p_run;
    perform app.run_log(p_run, 'Pre-trip check passed', 'good');
  else
    perform app.run_log(p_run, 'Pre-trip check failed', 'bad');
    perform app.notify_office('Pre-trip check failed', (select name from public.vans where id = rt.van_id) || ': ' || coalesce(nullif(p_notes, ''), 'see the check'), 'alert', '/fleet', true);
  end if;
end $$;

create or replace function public.run_start(p_run uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.runs := app.my_run(p_run);
begin
  if r.check_passed_at is null then raise exception 'Pass the pre-trip check first.'; end if;
  if r.status <> 'not_started' then return; end if;
  perform app.ensure_runs(r.date);
  update public.runs set status = 'running', started_at = now(), last_seen_at = now() where id = p_run;
  perform app.run_log(p_run, 'Route started');
end $$;

create or replace function public.run_location(p_run uuid, p_lat double precision, p_lng double precision, p_heading double precision default null,
  p_speed double precision default null, p_accuracy double precision default null)
returns void language plpgsql security definer set search_path = '' as $$
declare r public.runs;
begin
  select * into r from public.runs where id = p_run and driver_id = auth.uid() and app.is_driver();
  if r.id is null or r.status <> 'running' then return; end if;
  insert into public.van_locations (run_id, lat, lng, heading, speed, accuracy) values (p_run, p_lat, p_lng, p_heading, p_speed, p_accuracy);
  update public.runs set last_lat = p_lat, last_lng = p_lng, last_heading = p_heading, last_seen_at = now(), quiet_alerted_at = null where id = p_run;
  if r.quiet_alerted_at is not null then
    perform app.notify_office((select name from public.profiles where id = auth.uid()) || '''s location is back', 'The van is sending its position again.', 'good', '/live');
  end if;
end $$;

create or replace function public.run_arrive(p_run uuid, p_stop uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.runs := app.my_run(p_run); s public.route_stops;
begin
  select * into s from public.route_stops where id = p_stop and route_id = r.route_id;
  if s.id is null then raise exception 'Not a stop on this route.'; end if;
  update public.run_stops set arrived_at = coalesce(arrived_at, now()) where run_id = p_run and stop_id = p_stop;
  update public.runs set current_stop = s.position where id = p_run;
  perform app.run_log(p_run, 'Arrived at ' || s.label);
end $$;

create or replace function public.run_depart(p_run uuid, p_stop uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.runs := app.my_run(p_run); s public.route_stops;
begin
  select * into s from public.route_stops where id = p_stop and route_id = r.route_id;
  update public.run_stops set done_at = now(), arrived_at = coalesce(arrived_at, now()) where run_id = p_run and stop_id = p_stop;
  update public.runs set current_stop = s.position + 1 where id = p_run;
  perform app.run_log(p_run, 'Left ' || s.label);
end $$;

-- p_state: 'on' (boarded), 'off' (handed off; p_by = who received), 'absent', 'held' (no approved adult), 'waiting' (undo)
create or replace function public.run_child(p_run uuid, p_child uuid, p_state public.run_child_state, p_by text default '')
returns void language plpgsql security definer set search_path = '' as $$
declare
  r public.runs := app.my_run(p_run);
  rt public.routes;
  c public.children;
  who text := coalesce(nullif(trim(p_by), ''), '');
  iid uuid;
begin
  select * into rt from public.routes where id = r.route_id;
  select * into c from public.children where id = p_child;
  if not exists (select 1 from public.run_children where run_id = p_run and child_id = p_child) then raise exception 'This child isn''t on this run.'; end if;
  if p_state = 'off' and who = '' then raise exception 'Choose who received the child.'; end if;
  if p_state = 'off' and who = 'alone' and not c.drop_off_alone then raise exception 'An approved adult must receive this child.'; end if;

  update public.run_children set state = p_state, at = case when p_state = 'waiting' then null else now() end,
    received_by = case when p_state = 'off' then (case when who = 'alone' then 'No adult needed (office OK)' else who end) else '' end
  where run_id = p_run and child_id = p_child;

  if p_state = 'on' then
    perform app.run_log(p_run, c.first || ' on board');
    perform app.notify_family(c.family_id, c.first || ' is on the van', case rt.slot when 'am' then 'Picked up' else 'Picked up from school' end || ' at ' || to_char(now() at time zone 'America/New_York', 'FMHH12:MI AM'), 'good', '/live', false, 'rides');
  elsif p_state = 'off' then
    perform app.run_log(p_run, c.first || ' dropped off · ' || case when who = 'alone' then 'no adult needed' else who end, 'good');
    perform app.notify_family(c.family_id,
      case when rt.slot = 'am' then c.first || ' is at school' else c.first || ' is home' end,
      case when who = 'alone' then 'Dropped off. The office OK''d drop-off without an adult.' when rt.slot = 'am' then 'Checked in at school' else 'Received by ' || who end
        || ' at ' || to_char(now() at time zone 'America/New_York', 'FMHH12:MI AM'),
      'good', '/history', false, 'rides');
  elsif p_state = 'absent' then
    insert into public.absences (child_id, date, slot, reported_by, reporter_id, reason, late)
    values (p_child, r.date, rt.slot::text, 'driver', auth.uid(), 'Not at the stop after the wait', false)
    on conflict (child_id, date, slot) do nothing;
    perform app.run_log(p_run, c.first || ' marked absent');
    perform app.notify_family(c.family_id, c.first || ' was marked absent', 'The driver waited at the stop and moved on. Call the office if this is wrong.', 'alert', '/live', true);
    perform app.notify_office(c.first || ' ' || c.last || ' marked absent', 'Not at the stop after the wait · ' || rt.name, 'info', '/', false, 'absences');
  elsif p_state = 'held' then
    insert into public.incidents (title, kind, severity, run_id, route_id, driver_id, child_ids, children_safe, summary, location, lat, lng)
    values ('No approved adult at home', 'no_adult', 'medium', p_run, r.route_id, r.driver_id, array[p_child], true,
            c.first || ' ' || c.last || ' is staying on the van. Nobody on the approved list was there after the wait.',
            coalesce((select s.address from public.route_stops s join public.route_stop_children x on x.stop_id = s.id where x.child_id = p_child and s.route_id = r.route_id limit 1), ''),
            r.last_lat, r.last_lng)
    returning id into iid;
    insert into public.incident_events (incident_id, who, text) values (iid, app.actor_name(), 'Driver alerted the office. Child kept on the van.');
    perform app.run_log(p_run, 'No approved adult for ' || c.first || ' · office alerted, staying on the van', 'bad');
    perform app.notify_office('No approved adult for ' || c.first || ' ' || c.last, 'Call the parent and approved adults, then tell the driver where to go.', 'alert', '/incidents?i=' || iid, true);
    perform app.notify_family(c.family_id, 'Nobody was home for ' || c.first, c.first || ' is safe on the van. The office is calling you now.', 'alert', '/live', true);
  else
    perform app.run_log(p_run, 'Undid ' || c.first);
  end if;
end $$;

create or replace function public.run_late(p_run uuid, p_minutes int, p_note text default '') returns void
language plpgsql security definer set search_path = '' as $$
declare r public.runs := app.my_run(p_run); rt public.routes; f uuid;
begin
  select * into rt from public.routes where id = r.route_id;
  update public.runs set late_minutes = greatest(0, p_minutes), late_note = coalesce(p_note, '') where id = p_run;
  perform app.run_log(p_run, 'Running about ' || p_minutes || ' minutes late', 'bad');
  perform app.notify_office(rt.name || ' is running late', 'About ' || p_minutes || ' minutes' || coalesce(' · ' || nullif(p_note, ''), ''), 'alert', '/', false, 'late');
  for f in
    select distinct c.family_id from public.run_children rc join public.children c on c.id = rc.child_id
    where rc.run_id = p_run and rc.state in ('waiting', 'on')
  loop
    perform app.notify_family(f, 'The van is running late', 'About ' || p_minutes || ' minutes behind. We''ll keep you posted.', 'alert', '/live', true);
  end loop;
end $$;

create or replace function public.run_finish(p_run uuid, p_rows jsonb, p_end_miles int default null) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.runs := app.my_run(p_run); left_on int; rt public.routes;
begin
  select count(*) into left_on from public.run_children where run_id = p_run and state in ('on', 'waiting');
  if left_on > 0 and exists (select 1 from public.run_children where run_id = p_run and state = 'on') then
    raise exception 'A child is still checked on. Hand them off or alert the office first.';
  end if;
  select * into rt from public.routes where id = r.route_id;
  update public.runs set status = 'done', ended_at = now(), empty_van_checked_at = now(), end_miles = p_end_miles,
    clock_out = coalesce(clock_out, now())
  where id = p_run;
  if p_end_miles is not null then update public.vans set mileage = greatest(mileage, p_end_miles) where id = rt.van_id; end if;
  perform app.run_log(p_run, 'Empty-van check done · route closed · clocked out', 'good');
end $$;

create or replace function public.run_clock_out(p_run uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.runs := app.my_run(p_run);
begin
  update public.runs set clock_out = coalesce(clock_out, now()) where id = p_run;
end $$;

-- ------------------------------------------------------------------ drivers: incidents, training, time off

create or replace function public.report_incident(p_kind public.incident_kind, p_title text, p_summary text, p_children_safe boolean,
  p_run uuid default null, p_child_ids uuid[] default '{}', p_location text default '', p_lat double precision default null,
  p_lng double precision default null, p_photos text[] default '{}', p_severity public.severity default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare iid uuid; r public.runs; sev public.severity;
begin
  if not (app.is_driver() or app.is_office()) then raise exception 'not allowed'; end if;
  if p_run is not null then r := app.my_run(p_run); end if;
  sev := coalesce(p_severity, case when not coalesce(p_children_safe, true) or p_kind in ('medical', 'safety') then 'high'::public.severity
                                    when p_kind in ('vehicle', 'no_adult') then 'medium'::public.severity else 'low'::public.severity end);
  insert into public.incidents (title, kind, severity, run_id, route_id, driver_id, child_ids, children_safe, summary, location, lat, lng, photo_paths)
  values (trim(p_title), p_kind, sev, p_run, r.route_id, case when app.is_driver() then auth.uid() else r.driver_id end, coalesce(p_child_ids, '{}'),
          p_children_safe, coalesce(p_summary, ''), coalesce(p_location, ''), coalesce(p_lat, r.last_lat), coalesce(p_lng, r.last_lng), coalesce(p_photos, '{}'))
  returning id into iid;
  insert into public.incident_events (incident_id, who, text) values (iid, app.actor_name(), 'Reported' || case when p_children_safe = false then ' · children NOT confirmed safe' else '' end);
  if p_run is not null then perform app.run_log(p_run, 'Incident reported: ' || trim(p_title), 'bad'); end if;
  perform app.notify_office('Incident: ' || trim(p_title), app.actor_name() || coalesce(' · ' || nullif(p_location, ''), ''), 'alert', '/incidents?i=' || iid, true);
  return iid;
end $$;

create or replace function public.complete_course(p_course uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not app.is_driver() then raise exception 'not allowed'; end if;
  if not exists (select 1 from public.courses where id = p_course and status = 'approved') then raise exception 'No such course.'; end if;
  insert into public.course_completions (course_id, driver_id) values (p_course, auth.uid()) on conflict do nothing;
end $$;

create or replace function public.request_time_off(p_from date, p_to date, p_reason text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare tid uuid;
begin
  if not app.is_driver() then raise exception 'not allowed'; end if;
  if p_from < app.today() then raise exception 'Pick a day from today on.'; end if;
  if p_to < p_from then raise exception 'The last day is before the first.'; end if;
  insert into public.time_off (driver_id, from_date, to_date, reason) values (auth.uid(), p_from, p_to, coalesce(p_reason, '')) returning id into tid;
  perform app.notify_office(app.actor_name() || ' asked for time off', to_char(p_from, 'Mon FMDD') || case when p_to <> p_from then ' – ' || to_char(p_to, 'Mon FMDD') else '' end || coalesce(' · ' || nullif(p_reason, ''), ''), 'info', '/drivers', false, 'timeoff');
  return tid;
end $$;

create or replace function public.cancel_time_off(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.time_off where id = p_id and driver_id = auth.uid() and app.is_driver() and status = 'pending';
end $$;

-- ------------------------------------------------------------------ the van went quiet (run every minute by pg_cron)

create or replace function app.check_quiet_vans() returns void
language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  for r in
    select ru.id, ru.route_id, rt.name as route_name, p.name as driver_name, ru.last_seen_at
    from public.runs ru
    join public.routes rt on rt.id = ru.route_id
    left join public.profiles p on p.id = ru.driver_id
    where ru.status = 'running' and ru.quiet_alerted_at is null
      and coalesce(ru.last_seen_at, ru.started_at) < now() - interval '3 minutes'
  loop
    update public.runs set quiet_alerted_at = now() where id = r.id;
    perform app.run_log(r.id, 'Location stopped updating', 'bad');
    perform app.notify_office(
      coalesce(r.driver_name, 'A driver') || '''s location stopped updating',
      r.route_name || ' · last seen ' || to_char(coalesce(r.last_seen_at, now()) at time zone 'America/New_York', 'FMHH12:MI AM') || '. The app may be closed or the phone off. Check in with the driver.',
      'alert', '/live', true);
  end loop;
end $$;
