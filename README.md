# TheBurgerHotdog

Counter ordering, inventory, and store-management system for a burger and hotdog shop.

- **Customer kiosk** (`/kiosk`) and **employee POS** (`/employee/ordering`)
- **Inventory** with barcode / 2D scanner entry (keyboard-wedge scanner), batches, expiry, and recipe-based stock deduction
- **Employee** and **Admin** dashboards
- **Transactions** and sales reports (Admin only)
- **Face ID verification** for Admins (and any employee an Admin enrolls)

Stack: React + Vite (`frontend/`), Node 22 + Express 5 (`backend/`), Supabase Postgres/Auth (`supabase/`).

## Project layout

| Path | Purpose |
| --- | --- |
| `backend/` | Express API. All database access goes through the Supabase **service role** key. |
| `frontend/` | React app. Talks only to the API (never directly to Supabase). |
| `supabase/migrations/` | SQL you paste into the Supabase SQL Editor, in filename order. |
| `supabase/seed.sql` | Optional demo menu, ingredients, and stock. |
| `.github/` | Copilot instructions, prompts, and skills for this repo. |

## Setup

### 1. Database (Supabase SQL Editor)

Run these files **in order**, each one once (they are idempotent, so re-running is safe):

1. `supabase/migrations/20260101000000_initial_schema.sql`
2. `supabase/migrations/20261202000000_face_verification_and_hardening.sql`
3. `supabase/migrations/20261202010000_allow_employee_account_deletion.sql`
4. `supabase/migrations/20261202190000_audit_log_severity.sql`
5. `supabase/migrations/20261202210000_hitpay_checkout_url.sql`
6. `supabase/migrations/20261203003000_menu_category_icons.sql`
7. `supabase/migrations/20261203010000_batch_quantity_and_remove_station.sql`
8. `supabase/migrations/20261203011000_backfill_employee_codes.sql`
9. *(optional demo data)* `supabase/seed.sql`

Run migrations 2-8 **before** starting the updated API.

### 2. Backend

```powershell
cd backend
copy .env.example .env   # then fill in SUPABASE_URL and the keys
npm install
npm run seed:dev         # optional: creates the demo admin and employee
npm run dev              # http://localhost:3001
npm test
```

For online kiosk payments and email receipts, copy the HitPay and Brevo settings
from `backend/.env.example` into `backend/.env`. Register
`POST https://YOUR_PUBLIC_BACKEND/api/webhooks/hitpay` in the matching HitPay
environment and subscribe it to `payment_request.completed`. The webhook must
receive the public internet HTTPS URL; `localhost` cannot receive HitPay
webhooks. Use the sandbox API URL and matching sandbox salt/API key during
testing, then switch all three HitPay values to the live environment together.

### 3. Frontend

```powershell
cd frontend
copy .env.example .env    # for local development
npm install              # also copies the face-recognition models to public/models
npm run dev              # http://localhost:5173
npm run lint
npm run build
```

For Vercel, set `VITE_API_BASE_URL` to the Render API URL ending in `/api`
(for example, `https://theburgerhotdog.onrender.com/api`) and redeploy the
frontend. On Render, set `FRONTEND_ORIGIN` to the exact Vercel origin
(`https://the-burgerhotdog.vercel.app`) so browser requests pass CORS. Vite
environment variables are embedded during the Vercel build, so changing one
requires a new deployment.

## Face ID

- Face ID is **disabled by default**. Set `FACE_ID_ENABLED=true` in `backend/.env` and restart the API to enable it. The database tables and Admin enrollment screen remain available while it is disabled.
- When enabled, `FACE_ID_REQUIRED_ROLES=admin` forces Admins to register a face the first time they sign in, then verify it at every sign-in.
- Any employee whose face an Admin enrolls (Admin → Manage Users) must verify at every sign-in.
- The browser creates a 128-number face descriptor; the API compares it to the stored one (`FACE_MATCH_THRESHOLD`, default `0.5`) and binds the result to that sign-in session. 5 failed checks in 10 minutes lock face checks for 10 minutes.
- The camera needs HTTPS or `localhost`.
- The built-in head-turn check is a basic liveness test. It is not a replacement for a certified anti-spoofing service.

## Roles and access

| Area | Employee | Admin |
| --- | --- | --- |
| Customer kiosk (`/kiosk`) | yes (public page) | yes |
| POS, incoming orders, inventory scan/stock | yes | yes |
| Cancel / refund an order | no | yes |
| Transactions, sales reports | no | yes |
| Users, face enrollment, menu, recipes, settings, audit logs | no | yes |

A kiosk cash order is never created as paid. Staff confirm the amount received
from **Live Orders** in the employee Counter Menu, and preparation/inventory
deduction begins only then.

Kiosk online orders open a unique HitPay checkout and display its scannable QR
code. Only a signature-verified HitPay webhook can confirm those payments and
begin preparation. Brevo sends an order confirmation after either payment path
is confirmed, and sends a ready-for-pickup email when staff marks the order
ready. Missing or rejected email delivery is recorded on the order notification
without reversing a valid paid order.

## Payment and email operation checks

After pasting the latest migration, verify the new checkout column:

```sql
select column_name, data_type
from information_schema.columns
where table_schema = 'public'
  and table_name = 'payment_transactions'
  and column_name in ('checkout_url', 'qr_code_payload');
```

## Not built yet

- SMS delivery
- HitPay refunds through the provider (the app still records staff-confirmed refunds)
- ID-document verification (only face verification is implemented)
