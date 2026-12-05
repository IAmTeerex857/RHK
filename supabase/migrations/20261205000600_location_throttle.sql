-- Van positions stream through van_locations (maps subscribe to it). The run row itself is only touched
-- about once a minute, so screens that reload on run changes don't reload on every GPS ping.

create or replace function public.run_location(p_run uuid, p_lat double precision, p_lng double precision, p_heading double precision default null,
  p_speed double precision default null, p_accuracy double precision default null)
returns void language plpgsql security definer set search_path = '' as $$
declare r public.runs;
begin
  select * into r from public.runs where id = p_run and driver_id = auth.uid() and app.is_driver();
  if r.id is null or r.status <> 'running' then return; end if;
  insert into public.van_locations (run_id, lat, lng, heading, speed, accuracy) values (p_run, p_lat, p_lng, p_heading, p_speed, p_accuracy);
  if r.last_seen_at is null or r.last_seen_at < now() - interval '60 seconds' or r.quiet_alerted_at is not null then
    update public.runs set last_lat = p_lat, last_lng = p_lng, last_heading = p_heading, last_seen_at = now(), quiet_alerted_at = null where id = p_run;
  end if;
  if r.quiet_alerted_at is not null then
    perform app.notify_office((select name from public.profiles where id = auth.uid()) || '''s location is back', 'The van is sending its position again.', 'good', '/live');
  end if;
end $$;

-- The quiet check reads the latest ping, not the (throttled) run row.
create or replace function app.check_quiet_vans() returns void
language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  for r in
    select ru.id, rt.name as route_name, p.name as driver_name,
           greatest(coalesce((select max(v.recorded_at) from public.van_locations v where v.run_id = ru.id), ru.started_at), ru.started_at) as seen
    from public.runs ru
    join public.routes rt on rt.id = ru.route_id
    left join public.profiles p on p.id = ru.driver_id
    where ru.status = 'running' and ru.quiet_alerted_at is null
  loop
    if r.seen < now() - interval '3 minutes' then
      update public.runs set quiet_alerted_at = now() where id = r.id;
      perform app.run_log(r.id, 'Location stopped updating', 'bad');
      perform app.notify_office(
        coalesce(r.driver_name, 'A driver') || '''s location stopped updating',
        r.route_name || ' · last seen ' || to_char(r.seen at time zone 'America/New_York', 'FMHH12:MI AM') || '. The app may be closed or the phone off. Check in with the driver.',
        'alert', '/live', true);
    end if;
  end loop;
end $$;
