-- Supabase SQL Editor schema for TheBurgerHotdog.
-- Money is stored as exact PHP amounts; dates shown in the UI use Asia/Manila.

create table if not exists public.profiles (
    id uuid primary key references auth.users (id) on delete cascade,
    employee_code text unique,
    role text not null default 'employee'
        check (role in ('employee', 'admin')),
    full_name text not null default '',
    email text,
    phone text,
    station text,
    is_active boolean not null default true,
    last_login_at timestamptz,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create unique index if not exists profiles_email_lower_uidx
    on public.profiles (lower(email))
    where email is not null;

create table if not exists public.admin_verification_profiles (
    profile_id uuid primary key
        references public.profiles (id) on delete cascade,
    id_type text,
    id_number_last4 text
        check (id_number_last4 is null or length(id_number_last4) <= 4),
    verification_status text not null default 'unverified'
        check (verification_status in ('unverified', 'pending', 'verified', 'failed')),
    id_verified_at timestamptz,
    face_enrolled_at timestamptz,
    updated_at timestamptz not null default now()
);

create table if not exists public.auth_audit_events (
    id uuid primary key default gen_random_uuid(),
    profile_id uuid references public.profiles (id) on delete set null,
    attempted_role text
        check (attempted_role is null or attempted_role in ('employee', 'admin')),
    event_type text not null
        check (event_type in ('sign_in_succeeded', 'sign_in_failed', 'account_locked')),
    device_label text,
    occurred_at timestamptz not null default now()
);

create index if not exists auth_audit_events_profile_time_idx
    on public.auth_audit_events (profile_id, occurred_at desc);
create index if not exists auth_audit_events_time_idx
    on public.auth_audit_events (occurred_at desc);

create table if not exists public.admin_verification_events (
    id uuid primary key default gen_random_uuid(),
    admin_profile_id uuid not null
        references public.profiles (id) on delete restrict,
    verified_by uuid references public.profiles (id) on delete set null,
    check_type text not null
        check (check_type in ('id_check', 'face_check')),
    result text not null
        check (result in ('passed', 'failed', 'not_reached')),
    device_label text,
    created_at timestamptz not null default now()
);

create index if not exists admin_verification_events_admin_time_idx
    on public.admin_verification_events (admin_profile_id, created_at desc);

create table if not exists public.menu_categories (
    id uuid primary key default gen_random_uuid(),
    name text not null unique,
    display_order integer not null default 0,
    is_active boolean not null default true,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create table if not exists public.ingredients (
    id uuid primary key default gen_random_uuid(),
    sku text not null unique,
    name text not null,
    category text not null,
    unit text not null,
    low_stock_threshold numeric(12, 3) not null default 0
        check (low_stock_threshold >= 0),
    is_active boolean not null default true,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create table if not exists public.inventory_batches (
    id uuid primary key default gen_random_uuid(),
    ingredient_id uuid not null
        references public.ingredients (id) on delete restrict,
    batch_code text not null,
    expiration_date date,
    quantity_received numeric(12, 3) not null
        check (quantity_received > 0),
    quantity_on_hand numeric(12, 3) not null
        check (quantity_on_hand >= 0),
    received_at timestamptz not null default now(),
    received_by uuid references public.profiles (id) on delete set null,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    unique (ingredient_id, batch_code)
);

create index if not exists inventory_batches_ingredient_expiry_idx
    on public.inventory_batches (ingredient_id, expiration_date)
    where quantity_on_hand > 0;

create table if not exists public.menu_items (
    id uuid primary key default gen_random_uuid(),
    menu_code text not null unique,
    category_id uuid not null
        references public.menu_categories (id) on delete restrict,
    name text not null,
    description text not null default '',
    price numeric(12, 2) not null check (price >= 0),
    icon_key text,
    is_featured boolean not null default false,
    is_active boolean not null default true,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create index if not exists menu_items_category_active_idx
    on public.menu_items (category_id, is_active, name);

create table if not exists public.menu_recipes (
    menu_item_id uuid not null
        references public.menu_items (id) on delete cascade,
    ingredient_id uuid not null
        references public.ingredients (id) on delete restrict,
    quantity_per_item numeric(12, 3) not null
        check (quantity_per_item > 0),
    primary key (menu_item_id, ingredient_id)
);

create table if not exists public.menu_modifiers (
    id uuid primary key default gen_random_uuid(),
    modifier_code text not null unique,
    label text not null,
    price_delta numeric(12, 2) not null default 0
        check (price_delta >= 0),
    is_active boolean not null default true,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create table if not exists public.menu_modifier_ingredients (
    modifier_id uuid not null
        references public.menu_modifiers (id) on delete cascade,
    ingredient_id uuid not null
        references public.ingredients (id) on delete restrict,
    quantity_per_modifier numeric(12, 3) not null
        check (quantity_per_modifier > 0),
    primary key (modifier_id, ingredient_id)
);

create table if not exists public.orders (
    id uuid primary key default gen_random_uuid(),
    order_number bigint generated by default as identity unique,
    idempotency_key uuid unique,
    source text not null
        check (source in ('customer_kiosk', 'employee_pos')),
    status text not null default 'pending_payment'
        check (status in ('pending_payment', 'preparing', 'ready', 'completed', 'cancelled')),
    dining_mode text not null
        check (dining_mode in ('dine_in', 'take_out')),
    customer_name text not null default 'Walk-in Customer',
    customer_phone text,
    customer_email text,
    currency_code char(3) not null default 'PHP'
        check (currency_code = 'PHP'),
    subtotal_amount numeric(12, 2) not null default 0
        check (subtotal_amount >= 0),
    extra_fees_amount numeric(12, 2) not null default 0
        check (extra_fees_amount >= 0),
    total_amount numeric(12, 2) generated always as
        (subtotal_amount + extra_fees_amount) stored,
    cancel_reason text,
    created_by uuid references public.profiles (id) on delete set null,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create index if not exists orders_status_created_idx
    on public.orders (status, created_at desc);
create index if not exists orders_created_idx
    on public.orders (created_at desc);
create index if not exists orders_customer_email_idx
    on public.orders (customer_email)
    where customer_email is not null;

create table if not exists public.order_items (
    id uuid primary key default gen_random_uuid(),
    order_id uuid not null
        references public.orders (id) on delete cascade,
    menu_item_id uuid references public.menu_items (id) on delete set null,
    menu_code_snapshot text,
    item_name_snapshot text not null,
    category_name_snapshot text,
    quantity integer not null check (quantity > 0),
    unit_price numeric(12, 2) not null check (unit_price >= 0),
    line_total numeric(12, 2) generated always as
        (quantity * unit_price) stored,
    special_note text not null default '',
    created_at timestamptz not null default now()
);

create index if not exists order_items_order_idx
    on public.order_items (order_id);
create index if not exists order_items_menu_item_idx
    on public.order_items (menu_item_id);

create table if not exists public.order_item_modifiers (
    id uuid primary key default gen_random_uuid(),
    order_item_id uuid not null
        references public.order_items (id) on delete cascade,
    modifier_id uuid references public.menu_modifiers (id) on delete set null,
    label_snapshot text not null,
    quantity integer not null default 1 check (quantity > 0),
    unit_price_delta numeric(12, 2) not null default 0
        check (unit_price_delta >= 0),
    created_at timestamptz not null default now()
);

create index if not exists order_item_modifiers_order_item_idx
    on public.order_item_modifiers (order_item_id);

create table if not exists public.payment_transactions (
    id uuid primary key default gen_random_uuid(),
    transaction_number bigint generated by default as identity unique,
    order_id uuid not null
        references public.orders (id) on delete restrict,
    payment_method text not null
        check (payment_method in ('cash', 'online')),
    payment_channel text not null
        check (payment_channel in ('cash', 'qr_ph', 'gcash', 'maya', 'card', 'other')),
    status text not null default 'pending'
        check (status in ('pending', 'paid', 'failed', 'refunded')),
    amount numeric(12, 2) not null check (amount > 0),
    amount_tendered numeric(12, 2),
    change_given numeric(12, 2) not null default 0
        check (change_given >= 0),
    payment_reference text unique,
    provider_name text,
    paid_at timestamptz,
    refunded_at timestamptz,
    created_by uuid references public.profiles (id) on delete set null,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    check (
        (payment_method = 'cash' and payment_channel = 'cash')
        or
        (payment_method = 'online' and payment_channel <> 'cash')
    ),
    check (
        payment_method <> 'cash'
        or (
            status in ('paid', 'refunded')
            and
            amount_tendered is not null
            and amount_tendered >= amount
            and change_given = amount_tendered - amount
        )
        or (
            status in ('pending', 'failed')
            and amount_tendered is null
            and change_given = 0
        )
    )
);

do $$
declare
    v_constraint record;
begin
    for v_constraint in
        select conname
        from pg_constraint
        where conrelid = 'public.payment_transactions'::regclass
          and contype = 'c'
          and pg_get_constraintdef(oid) like '%amount_tendered%'
    loop
        execute format(
            'alter table public.payment_transactions drop constraint %I',
            v_constraint.conname
        );
    end loop;
end;
$$;

alter table public.payment_transactions
    add constraint payment_transactions_cash_tender_check
    check (
        payment_method <> 'cash'
        or (
            status in ('paid', 'refunded')
            and amount_tendered is not null
            and amount_tendered >= amount
            and change_given = amount_tendered - amount
        )
        or (
            status in ('pending', 'failed')
            and amount_tendered is null
            and change_given = 0
        )
    );

create index if not exists payment_transactions_order_idx
    on public.payment_transactions (order_id, created_at desc);
create index if not exists payment_transactions_paid_time_idx
    on public.payment_transactions (paid_at desc)
    where status = 'paid';
create index if not exists payment_transactions_status_idx
    on public.payment_transactions (status, created_at desc);

create table if not exists public.order_status_events (
    id uuid primary key default gen_random_uuid(),
    order_id uuid not null
        references public.orders (id) on delete cascade,
    previous_status text
        check (previous_status is null or previous_status in ('pending_payment', 'preparing', 'ready', 'completed', 'cancelled')),
    next_status text not null
        check (next_status in ('pending_payment', 'preparing', 'ready', 'completed', 'cancelled')),
    changed_by uuid references public.profiles (id) on delete set null,
    note text,
    created_at timestamptz not null default now()
);

create index if not exists order_status_events_order_time_idx
    on public.order_status_events (order_id, created_at desc);

create table if not exists public.order_notifications (
    id uuid primary key default gen_random_uuid(),
    order_id uuid not null
        references public.orders (id) on delete cascade,
    notification_type text not null default 'order_confirmation',
    channel text not null check (channel in ('email', 'sms')),
    recipient text not null,
    status text not null default 'requested'
        check (status in ('requested', 'queued', 'sent', 'failed')),
    provider_name text,
    provider_message_id text,
    error_message text,
    attempt_count integer not null default 0 check (attempt_count >= 0),
    requested_at timestamptz not null default now(),
    sent_at timestamptz,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

alter table public.order_notifications
    add column if not exists notification_type text not null
    default 'order_confirmation';
alter table public.order_notifications
    drop constraint if exists order_notifications_notification_type_check;
alter table public.order_notifications
    add constraint order_notifications_notification_type_check
    check (notification_type in ('order_confirmation', 'order_ready'));

create index if not exists order_notifications_order_time_idx
    on public.order_notifications (order_id, created_at desc);
create index if not exists order_notifications_status_time_idx
    on public.order_notifications (status, created_at desc);

create table if not exists public.inventory_movements (
    id uuid primary key default gen_random_uuid(),
    ingredient_id uuid not null
        references public.ingredients (id) on delete restrict,
    order_id uuid references public.orders (id) on delete set null,
    inventory_batch_id uuid
        references public.inventory_batches (id) on delete restrict,
    order_item_id uuid
        references public.order_items (id) on delete set null,
    movement_type text not null
        check (movement_type in ('delivery', 'manual_adjustment', 'order_deduction', 'order_restoration', 'spoilage', 'correction')),
    quantity_delta numeric(12, 3) not null check (quantity_delta <> 0),
    scanned_code text,
    reason text,
    changed_by uuid references public.profiles (id) on delete set null,
    created_at timestamptz not null default now()
);

alter table public.inventory_movements
    add column if not exists order_id uuid
    references public.orders (id) on delete set null;
do $$
declare
    v_constraint record;
begin
    for v_constraint in
        select conname
        from pg_constraint
        where conrelid = 'public.inventory_movements'::regclass
          and contype = 'c'
          and pg_get_constraintdef(oid) like '%movement_type%'
    loop
        execute format(
            'alter table public.inventory_movements drop constraint %I',
            v_constraint.conname
        );
    end loop;
end;
$$;
alter table public.inventory_movements
    add constraint inventory_movements_type_check
    check (
        movement_type in (
            'delivery', 'manual_adjustment', 'order_deduction',
            'order_restoration', 'spoilage', 'correction'
        )
    );

create index if not exists inventory_movements_ingredient_time_idx
    on public.inventory_movements (ingredient_id, created_at desc);
create index if not exists inventory_movements_batch_idx
    on public.inventory_movements (inventory_batch_id);
create index if not exists inventory_movements_order_idx
    on public.inventory_movements (order_id)
    where order_id is not null;
create index if not exists inventory_movements_order_item_idx
    on public.inventory_movements (order_item_id)
    where order_item_id is not null;

create table if not exists public.employee_preferences (
    profile_id uuid primary key
        references public.profiles (id) on delete cascade,
    sound_alerts boolean not null default true,
    default_dining_mode text not null default 'dine_in'
        check (default_dining_mode in ('dine_in', 'take_out')),
    auto_return_welcome boolean not null default false,
    updated_at timestamptz not null default now()
);

create table if not exists public.service_settings (
    id uuid primary key default gen_random_uuid(),
    channel text not null unique
        check (channel in ('payment', 'email', 'sms')),
    provider_name text,
    is_enabled boolean not null default true,
    account_name text,
    sender_name text,
    sender_email text,
    sender_id text,
    connection_status text not null default 'unknown'
        check (connection_status in ('unknown', 'connected', 'disconnected', 'failed')),
    last_checked_at timestamptz,
    updated_by uuid references public.profiles (id) on delete set null,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create table if not exists public.admin_action_logs (
    id uuid primary key default gen_random_uuid(),
    actor_profile_id uuid references public.profiles (id) on delete set null,
    action_type text not null,
    target_type text,
    target_id uuid,
    summary text not null,
    metadata jsonb not null default '{}'::jsonb,
    created_at timestamptz not null default now()
);

alter table public.admin_action_logs
    add column if not exists actor_profile_id uuid
    references public.profiles (id) on delete set null;
alter table public.admin_action_logs
    add column if not exists metadata jsonb not null default '{}'::jsonb;
do $$
begin
    if exists (
        select 1
        from information_schema.columns
        where table_schema = 'public'
          and table_name = 'admin_action_logs'
          and column_name = 'admin_profile_id'
    ) then
        execute
            'update public.admin_action_logs
             set actor_profile_id = admin_profile_id
             where actor_profile_id is null';
    end if;
end;
$$;

drop index if exists public.admin_action_logs_admin_time_idx;
create index admin_action_logs_admin_time_idx
    on public.admin_action_logs (actor_profile_id, created_at desc);
create index if not exists admin_action_logs_action_time_idx
    on public.admin_action_logs (action_type, created_at desc);
create index if not exists admin_action_logs_target_idx
    on public.admin_action_logs (target_type, target_id);

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
begin
    new.updated_at := now();
    return new;
end;
$$;

create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
    insert into public.profiles (id, email, full_name, role)
    values (
        new.id,
        new.email,
        coalesce(new.raw_user_meta_data ->> 'full_name', ''),
        'employee'
    )
    on conflict (id) do update
        set email = excluded.email;
    return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
    after insert on auth.users
    for each row execute function public.handle_new_auth_user();

drop trigger if exists profiles_set_updated_at on public.profiles;
create trigger profiles_set_updated_at before update on public.profiles
    for each row execute function public.set_updated_at();
drop trigger if exists admin_verification_profiles_set_updated_at
    on public.admin_verification_profiles;
create trigger admin_verification_profiles_set_updated_at
    before update on public.admin_verification_profiles
    for each row execute function public.set_updated_at();
drop trigger if exists menu_categories_set_updated_at on public.menu_categories;
create trigger menu_categories_set_updated_at before update on public.menu_categories
    for each row execute function public.set_updated_at();
drop trigger if exists ingredients_set_updated_at on public.ingredients;
create trigger ingredients_set_updated_at before update on public.ingredients
    for each row execute function public.set_updated_at();
drop trigger if exists inventory_batches_set_updated_at on public.inventory_batches;
create trigger inventory_batches_set_updated_at before update on public.inventory_batches
    for each row execute function public.set_updated_at();
drop trigger if exists menu_items_set_updated_at on public.menu_items;
create trigger menu_items_set_updated_at before update on public.menu_items
    for each row execute function public.set_updated_at();
drop trigger if exists menu_modifiers_set_updated_at on public.menu_modifiers;
create trigger menu_modifiers_set_updated_at before update on public.menu_modifiers
    for each row execute function public.set_updated_at();
drop trigger if exists orders_set_updated_at on public.orders;
create trigger orders_set_updated_at before update on public.orders
    for each row execute function public.set_updated_at();
drop trigger if exists payment_transactions_set_updated_at
    on public.payment_transactions;
create trigger payment_transactions_set_updated_at
    before update on public.payment_transactions
    for each row execute function public.set_updated_at();
drop trigger if exists order_notifications_set_updated_at on public.order_notifications;
create trigger order_notifications_set_updated_at before update on public.order_notifications
    for each row execute function public.set_updated_at();
drop trigger if exists employee_preferences_set_updated_at on public.employee_preferences;
create trigger employee_preferences_set_updated_at before update on public.employee_preferences
    for each row execute function public.set_updated_at();
drop trigger if exists service_settings_set_updated_at on public.service_settings;
create trigger service_settings_set_updated_at before update on public.service_settings
    for each row execute function public.set_updated_at();

create or replace function public.deduct_order_inventory(
    p_order_id uuid,
    p_actor_id uuid
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
    v_requirement record;
    v_batch record;
    v_remaining numeric(12, 3);
    v_take numeric(12, 3);
    v_order_number bigint;
begin
    select order_number into v_order_number
    from public.orders
    where id = p_order_id;

    for v_requirement in
        select ingredient_id, sum(required_quantity)::numeric(12, 3) as required_quantity
        from (
            select r.ingredient_id,
                   r.quantity_per_item * oi.quantity as required_quantity
            from public.order_items oi
            join public.menu_recipes r on r.menu_item_id = oi.menu_item_id
            where oi.order_id = p_order_id
            union all
            select mi.ingredient_id,
                   mi.quantity_per_modifier * oim.quantity as required_quantity
            from public.order_item_modifiers oim
            join public.order_items oi on oi.id = oim.order_item_id
            join public.menu_modifier_ingredients mi on mi.modifier_id = oim.modifier_id
            where oi.order_id = p_order_id
              and oim.modifier_id is not null
        ) needs
        group by ingredient_id
        order by ingredient_id
    loop
        v_remaining := v_requirement.required_quantity;

        for v_batch in
            select id, quantity_on_hand
            from public.inventory_batches
            where ingredient_id = v_requirement.ingredient_id
              and quantity_on_hand > 0
            order by expiration_date nulls last, received_at, id
            for update
        loop
            exit when v_remaining <= 0;
            v_take := least(v_batch.quantity_on_hand, v_remaining);

            update public.inventory_batches
            set quantity_on_hand = quantity_on_hand - v_take
            where id = v_batch.id;

            insert into public.inventory_movements (
                ingredient_id, order_id, inventory_batch_id, movement_type,
                quantity_delta, reason, changed_by
            )
            values (
                v_requirement.ingredient_id, p_order_id, v_batch.id,
                'order_deduction', -v_take,
                'Stock used for order ' || v_order_number, p_actor_id
            );

            v_remaining := v_remaining - v_take;
        end loop;

        if v_remaining > 0 then
            raise exception using
                errcode = 'P0001',
                message = 'INSUFFICIENT_STOCK:' || v_requirement.ingredient_id;
        end if;
    end loop;
end;
$$;

create or replace function public.create_order_with_payment(
    p_source text,
    p_dining_mode text,
    p_payment_method text,
    p_payment_channel text,
    p_customer_name text,
    p_customer_phone text,
    p_customer_email text,
    p_created_by uuid,
    p_idempotency_key uuid,
    p_amount_tendered numeric,
    p_items jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
    v_order public.orders%rowtype;
    v_payment public.payment_transactions%rowtype;
    v_item jsonb;
    v_menu record;
    v_order_item_id uuid;
    v_modifier record;
    v_codes text[];
    v_code_count integer;
    v_modifier_total numeric(12, 2);
    v_quantity integer;
    v_subtotal numeric(12, 2) := 0;
    v_status text := 'pending_payment';
    v_payment_status text := 'pending';
    v_change numeric(12, 2) := 0;
    v_payment_reference text;
begin
    if p_source not in ('customer_kiosk', 'employee_pos')
       or p_dining_mode not in ('dine_in', 'take_out')
       or p_payment_method not in ('cash', 'online') then
        raise exception using errcode = '22023', message = 'Invalid order or payment details.';
    end if;
    if (p_payment_method = 'cash' and p_payment_channel <> 'cash')
       or (p_payment_method = 'online' and p_payment_channel not in ('qr_ph', 'gcash', 'maya', 'card', 'other')) then
        raise exception using errcode = '22023', message = 'Invalid payment option.';
    end if;
    if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
        raise exception using errcode = '22023', message = 'An order must contain at least one item.';
    end if;
    if p_customer_email is not null
       and p_customer_email !~* '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then
        raise exception using errcode = '22023', message = 'Customer email is invalid.';
    end if;

    if p_idempotency_key is not null then
        select * into v_order
        from public.orders
        where idempotency_key = p_idempotency_key;
        if found then
            select * into v_payment
            from public.payment_transactions
            where order_id = v_order.id
            order by created_at
            limit 1;
            return jsonb_build_object(
                'orderId', v_order.id,
                'orderNumber', v_order.order_number,
                'orderStatus', v_order.status,
                'paymentId', v_payment.id,
                'paymentStatus', v_payment.status,
                'transactionNumber', v_payment.transaction_number,
                'total', v_order.total_amount,
                'amountTendered', v_payment.amount_tendered,
                'changeGiven', v_payment.change_given
            );
        end if;
    end if;

    if p_payment_method = 'cash' and p_amount_tendered is not null then
        v_payment_status := 'paid';
        v_status := 'preparing';
    elsif p_amount_tendered is not null then
        raise exception using errcode = '22023', message = 'Online payments cannot include cash received.';
    end if;

    insert into public.orders (
        idempotency_key, source, status, dining_mode, customer_name,
        customer_phone, customer_email, created_by
    )
    values (
        p_idempotency_key, p_source, v_status, p_dining_mode,
        coalesce(nullif(btrim(p_customer_name), ''), 'Walk-in Customer'),
        nullif(btrim(p_customer_phone), ''), p_customer_email, p_created_by
    )
    on conflict (idempotency_key) do nothing
    returning * into v_order;

    if v_order.id is null then
        select * into v_order
        from public.orders
        where idempotency_key = p_idempotency_key;
        select * into v_payment
        from public.payment_transactions
        where order_id = v_order.id
        order by created_at
        limit 1;
        return jsonb_build_object(
            'orderId', v_order.id,
            'orderNumber', v_order.order_number,
            'orderStatus', v_order.status,
            'paymentId', v_payment.id,
            'paymentStatus', v_payment.status,
            'transactionNumber', v_payment.transaction_number,
            'total', v_order.total_amount,
            'amountTendered', v_payment.amount_tendered,
            'changeGiven', v_payment.change_given
        );
    end if;

    for v_item in select value from jsonb_array_elements(p_items)
    loop
        v_quantity := (v_item ->> 'quantity')::integer;
        if v_quantity < 1 or v_quantity > 100 then
            raise exception using errcode = '22023', message = 'Item quantity must be between 1 and 100.';
        end if;

        select m.id, m.menu_code, m.name, m.price, c.name as category_name
        into v_menu
        from public.menu_items m
        join public.menu_categories c on c.id = m.category_id
        where m.id = (v_item ->> 'menuItemId')::uuid
          and m.is_active
          and c.is_active;
        if not found then
            raise exception using errcode = '22023', message = 'A selected menu item is unavailable.';
        end if;

        select coalesce(array_agg(value), array[]::text[])
        into v_codes
        from jsonb_array_elements_text(coalesce(v_item -> 'modifierCodes', '[]'::jsonb));
        select count(*), coalesce(sum(price_delta), 0)
        into v_code_count, v_modifier_total
        from public.menu_modifiers
        where modifier_code = any(v_codes)
          and is_active;
        if v_code_count <> cardinality(v_codes) then
            raise exception using errcode = '22023', message = 'A selected add-on is unavailable.';
        end if;

        insert into public.order_items (
            order_id, menu_item_id, menu_code_snapshot, item_name_snapshot,
            category_name_snapshot, quantity, unit_price, special_note
        )
        values (
            v_order.id, v_menu.id, v_menu.menu_code, v_menu.name,
            v_menu.category_name, v_quantity,
            v_menu.price + v_modifier_total,
            coalesce(v_item ->> 'notes', '')
        )
        returning id into v_order_item_id;

        for v_modifier in
            select id, label, price_delta
            from public.menu_modifiers
            where modifier_code = any(v_codes)
              and is_active
        loop
            insert into public.order_item_modifiers (
                order_item_id, modifier_id, label_snapshot,
                quantity, unit_price_delta
            )
            values (
                v_order_item_id, v_modifier.id, v_modifier.label,
                v_quantity, v_modifier.price_delta
            );
        end loop;

        v_subtotal := v_subtotal + (v_menu.price + v_modifier_total) * v_quantity;
    end loop;

    if v_subtotal <= 0 then
        raise exception using errcode = '22023', message = 'Order total must be greater than zero.';
    end if;

    update public.orders
    set subtotal_amount = v_subtotal
    where id = v_order.id
    returning * into v_order;

    if v_payment_status = 'paid' then
        if p_amount_tendered < v_order.total_amount then
            raise exception using errcode = '22023', message = 'Cash received must cover the order total.';
        end if;
        v_change := p_amount_tendered - v_order.total_amount;
    end if;

    if p_payment_method = 'online' then
        v_payment_reference := 'QRPH-' || v_order.order_number;
    end if;

    insert into public.payment_transactions (
        order_id, payment_method, payment_channel, status, amount,
        amount_tendered, change_given, payment_reference, paid_at, created_by
    )
    values (
        v_order.id, p_payment_method, p_payment_channel, v_payment_status,
        v_order.total_amount,
        case when v_payment_status = 'paid' then p_amount_tendered else null end,
        v_change, v_payment_reference,
        case when v_payment_status = 'paid' then now() else null end,
        p_created_by
    )
    returning * into v_payment;

    insert into public.order_status_events (
        order_id, previous_status, next_status, changed_by,
        note
    )
    values (
        v_order.id, null, v_order.status, p_created_by,
        case when v_status = 'preparing' then 'Cash payment received.' else 'Order submitted.' end
    );

    if v_payment_status = 'paid' then
        perform public.deduct_order_inventory(v_order.id, p_created_by);
    end if;

    if p_customer_email is not null then
        insert into public.order_notifications (
            order_id, notification_type, channel, recipient
        )
        values (v_order.id, 'order_confirmation', 'email', p_customer_email);
    end if;

    insert into public.admin_action_logs (
        actor_profile_id, action_type, target_type, target_id, summary, metadata
    )
    values (
        p_created_by, 'order.created', 'order', v_order.id,
        'Order ' || v_order.order_number || ' created.',
        jsonb_build_object(
            'source', p_source,
            'diningMode', p_dining_mode,
            'paymentMethod', p_payment_method,
            'paymentStatus', v_payment_status,
            'total', v_order.total_amount
        )
    );

    return jsonb_build_object(
        'orderId', v_order.id,
        'orderNumber', v_order.order_number,
        'orderStatus', v_order.status,
        'paymentId', v_payment.id,
        'paymentStatus', v_payment.status,
        'transactionNumber', v_payment.transaction_number,
        'paymentReference', v_payment.payment_reference,
        'total', v_order.total_amount,
        'amountTendered', v_payment.amount_tendered,
        'changeGiven', v_payment.change_given
    );
end;
$$;

create or replace function public.confirm_order_payment(
    p_payment_id uuid,
    p_actor_id uuid,
    p_amount_tendered numeric default null
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
    v_payment public.payment_transactions%rowtype;
    v_order public.orders%rowtype;
    v_change numeric(12, 2) := 0;
begin
    select * into v_payment
    from public.payment_transactions
    where id = p_payment_id
    for update;
    if not found then
        raise exception using errcode = 'P0002', message = 'Payment was not found.';
    end if;

    select * into v_order
    from public.orders
    where id = v_payment.order_id
    for update;

    if v_payment.status = 'paid' then
        return jsonb_build_object(
            'orderId', v_order.id,
            'orderNumber', v_order.order_number,
            'orderStatus', v_order.status,
            'paymentId', v_payment.id,
            'paymentStatus', v_payment.status,
            'total', v_order.total_amount,
            'amountTendered', v_payment.amount_tendered,
            'changeGiven', v_payment.change_given
        );
    end if;
    if v_payment.status <> 'pending' or v_order.status <> 'pending_payment' then
        raise exception using errcode = '22023', message = 'This payment can no longer be confirmed.';
    end if;

    if v_payment.payment_method = 'cash' then
        if p_amount_tendered is null or p_amount_tendered < v_payment.amount then
            raise exception using errcode = '22023', message = 'Cash received must cover the order total.';
        end if;
        v_change := p_amount_tendered - v_payment.amount;
    elsif p_amount_tendered is not null then
        raise exception using errcode = '22023', message = 'Do not enter cash received for an online payment.';
    end if;

    update public.payment_transactions
    set status = 'paid',
        amount_tendered = case when payment_method = 'cash' then p_amount_tendered else null end,
        change_given = v_change,
        paid_at = now()
    where id = p_payment_id
    returning * into v_payment;

    update public.orders
    set status = 'preparing'
    where id = v_order.id
    returning * into v_order;

    insert into public.order_status_events (
        order_id, previous_status, next_status, changed_by, note
    )
    values (
        v_order.id, 'pending_payment', 'preparing', p_actor_id,
        'Payment confirmed by staff.'
    );

    perform public.deduct_order_inventory(v_order.id, p_actor_id);

    insert into public.admin_action_logs (
        actor_profile_id, action_type, target_type, target_id, summary, metadata
    )
    values (
        p_actor_id, 'payment.confirmed', 'payment', v_payment.id,
        'Payment for order ' || v_order.order_number || ' confirmed.',
        jsonb_build_object(
            'orderId', v_order.id,
            'method', v_payment.payment_method,
            'channel', v_payment.payment_channel,
            'amount', v_payment.amount
        )
    );

    return jsonb_build_object(
        'orderId', v_order.id,
        'orderNumber', v_order.order_number,
        'orderStatus', v_order.status,
        'paymentId', v_payment.id,
        'paymentStatus', v_payment.status,
        'total', v_order.total_amount,
        'amountTendered', v_payment.amount_tendered,
        'changeGiven', v_payment.change_given
    );
end;
$$;

create or replace function public.adjust_inventory_stock(
    p_ingredient_id uuid,
    p_delta numeric,
    p_reason text,
    p_expiration_date date,
    p_actor_id uuid
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
    v_ingredient public.ingredients%rowtype;
    v_batch record;
    v_batch_id uuid;
    v_remaining numeric(12, 3);
    v_take numeric(12, 3);
    v_batch_code text;
begin
    if p_delta = 0 then
        raise exception using errcode = '22023', message = 'Stock adjustment must be greater than zero.';
    end if;
    select * into v_ingredient
    from public.ingredients
    where id = p_ingredient_id and is_active
    for update;
    if not found then
        raise exception using errcode = 'P0002', message = 'Ingredient was not found.';
    end if;

    if p_delta > 0 then
        v_batch_code := 'MANUAL-' || replace(gen_random_uuid()::text, '-', '');
        insert into public.inventory_batches (
            ingredient_id, batch_code, expiration_date,
            quantity_received, quantity_on_hand, received_by
        )
        values (
            p_ingredient_id, v_batch_code, p_expiration_date,
            p_delta, p_delta, p_actor_id
        )
        returning id into v_batch_id;

        insert into public.inventory_movements (
            ingredient_id, inventory_batch_id, movement_type,
            quantity_delta, reason, changed_by
        )
        values (
            p_ingredient_id, v_batch_id, 'delivery',
            p_delta, coalesce(nullif(btrim(p_reason), ''), 'Stock added'), p_actor_id
        );
    else
        v_remaining := abs(p_delta);
        for v_batch in
            select id, quantity_on_hand
            from public.inventory_batches
            where ingredient_id = p_ingredient_id
              and quantity_on_hand > 0
            order by expiration_date nulls last, received_at, id
            for update
        loop
            exit when v_remaining <= 0;
            v_take := least(v_batch.quantity_on_hand, v_remaining);
            update public.inventory_batches
            set quantity_on_hand = quantity_on_hand - v_take
            where id = v_batch.id;
            insert into public.inventory_movements (
                ingredient_id, inventory_batch_id, movement_type,
                quantity_delta, reason, changed_by
            )
            values (
                p_ingredient_id, v_batch.id, 'manual_adjustment',
                -v_take, coalesce(nullif(btrim(p_reason), ''), 'Stock removed'), p_actor_id
            );
            v_remaining := v_remaining - v_take;
        end loop;

        if v_remaining > 0 then
            raise exception using
                errcode = 'P0001',
                message = 'INSUFFICIENT_STOCK:' || v_ingredient.name;
        end if;
    end if;

    insert into public.admin_action_logs (
        actor_profile_id, action_type, target_type, target_id, summary, metadata
    )
    values (
        p_actor_id, 'inventory.adjusted', 'ingredient', p_ingredient_id,
        'Stock adjusted for ' || v_ingredient.name || '.',
        jsonb_build_object(
            'delta', p_delta,
            'reason', coalesce(p_reason, ''),
            'expirationDate', p_expiration_date
        )
    );
end;
$$;

create or replace function public.replace_menu_recipe(
    p_menu_item_id uuid,
    p_recipe jsonb,
    p_actor_id uuid
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
    v_item_name text;
    v_recipe_item jsonb;
    v_quantity numeric(12, 3);
begin
    select name into v_item_name
    from public.menu_items
    where id = p_menu_item_id
    for update;
    if not found then
        raise exception using errcode = 'P0002', message = 'Menu item was not found.';
    end if;
    if jsonb_typeof(p_recipe) <> 'array' then
        raise exception using errcode = '22023', message = 'Recipe must be a list of ingredients.';
    end if;

    delete from public.menu_recipes
    where menu_item_id = p_menu_item_id;
    for v_recipe_item in select value from jsonb_array_elements(p_recipe)
    loop
        v_quantity := (v_recipe_item ->> 'quantity')::numeric;
        if v_quantity <= 0 then
            raise exception using errcode = '22023', message = 'Recipe quantities must be greater than zero.';
        end if;
        insert into public.menu_recipes (
            menu_item_id, ingredient_id, quantity_per_item
        )
        values (
            p_menu_item_id,
            (v_recipe_item ->> 'ingredientId')::uuid,
            v_quantity
        );
    end loop;

    insert into public.admin_action_logs (
        actor_profile_id, action_type, target_type, target_id, summary, metadata
    )
    values (
        p_actor_id, 'menu.recipe_updated', 'menu_item', p_menu_item_id,
        'Recipe updated for ' || v_item_name || '.',
        jsonb_build_object('ingredientCount', jsonb_array_length(p_recipe))
    );
end;
$$;

create or replace function public.set_order_status(
    p_order_id uuid,
    p_next_status text,
    p_reason text,
    p_refund_confirmed boolean,
    p_actor_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
    v_order public.orders%rowtype;
    v_payment public.payment_transactions%rowtype;
    v_movement record;
    v_previous_status text;
begin
    if p_next_status not in ('preparing', 'ready', 'completed', 'cancelled') then
        raise exception using errcode = '22023', message = 'Invalid order status.';
    end if;
    select * into v_order
    from public.orders
    where id = p_order_id
    for update;
    if not found then
        raise exception using errcode = 'P0002', message = 'Order was not found.';
    end if;
    v_previous_status := v_order.status;
    if v_order.status = p_next_status then
        return jsonb_build_object('orderId', v_order.id, 'status', v_order.status);
    end if;
    if v_order.status in ('completed', 'cancelled') then
        raise exception using errcode = '22023', message = 'This order is already closed.';
    end if;
    if p_next_status = 'preparing' then
        raise exception using errcode = '22023', message = 'Confirm the payment before preparing this order.';
    end if;
    if not (
        (v_order.status = 'preparing' and p_next_status in ('ready', 'cancelled'))
        or (v_order.status = 'ready' and p_next_status in ('completed', 'cancelled'))
        or (v_order.status = 'pending_payment' and p_next_status = 'cancelled')
    ) then
        raise exception using errcode = '22023', message = 'That order status change is not allowed.';
    end if;

    if p_next_status = 'cancelled' then
        select * into v_payment
        from public.payment_transactions
        where order_id = p_order_id
        order by created_at desc
        limit 1
        for update;

        if v_payment.status = 'paid' and not p_refund_confirmed then
            raise exception using errcode = '22023', message = 'Confirm that the customer refund has been processed before cancelling this paid order.';
        end if;

        if v_payment.status = 'paid' then
            for v_movement in
                select inventory_batch_id, ingredient_id, abs(quantity_delta) as quantity_to_restore
                from public.inventory_movements
                where order_id = p_order_id
                  and movement_type = 'order_deduction'
            loop
                update public.inventory_batches
                set quantity_on_hand = quantity_on_hand + v_movement.quantity_to_restore
                where id = v_movement.inventory_batch_id;
                insert into public.inventory_movements (
                    ingredient_id, order_id, inventory_batch_id, movement_type,
                    quantity_delta, reason, changed_by
                )
                values (
                    v_movement.ingredient_id, p_order_id,
                    v_movement.inventory_batch_id, 'order_restoration',
                    v_movement.quantity_to_restore, 'Cancelled order refund', p_actor_id
                );
            end loop;

            update public.payment_transactions
            set status = 'refunded', refunded_at = now()
            where id = v_payment.id;
        elsif v_payment.status = 'pending' then
            update public.payment_transactions
            set status = 'failed'
            where id = v_payment.id;
        end if;
    end if;

    update public.orders
    set status = p_next_status,
        cancel_reason = case when p_next_status = 'cancelled' then nullif(btrim(p_reason), '') else cancel_reason end
    where id = p_order_id
    returning * into v_order;

    insert into public.order_status_events (
        order_id, previous_status, next_status, changed_by, note
    )
    values (
        p_order_id, v_previous_status,
        p_next_status, p_actor_id, nullif(btrim(p_reason), '')
    );

    insert into public.admin_action_logs (
        actor_profile_id, action_type, target_type, target_id, summary, metadata
    )
    values (
        p_actor_id, 'order.status_changed', 'order', p_order_id,
        'Order ' || v_order.order_number || ' marked ' || p_next_status || '.',
        jsonb_build_object(
            'status', p_next_status,
            'reason', coalesce(p_reason, ''),
            'refundConfirmed', p_refund_confirmed
        )
    );

    if p_next_status = 'ready' and v_order.customer_email is not null then
        insert into public.order_notifications (
            order_id, notification_type, channel, recipient
        )
        values (
            v_order.id, 'order_ready', 'email', v_order.customer_email
        );
    end if;

    return jsonb_build_object('orderId', v_order.id, 'status', v_order.status);
end;
$$;

create or replace view public.ingredient_stock_summary
with (security_invoker = true)
as
with stock as (
    select
        i.id as ingredient_id,
        coalesce(sum(b.quantity_on_hand), 0)::numeric(12, 3) as quantity_on_hand,
        min(b.expiration_date) filter (where b.quantity_on_hand > 0) as next_expiration_date
    from public.ingredients i
    left join public.inventory_batches b on b.ingredient_id = i.id
    group by i.id
)
select
    i.id,
    i.sku,
    i.name,
    i.category,
    i.unit,
    i.low_stock_threshold,
    s.quantity_on_hand,
    s.next_expiration_date,
    case
        when s.quantity_on_hand <= 0 then 'out_of_stock'
        when s.next_expiration_date <= (now() at time zone 'Asia/Manila')::date + 2
            then 'expiring_soon'
        when s.quantity_on_hand <= i.low_stock_threshold then 'low_stock'
        else 'in_stock'
    end as stock_status
from public.ingredients i
join stock s on s.ingredient_id = i.id
where i.is_active;

-- This view contains only dates with actual positive paid sales; it creates no calendar/zero rows.
create or replace view public.sales_by_selling_date
with (security_invoker = true)
as
select
    (p.paid_at at time zone 'Asia/Manila')::date as selling_date,
    sum(p.amount)::numeric(14, 2) as sales_amount,
    count(*) as paid_transaction_count,
    count(distinct p.order_id) as paid_order_count
from public.payment_transactions p
where p.status = 'paid'
  and p.paid_at is not null
  and p.amount > 0
group by (p.paid_at at time zone 'Asia/Manila')::date
having sum(p.amount) > 0;

-- Ordered-product counts omit dates with no orders and exclude cancelled orders.
create or replace view public.daily_product_orders
with (security_invoker = true)
as
select
    (o.created_at at time zone 'Asia/Manila')::date as selling_date,
    oi.menu_item_id,
    coalesce(m.name, oi.item_name_snapshot) as product_name,
    sum(oi.quantity)::bigint as quantity_ordered,
    count(distinct o.id) as order_count,
    max(coalesce(c.name, oi.category_name_snapshot)) as category_name,
    sum(oi.line_total)::numeric(14, 2) as sales_amount
from public.orders o
join public.order_items oi on oi.order_id = o.id
left join public.menu_items m on m.id = oi.menu_item_id
left join public.menu_categories c on c.id = m.category_id
where o.status <> 'cancelled'
group by
    (o.created_at at time zone 'Asia/Manila')::date,
    oi.menu_item_id,
    coalesce(m.name, oi.item_name_snapshot);

-- RLS is enabled with no browser policies in this starter. The Node service role
-- bypasses RLS; add narrowly scoped user/admin policies before direct client access.
alter table public.profiles enable row level security;
alter table public.admin_verification_profiles enable row level security;
alter table public.auth_audit_events enable row level security;
alter table public.admin_verification_events enable row level security;
alter table public.menu_categories enable row level security;
alter table public.ingredients enable row level security;
alter table public.inventory_batches enable row level security;
alter table public.menu_items enable row level security;
alter table public.menu_recipes enable row level security;
alter table public.menu_modifiers enable row level security;
alter table public.menu_modifier_ingredients enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.order_item_modifiers enable row level security;
alter table public.payment_transactions enable row level security;
alter table public.order_status_events enable row level security;
alter table public.order_notifications enable row level security;
alter table public.inventory_movements enable row level security;
alter table public.employee_preferences enable row level security;
alter table public.service_settings enable row level security;
alter table public.admin_action_logs enable row level security;

grant usage on schema public to service_role;
grant all privileges on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;
revoke all on function public.deduct_order_inventory(uuid, uuid) from public, anon, authenticated;
revoke all on function public.create_order_with_payment(text, text, text, text, text, text, text, uuid, uuid, numeric, jsonb) from public, anon, authenticated;
revoke all on function public.confirm_order_payment(uuid, uuid, numeric) from public, anon, authenticated;
revoke all on function public.adjust_inventory_stock(uuid, numeric, text, date, uuid) from public, anon, authenticated;
revoke all on function public.replace_menu_recipe(uuid, jsonb, uuid) from public, anon, authenticated;
revoke all on function public.set_order_status(uuid, text, text, boolean, uuid) from public, anon, authenticated;
grant execute on function public.deduct_order_inventory(uuid, uuid) to service_role;
grant execute on function public.create_order_with_payment(text, text, text, text, text, text, text, uuid, uuid, numeric, jsonb) to service_role;
grant execute on function public.confirm_order_payment(uuid, uuid, numeric) to service_role;
grant execute on function public.adjust_inventory_stock(uuid, numeric, text, date, uuid) to service_role;
grant execute on function public.replace_menu_recipe(uuid, jsonb, uuid) to service_role;
grant execute on function public.set_order_status(uuid, text, text, boolean, uuid) to service_role;
