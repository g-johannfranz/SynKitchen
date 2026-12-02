---
name: pos-inventory-flow
description: Business rules for orders, payments, inventory batches, recipes, and barcode scanning in TheBurgerHotdog. Use when changing ordering, kiosk, stock deduction, scanner entry, or reports.
---

# POS and inventory flow skill

## Order lifecycle

`pending_payment` -> `preparing` -> `ready` -> `completed`; `cancelled` is allowed from `pending_payment`, `preparing`, and `ready` (Admin only in the API).

- **Employee POS, cash:** `POST /api/orders` with `amountTendered` creates a paid order, moves it to `preparing`, and deducts stock in one transaction.
- **Employee POS, online:** the order is created pending; staff confirm with `POST /api/payments/:id/confirm` (no HitPay webhook yet).
- **Customer kiosk:** `POST /api/kiosk/orders` (public). The order always starts `pending_payment`, even for cash; staff confirm cash received (`confirm` with `amountTendered`) in the incoming-orders list. A DB trigger also rejects kiosk payments inserted as paid.
- Idempotency: the client sends an `idempotencyKey` UUID; a retry returns the original order.
- Cancelling a paid order requires `refundConfirmed: true`, restores the deducted batches, and marks the payment `refunded`.

## Stock model

- Stock lives in `inventory_batches` (per ingredient, with `expiration_date`). Deduction is first-expiry-first (`order by expiration_date nulls last, received_at`).
- `menu_recipes` define quantity per item; `menu_modifier_ingredients` define add-on usage. A menu item is available when `floor(stock / qty)` is at least 1 for every ingredient; no recipe means unavailable (`lib/menuAvailability.js`).
- All stock changes go through `adjust_inventory_stock`, `deduct_order_inventory`, or `set_order_status` so `inventory_movements` stays complete.
- Insufficient stock raises `INSUFFICIENT_STOCK:<ingredient>` -> HTTP 409.

## Barcode / QR scanner

The scanner is a keyboard-wedge device: it types the code and presses Enter. `EmployeeInventory.jsx` captures it; `POST /api/inventory/receive` finds the ingredient by SKU (uppercased), creates it on the first scan (category `Supplies`, unit `pcs`), restores an archived item, and adds a stock batch. New stock requires an expiration date unless `nonPerishable: true` explicitly confirms that the batch does not expire.

## Add-ons (modifiers)

Add-ons come from `menu_modifiers` and are returned by `GET /api/menu` as `modifiers`. Orders reference them by `modifierCodes`; the price delta and ingredient usage are applied in `create_order_with_payment`.

## Reports (Asia/Manila day)

- `daily_product_orders` view -> `GET /api/reports/daily-products` (staff).
- `sales_by_selling_date` view -> `GET /api/reports/sales-trend` (Admin only). Only `paid` payments count; refunded payments drop out.
- `GET /api/transactions` is Admin only.

## Known gaps

HitPay webhooks, Brevo email sending, and SMS sending are not implemented. `order_notifications` rows are created with status `requested`; nothing delivers them yet.
