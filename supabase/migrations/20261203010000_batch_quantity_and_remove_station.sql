-- Add auditable batch quantity corrections and remove obsolete station assignments.
-- Run once in the Supabase SQL Editor after 20261203003000_menu_category_icons.sql.
-- Deploy this BEFORE the API version that calls set_inventory_batch_quantity.

create or replace function public.set_inventory_batch_quantity(
    p_batch_id uuid,
    p_quantity numeric,
    p_reason text,
    p_actor_id uuid
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
    v_batch public.inventory_batches%rowtype;
    v_ingredient_name text;
    v_delta numeric(12, 3);
begin
    if p_quantity is null or p_quantity < 0 then
        raise exception using
            errcode = '22023',
            message = 'Batch quantity must be zero or greater.';
    end if;

    select batch.*
    into v_batch
    from public.inventory_batches as batch
    where batch.id = p_batch_id
    for update;

    if not found then
        raise exception using
            errcode = 'P0002',
            message = 'Inventory batch was not found.';
    end if;

    select ingredient.name
    into v_ingredient_name
    from public.ingredients as ingredient
    where ingredient.id = v_batch.ingredient_id;

    v_delta := p_quantity - v_batch.quantity_on_hand;
    if v_delta = 0 then
        return;
    end if;

    update public.inventory_batches
    set quantity_on_hand = p_quantity
    where id = p_batch_id;

    insert into public.inventory_movements (
        ingredient_id,
        inventory_batch_id,
        movement_type,
        quantity_delta,
        reason,
        changed_by
    )
    values (
        v_batch.ingredient_id,
        v_batch.id,
        'correction',
        v_delta,
        coalesce(nullif(btrim(p_reason), ''), 'Batch quantity corrected by admin'),
        p_actor_id
    );

    insert into public.admin_action_logs (
        actor_profile_id,
        action_type,
        target_type,
        target_id,
        summary,
        metadata
    )
    values (
        p_actor_id,
        'inventory.batch_corrected',
        'inventory_batch',
        v_batch.id,
        'Batch quantity corrected for ' || v_ingredient_name || '.',
        jsonb_build_object(
            'batchCode', v_batch.batch_code,
            'previousQuantity', v_batch.quantity_on_hand,
            'newQuantity', p_quantity,
            'delta', v_delta,
            'reason', coalesce(p_reason, '')
        )
    );
end;
$$;

revoke all on function public.set_inventory_batch_quantity(uuid, numeric, text, uuid)
    from public, anon, authenticated;
grant execute on function public.set_inventory_batch_quantity(uuid, numeric, text, uuid)
    to service_role;

alter table public.profiles drop column if exists station;

notify pgrst, 'reload schema';
