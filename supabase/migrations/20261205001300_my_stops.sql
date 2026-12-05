-- Stops a parent's children use, looked up without row security so the route_stops and
-- route_stop_children policies never call each other.
create or replace function app.my_stops() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select rsc.stop_id from public.route_stop_children rsc where rsc.child_id in (select app.my_children())
$$;
grant execute on function app.my_stops() to authenticated, service_role;

drop policy if exists "read route stops" on public.route_stops;
create policy "read route stops" on public.route_stops for select to authenticated using (
  app.is_office()
  or route_id in (select app.driver_routes())
  or (route_id in (select app.parent_routes()) and (kind = 'school' or family_id in (select app.my_families()) or id in (select app.my_stops())))
);
