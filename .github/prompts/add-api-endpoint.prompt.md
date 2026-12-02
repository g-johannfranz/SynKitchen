---
description: Add a new Express API endpoint with validation, access control, audit logging, and tests
agent: agent
---

Add this API endpoint to the TheBurgerHotdog backend: ${input:endpoint:HTTP method, path, and what it does}

Follow `.github/instructions/backend.instructions.md` and the `express-endpoint` skill. Do the following:

1. Decide who may call it (public, employee, admin, face-verified) and apply `authenticate` + `requireRole`.
2. Validate input with `backend/src/lib/validation.js`; never trust client money, stock, or payment state.
3. If it changes money, stock, or order/payment status, use or add a Postgres function and a new idempotent migration in `supabase/migrations/`.
4. Convert database errors with `throwDatabaseError`; write an audit log for mutations.
5. Add tests (access rule + one validation failure) in `backend/src/app.test.js` or a new `*.test.js`.
6. Wire the frontend through `frontend/src/lib/api.js` and the matching data context only if the endpoint is used by the UI.
7. Run `npm test` in `backend/` and `npm run lint` + `npm run build` in `frontend/`, then summarize what changed.
