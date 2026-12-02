-- HitPay checkout support. Run once in the Supabase SQL Editor after
-- 20261202190000_audit_log_severity.sql and before deploying the matching API.

alter table public.payment_transactions
    add column if not exists checkout_url text;
alter table public.payment_transactions
    add column if not exists qr_code_payload text;

do $$
begin
    if not exists (
        select 1
        from pg_constraint
        where conname = 'payment_transactions_checkout_url_check'
          and conrelid = 'public.payment_transactions'::regclass
    ) then
        alter table public.payment_transactions
            add constraint payment_transactions_checkout_url_check
            check (
                checkout_url is null
                or (
                    length(checkout_url) <= 2048
                    and checkout_url ~ '^https://'
                )
            );
    end if;
    if not exists (
        select 1
        from pg_constraint
        where conname = 'payment_transactions_qr_code_payload_check'
          and conrelid = 'public.payment_transactions'::regclass
    ) then
        alter table public.payment_transactions
            add constraint payment_transactions_qr_code_payload_check
            check (
                qr_code_payload is null
                or length(qr_code_payload) <= 4096
            );
    end if;
end;
$$;

notify pgrst, 'reload schema';
