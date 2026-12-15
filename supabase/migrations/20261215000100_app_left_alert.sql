-- The office is alerted when a driver leaves the driver app during a run (closes it, switches to another
-- app or locks the phone). A phone browser stops sending the van's position then, so this comes ahead
-- of the 3-minute "location stopped updating" alert. Short trips out (under 30 seconds) don't alert.

alter table public.runs
  add column if not exists app_left_at timestamptz,
  add column if not exists app_left_reason text,
  add column if not exists app_left_alerted_at timestamptz;

-- Called by the driver app: p_open false when it goes to the background, true when it's back.
create or replace function public.run_app_state(p_run uuid, p_open boolean, p_reason text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare r public.runs;
begin
  select * into r from public.runs where id = p_run and driver_id = auth.uid() and app.is_driver();
  if r.id is null or r.status <> 'running' then return; end if;
  if not p_open then
    if r.app_left_at is null then
      update public.runs set app_left_at = now(), app_left_reason = case when p_reason = 'directions' then 'directions' end where id = p_run;
    end if;
    return;
  end if;
  if r.app_left_at is null then return; end if;
  update public.runs set app_left_at = null, app_left_reason = null, app_left_alerted_at = null where id = p_run;
  if r.app_left_alerted_at is not null then
    perform app.run_log(p_run, 'Driver app open again', 'good');
    -- The "location is back" alert follows from run_location once the next position arrives.
  end if;
end $$;

grant execute on function public.run_app_state(uuid, boolean, text) to authenticated;

create or replace function app.check_left_apps() returns void
language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  for r in
    select ru.id, ru.app_left_at, ru.app_left_reason, rt.name as route_name, p.name as driver_name
    from public.runs ru
    join public.routes rt on rt.id = ru.route_id
    left join public.profiles p on p.id = ru.driver_id
    where ru.status = 'running' and ru.app_left_at is not null and ru.app_left_alerted_at is null
      and ru.app_left_at < now() - interval '30 seconds'
  loop
    -- Also counts as the quiet alert, so the 3-minute check doesn't send a second one.
    update public.runs set app_left_alerted_at = now(), quiet_alerted_at = coalesce(quiet_alerted_at, now()) where id = r.id;
    if r.app_left_reason = 'directions' then
      perform app.run_log(r.id, 'Driver opened directions in another app', 'warn');
      perform app.notify_office(
        coalesce(r.driver_name, 'A driver') || ' left the driver app for directions',
        r.route_name || ' · since ' || to_char(r.app_left_at at time zone 'America/New_York', 'FMHH12:MI AM') || '. The van''s position is paused until they come back to the app.',
        'info', '/live', true);
    else
      perform app.run_log(r.id, 'Driver left the app', 'bad');
      perform app.notify_office(
        coalesce(r.driver_name, 'A driver') || ' left the driver app',
        r.route_name || ' · since ' || to_char(r.app_left_at at time zone 'America/New_York', 'FMHH12:MI AM') || '. The app was closed or the phone was locked, so the van''s position is paused. Check in with the driver.',
        'alert', '/live', true);
    end if;
  end loop;
end $$;

-- Every 15 seconds, so an alert lands 30 to 45 seconds after the driver leaves the app.
select cron.unschedule('rhk-left-apps') where exists (select 1 from cron.job where jobname = 'rhk-left-apps');
select cron.schedule('rhk-left-apps', '15 seconds', $$ select app.check_left_apps() $$);
