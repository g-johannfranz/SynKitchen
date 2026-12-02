import { supabase } from "./supabase.js";
import { summarizeFaceStatus } from "./face.js";
import { UUID_PATTERN } from "./validation.js";

export const PROFILE_COLUMNS =
    "id, employee_code, role, full_name, email, phone, is_active";

const NO_SESSION = "00000000-0000-0000-0000-000000000000";

// Supabase access tokens carry the auth session id; the token itself is
// validated with supabase.auth.getUser before this value is trusted.
export function sessionIdFromToken(accessToken) {
    try {
        const payload = JSON.parse(
            Buffer.from(accessToken.split(".")[1], "base64url").toString(),
        );
        return typeof payload.session_id === "string" &&
            UUID_PATTERN.test(payload.session_id)
            ? payload.session_id
            : null;
    } catch {
        return null;
    }
}

export async function loadAccount(profileId, accessToken) {
    const sessionId = sessionIdFromToken(accessToken);
    const { data, error } = await supabase
        .from("profiles")
        .select(
            `${PROFILE_COLUMNS}, face_templates!face_templates_profile_id_fkey(profile_id), face_verification_sessions(expires_at)`,
        )
        .eq("id", profileId)
        .eq("face_verification_sessions.auth_session_id", sessionId || NO_SESSION)
        .maybeSingle();
    if (error) throw error;
    if (!data) return { profile: null, face: null, sessionId };

    const { face_templates: templateRow, face_verification_sessions: sessionRows, ...profile } = data;
    return {
        profile,
        sessionId,
        face: summarizeFaceStatus({
            role: profile.role,
            templateRow,
            sessionRows,
        }),
    };
}
