-- Screens listen to these tables for live updates. They were never added to the publication, and one
-- missing table stops a screen's whole live channel.
alter publication supabase_realtime add table
  public.children, public.approved_adults, public.applications, public.change_requests,
  public.invoices, public.payments, public.time_off;
