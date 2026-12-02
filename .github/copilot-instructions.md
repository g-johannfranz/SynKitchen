# TheBurgerHotdog – Copilot instructions

Web system for a burger/hotdog counter: customer kiosk, employee POS, inventory with barcode scanner, admin dashboards, face-ID verification. Read `INFO.md` for the page-by-page spec and `README.md` for setup.

## Architecture (do not break these boundaries)

- `frontend/` (React 19 + Vite, JavaScript/JSX) calls **only** the Express API through `frontend/src/lib/api.js`. It never talks to Supabase directly.
- `backend/` (Node >= 22, Express 5, ES modules) is the only code that touches Supabase, using the **service role** key. Express 5 forwards rejected async handlers to the error middleware, so route handlers do not need try/catch.
- `supabase/migrations/*.sql` is the database source of truth. The owner pastes these into the Supabase SQL Editor by hand, so every migration must be self-contained and idempotent.
- Money, stock, payment, and status changes happen inside Postgres functions (`create_order_with_payment`, `confirm_order_payment`, `set_order_status`, `adjust_inventory_stock`, `replace_menu_recipe`) so they are atomic. Call them with `supabase.rpc`; do not re-implement them in Node.

## Roles and access (authoritative)

- **Public:** `GET /api/menu`, `POST /api/kiosk/orders`, health checks, `/api/auth/login|refresh`.
- **Employee + Admin:** orders (list/create/status/notifications), payment confirmation, inventory, daily product report, own preferences.
- **Admin only:** `/api/admin/*`, `GET /api/transactions`, `GET /api/reports/sales-trend`, cancelling orders.
- Face verification is off by default (`FACE_ID_ENABLED=false`). When enabled, Admins and any enrolled employee must verify (`FACE_ID_REQUIRED_ROLES`). The `authenticate` middleware enforces it; only `/api/auth/me`, `/api/auth/logout`, and `/api/face/*` use `authenticateUnverified`.

## Rules that prevent real bugs

1. Never trust client money or payment state. A public kiosk order must never be created as paid; only staff can confirm payment.
2. Validate every input with `backend/src/lib/validation.js` (`uuid`, `money`, `finiteNumber`, `requiredString`, `oneOf`, `isoDate`, ...). Do not copy UUID regexes or `Number()` casts into routes.
3. Convert database errors with `throwDatabaseError`. Never send raw database messages to the browser.
4. Every admin or inventory mutation writes an audit log (`writeAuditLog`) or relies on the RPC doing it.
5. Never log or return secrets, face descriptors, password hashes, or the service-role key. Face templates stay server-side.
6. Dates use the `Asia/Manila` business day; money is PHP with 2 decimals; stock quantities have 3 decimals.
7. Keep list endpoints bounded (`limit`). Add an index when you add a filter or sort on a large table.

## Commands

- Backend: `cd backend; npm test` (Node test runner). Dev server: `npm run dev`.
- Frontend: `cd frontend; npm run lint; npm run build`.
- Run both before finishing a change.

## Style

- Backend and frontend use 4-space indentation, double quotes, and semicolons.
- Keep comments rare; explain only non-obvious reasons.
- Prefer small shared helpers over copy-paste. Do not add dependencies unless necessary.
- Add tests for new backend behavior (`*.test.js` beside the code; `backend/src/app.test.js` shows how to stub Supabase with a fake `fetch`).
