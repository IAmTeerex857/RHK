-- Bills, payments, scheduled jobs and the training courses we drafted.

-- ------------------------------------------------------------------ invoice totals and status

create or replace function app.refresh_invoice(p_invoice uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare t numeric; pd numeric; i public.invoices;
begin
  select * into i from public.invoices where id = p_invoice;
  if i.id is null then return; end if;
  select coalesce(sum(amount), 0) into t from public.invoice_lines where invoice_id = p_invoice;
  select coalesce(sum(amount), 0) into pd from public.payments where invoice_id = p_invoice;
  update public.invoices set total = t, paid = pd,
    status = case
      when i.status = 'void' then 'void'
      when t > 0 and pd >= t then 'paid'
      when i.due < app.today() then 'overdue'
      when pd > 0 then 'partial'
      else 'open' end
  where id = p_invoice;
end $$;

create or replace function app.invoice_lines_changed() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform app.refresh_invoice(coalesce(new.invoice_id, old.invoice_id));
  if tg_op = 'UPDATE' and old.invoice_id is distinct from new.invoice_id then perform app.refresh_invoice(old.invoice_id); end if;
  return null;
end $$;

create trigger refresh_total after insert or update or delete on public.invoice_lines for each row execute function app.invoice_lines_changed();
create trigger refresh_paid after insert or update or delete on public.payments for each row execute function app.invoice_lines_changed();

-- A payment logged by the office tells the family.
create or replace function app.payment_logged() returns trigger
language plpgsql security definer set search_path = '' as $$
declare inv public.invoices;
begin
  if new.invoice_id is null or new.family_id is null then return null; end if;
  select * into inv from public.invoices where id = new.invoice_id;
  perform app.notify_family(new.family_id, 'Payment received',
    '$' || trim(to_char(new.amount, 'FM999990.00')) || ' for ' || inv.number || '. Thank you.', 'good', '/bills', false, 'bills');
  return null;
end $$;
create trigger payment_logged after insert on public.payments for each row execute function app.payment_logged();

-- ------------------------------------------------------------------ bill generation

-- Weekly: one bill per family for the week starting p_start (a Monday), due the Friday before.
-- Monthly: one bill per family for the month starting p_start (the 1st), due by the 2nd Friday.
-- Unbilled late-cancellation fees (not waived) are added to the next bill. Returns how many bills were made.
create or replace function public.generate_bills(p_cadence public.cadence, p_start date) returns int
language plpgsql security definer set search_path = '' as $$
declare
  f record;
  inv uuid;
  p_end date;
  due date;
  label text;
  made int := 0;
  fee numeric := (select fee_late_cancel from public.settings where id = 1);
  first_friday date;
begin
  if not (app.is_owner() or auth.role() = 'service_role' or current_user = 'postgres') then raise exception 'not allowed'; end if;

  if p_cadence = 'weekly' then
    if extract(isodow from p_start) <> 1 then raise exception 'A weekly bill starts on a Monday.'; end if;
    p_end := p_start + 4;
    due := p_start - 3;
    label := 'Week of ' || to_char(p_start, 'Mon FMDD');
  else
    if extract(day from p_start) <> 1 then raise exception 'A monthly bill starts on the 1st.'; end if;
    p_end := (p_start + interval '1 month' - interval '1 day')::date;
    first_friday := p_start + ((5 - extract(isodow from p_start)::int + 7) % 7);
    due := first_friday + 7;
    label := to_char(p_start, 'FMMonth YYYY');
  end if;

  for f in
    select fa.id from public.families fa
    where fa.status = 'active' and fa.cadence = p_cadence
      and exists (
        select 1 from public.children c join public.child_prices cp on cp.child_id = c.id
        where c.family_id = fa.id and c.status = 'active' and cp.price > 0 and (c.start_date is null or c.start_date <= p_end))
  loop
    insert into public.invoices (family_id, period_start, period_end, period_label, cadence, issued, due)
    values (f.id, p_start, p_end, label, p_cadence, app.today(), due)
    on conflict (family_id, period_start, cadence) do nothing
    returning id into inv;
    if inv is null then continue; end if;
    made := made + 1;

    insert into public.invoice_lines (invoice_id, label, child_id, amount, kind)
    select inv,
           c.first || ' · ' || case c.service when 'both' then 'Before and after school' when 'pm' then 'After school only' else 'Before school only' end
             || coalesce(' (' || nullif(cp.note, '') || ')', ''),
           c.id, cp.price, 'service'
    from public.children c join public.child_prices cp on cp.child_id = c.id
    where c.family_id = f.id and c.status = 'active' and cp.price > 0 and (c.start_date is null or c.start_date <= p_end)
    order by c.first;

    with fees as (
      update public.absences a set invoiced = true
      from public.children c
      where c.id = a.child_id and c.family_id = f.id and a.late and not a.fee_waived and not a.invoiced and a.reported_by = 'parent'
      returning a.id, a.date, c.id as child_id, c.first
    )
    insert into public.invoice_lines (invoice_id, label, child_id, amount, kind, absence_id)
    select inv, 'Late cancellation · ' || fees.first || ', ' || to_char(fees.date, 'Mon FMDD'), fees.child_id, fee, 'fee', fees.id from fees;

    perform app.notify_family(f.id, 'New bill: ' || label, 'Due ' || to_char(due, 'Dy, Mon FMDD') || '.', 'info', '/bills', false, 'bills');
  end loop;
  return made;
end $$;

create or replace function app.mark_overdue() returns void
language sql security definer set search_path = '' as $$
  update public.invoices set status = 'overdue'
  where status in ('open', 'partial') and due < app.today()
$$;

-- ------------------------------------------------------------------ scheduled jobs (pg_cron runs in UTC; 11:00 UTC is 6 AM Eastern in winter, 7 AM in summer)

create extension if not exists pg_cron;

select cron.schedule('rhk-quiet-vans', '* * * * *', $$ select app.check_quiet_vans() $$);
select cron.schedule('rhk-mark-overdue', '5 11 * * *', $$ select app.mark_overdue() $$);
select cron.schedule('rhk-build-runs', '0 10 * * 1-5', $$ select app.ensure_runs(app.today()) $$);
-- Mondays: weekly bills for next week (due this Friday).
select cron.schedule('rhk-weekly-bills', '0 11 * * 1', $$ select public.generate_bills('weekly', app.today() + 7) $$);
-- The 1st: monthly bills for this month (due by the 2nd Friday).
select cron.schedule('rhk-monthly-bills', '0 11 1 * *', $$ select public.generate_bills('monthly', app.today()) $$);

-- ------------------------------------------------------------------ application intake hooks

create or replace function app.application_submitted() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform app.notify_office('New application: ' || new.child_name, new.parent_name || ' · ' || coalesce(nullif(new.city, ''), new.address), 'info', '/applications/' || new.id, false, 'apps');
  return null;
end $$;
create trigger application_submitted after insert on public.applications for each row execute function app.application_submitted();

-- ------------------------------------------------------------------ training courses (drafted by us; the owner approves)

insert into public.courses (slug, title, minutes, required, status, summary, lessons, quiz, position) values
('check-on-off', 'Check-on, check-off and the empty-van check', 18, true, 'approved',
 'Every child is tapped on and off. The route can''t close until the van is walked end to end.',
 '[{"title":"Why every tap matters"},{"title":"Checking on at school"},{"title":"Checking off at a stop"},{"title":"When a child isn''t there"},{"title":"The empty-van walk"}]',
 '{"q":"The last child is home. What has to happen before the route closes?","options":["Clock out from the driver''s seat","Walk the van front to back and check every seat","Message the office"],"answer":1,"why":"The route can''t close until every row is checked. Small children fall asleep and slide down out of sight."}',
 1),
('home-drop-off', 'Home drop-off and approved adults', 14, true, 'approved',
 'Who may receive a child, how to confirm them, and what to do when nobody is there.',
 '[{"title":"Who''s on the list"},{"title":"Asking for ID"},{"title":"Waiting five minutes"},{"title":"Children the office OK''d to go home alone"},{"title":"Nobody''s there: alert the office"}]',
 '{"q":"You''ve waited five minutes and no approved adult is home. What do you do?","options":["Call the parent yourself","Leave the child with a neighbor you recognize","Tap “No approved adult” so the office calls the family, and keep the child on the van"],"answer":2,"why":"Drivers don''t call families. The office calls the parent and approved adults and tells you where to bring the child. The only exception is a child the office has marked OK to drop off without an adult."}',
 2),
('medical-911', 'Medical notes and when to call 911', 12, true, 'approved',
 'Reading a child''s medical note, spotting when a child needs help, calling 911, then telling the office.',
 '[{"title":"Reading a medical note"},{"title":"Signs a child needs help now"},{"title":"When to call 911"},{"title":"Telling the office"},{"title":"After an emergency"}]',
 '{"q":"A child with a peanut allergy has a swollen face and is struggling to breathe. First step?","options":["Pull over safely and call 911","Call the office first","Drive to the nearest school"],"answer":0,"why":"Breathing trouble is a 911 call. Pull over where it''s safe, call 911 and follow the dispatcher, then tell the office."}',
 3),
('emergencies', 'Emergencies and incident reports', 15, true, 'approved',
 'Breakdowns, crashes and behavior incidents: what to do, in order, and how to report.',
 '[{"title":"Breakdowns"},{"title":"Crashes and near misses"},{"title":"Behavior on the van"},{"title":"Reporting in four taps"},{"title":"What the office does next"}]',
 '{"q":"Two children are fighting on the van. What comes first?","options":["Pull over where it''s safe, then separate them","Keep driving and shout","Report it at the end of the day"],"answer":0,"why":"Stop safely first. Then report it from the app so the office can talk to both families."}',
 4),
('defensive-driving', 'Defensive driving refresher', 30, true, 'draft',
 'School zones, bus stops, weather and following distance with children on board.',
 '[{"title":"School zones"},{"title":"Stopping for school buses"},{"title":"Rain, fog and ice"},{"title":"Following distance"},{"title":"Backing up"},{"title":"Phones away"},{"title":"Fatigue"}]',
 '{"q":"Your phone buzzes while you''re driving. What do you do?","options":["Leave it until the van is parked","Glance at it at a red light","Answer on speaker"],"answer":0,"why":"Eyes stay on the road. Messages wait until the van is parked somewhere safe."}',
 5);
