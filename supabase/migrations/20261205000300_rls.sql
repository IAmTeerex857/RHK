-- Row-level security: the real permission boundary.
--   owner  everything
--   staff  everything except money (prices, bills, payments)
--   driver their routes and the children on them; their own shifts, checks, messages, training
--   parent their own family, children, bills and messages; the van and driver of their children's routes
-- Every policy requires a code-verified session (app.role() is null until the emailed code is entered).
-- Parent and driver writes go through security-definer functions (next migration) that enforce the business rules.

-- ------------------------------------------------------------------ visibility helpers

create or replace function app.parent_profiles() returns setof uuid
language sql stable security definer set search_path = '' as $$
  -- co-guardians on the same family, and the drivers of the routes their children ride
  select fm.profile_id from public.family_members fm where fm.family_id in (select app.my_families())
  union
  select r.driver_id from public.routes r where r.id in (select app.parent_routes()) and r.driver_id is not null
  union
  select ru.driver_id from public.runs ru where ru.route_id in (select app.parent_routes()) and ru.date = app.today() and ru.driver_id is not null
$$;

create or replace function app.driver_families() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select distinct c.family_id from public.children c where c.id in (select app.driver_children())
$$;

create or replace function app.visible_runs() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select ru.id from public.runs ru
  where app.is_office()
     or (app.is_driver() and (ru.driver_id = auth.uid() or (ru.route_id in (select app.driver_routes()) and ru.date >= app.today())))
     or (app.is_parent() and ru.route_id in (select app.parent_routes()) and ru.date = app.today())
$$;

grant execute on all functions in schema app to authenticated, service_role;

-- ------------------------------------------------------------------ turn RLS on everywhere

do $$
declare t text;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;

-- ------------------------------------------------------------------ settings and places

create policy "read settings" on public.settings for select to authenticated using (app.ok());
create policy "owner edits settings" on public.settings for update to authenticated using (app.is_owner()) with check (app.is_owner());

create policy "read schools" on public.schools for select to authenticated using (app.ok());
create policy "office writes schools" on public.schools for all to authenticated using (app.is_office()) with check (app.is_office());

create policy "office and drivers read satellites" on public.satellite_stops for select to authenticated using (app.is_office() or app.is_driver());
create policy "office writes satellites" on public.satellite_stops for all to authenticated using (app.is_office()) with check (app.is_office());

create policy "read vans" on public.vans for select to authenticated using (app.ok());
create policy "office writes vans" on public.vans for all to authenticated using (app.is_office()) with check (app.is_office());

-- ------------------------------------------------------------------ people

create policy "read profiles" on public.profiles for select to authenticated using (
  id = auth.uid()
  or app.is_office()
  or (app.is_parent() and id in (select app.parent_profiles()))
);
create policy "office edits profiles" on public.profiles for update to authenticated using (app.is_office()) with check (app.is_office());
-- Roles and the active flag change only through the server (owner checked there), never from a browser.
revoke update (role, active, email) on public.profiles from authenticated;

create policy "own prefs" on public.notification_prefs for all to authenticated using (profile_id = auth.uid() and app.ok()) with check (profile_id = auth.uid() and app.ok());

create policy "read drivers" on public.drivers for select to authenticated using (
  app.is_office() or id = auth.uid()
  or (app.is_parent() and id in (select app.parent_profiles()))
);
create policy "office writes drivers" on public.drivers for all to authenticated using (app.is_office()) with check (app.is_office());

create policy "read families" on public.families for select to authenticated using (
  app.is_office() or id in (select app.my_families())
);
create policy "office writes families" on public.families for all to authenticated using (app.is_office()) with check (app.is_office());

create policy "read family members" on public.family_members for select to authenticated using (
  app.is_office() or family_id in (select app.my_families())
);
create policy "office writes family members" on public.family_members for all to authenticated using (app.is_office()) with check (app.is_office());

create policy "read children" on public.children for select to authenticated using (
  app.is_office() or id in (select app.my_children()) or id in (select app.driver_children())
);
create policy "office writes children" on public.children for all to authenticated using (app.is_office()) with check (app.is_office());

create policy "read prices" on public.child_prices for select to authenticated using (
  app.is_owner() or child_id in (select app.my_children())
);
create policy "owner writes prices" on public.child_prices for all to authenticated using (app.is_owner()) with check (app.is_owner());

-- Drivers never read this table (it holds phone numbers); they get names through public.driver_receivers().
create policy "read approved adults" on public.approved_adults for select to authenticated using (
  app.is_office() or child_id in (select app.my_children())
);
create policy "office writes approved adults" on public.approved_adults for all to authenticated using (app.is_office()) with check (app.is_office());

-- ------------------------------------------------------------------ routes

create policy "read routes" on public.routes for select to authenticated using (
  app.is_office() or id in (select app.driver_routes()) or id in (select app.parent_routes())
);
create policy "office writes routes" on public.routes for all to authenticated using (app.is_office()) with check (app.is_office());

-- Parents see the school stops and their own home stop, never other families' homes.
create policy "read route stops" on public.route_stops for select to authenticated using (
  app.is_office()
  or route_id in (select app.driver_routes())
  or (route_id in (select app.parent_routes()) and (kind = 'school' or family_id in (select app.my_families())))
);
create policy "office writes route stops" on public.route_stops for all to authenticated using (app.is_office()) with check (app.is_office());

create policy "read stop children" on public.route_stop_children for select to authenticated using (
  app.is_office()
  or stop_id in (select s.id from public.route_stops s where s.route_id in (select app.driver_routes()))
  or child_id in (select app.my_children())
);
create policy "office writes stop children" on public.route_stop_children for all to authenticated using (app.is_office()) with check (app.is_office());

-- ------------------------------------------------------------------ ride days

create policy "read runs" on public.runs for select to authenticated using (id in (select app.visible_runs()));
create policy "office writes runs" on public.runs for all to authenticated using (app.is_office()) with check (app.is_office());

create policy "read run stops" on public.run_stops for select to authenticated using (run_id in (select app.visible_runs()));
create policy "office writes run stops" on public.run_stops for all to authenticated using (app.is_office()) with check (app.is_office());

create policy "read run children" on public.run_children for select to authenticated using (
  app.is_office()
  or (app.is_driver() and run_id in (select app.visible_runs()))
  or child_id in (select app.my_children())
);
create policy "office writes run children" on public.run_children for all to authenticated using (app.is_office()) with check (app.is_office());

create policy "read run events" on public.run_events for select to authenticated using (
  app.is_office() or (app.is_driver() and run_id in (select app.visible_runs()))
);

create policy "read van locations" on public.van_locations for select to authenticated using (
  app.is_office()
  or (run_id in (select app.visible_runs()) and recorded_at > now() - interval '12 hours')
);

create policy "read vehicle checks" on public.vehicle_checks for select to authenticated using (app.is_office() or driver_id = auth.uid());
create policy "office writes vehicle checks" on public.vehicle_checks for all to authenticated using (app.is_office()) with check (app.is_office());

create policy "office reads van service" on public.van_service for select to authenticated using (app.is_office());
create policy "office writes van service" on public.van_service for all to authenticated using (app.is_office()) with check (app.is_office());

create policy "read time off" on public.time_off for select to authenticated using (app.is_office() or driver_id = auth.uid());
create policy "office writes time off" on public.time_off for all to authenticated using (app.is_office()) with check (app.is_office());

-- ------------------------------------------------------------------ intake, schedules

create policy "office reads applications" on public.applications for select to authenticated using (app.is_office());
create policy "office writes applications" on public.applications for update to authenticated using (app.is_office()) with check (app.is_office());
create policy "owner deletes applications" on public.applications for delete to authenticated using (app.is_owner());

create policy "read change requests" on public.change_requests for select to authenticated using (
  app.is_office() or child_id in (select app.my_children())
);
create policy "office writes change requests" on public.change_requests for all to authenticated using (app.is_office()) with check (app.is_office());

create policy "read absences" on public.absences for select to authenticated using (
  app.is_office() or child_id in (select app.my_children())
  or (app.is_driver() and child_id in (select app.driver_children()) and date >= app.today())
);
create policy "office writes absences" on public.absences for all to authenticated using (app.is_office()) with check (app.is_office());

create policy "read programs" on public.programs for select to authenticated using (
  app.is_office() or id in (select pc.program_id from public.program_children pc where pc.child_id in (select app.my_children()))
);
create policy "office writes programs" on public.programs for all to authenticated using (app.is_office()) with check (app.is_office());
create policy "read program children" on public.program_children for select to authenticated using (
  app.is_office() or child_id in (select app.my_children())
);
create policy "office writes program children" on public.program_children for all to authenticated using (app.is_office()) with check (app.is_office());
create policy "office reads program vans" on public.program_vans for select to authenticated using (app.is_office());
create policy "office writes program vans" on public.program_vans for all to authenticated using (app.is_office()) with check (app.is_office());

-- ------------------------------------------------------------------ money (owner only, plus the family's own)

create policy "read invoices" on public.invoices for select to authenticated using (
  app.is_owner() or family_id in (select app.my_families())
);
create policy "owner writes invoices" on public.invoices for all to authenticated using (app.is_owner()) with check (app.is_owner());

create policy "read invoice lines" on public.invoice_lines for select to authenticated using (
  app.is_owner() or invoice_id in (select i.id from public.invoices i where i.family_id in (select app.my_families()))
);
create policy "owner writes invoice lines" on public.invoice_lines for all to authenticated using (app.is_owner()) with check (app.is_owner());

create policy "read payments" on public.payments for select to authenticated using (
  app.is_owner() or family_id in (select app.my_families())
);
create policy "owner writes payments" on public.payments for all to authenticated using (app.is_owner()) with check (app.is_owner());

create policy "owner reads reminders" on public.reminders_sent for select to authenticated using (app.is_owner());
create policy "owner writes reminders" on public.reminders_sent for all to authenticated using (app.is_owner()) with check (app.is_owner());

-- ------------------------------------------------------------------ safety

create policy "read incidents" on public.incidents for select to authenticated using (app.is_office() or driver_id = auth.uid());
create policy "office writes incidents" on public.incidents for all to authenticated using (app.is_office()) with check (app.is_office());

create policy "read incident events" on public.incident_events for select to authenticated using (
  app.is_office() or incident_id in (select i.id from public.incidents i where i.driver_id = auth.uid())
);
create policy "office writes incident events" on public.incident_events for all to authenticated using (app.is_office()) with check (app.is_office());

-- ------------------------------------------------------------------ messages and alerts

create policy "read conversations" on public.conversations for select to authenticated using (
  app.is_office() or family_id in (select app.my_families()) or (app.is_driver() and driver_id = auth.uid())
);
create policy "office writes conversations" on public.conversations for all to authenticated using (app.is_office()) with check (app.is_office());

create policy "read messages" on public.messages for select to authenticated using (
  conversation_id in (select c.id from public.conversations c)  -- conversations policy applies
);

create policy "read announcements" on public.announcements for select to authenticated using (
  app.is_office() or id in (select r.announcement_id from public.announcement_recipients r where r.profile_id = auth.uid())
);
create policy "read own announcement receipts" on public.announcement_recipients for select to authenticated using (
  app.is_office() or (profile_id = auth.uid() and app.ok())
);

create policy "own notifications" on public.notifications for select to authenticated using (profile_id = auth.uid() and app.ok());

create policy "own push subscriptions" on public.push_subscriptions for all to authenticated
  using (profile_id = auth.uid() and app.ok()) with check (profile_id = auth.uid() and app.ok());

-- ------------------------------------------------------------------ training

create policy "read courses" on public.courses for select to authenticated using (
  app.is_office() or (app.is_driver() and status = 'approved')
);
create policy "office writes courses" on public.courses for all to authenticated using (app.is_office()) with check (app.is_office());

create policy "read completions" on public.course_completions for select to authenticated using (app.is_office() or driver_id = auth.uid());

-- ------------------------------------------------------------------ change history

create policy "office reads history" on public.audit_log for select to authenticated using (
  app.is_owner()
  or (app.is_office() and coalesce(table_name, '') not in ('child_prices', 'invoices', 'invoice_lines', 'payments', 'reminders_sent'))
);

-- ------------------------------------------------------------------ realtime

alter publication supabase_realtime add table
  public.runs, public.run_stops, public.run_children, public.van_locations, public.run_events,
  public.messages, public.conversations, public.notifications, public.incidents, public.absences;

-- ------------------------------------------------------------------ storage (private buckets, signed URLs)

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('photos', 'photos', false, 5242880, array['image/jpeg', 'image/png', 'image/webp', 'image/heic']),
  ('incidents', 'incidents', false, 10485760, array['image/jpeg', 'image/png', 'image/webp', 'image/heic'])
on conflict (id) do nothing;

-- photos/children/<child id>/<file>, photos/adults/<child id>/<file>, photos/people/<profile id>/<file>
create or replace function app.can_read_photo(path text) returns boolean
language sql stable security definer set search_path = '' as $$
  select case (storage.foldername(path))[1]
    when 'children' then app.is_office() or ((storage.foldername(path))[2])::uuid in (select app.my_children()) or ((storage.foldername(path))[2])::uuid in (select app.driver_children())
    when 'adults'   then app.is_office() or ((storage.foldername(path))[2])::uuid in (select app.my_children()) or ((storage.foldername(path))[2])::uuid in (select app.driver_children())
    when 'people'   then app.ok()
    else false
  end
$$;

create or replace function app.can_write_photo(path text) returns boolean
language sql stable security definer set search_path = '' as $$
  select case (storage.foldername(path))[1]
    when 'children' then app.is_office() or ((storage.foldername(path))[2])::uuid in (select app.my_children())
    when 'adults'   then app.is_office() or ((storage.foldername(path))[2])::uuid in (select app.my_children())
    when 'people'   then app.is_office() or ((storage.foldername(path))[2])::uuid = auth.uid()
    else false
  end
$$;
grant execute on function app.can_read_photo, app.can_write_photo to authenticated;

create policy "read photos" on storage.objects for select to authenticated using (bucket_id = 'photos' and app.can_read_photo(name));
create policy "upload photos" on storage.objects for insert to authenticated with check (bucket_id = 'photos' and app.can_write_photo(name));
create policy "replace photos" on storage.objects for update to authenticated using (bucket_id = 'photos' and app.can_write_photo(name));
create policy "delete photos" on storage.objects for delete to authenticated using (bucket_id = 'photos' and app.can_write_photo(name));

-- incidents/<driver id>/<file>
create policy "read incident photos" on storage.objects for select to authenticated using (
  bucket_id = 'incidents' and (app.is_office() or ((storage.foldername(name))[1])::uuid = auth.uid())
);
create policy "upload incident photos" on storage.objects for insert to authenticated with check (
  bucket_id = 'incidents' and app.ok() and (app.is_office() or (app.is_driver() and ((storage.foldername(name))[1])::uuid = auth.uid()))
);
