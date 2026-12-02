---
description: Add or change a React page (employee, admin, or kiosk) wired to the API
agent: agent
---

Build or change this page: ${input:page:Page name, route, and what it shows or does}

Follow `.github/instructions/frontend.instructions.md`.

1. Put the route in `frontend/src/App.jsx` under the correct `ProtectedRoute` role (`employee` or `admin`); add the sidebar link in `EmployeeLayout.jsx` or `AdminLayout.jsx`.
2. Load shared data from `EmployeeDataContext` / `AdminDataContext`; add new API calls to the context, not the page.
3. Create a co-located `*.module.css` and reuse the `--brand-*` variables.
4. Handle loading, empty, and error states; show `error.message` from the API.
5. Confirm the matching backend endpoint exists and allows that role; if not, add it first.
6. Run `npm run lint` and `npm run build` in `frontend/`.
