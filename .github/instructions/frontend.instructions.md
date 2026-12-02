---
applyTo: "frontend/src/**/*.{js,jsx,css}"
---

# Frontend rules (React 19 + Vite)

- All network calls go through `apiRequest` in `src/lib/api.js`. It adds the bearer token, refreshes expired sessions, and returns `null` for `204`.
- Auth state comes from `useAuth()`. Use `accessGranted` (sign-in **and** required face check complete) before loading staff data. `ProtectedRoute` already redirects unverified users to `/login`.
- Server data lives in the context providers: `EmployeeDataContext` (employee + kiosk) and `AdminDataContext` (admin). Add new fetches there and expose them through the context value; pages should not call the API directly for shared data.
- Map API rows to UI shapes in `src/lib/storeData.js` or the context file, not inside components.
- Do not hard-code catalog data (menu, add-ons, prices). The API returns it (`/api/menu` includes `modifiers`). `src/lib/mockStoreData.jsx` only holds sample scanner codes and default preferences.
- Employees must not see transactions or revenue reports; those are Admin-only. Do not add employee pages or nav links for them.
- Components are function components with hooks. Styling uses Bootstrap utility classes plus a co-located `*.module.css`; reuse the CSS variables from `src/index.css` (`--brand-*`).
- Show server error messages (`error.message`) to the user; they are already safe to display.
- Keep forms accessible: labels bound to inputs, `role="alert"` on error banners, buttons with `type`.
- Camera/face code lives in `components/FaceCapture.jsx` and `lib/faceRecognition.js` (face-api.js is lazy-loaded). Do not import `@vladmandic/face-api` anywhere else.
- Before finishing: `npm run lint` and `npm run build`.
