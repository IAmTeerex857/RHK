-- Table privileges. New projects don't grant the API roles anything by default, so grant explicitly:
-- the server (service_role) gets everything; signed-in people (authenticated) get table access that
-- row-level security then narrows. Anonymous visitors get nothing (public pages go through the server).

grant usage on schema public to authenticated, service_role;

grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;

grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;
grant execute on all functions in schema public to authenticated;

-- Sign-in internals: server only.
revoke all on public.auth_codes, public.verified_sessions, public.sign_in_attempts from authenticated;

-- Change history is written by triggers only.
revoke insert, update, delete on public.audit_log from authenticated;

-- Profiles: from the browser only names, phone and photo can change. Role, active and email change
-- through the server after an owner/office check.
revoke update on public.profiles from authenticated;
grant update (name, phone, photo_path) on public.profiles to authenticated;

-- The access-token hook is for Auth only.
revoke execute on function public.custom_access_token_hook(jsonb) from authenticated, anon, public;
grant execute on function public.custom_access_token_hook(jsonb) to supabase_auth_admin;

alter default privileges in schema public grant all on tables to service_role;
alter default privileges in schema public grant select, insert, update, delete on tables to authenticated;
alter default privileges in schema public grant usage, select on sequences to authenticated, service_role;
alter default privileges in schema public grant execute on functions to authenticated, service_role;
