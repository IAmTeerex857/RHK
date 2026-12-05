-- 1. A turned-off account loses access at once, not only when its token next refreshes.
create or replace function app.ok() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((auth.jwt() ->> 'code_ok')::boolean, false)
     and exists (select 1 from public.profiles p where p.id = auth.uid() and p.active)
$$;

-- 2. Drivers can't start a route until the approved, required check-on course is done.
create or replace function public.run_start(p_run uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.runs := app.my_run(p_run); c public.courses;
begin
  if r.check_passed_at is null then raise exception 'Pass the pre-trip check first.'; end if;
  if r.status <> 'not_started' then return; end if;
  select * into c from public.courses where slug = 'check-on-off' and status = 'approved' and required;
  if app.is_driver() and c.id is not null
     and not exists (select 1 from public.course_completions cc where cc.course_id = c.id and cc.driver_id = auth.uid()) then
    raise exception 'Finish the "%" course in Training before you start a route.', c.title;
  end if;
  perform app.ensure_runs(r.date);
  update public.runs set status = 'running', started_at = now(), last_seen_at = now() where id = p_run;
  perform app.run_log(p_run, 'Route started');
end $$;
