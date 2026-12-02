import { supabase } from "./supabase.js";
import { faceVerificationTtlMs } from "./face.js";

export async function saveFaceTemplate({ profileId, descriptor, enrolledBy }) {
    const { error } = await supabase.from("face_templates").upsert(
        {
            profile_id: profileId,
            descriptor,
            enrolled_by: enrolledBy,
            enrolled_at: new Date().toISOString(),
        },
        { onConflict: "profile_id" },
    );
    if (error) throw error;
}

export async function openVerificationSession({ profileId, authSessionId }) {
    const expiresAt = new Date(Date.now() + faceVerificationTtlMs()).toISOString();
    const { error } = await supabase.from("face_verification_sessions").upsert(
        {
            profile_id: profileId,
            auth_session_id: authSessionId,
            verified_at: new Date().toISOString(),
            expires_at: expiresAt,
        },
        { onConflict: "auth_session_id" },
    );
    if (error) throw error;
    // Housekeeping: drop verifications that can no longer be used.
    await supabase
        .from("face_verification_sessions")
        .delete()
        .lt("expires_at", new Date().toISOString());
    return expiresAt;
}

export async function recordFaceEvent(
    request,
    { profileId, result, verifiedBy = null },
) {
    const { error } = await supabase.from("admin_verification_events").insert({
        admin_profile_id: profileId,
        verified_by: verifiedBy,
        check_type: "face_check",
        result,
        device_label: (request.get("user-agent") || "").slice(0, 160) || null,
    });
    if (error) throw error;
}
