---
description: Write a new idempotent Supabase migration that can be pasted into the SQL Editor
agent: agent
---

Create a new Supabase migration for: ${input:change:What should change in the database?}

Use the `supabase-migration` skill and `.github/instructions/supabase-sql.instructions.md`.

1. Read the existing files in `supabase/migrations/` first so you do not duplicate objects.
2. Create `supabase/migrations/<yyyymmddhhmmss>_<snake_case_name>.sql` with a header comment (purpose, run order, deploy-order warning).
3. Make it fully re-runnable and safe on a database that already has data.
4. Include RLS, revokes/grants, indexes, `updated_at` triggers, and `notify pgrst, 'reload schema';` where relevant.
5. List the backend files that must change to use it, and make those changes.
6. Add the file to the run order in `README.md`.
7. Tell me exactly which file to paste into the SQL Editor and what to check afterwards (a quick `select` to confirm).
