---
name: face-verification
description: How face ID enrollment and verification work in TheBurgerHotdog (browser descriptor capture, server matching, session binding, lockout). Use when changing sign-in, face routes, FaceCapture, or the Manage Users face controls.
---

# Face verification skill

## Flow

1. `POST /api/auth/login` returns tokens, the profile, and `face = { enrolled, required, verified, enrollmentRequired }`.
2. If `face.required && !face.verified`, the login page shows `FaceStep` (in `frontend/src/pages/LoginPortal.jsx`). `ProtectedRoute` sends unverified users back there.
3. `components/FaceCapture.jsx` opens the camera, runs a short head-turn check (`lib/faceRecognition.js`), then produces a 128-number descriptor with face-api.js.
4. The descriptor is sent to:
   - `POST /api/face/verify` – compares with the stored template.
   - `POST /api/face/enroll` – first-time self enrollment (only when none exists).
   - `PUT /api/admin/users/:id/face` – an Admin enrolls or replaces anyone's face.
   - `DELETE /api/admin/users/:id/face` – an Admin resets someone else's face.
5. A passed check writes `face_verification_sessions` keyed by the Supabase `session_id` claim in the access token (12 h by default). `authenticate` loads it with the profile in one query.

## Rules

- Descriptors never leave the server after enrollment and are never returned by any endpoint. Select only `enrolled_at` for status.
- Matching is `descriptorDistance <= FACE_MATCH_THRESHOLD` (`backend/src/lib/face.js`). Default 0.5; lower is stricter.
- 5 failed checks within 10 minutes lock verification (`FACE_LOCKED`, HTTP 429). Failed and passed checks are recorded in `admin_verification_events`.
- Master switch: `FACE_ID_ENABLED` (default `false`). While false, no login is blocked by face verification.
- Required roles while enabled: `FACE_ID_REQUIRED_ROLES` (default `admin`). Enrolled staff are also always required.
- Logout deletes the face session; a user cannot reset their own face (another Admin must).
- The head-turn check is basic liveness. For stronger protection use a dedicated anti-spoofing service.

## Files

- Backend: `lib/face.js`, `lib/faceStore.js`, `lib/profiles.js`, `middleware/auth.js`, `routes/face.js`, `routes/admin.js`
- Frontend: `components/FaceCapture.jsx`, `lib/faceRecognition.js`, `context/AuthContext.jsx`, `pages/LoginPortal.jsx`, `pages/admin/AdminManageUsers.jsx`
- Database: `supabase/migrations/20261202000000_face_verification_and_hardening.sql`
- Models are copied from `@vladmandic/face-api` into `frontend/public/models` by `frontend/scripts/copy-face-models.mjs` (runs on install, dev, and build).

## Troubleshooting

- "Camera access needs a secure page": use `localhost` or HTTPS.
- 500 on sign-in right after deploying: the face migration has not been run yet.
- Admin locked out because there is no camera: set `FACE_ID_ENABLED=false` in `backend/.env` and restart the API.
