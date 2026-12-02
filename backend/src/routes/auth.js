import { Router } from "express";
import { writeAuditLog } from "../lib/audit.js";
import { HttpError } from "../lib/httpError.js";
import { loadAccount } from "../lib/profiles.js";
import { rateLimit } from "../lib/rateLimit.js";
import {
    loginPassword,
    oneOf,
    requiredEmail,
    requiredString,
} from "../lib/validation.js";
import { createAuthClient, supabase } from "../lib/supabase.js";
import { authenticateUnverified } from "../middleware/auth.js";

const router = Router();
const FIFTEEN_MINUTES = 15 * 60 * 1000;

const loginByAddress = rateLimit({
    windowMs: FIFTEEN_MINUTES,
    max: 50,
    key: (request) => `ip:${request.ip}`,
    message: "Too many sign-in attempts. Please wait a few minutes.",
});
const loginByAccount = rateLimit({
    windowMs: FIFTEEN_MINUTES,
    max: 10,
    key: (request) =>
        `account:${String(request.body?.identifier || "").trim().toLowerCase()}`,
    message: "Too many sign-in attempts for this account. Please wait a few minutes.",
});

function deviceLabel(request) {
    return (request.get("user-agent") || "").slice(0, 160) || null;
}

async function recordAuthEvent(request, { profileId = null, role = null, eventType }) {
    const { error } = await supabase.from("auth_audit_events").insert({
        profile_id: profileId,
        attempted_role: role,
        event_type: eventType,
        device_label: deviceLabel(request),
    });
    if (error) throw error;
}

function sessionPayload(session, profile, face) {
    return {
        accessToken: session.access_token,
        refreshToken: session.refresh_token,
        expiresAt: session.expires_at,
        profile,
        face,
    };
}

router.post("/login", loginByAddress, loginByAccount, async (request, response) => {
    const role = oneOf(request.body?.role, "Role", ["admin", "employee"]);
    const identifier = requiredString(request.body?.identifier, "Email or staff ID", {
        maxLength: 254,
    });
    const password = loginPassword(request.body?.password);

    let email = null;
    if (identifier.includes("@")) {
        email = requiredEmail(identifier, "Email");
    } else {
        const { data: profile, error: lookupError } = await supabase
            .from("profiles")
            .select("email")
            .eq("employee_code", identifier.toUpperCase())
            .maybeSingle();
        if (lookupError) throw lookupError;
        email = profile?.email || null;
    }

    const rejectCredentials = async () => {
        await recordAuthEvent(request, { role, eventType: "sign_in_failed" });
        throw new HttpError(401, "Email/ID or password is incorrect.", "INVALID_CREDENTIALS");
    };
    if (!email) await rejectCredentials();

    const { data, error: signInError } =
        await createAuthClient().auth.signInWithPassword({ email, password });
    if (signInError || !data.user || !data.session) await rejectCredentials();

    const { profile, face } = await loadAccount(
        data.user.id,
        data.session.access_token,
    );
    if (!profile || !profile.is_active) {
        await recordAuthEvent(request, {
            profileId: data.user.id,
            role,
            eventType: profile ? "account_locked" : "sign_in_failed",
        });
        throw new HttpError(403, "This account is inactive or not set up for staff access.", "ACCOUNT_INACTIVE");
    }
    if (profile.role !== role) {
        await recordAuthEvent(request, {
            profileId: profile.id,
            role,
            eventType: "sign_in_failed",
        });
        throw new HttpError(
            403,
            `This account is registered as ${profile.role === "admin" ? "Admin" : "Employee"}.`,
            "ROLE_MISMATCH",
        );
    }

    const { error: updateError } = await supabase
        .from("profiles")
        .update({ last_login_at: new Date().toISOString() })
        .eq("id", profile.id);
    if (updateError) throw updateError;

    await recordAuthEvent(request, {
        profileId: profile.id,
        role,
        eventType: "sign_in_succeeded",
    });
    await writeAuditLog({
        actorProfileId: profile.id,
        actionType: "auth.sign_in",
        targetType: "profile",
        targetId: profile.id,
        summary: `${profile.role} signed in.`,
        metadata: { role: profile.role },
    });

    response.json(sessionPayload(data.session, profile, face));
});

router.post("/refresh", loginByAddress, async (request, response) => {
    const refreshToken = requiredString(
        request.body?.refreshToken,
        "Refresh token",
        { maxLength: 4096 },
    );
    const { data, error } = await createAuthClient().auth.refreshSession({
        refresh_token: refreshToken,
    });
    if (error || !data.session || !data.user) {
        throw new HttpError(401, "Your session has expired. Please sign in again.", "UNAUTHENTICATED");
    }

    const { profile, face } = await loadAccount(
        data.user.id,
        data.session.access_token,
    );
    if (!profile || !profile.is_active) {
        throw new HttpError(403, "This account is inactive.", "ACCOUNT_INACTIVE");
    }
    response.json(sessionPayload(data.session, profile, face));
});

router.get("/me", authenticateUnverified, (request, response) => {
    response.json({ profile: request.user, face: request.face });
});

router.post("/logout", authenticateUnverified, async (request, response) => {
    const { error } = await supabase.auth.admin.signOut(
        request.authToken,
        "local",
    );
    if (error) {
        throw new HttpError(503, "Unable to end the server session. Please try again.", "SIGN_OUT_FAILED");
    }
    if (request.authSessionId) {
        await supabase
            .from("face_verification_sessions")
            .delete()
            .eq("auth_session_id", request.authSessionId);
    }
    await writeAuditLog({
        actorProfileId: request.user.id,
        actionType: "auth.sign_out",
        targetType: "profile",
        targetId: request.user.id,
        summary: `${request.user.role} signed out.`,
    });
    response.status(204).end();
});

export default router;
