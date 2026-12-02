-- Add durable audit severity for system and administrative actions.
-- Run once in the Supabase SQL Editor after 20261202010000_allow_employee_account_deletion.sql.

alter table public.admin_action_logs
    add column if not exists severity text not null default 'info';

create or replace function public.classify_admin_action_severity(
    p_action_type text,
    p_metadata jsonb default '{}'::jsonb
)
returns text
language sql
immutable
set search_path = pg_catalog, public
as $$
    select case
        when p_action_type ~ '(deleted|archived|password_reset|face\.reset)$'
            or (
                p_action_type = 'order.status_changed'
                and coalesce(
                    coalesce(p_metadata, '{}'::jsonb) ->> 'status',
                    ''
                ) = 'cancelled'
            )
        then 'critical'
        when p_action_type ~ '(updated|adjusted|created|enrolled|restored|confirmed|failed|locked)$'
            or p_action_type = 'order.status_changed'
        then 'warning'
        else 'info'
    end;
$$;

create or replace function public.set_admin_action_log_severity()
returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
begin
    new.severity := public.classify_admin_action_severity(
        new.action_type,
        new.metadata
    );
    return new;
end;
$$;

update public.admin_action_logs
set severity = public.classify_admin_action_severity(action_type, metadata);

alter table public.admin_action_logs
    alter column severity set default 'info',
    alter column severity set not null;

alter table public.admin_action_logs
    drop constraint if exists admin_action_logs_severity_check;

alter table public.admin_action_logs
    add constraint admin_action_logs_severity_check
    check (severity in ('info', 'warning', 'critical'));

drop trigger if exists admin_action_logs_set_severity
    on public.admin_action_logs;
create trigger admin_action_logs_set_severity
    before insert or update of action_type, metadata
    on public.admin_action_logs
    for each row
    execute function public.set_admin_action_log_severity();

create index if not exists admin_action_logs_severity_time_idx
    on public.admin_action_logs (severity, created_at desc);

revoke all on function public.classify_admin_action_severity(text, jsonb)
    from public, anon, authenticated;
grant execute on function public.classify_admin_action_severity(text, jsonb)
    to service_role;

notify pgrst, 'reload schema';
