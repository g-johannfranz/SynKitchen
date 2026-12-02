-- Restricts financial and product reporting to completed, paid orders.
-- Run once in the Supabase SQL Editor after 20261203011000_backfill_employee_codes.sql.

create or replace view public.sales_by_selling_date
with (security_invoker = true)
as
select
    (p.paid_at at time zone 'Asia/Manila')::date as selling_date,
    sum(p.amount)::numeric(14, 2) as sales_amount,
    count(*) as paid_transaction_count,
    count(distinct p.order_id) as paid_order_count
from public.payment_transactions p
join public.orders o on o.id = p.order_id
where p.status = 'paid'
  and p.paid_at is not null
  and p.amount > 0
  and o.status = 'completed'
group by (p.paid_at at time zone 'Asia/Manila')::date
having sum(p.amount) > 0;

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
where o.status = 'completed'
  and exists (
      select 1
      from public.payment_transactions p
      where p.order_id = o.id
        and p.status = 'paid'
        and p.paid_at is not null
  )
group by
    (o.created_at at time zone 'Asia/Manila')::date,
    oi.menu_item_id,
    coalesce(m.name, oi.item_name_snapshot);

notify pgrst, 'reload schema';
