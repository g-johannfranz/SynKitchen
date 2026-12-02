---
applyTo: "**/*.test.js"
---

# Test rules

- Use the built-in runner: `import test from "node:test"` and `node:assert/strict`. No extra test framework.
- Test behavior that would fail without the change: access rules (401/403), money and stock safety, validation edge cases, and mapping of database errors.
- Route tests stub Supabase by replacing `globalThis.fetch` before importing `app.js` (see `backend/src/app.test.js`). Let requests to `127.0.0.1` pass through to the real `fetch`.
- Do not hit a real Supabase project from tests, and never put real keys or personal data in fixtures.
- Keep each case independent; reset shared fake state at the start of the test.
