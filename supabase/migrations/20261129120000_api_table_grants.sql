-- =============================================================================
-- Table privileges for the API roles.
-- Hosted Supabase projects created with automatic Data API exposure turned off
-- (as agoyin-sauce-special-dev is) give anon/authenticated/service_role no
-- SELECT/INSERT/UPDATE/DELETE on tables created by migrations, so the Data API
-- answered 42501 for every table. This grants the access the earlier
-- migrations assumed. Row Level Security, enabled on every public table,
-- still decides which rows each role can see or change. TRUNCATE is not granted.
-- Tables added by later migrations must grant their own access.
-- =============================================================================

grant select, insert, update, delete on all tables in schema public to anon, authenticated, service_role;
grant usage, select on all sequences in schema public to anon, authenticated, service_role;

-- These two were revoked from PUBLIC and anon only, intending signed-in users
-- to keep access; without default grants they became uncallable. Both check
-- the caller inside (a signed-in customer; a catalogue or order role).
grant execute on function public.set_my_marketing_email(boolean) to authenticated;
grant execute on function public.admin_bundle_availability() to authenticated;
