-- Backfill missing employee IDs with the same EMP-XXXXXX format used by the API.
-- Run once in the Supabase SQL Editor after
-- 20261203010000_batch_quantity_and_remove_station.sql. It is idempotent.

do $$
declare
    v_profile record;
    v_attempt integer;
    v_code text;
begin
    for v_profile in
        select id
        from public.profiles
        where employee_code is null or btrim(employee_code) = ''
        order by id
    loop
        v_attempt := 0;

        loop
            v_code := 'EMP-' || upper(
                case
                    when v_attempt = 0
                        then replace(v_profile.id::text, '-', '')
                    else md5(v_profile.id::text || ':' || v_attempt::text)
                end
            );
            v_code := substr(v_code, 1, 10);

            if not exists (
                select 1
                from public.profiles
                where employee_code = v_code
            ) then
                update public.profiles
                set employee_code = v_code
                where id = v_profile.id
                  and (employee_code is null or btrim(employee_code) = '');
                exit;
            end if;

            v_attempt := v_attempt + 1;
        end loop;
    end loop;
end;
$$;

notify pgrst, 'reload schema';
