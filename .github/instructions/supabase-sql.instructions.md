---
applyTo: "supabase/**/*.sql"
---

# Supabase SQL rules

The owner runs these files by hand in the Supabase SQL Editor, so each file must run top-to-bottom without edits.

- Migrations live in `supabase/migrations/<yyyymmddhhmmss>_<name>.sql`. Never edit a migration that has already been run; add a new one.
- Make every statement re-runnable: `create table if not exists`, `create index if not exists`, `create or replace function`, `drop trigger if exists` then `create trigger`, `add column if not exists`. Wrap constraint changes in `do $$ ... $$` guards.
- Start the file with a comment saying what it does, the order to run it, and anything that must happen before deploying the API.
- Every new table: enable RLS, add **no** browser policies (the API uses the service role), `revoke all ... from anon, authenticated`, then `grant all ... to service_role`.
- Name foreign keys explicitly (`constraint <table>_<column>_fkey`) when the API embeds them by name.
- Functions: `language plpgsql`, `security definer` only when needed, always `set search_path = pg_catalog, public`, and `revoke all ... from public, anon, authenticated` plus `grant execute ... to service_role`.
- Business errors: `raise exception using errcode = '22023', message = '...'` (bad input) or `'P0002'` (not found). `INSUFFICIENT_STOCK:<id>` is mapped by `backend/src/lib/databaseError.js`.
- Money columns: `numeric(12, 2)`. Quantities: `numeric(12, 3)`. Timestamps: `timestamptz`. Business-day grouping uses `at time zone 'Asia/Manila'`.
- Add `updated_at` triggers with `public.set_updated_at()` for mutable tables.
- End with `notify pgrst, 'reload schema';` when you add tables, columns, or functions the API calls.
- Update `README.md` (run order) when you add a migration.
