-- =============================================================================
-- Foundation: shared helpers, profiles, staff roles, settings, audit log.
-- Conventions (see docs/DATABASE.md):
--   * money: bigint kobo (NGN minor units), suffix _kobo
--   * timestamps: timestamptz (stored UTC), displayed in Africa/Lagos by clients
--   * SECURITY DEFINER functions pin search_path = '' and fully qualify names
-- =============================================================================

-- ---------------------------------------------------------------------------
-- Generic trigger helpers
-- ---------------------------------------------------------------------------
create function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- Attach to ledgers/history tables: rows can be inserted, never changed.
-- Corrections are made with compensating rows.
create function public.prevent_mutation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'Table %.% is append-only; % is not permitted',
    tg_table_schema, tg_table_name, lower(tg_op)
    using errcode = 'P0001';
end;
$$;

-- ---------------------------------------------------------------------------
-- Profiles (one per auth user). Customers are any signed-in user; programme
-- entitlements (affiliate, business) live in their own tables.
-- ---------------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text check (char_length(full_name) <= 200),
  phone_e164 text check (phone_e164 ~ '^\+[1-9][0-9]{7,14}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

create function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id) values (new.id) on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_auth_user();

-- ---------------------------------------------------------------------------
-- Staff roles. super_admin implicitly holds every role.
-- ---------------------------------------------------------------------------
create type public.app_role as enum (
  'super_admin',
  'catalogue_manager', -- products, prices, images, inventory
  'order_operator',    -- orders, delivery operations, POD restrictions
  'finance_operator'   -- payments, reconciliation (commission/withdrawals later)
);

create table public.user_roles (
  user_id uuid not null references auth.users (id) on delete cascade,
  role public.app_role not null,
  granted_by uuid references auth.users (id),
  granted_at timestamptz not null default now(),
  primary key (user_id, role)
);

create function public.has_role(required public.app_role)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.user_roles ur
    where ur.user_id = auth.uid()
      and (ur.role = required or ur.role = 'super_admin')
  );
$$;

create function public.is_staff()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.user_roles ur where ur.user_id = auth.uid());
$$;

-- Lets the frontend decide which admin screens to show. UI only; every
-- admin operation is independently authorised by RLS / function checks.
create function public.my_roles()
returns setof public.app_role
language sql
stable
security definer
set search_path = ''
as $$
  select ur.role from public.user_roles ur where ur.user_id = auth.uid();
$$;

-- ---------------------------------------------------------------------------
-- Application settings (business rules editable without code changes).
-- approval_status records whether the value is owner-confirmed.
-- ---------------------------------------------------------------------------
create table public.app_settings (
  key text primary key check (key ~ '^[a-z][a-z0-9_]*$'),
  value jsonb not null,
  description text not null,
  approval_status text not null default 'pending_owner_approval'
    check (approval_status in ('confirmed', 'proposed', 'pending_owner_approval')),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id)
);

create trigger app_settings_set_updated_at
  before update on public.app_settings
  for each row execute function public.set_updated_at();

create function public.setting(setting_key text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select s.value from public.app_settings s where s.key = setting_key;
$$;

-- ---------------------------------------------------------------------------
-- Admin audit log (append-only)
-- ---------------------------------------------------------------------------
create table public.admin_audit_log (
  id bigint generated always as identity primary key,
  actor_id uuid,
  action text not null,
  entity_type text not null,
  entity_id text,
  before_data jsonb,
  after_data jsonb,
  reason text,
  created_at timestamptz not null default now()
);

create index admin_audit_log_entity_idx on public.admin_audit_log (entity_type, entity_id);
create index admin_audit_log_created_idx on public.admin_audit_log (created_at desc);

create trigger admin_audit_log_append_only
  before update or delete on public.admin_audit_log
  for each row execute function public.prevent_mutation();

create function public.write_audit(
  p_action text,
  p_entity_type text,
  p_entity_id text,
  p_before jsonb,
  p_after jsonb,
  p_reason text
)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.admin_audit_log (actor_id, action, entity_type, entity_id, before_data, after_data, reason)
  values (auth.uid(), p_action, p_entity_type, p_entity_id, p_before, p_after, p_reason);
$$;

-- Row-change audit trigger for admin-managed configuration tables.
-- An optional reason can be supplied per transaction:
--   select set_config('app.audit_reason', 'Price change approved by owner', true);
create function public.audit_row_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_before jsonb := case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end;
  v_after jsonb := case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end;
  v_id text := coalesce(v_after ->> 'id', v_before ->> 'id', v_after ->> 'key', v_before ->> 'key');
begin
  if tg_op = 'UPDATE' and v_before = v_after then
    return new;
  end if;
  insert into public.admin_audit_log (actor_id, action, entity_type, entity_id, before_data, after_data, reason)
  values (
    auth.uid(),
    lower(tg_op),
    tg_table_name,
    v_id,
    v_before,
    v_after,
    nullif(current_setting('app.audit_reason', true), '')
  );
  return coalesce(new, old);
end;
$$;

create trigger app_settings_audit
  after insert or update or delete on public.app_settings
  for each row execute function public.audit_row_change();

create trigger user_roles_audit
  after insert or update or delete on public.user_roles
  for each row execute function public.audit_row_change();

-- ---------------------------------------------------------------------------
-- Utility: Nigerian phone normalisation to E.164. Returns null if invalid.
-- Accepts 0803..., 803..., 234803..., +234803... (with spaces/dashes).
-- Mirrored in src/lib/phone.ts; tests keep them consistent.
-- ---------------------------------------------------------------------------
create function public.normalise_ng_phone(raw text)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  digits text := regexp_replace(coalesce(raw, ''), '[^0-9]', '', 'g');
begin
  if digits ~ '^234[789][01][0-9]{8}$' then
    return '+' || digits;
  elsif digits ~ '^0[789][01][0-9]{8}$' then
    return '+234' || substr(digits, 2);
  elsif digits ~ '^[789][01][0-9]{8}$' then
    return '+234' || digits;
  end if;
  return null;
end;
$$;

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.user_roles enable row level security;
alter table public.app_settings enable row level security;
alter table public.admin_audit_log enable row level security;

create policy profiles_select_own on public.profiles
  for select to authenticated using (id = auth.uid() or public.is_staff());
create policy profiles_update_own on public.profiles
  for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

create policy user_roles_select on public.user_roles
  for select to authenticated using (user_id = auth.uid() or public.has_role('super_admin'));
create policy user_roles_manage on public.user_roles
  for all to authenticated
  using (public.has_role('super_admin'))
  with check (public.has_role('super_admin'));

create policy app_settings_select_staff on public.app_settings
  for select to authenticated using (public.is_staff());
create policy app_settings_update_super on public.app_settings
  for update to authenticated
  using (public.has_role('super_admin'))
  with check (public.has_role('super_admin'));

create policy audit_select_staff on public.admin_audit_log
  for select to authenticated using (public.has_role('super_admin') or public.has_role('finance_operator'));

-- Internal helpers are not part of the public API.
revoke execute on function public.write_audit(text, text, text, jsonb, jsonb, text) from public, anon, authenticated;
revoke execute on function public.setting(text) from public, anon, authenticated;
revoke execute on function public.handle_new_auth_user() from public, anon, authenticated;
