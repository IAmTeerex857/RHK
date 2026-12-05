-- Fix: the bill status was set from a text CASE without a cast, so making or paying any bill failed.
create or replace function app.refresh_invoice(p_invoice uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare t numeric; pd numeric; i public.invoices;
begin
  select * into i from public.invoices where id = p_invoice;
  if i.id is null then return; end if;
  select coalesce(sum(amount), 0) into t from public.invoice_lines where invoice_id = p_invoice;
  select coalesce(sum(amount), 0) into pd from public.payments where invoice_id = p_invoice;
  update public.invoices set total = t, paid = pd,
    status = (case
      when i.status = 'void' then 'void'
      when t > 0 and pd >= t then 'paid'
      when i.due < app.today() then 'overdue'
      when pd > 0 then 'partial'
      else 'open' end)::public.invoice_status
  where id = p_invoice;
end $$;
