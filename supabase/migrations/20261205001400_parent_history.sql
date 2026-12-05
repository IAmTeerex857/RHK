-- A family's past rides (last 120 days): when each child got on and off and who received them.
create or replace function public.my_ride_history()
returns table (date date, slot public.slot, child_id uuid, state public.run_child_state, on_at timestamptz, off_at timestamptz, received_by text, route_name text)
language sql stable security definer set search_path = '' as $$
  select ru.date, r.slot, rc.child_id, rc.state,
    (select min(e.at) from public.run_events e where e.run_id = ru.id and e.text = c.first || ' on board'),
    case when rc.state = 'off' then rc.at end,
    rc.received_by, r.name
  from public.run_children rc
  join public.runs ru on ru.id = rc.run_id
  join public.routes r on r.id = ru.route_id
  join public.children c on c.id = rc.child_id
  where app.is_parent()
    and rc.child_id in (select app.my_children())
    and ru.date >= app.today() - 120
    and (ru.status = 'done' or rc.state in ('off', 'absent'))
  order by ru.date desc, r.slot desc
$$;
revoke all on function public.my_ride_history() from public, anon;
grant execute on function public.my_ride_history() to authenticated;
