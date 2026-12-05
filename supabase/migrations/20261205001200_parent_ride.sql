-- How many stops are still ahead of a family's own stop on today's runs.
-- Parents can't read other families' stops, so this returns only a count, never names or places.

create or replace function public.my_ride_progress()
returns table (run_id uuid, stop_id uuid, stops_before int, stops_total int, my_position int)
language sql stable security definer set search_path = '' as $$
  select ru.id, mine.id,
    (select count(*)::int from public.route_stops s
       left join public.run_stops rs on rs.run_id = ru.id and rs.stop_id = s.id
      where s.route_id = ru.route_id and s.position < mine.position and rs.done_at is null),
    (select count(*)::int from public.route_stops s where s.route_id = ru.route_id),
    mine.position
  from public.runs ru
  join public.route_stops mine on mine.route_id = ru.route_id
  where app.is_parent()
    and ru.date = app.today()
    and ru.route_id in (select app.parent_routes())
    and (mine.family_id in (select app.my_families())
         or mine.id in (select rsc.stop_id from public.route_stop_children rsc where rsc.child_id in (select app.my_children())))
$$;

revoke all on function public.my_ride_progress() from public, anon;
grant execute on function public.my_ride_progress() to authenticated;

-- A child may ride from a satellite stop (no family on it). Parents see the stops their children use.
drop policy if exists "read route stops" on public.route_stops;
create policy "read route stops" on public.route_stops for select to authenticated using (
  app.is_office()
  or route_id in (select app.driver_routes())
  or (route_id in (select app.parent_routes()) and (
        kind = 'school'
        or family_id in (select app.my_families())
        or id in (select rsc.stop_id from public.route_stop_children rsc where rsc.child_id in (select app.my_children()))))
);
