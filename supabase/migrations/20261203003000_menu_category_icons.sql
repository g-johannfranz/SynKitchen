-- Adds selectable category icons for dynamic admin, POS, and kiosk categories.
-- Run once in the Supabase SQL Editor after 20261202210000_hitpay_checkout_url.sql.
-- Deploy this BEFORE the API version that creates and reads category icons.

alter table public.menu_categories
    add column if not exists icon_key text not null default 'fa-utensils';

update public.menu_categories
set icon_key = case lower(name)
    when 'burgers' then 'fa-burger'
    when 'hotdogs' then 'fa-hotdog'
    when 'combos' then 'fa-plate-wheat'
    when 'sides' then 'fa-bowl-food'
    when 'drinks and add-ons' then 'fa-glass-water'
    else icon_key
end
where icon_key = 'fa-utensils'
   or icon_key is null;

update public.menu_items
set icon_key = case
    when lower(name) like '%cola%' then 'fa-glass-water'
    when lower(name) like '%cheese%' then 'fa-cheese'
    else icon_key
end
where icon_key is null
   or icon_key in ('fa-cup-straw', 'fa-burger')
      and exists (
          select 1
          from public.menu_categories c
          where c.id = menu_items.category_id
            and c.name = 'Drinks and Add-Ons'
      );

notify pgrst, 'reload schema';
