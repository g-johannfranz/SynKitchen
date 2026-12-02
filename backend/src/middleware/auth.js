import { supabase } from "../lib/supabase.js";
import { HttpError } from "../lib/httpError.js";
import { loadAccount } from "../lib/profiles.js";

async function resolveAccount(request) {
    const authorization = request.get("authorization") || "";
    const match = /^Bearer\s+(.+)$/i.exec(authorization);
    if (!match) {
        throw new HttpError(401, "Please sign in to continue.", "UNAUTHENTICATED");
    }

    const accessToken = match[1];
    const {
        data: { user },
        error: userError,
    } = await supabase.auth.getUser(accessToken);
    if (userError || !user) {
        throw new HttpError(401, "Your session has expired. Please sign in again.", "UNAUTHENTICATED");
    }

    const { profile, face, sessionId } = await loadAccount(user.id, accessToken);
    if (!profile || !profile.is_active) {
        throw new HttpError(403, "This account is inactive.", "ACCOUNT_INACTIVE");
    }

    request.authToken = accessToken;
    request.authSessionId = sessionId;
    request.user = profile;
    request.face = face;
}

function createAuthenticator({ requireFace }) {
    return async (request, _response, next) => {
        try {
            // Routes can be mounted twice on the same request path; resolve once.
            if (!request.user) await resolveAccount(request);
            if (requireFace && request.face.required && !request.face.verified) {
                throw new HttpError(
                    403,
                    "Face verification is required before you can continue.",
                    "FACE_VERIFICATION_REQUIRED",
                );
            }
            next();
        } catch (error) {
            next(error);
        }
    };
}

// Default guard for staff routes: signed in AND face-verified when required.
export const authenticate = createAuthenticator({ requireFace: true });

// Only for sign-in follow-up routes (/auth/me, /auth/logout, /face/*).
export const authenticateUnverified = createAuthenticator({ requireFace: false });

export function requireRole(...roles) {
    return (request, _response, next) => {
        if (!request.user || !roles.includes(request.user.role)) {
            next(new HttpError(403, "You do not have permission to do that.", "FORBIDDEN"));
            return;
        }
        next();
    };
}
