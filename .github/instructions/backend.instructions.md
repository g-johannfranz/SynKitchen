---
applyTo: "backend/**/*.js"
---

# Backend rules (Express 5 + Supabase)

## Routes

- One router per area in `backend/src/routes/`; mount it in `backend/src/app.js`.
- Guard every non-public route explicitly: `authenticate` first, then `requireRole(...)`. Use `authenticateUnverified` only for sign-in follow-up routes.
- Handlers are `async (request, response) => {}` and throw `HttpError(status, message, CODE)`; the error middleware formats it. Do not wrap in try/catch unless you must roll back.
- Success shapes: `200/201` with a named key (`{ order }`, `{ ingredients }`), `204` with no body for updates that return nothing.
- Public routes need a rate limit (`lib/rateLimit.js`). `POST /api/kiosk/orders` and `/api/auth/login` already have one.

## Validation and errors

- Parse the body with the helpers in `lib/validation.js`. `finiteNumber` rejects blanks and `null`; use `money` for PHP amounts (max 2 decimals).
- Reject unknown enum values with `oneOf`. Trim and cap free text with `optionalText(value, maxLength)`.
- Database failures: `if (error) throwDatabaseError(error);`. Add a new mapping in `lib/databaseError.js` when an RPC raises a new business error (use SQLSTATE `22023` for "bad input" and `P0002` for "not found").

## Database access

- Read with `supabase.from(...).select(...)`. If a table has two foreign keys to the same table, name the relationship (`profiles!face_templates_profile_id_fkey(...)`) or PostgREST returns an ambiguity error.
- Multi-step writes that must be atomic belong in a Postgres function, not in sequential Node calls. If you must do two calls, roll back the first on failure (see `POST /inventory/ingredients`).
- Always bound lists with `.limit(n)`.

## Security checklist for every new endpoint

1. Who may call it (public / employee / admin / verified)?
2. Does it accept money, stock, or status from the client? Recompute or enforce it in SQL.
3. Does it expose another user's data or a biometric/secret column? Select only the columns you return.
4. Is it audited?
5. Is there a test in `backend/src/app.test.js` for the access rule?

## Tests

- `node --test` from `backend/`. Pure helpers get unit tests; route access rules use the fake-`fetch` pattern in `app.test.js`.
