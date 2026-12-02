-- Preserve security history when an employee account is deleted.
-- Paste this file into the Supabase SQL Editor and run it once. It is idempotent.

alter table public.admin_verification_events
    alter column admin_profile_id drop not null;

alter table public.admin_verification_events
    drop constraint if exists admin_verification_events_admin_profile_id_fkey;

alter table public.admin_verification_events
    add constraint admin_verification_events_admin_profile_id_fkey
    foreign key (admin_profile_id)
    references public.profiles (id)
    on delete set null;

notify pgrst, 'reload schema';
