import { HttpError } from "./httpError.js";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const STRONG_PASSWORD_PATTERN =
    /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z\d]).{12,}$/;

export const UUID_PATTERN =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function uuid(value, field = "ID") {
    if (typeof value !== "string" || !UUID_PATTERN.test(value)) {
        throw new HttpError(400, `${field} is invalid.`, "INVALID_INPUT");
    }
    return value;
}

export function optionalText(value, maxLength) {
    return typeof value === "string" ? value.trim().slice(0, maxLength) : "";
}

export function requiredString(value, field, { maxLength = 200 } = {}) {
    if (typeof value !== "string" || !value.trim()) {
        throw new HttpError(400, `${field} is required.`, "INVALID_INPUT");
    }

    const clean = value.trim();
    if (clean.length > maxLength) {
        throw new HttpError(
            400,
            `${field} must be ${maxLength} characters or fewer.`,
            "INVALID_INPUT",
        );
    }
    return clean;
}

export function optionalEmail(value, field = "Email") {
    if (value === undefined || value === null || value === "") return null;
    const email = requiredString(value, field, { maxLength: 254 }).toLowerCase();
    if (!EMAIL_PATTERN.test(email)) {
        throw new HttpError(400, `${field} must be a valid email address.`, "INVALID_EMAIL");
    }
    return email;
}

export function isoDate(value, field = "Date", { optional = false } = {}) {
    if (
        optional &&
        (value === undefined || value === null || value === "")
    ) {
        return null;
    }

    const date = requiredString(value, field, { maxLength: 10 });
    const parsedDate = new Date(`${date}T00:00:00.000Z`);
    if (
        !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
        date.startsWith("0000") ||
        Number.isNaN(parsedDate.getTime()) ||
        parsedDate.toISOString().slice(0, 10) !== date
    ) {
        throw new HttpError(400, `${field} must be a valid date.`, "INVALID_DATE");
    }
    return date;
}

export function requiredEmail(value, field = "Email") {
    const email = optionalEmail(value, field);
    if (!email) {
        throw new HttpError(400, `${field} is required.`, "INVALID_EMAIL");
    }
    return email;
}

export function strongPassword(value, field = "Password") {
    if (typeof value !== "string" || !STRONG_PASSWORD_PATTERN.test(value)) {
        throw new HttpError(
            400,
            `${field} must be at least 12 characters and include an uppercase letter, a lowercase letter, a number, and a symbol.`,
            "WEAK_PASSWORD",
        );
    }
    return value;
}

// Keeps values inside numeric(12, x) columns so the database never overflows.
const MAX_NUMBER = 999_999_999;

export function loginPassword(value) {
    if (typeof value !== "string" || !value || value.length > 128) {
        throw new HttpError(
            401,
            "Email/ID or password is incorrect.",
            "INVALID_CREDENTIALS",
        );
    }
    return value;
}

export function finiteNumber(
    value,
    field,
    { min = 0, max = MAX_NUMBER, integer = false } = {},
) {
    const number =
        typeof value === "number"
            ? value
            : typeof value === "string" && value.trim()
              ? Number(value)
              : Number.NaN;
    if (
        !Number.isFinite(number) ||
        (integer && !Number.isInteger(number)) ||
        number < min ||
        number > max
    ) {
        throw new HttpError(
            400,
            max === MAX_NUMBER
                ? `${field} must be a valid ${integer ? "whole number" : "number"} of at least ${min}.`
                : `${field} must be a valid ${integer ? "whole number" : "number"} between ${min} and ${max}.`,
            "INVALID_NUMBER",
        );
    }
    return number;
}

export function money(value, field, { min = 0.01 } = {}) {
    const amount = finiteNumber(value, field, { min });
    const cents = Math.round(amount * 100);
    if (Math.abs(amount * 100 - cents) > 1e-6) {
        throw new HttpError(
            400,
            `${field} can have at most 2 decimal places.`,
            "INVALID_NUMBER",
        );
    }
    return cents / 100;
}

export function oneOf(value, field, values) {
    if (!values.includes(value)) {
        throw new HttpError(400, `${field} is not supported.`, "INVALID_INPUT");
    }
    return value;
}
