-- Keep the time a child got on the van, even after they are checked off (state 'off' overwrites "at").
alter table public.run_children add column if not exists on_at timestamptz;

create or replace function app.run_child_on_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.state = 'on' and (old.state is distinct from 'on') then new.on_at := coalesce(new.at, now());
  elsif new.state in ('waiting', 'absent') then new.on_at := null;
  end if;
  return new;
end $$;

drop trigger if exists run_child_on_at on public.run_children;
create trigger run_child_on_at before update of state on public.run_children for each row execute function app.run_child_on_at();

create or replace function public.my_ride_history()
returns table (date date, slot public.slot, child_id uuid, state public.run_child_state, on_at timestamptz, off_at timestamptz, received_by text, route_name text)
language sql stable security definer set search_path = '' as $$
  select ru.date, r.slot, rc.child_id, rc.state, rc.on_at,
    case when rc.state = 'off' then rc.at end,
    rc.received_by, r.name
  from public.run_children rc
  join public.runs ru on ru.id = rc.run_id
  join public.routes r on r.id = ru.route_id
  where app.is_parent()
    and rc.child_id in (select app.my_children())
    and ru.date >= app.today() - 120
    and (ru.status = 'done' or rc.state in ('off', 'absent'))
  order by ru.date desc, r.slot desc
$$;
