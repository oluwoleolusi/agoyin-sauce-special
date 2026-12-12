-- Minimal stand-in for the parts of a Supabase database our migrations use.
-- TEST ONLY: never applied to a real project. Mirrors Supabase defaults:
-- roles, auth.uid(), storage tables and default privileges on schema public.
create role anon nologin noinherit;
create role authenticated nologin noinherit;
create role service_role nologin noinherit bypassrls;

create schema auth;
create table auth.users (
  id uuid primary key default gen_random_uuid(),
  email text unique,
  phone text,
  raw_user_meta_data jsonb,
  raw_app_meta_data jsonb,
  email_confirmed_at timestamptz default now(),
  last_sign_in_at timestamptz,
  created_at timestamptz not null default now()
);
create function auth.uid() returns uuid language sql stable as $$
  select nullif(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub', '')::uuid
$$;
create function auth.role() returns text language sql stable as $$
  select nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role'
$$;
grant usage on schema auth to anon, authenticated, service_role;
grant execute on all functions in schema auth to anon, authenticated, service_role;

create schema storage;
create table storage.buckets (id text primary key, name text not null, public boolean default false);
create table storage.objects (
  id uuid primary key default gen_random_uuid(),
  bucket_id text references storage.buckets (id),
  name text,
  owner uuid
);
alter table storage.objects enable row level security;
grant usage on schema storage to anon, authenticated, service_role;
grant all on storage.objects to anon, authenticated, service_role;

grant usage on schema public to anon, authenticated, service_role;
-- Like the hosted project (Data API auto-exposure off): tables created by
-- migrations give the API roles no SELECT/INSERT/UPDATE/DELETE, so migrations
-- must grant table access themselves. Functions keep PostgreSQL's default
-- (EXECUTE for PUBLIC) unless a migration revokes it.
alter default privileges in schema public grant truncate, references, trigger on tables to anon, authenticated, service_role;
