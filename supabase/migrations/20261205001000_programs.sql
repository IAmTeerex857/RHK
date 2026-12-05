-- Trips and programs: leave and return times, and parents hear when their child is added.
alter table public.programs add column if not exists leave_time time, add column if not exists return_time time;

create or replace function app.program_child_added() returns trigger
language plpgsql security definer set search_path = '' as $$
declare p public.programs; c public.children;
begin
  select * into p from public.programs where id = new.program_id;
  select * into c from public.children where id = new.child_id;
  perform app.notify_family(c.family_id, c.first || ' is going on ' || p.name,
    coalesce(to_char(p.start_date, 'Dy, Mon FMDD'), 'Dates to follow') || coalesce(' · ' || nullif(p.place, ''), ''), 'info', '/trips');
  return null;
end $$;
create trigger program_child_added after insert on public.program_children for each row execute function app.program_child_added();
