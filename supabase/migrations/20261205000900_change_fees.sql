-- Change requests approved with less than a week's notice carry the late fee to the next bill (unless waived),
-- and the parent hears about the decision.

alter table public.change_requests add column if not exists invoiced boolean not null default false;

create or replace function app.change_decided() returns trigger
language plpgsql security definer set search_path = '' as $$
declare c public.children;
begin
  if new.status = old.status or new.status = 'pending' then return null; end if;
  select * into c from public.children where id = new.child_id;
  perform app.notify_family(c.family_id,
    case new.status when 'approved' then 'Change approved for ' || c.first else 'Change not approved for ' || c.first end,
    coalesce(nullif(new.summary, ''), replace(new.kind::text, '_', ' ')) || ' from ' || to_char(new.effective, 'Mon FMDD')
      || case when new.status = 'approved' and new.fee_applies and not new.fee_waived then '. The late-change fee is added to your next bill.' else '.' end,
    case new.status when 'approved' then 'good' else 'info' end, '/schedule');
  return null;
end $$;
create trigger change_decided after update of status on public.change_requests for each row execute function app.change_decided();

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

    with changes as (
      update public.change_requests r set invoiced = true
      from public.children c
      where c.id = r.child_id and c.family_id = f.id and r.status = 'approved' and r.fee_applies and not r.fee_waived and not r.invoiced
      returning r.effective, c.id as child_id, c.first
    )
    insert into public.invoice_lines (invoice_id, label, child_id, amount, kind)
    select inv, 'Late change · ' || changes.first || ', from ' || to_char(changes.effective, 'Mon FMDD'), changes.child_id, fee, 'fee' from changes;

    perform app.notify_family(f.id, 'New bill: ' || label, 'Due ' || to_char(due, 'Dy, Mon FMDD') || '.', 'info', '/bills', false, 'bills');
  end loop;
  return made;
end $$;
