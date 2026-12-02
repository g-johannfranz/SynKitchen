-- Optional, idempotent demo catalog/stock seed.
-- Does not create users, orders, payments, or customer data.

insert into public.menu_categories (name, display_order, icon_key)
values
    ('Burgers', 1, 'fa-burger'),
    ('Hotdogs', 2, 'fa-hotdog'),
    ('Combos', 3, 'fa-plate-wheat'),
    ('Sides', 4, 'fa-bowl-food'),
    ('Drinks and Add-Ons', 5, 'fa-glass-water')
on conflict (name) do update
set display_order = excluded.display_order,
    icon_key = excluded.icon_key;

insert into public.ingredients (sku, name, category, unit, low_stock_threshold)
values
    ('TBH-BUN-01', 'Burger Buns', 'Bakery', 'pcs', 15),
    ('TBH-PAT-01', 'Beef Burger Patty', 'Meat', 'pcs', 12),
    ('TBH-HBUN-01', 'Hotdog Buns', 'Bakery', 'pcs', 12),
    ('TBH-FRK-01', 'Jumbo Hotdog Frank', 'Meat', 'pcs', 10),
    ('TBH-CHZ-01', 'Cheddar Cheese Slice', 'Dairy', 'slices', 15),
    ('TBH-LET-01', 'Fresh Lettuce', 'Produce', 'portions', 10),
    ('TBH-BAC-01', 'Crispy Bacon Strips', 'Meat', 'strips', 10),
    ('TBH-KET-01', 'Ketchup Sauce', 'Condiments', 'portions', 20),
    ('TBH-MST-01', 'Mustard Sauce', 'Condiments', 'portions', 15),
    ('TBH-FRI-01', 'French Fries Pack', 'Frozen', 'packs', 10),
    ('TBH-SOD-01', 'Iced Cola Cup', 'Beverages', 'cups', 15)
on conflict (sku) do nothing;

insert into public.inventory_batches (
    ingredient_id,
    batch_code,
    expiration_date,
    quantity_received,
    quantity_on_hand
)
select
    i.id,
    seed.batch_code,
    seed.expiration_date::date,
    seed.quantity,
    seed.quantity
from (
    values
        ('TBH-BUN-01', 'SEED-BUN-2026-11', '2026-12-05', 48::numeric),
        ('TBH-PAT-01', 'SEED-PAT-2026-11', '2026-12-04', 35::numeric),
        ('TBH-HBUN-01', 'SEED-HBUN-2026-11', '2026-12-05', 30::numeric),
        ('TBH-FRK-01', 'SEED-FRK-2026-11', '2026-12-06', 26::numeric),
        ('TBH-CHZ-01', 'SEED-CHZ-2026-11', '2026-12-12', 40::numeric),
        ('TBH-LET-01', 'SEED-LET-2026-11', '2026-11-30', 5::numeric),
        ('TBH-BAC-01', 'SEED-BAC-2026-11', '2026-12-03', 0::numeric),
        ('TBH-KET-01', 'SEED-KET-2026-11', '2027-02-15', 85::numeric),
        ('TBH-MST-01', 'SEED-MST-2026-11', '2027-02-10', 60::numeric),
        ('TBH-FRI-01', 'SEED-FRI-2026-11', '2026-12-22', 28::numeric),
        ('TBH-SOD-01', 'SEED-SOD-2026-11', '2027-01-30', 55::numeric)
) as seed(sku, batch_code, expiration_date, quantity)
join public.ingredients i on i.sku = seed.sku
where seed.quantity > 0
on conflict (ingredient_id, batch_code) do nothing;

insert into public.menu_items (
    menu_code,
    category_id,
    name,
    description,
    price,
    icon_key,
    is_featured
)
select
    seed.menu_code,
    c.id,
    seed.name,
    seed.description,
    seed.price,
    seed.icon_key,
    seed.is_featured
from (
    values
        ('MENU-01', 'Burgers', 'Classic Beef Burger', 'Juicy grilled beef patty with fresh lettuce and ketchup on a toasted bun.', 99::numeric, 'fa-burger', true),
        ('MENU-02', 'Burgers', 'Double Cheese Burger', 'Two beef patties layered with melted cheddar cheese and house ketchup.', 149::numeric, 'fa-burger', true),
        ('MENU-03', 'Burgers', 'Smoky Bacon Burger', 'Beef patty topped with crispy bacon strips, cheddar cheese, and fresh lettuce.', 165::numeric, 'fa-burger', false),
        ('MENU-04', 'Hotdogs', 'Classic Chili Hotdog', 'Jumbo grilled hotdog in a soft bun finished with ketchup and yellow mustard.', 89::numeric, 'fa-hotdog', true),
        ('MENU-05', 'Hotdogs', 'Cheesy Overload Hotdog', 'Jumbo hotdog loaded with double cheddar slices and sweet ketchup.', 115::numeric, 'fa-hotdog', true),
        ('MENU-06', 'Combos', 'Burger & Fries Combo', 'Classic Beef Burger served with crispy golden fries and an iced cola.', 159::numeric, 'fa-utensils', false),
        ('MENU-07', 'Combos', 'Hotdog Meal Combo', 'Classic Chili Hotdog paired with crispy fries and a chilled iced cola.', 145::numeric, 'fa-utensils', false),
        ('MENU-08', 'Sides', 'Crispy Golden Fries', 'Hot, lightly salted potato fries fried fresh per order.', 55::numeric, 'fa-bowl-food', false),
        ('MENU-09', 'Drinks and Add-Ons', 'Chilled Iced Cola', 'Ice-cold fountain cola served in a 16oz cup.', 45::numeric, 'fa-glass-water', false),
        ('MENU-10', 'Drinks and Add-Ons', 'Extra Cheese & Sauce Cup', 'Side portion of cheddar cheese slice and extra ketchup dip.', 25::numeric, 'fa-cheese', false)
) as seed(menu_code, category_name, name, description, price, icon_key, is_featured)
join public.menu_categories c on c.name = seed.category_name
on conflict (menu_code) do nothing;

insert into public.menu_recipes (menu_item_id, ingredient_id, quantity_per_item)
select m.id, i.id, seed.quantity
from (
    values
        ('MENU-01', 'TBH-BUN-01', 2::numeric), ('MENU-01', 'TBH-PAT-01', 1::numeric),
        ('MENU-01', 'TBH-LET-01', 1::numeric), ('MENU-01', 'TBH-KET-01', 1::numeric),
        ('MENU-02', 'TBH-BUN-01', 2::numeric), ('MENU-02', 'TBH-PAT-01', 2::numeric),
        ('MENU-02', 'TBH-CHZ-01', 2::numeric), ('MENU-02', 'TBH-KET-01', 1::numeric),
        ('MENU-03', 'TBH-BUN-01', 2::numeric), ('MENU-03', 'TBH-PAT-01', 1::numeric),
        ('MENU-03', 'TBH-BAC-01', 2::numeric), ('MENU-03', 'TBH-CHZ-01', 1::numeric),
        ('MENU-03', 'TBH-LET-01', 1::numeric),
        ('MENU-04', 'TBH-HBUN-01', 1::numeric), ('MENU-04', 'TBH-FRK-01', 1::numeric),
        ('MENU-04', 'TBH-KET-01', 1::numeric), ('MENU-04', 'TBH-MST-01', 1::numeric),
        ('MENU-05', 'TBH-HBUN-01', 1::numeric), ('MENU-05', 'TBH-FRK-01', 1::numeric),
        ('MENU-05', 'TBH-CHZ-01', 2::numeric), ('MENU-05', 'TBH-KET-01', 1::numeric),
        ('MENU-06', 'TBH-BUN-01', 2::numeric), ('MENU-06', 'TBH-PAT-01', 1::numeric),
        ('MENU-06', 'TBH-KET-01', 1::numeric), ('MENU-06', 'TBH-FRI-01', 1::numeric),
        ('MENU-06', 'TBH-SOD-01', 1::numeric),
        ('MENU-07', 'TBH-HBUN-01', 1::numeric), ('MENU-07', 'TBH-FRK-01', 1::numeric),
        ('MENU-07', 'TBH-KET-01', 1::numeric), ('MENU-07', 'TBH-MST-01', 1::numeric),
        ('MENU-07', 'TBH-FRI-01', 1::numeric), ('MENU-07', 'TBH-SOD-01', 1::numeric),
        ('MENU-08', 'TBH-FRI-01', 1::numeric),
        ('MENU-09', 'TBH-SOD-01', 1::numeric),
        ('MENU-10', 'TBH-CHZ-01', 1::numeric), ('MENU-10', 'TBH-KET-01', 1::numeric)
) as seed(menu_code, sku, quantity)
join public.menu_items m on m.menu_code = seed.menu_code
join public.ingredients i on i.sku = seed.sku
on conflict (menu_item_id, ingredient_id) do nothing;

insert into public.menu_modifiers (modifier_code, label, price_delta)
values
    ('NO-ONIONS', 'No Onions', 0),
    ('EXTRA-KETCHUP', 'Extra Ketchup', 0),
    ('EXTRA-CHEESE', 'Extra Cheese Slice', 20),
    ('SPICY-SAUCE', 'Spicy House Sauce', 15)
on conflict (modifier_code) do nothing;

insert into public.menu_modifier_ingredients (
    modifier_id,
    ingredient_id,
    quantity_per_modifier
)
select mod.id, ing.id, seed.quantity
from (
    values
        ('EXTRA-KETCHUP', 'TBH-KET-01', 1::numeric),
        ('EXTRA-CHEESE', 'TBH-CHZ-01', 1::numeric)
) as seed(modifier_code, sku, quantity)
join public.menu_modifiers mod on mod.modifier_code = seed.modifier_code
join public.ingredients ing on ing.sku = seed.sku
on conflict (modifier_id, ingredient_id) do nothing;
