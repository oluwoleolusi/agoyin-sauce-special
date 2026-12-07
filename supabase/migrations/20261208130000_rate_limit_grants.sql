-- Project convention (migrations.test.ts): API roles hold table privileges and
-- RLS decides rows. rate_limit_counters has RLS enabled and no policies, so
-- anon and authenticated still see and change nothing; only the security
-- definer rate_limit_exceeded() writes to it.
grant select, insert, update, delete on public.rate_limit_counters to anon, authenticated, service_role;
