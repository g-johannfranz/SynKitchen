import { HttpError } from "./httpError.js";

export const FACE_DESCRIPTOR_LENGTH = 128;
export const FACE_MAX_FAILED_ATTEMPTS = 5;
export const FACE_LOCKOUT_MINUTES = 10;

export function faceVerificationEnabled() {
    return String(process.env.FACE_ID_ENABLED || "false").toLowerCase() === "true";
}

export function faceMatchThreshold() {
    const configured = Number(process.env.FACE_MATCH_THRESHOLD);
    return Number.isFinite(configured) && configured > 0 && configured < 1
        ? configured
        : 0.5;
}

export function faceVerificationTtlMs() {
    const hours = Number(process.env.FACE_VERIFICATION_TTL_HOURS);
    return (Number.isFinite(hours) && hours > 0 ? hours : 12) * 3_600_000;
}

// Roles that must complete face verification even before a face is enrolled.
export function faceRequiredRoles() {
    const configured = process.env.FACE_ID_REQUIRED_ROLES ?? "admin";
    return configured
        .split(",")
        .map((role) => role.trim().toLowerCase())
        .filter(Boolean);
}

export function parseDescriptor(value) {
    if (
        !Array.isArray(value) ||
        value.length !== FACE_DESCRIPTOR_LENGTH ||
        value.some((entry) => typeof entry !== "number" || !Number.isFinite(entry) || Math.abs(entry) > 10)
    ) {
        throw new HttpError(
            400,
            "The face capture is invalid. Please try again.",
            "INVALID_FACE_DESCRIPTOR",
        );
    }
    const norm = Math.hypot(...value);
    if (norm < 0.1) {
        throw new HttpError(
            400,
            "No usable face was detected. Please try again.",
            "INVALID_FACE_DESCRIPTOR",
        );
    }
    return value;
}

export function descriptorDistance(first, second) {
    let sum = 0;
    for (let index = 0; index < first.length; index += 1) {
        const difference = Number(first[index]) - Number(second[index]);
        sum += difference * difference;
    }
    return Math.sqrt(sum);
}

export function summarizeFaceStatus({ role, templateRow, sessionRows }) {
    const enrolled = Boolean(templateRow);
    const required =
        faceVerificationEnabled() &&
        (enrolled || faceRequiredRoles().includes(role));
    const now = Date.now();
    const verified = (sessionRows || []).some(
        (row) => new Date(row.expires_at).getTime() > now,
    );
    return {
        enrolled,
        required,
        verified: required && verified,
        enrollmentRequired: required && !enrolled,
    };
}
