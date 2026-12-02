-- Face verification + order-payment hardening.
-- Paste this whole file into the Supabase SQL Editor and run it ONCE, after
-- 20260101000000_initial_schema.sql. It is idempotent, so re-running is safe.
-- Run it BEFORE deploying the matching backend: the API reads these tables.

-- ---------------------------------------------------------------------------
-- 1. Face verification (biometric templates are never exposed to the browser)
-- ---------------------------------------------------------------------------

-- One reference face descriptor (128 numbers from face-api.js) per staff account.
create table if not exists public.face_templates (
    profile_id uuid primary key,
    descriptor double precision[] not null
        check (cardinality(descriptor) = 128),
    enrolled_by uuid,
    enrolled_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    constraint face_templates_profile_id_fkey
        foreign key (profile_id) references public.profiles (id) on delete cascade,
    constraint face_templates_enrolled_by_fkey
        foreign key (enrolled_by) references public.profiles (id) on delete set null
);

-- A passed face check is bound to one Supabase auth session (JWT session_id).
create table if not exists public.face_verification_sessions (
    id uuid primary key default gen_random_uuid(),
    profile_id uuid not null
        references public.profiles (id) on delete cascade,
    auth_session_id uuid not null unique,
    verified_at timestamptz not null default now(),
    expires_at timestamptz not null
);

create index if not exists face_verification_sessions_profile_idx
    on public.face_verification_sessions (profile_id);
create index if not exists face_verification_sessions_expires_idx
    on public.face_verification_sessions (expires_at);

-- Speeds up the "5 failed face checks in 10 minutes" lockout count.
create index if not exists admin_verification_events_lockout_idx
    on public.admin_verification_events (admin_profile_id, check_type, result, created_at desc);

drop trigger if exists face_templates_set_updated_at on public.face_templates;
create trigger face_templates_set_updated_at before update on public.face_templates
    for each row execute function public.set_updated_at();

alter table public.face_templates enable row level security;
alter table public.face_verification_sessions enable row level security;

-- Only the Node service role may touch these tables.
revoke all on table public.face_templates from anon, authenticated;
revoke all on table public.face_verification_sessions from anon, authenticated;
grant all privileges on table public.face_templates to service_role;
grant all privileges on table public.face_verification_sessions to service_role;

-- ---------------------------------------------------------------------------
-- 2. A kiosk order can never be created already paid
-- ---------------------------------------------------------------------------
-- The API no longer forwards "cash received" for the public kiosk. This trigger
-- is the database-level safety net: kiosk payments must be confirmed by staff
-- through confirm_order_payment (an UPDATE), never inserted as paid.

create or replace function public.reject_paid_kiosk_payment()
returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
begin
    if new.status = 'paid'
       and exists (
           select 1
           from public.orders o
           where o.id = new.order_id
             and o.source = 'customer_kiosk'
       ) then
        raise exception using
            errcode = '22023',
            message = 'Kiosk orders must be confirmed by staff before they are paid.';
    end if;
    return new;
end;
$$;

drop trigger if exists payment_transactions_reject_paid_kiosk
    on public.payment_transactions;
create trigger payment_transactions_reject_paid_kiosk
    before insert on public.payment_transactions
    for each row execute function public.reject_paid_kiosk_payment();

-- ---------------------------------------------------------------------------
-- 3. Faster order / ledger screens (the API now returns the latest 300 rows)
-- ---------------------------------------------------------------------------

create index if not exists payment_transactions_created_idx
    on public.payment_transactions (created_at desc);

-- Ask PostgREST (Supabase API) to pick up the new tables immediately.
notify pgrst, 'reload schema';
