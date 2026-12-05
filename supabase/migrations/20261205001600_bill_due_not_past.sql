-- A bill made late (for example "Make bills now" on a weekend) is never due before the day it's made.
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
    due := greatest(p_start - 3, app.today());
    label := 'Week of ' || to_char(p_start, 'Mon FMDD');
  else
    if extract(day from p_start) <> 1 then raise exception 'A monthly bill starts on the 1st.'; end if;
    p_end := (p_start + interval '1 month' - interval '1 day')::date;
    first_friday := p_start + ((5 - extract(isodow from p_start)::int + 7) % 7);
    due := greatest(first_friday + 7, app.today());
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
