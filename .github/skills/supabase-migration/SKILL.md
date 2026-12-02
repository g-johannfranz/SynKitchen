---
name: supabase-migration
description: Write idempotent Supabase SQL migrations for TheBurgerHotdog that the owner pastes into the SQL Editor. Use when changing tables, functions, views, RLS, or seed data.
---

# Supabase migration skill

## When to use

Any change to the database: new table/column, index, RPC function, view, constraint, or seed data.

## Workflow

1. Read `supabase/migrations/*.sql` (oldest first) to learn the current schema. The baseline is `20260101000000_initial_schema.sql`.
2. Create a new file `supabase/migrations/<yyyymmddhhmmss>_<name>.sql`. Never rewrite one that was already run.
3. Write the SQL so it is safe to run twice and on a database with data.
4. Update the backend and tests that use it. Add the file to the run order in `README.md`.
5. Tell the owner which file to paste and what query verifies it.

## Template

```sql
-- <What this does>. Run once in the Supabase SQL Editor after <previous file>.
-- Deploy this BEFORE the API version that needs it.

create table if not exists public.example (
    id uuid primary key default gen_random_uuid(),
    profile_id uuid not null
        constraint example_profile_id_fkey references public.profiles (id) on delete cascade,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

alter table public.example enable row level security;
revoke all on table public.example from anon, authenticated;
grant all privileges on table public.example to service_role;

drop trigger if exists example_set_updated_at on public.example;
create trigger example_set_updated_at before update on public.example
    for each row execute function public.set_updated_at();

notify pgrst, 'reload schema';
```

## Function template

```sql
create or replace function public.do_something(p_id uuid, p_actor_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
    -- raise exception using errcode = '22023', message = 'Readable reason.';
    return jsonb_build_object('id', p_id);
end;
$$;

revoke all on function public.do_something(uuid, uuid) from public, anon, authenticated;
grant execute on function public.do_something(uuid, uuid) to service_role;
```

## Gotchas

- Postgres cannot `create or replace` a function if the return type or argument types change; drop it first (and re-grant).
- A table with two foreign keys to the same table needs named relationships for PostgREST embeds.
- Changing a `check` constraint: drop it by name (guarded in a `do $$` block) and add it again.
- After adding objects, `notify pgrst, 'reload schema';` or the API will not see them.
- Business day = `Asia/Manila`. Money `numeric(12,2)`, quantities `numeric(12,3)`.
