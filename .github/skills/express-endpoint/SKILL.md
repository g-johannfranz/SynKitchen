---
name: express-endpoint
description: Add or modify Express API routes in TheBurgerHotdog backend with correct auth, validation, error mapping, audit logging, and tests. Use for any change under backend/src/routes.
---

# Express endpoint skill

## Anatomy of a route

```js
import { Router } from "express";
import { writeAuditLog } from "../lib/audit.js";
import { throwDatabaseError } from "../lib/databaseError.js";
import { money, oneOf, uuid } from "../lib/validation.js";
import { authenticate, requireRole } from "../middleware/auth.js";
import { supabase } from "../lib/supabase.js";

const router = Router();

router.post("/things/:thingId/adjust", authenticate, requireRole("admin"), async (request, response) => {
    const thingId = uuid(request.params.thingId, "Thing ID");
    const amount = money(request.body?.amount, "Amount");
    const kind = oneOf(request.body?.kind, "Kind", ["add", "remove"]);

    const { error } = await supabase.rpc("adjust_thing", {
        p_thing_id: thingId,
        p_amount: amount,
        p_kind: kind,
        p_actor_id: request.user.id,
    });
    if (error) throwDatabaseError(error);

    await writeAuditLog({
        actorProfileId: request.user.id,
        actionType: "thing.adjusted",
        targetType: "thing",
        targetId: thingId,
        summary: "Thing adjusted.",
    });
    response.status(204).end();
});

export default router;
```

Mount new routers in `backend/src/app.js`.

## Access control cheat sheet

| Need | Middleware |
| --- | --- |
| Public | none (add `rateLimit`) |
| Employee or Admin, face-verified | `authenticate, requireRole("employee", "admin")` |
| Admin only | `authenticate, requireRole("admin")` |
| Sign-in follow-up (me, logout, face) | `authenticateUnverified` |

`authenticate` loads the profile, enforces `is_active`, and enforces face verification. `request.user` is the profile; `request.face` is the face status.

## Errors

- Throw `new HttpError(status, "Safe message", "CODE")` for expected failures.
- Pass Supabase errors to `throwDatabaseError(error)`. It maps `INSUFFICIENT_STOCK`, duplicate keys (23505), not found (P0002), and bad input (22023); everything else becomes a generic 500.

## Tests

Add to `backend/src/app.test.js`: stub `globalThis.fetch`, start the app on port 0, and assert 401 (no token), 403 (wrong role or face not verified), and one success.

## Checklist

- [ ] Correct middleware and role
- [ ] All inputs validated (UUIDs, `money`, enums, lengths)
- [ ] Money/stock/status logic in SQL, not trusted from the client
- [ ] `throwDatabaseError` + audit log
- [ ] Bounded list (`.limit`)
- [ ] Test added; `npm test` passes
