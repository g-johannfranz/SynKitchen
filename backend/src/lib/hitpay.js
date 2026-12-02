import { createHmac, timingSafeEqual } from "node:crypto";
import { HttpError } from "./httpError.js";

const DEFAULT_API_BASE_URL = "https://api.sandbox.hit-pay.com";
const DEFAULT_PAYMENT_METHODS = ["qrph_netbank"];

function requiredSetting(name) {
    const value = process.env[name]?.trim();
    if (!value) {
        throw new HttpError(
            503,
            `Online payment is not configured. Set ${name} on the server.`,
            "PAYMENT_PROVIDER_NOT_CONFIGURED",
        );
    }
    return value;
}

export function assertHitPayConfigured() {
    requiredSetting("HITPAY_API_KEY");
    requiredSetting("HITPAY_WEBHOOK_SALT");
}

function paymentMethods() {
    const methods = (process.env.HITPAY_PAYMENT_METHODS || "")
        .split(",")
        .map((method) => method.trim())
        .filter(Boolean);
    return methods.length ? methods : DEFAULT_PAYMENT_METHODS;
}

export async function createHitPayCheckout({
    paymentId,
    orderNumber,
    amount,
    customerEmail,
    customerName,
}) {
    const apiKey = requiredSetting("HITPAY_API_KEY");
    const apiBaseUrl = (
        process.env.HITPAY_API_BASE_URL || DEFAULT_API_BASE_URL
    ).replace(/\/+$/, "");
    const configuredRedirect = process.env.HITPAY_REDIRECT_URL?.trim();
    const frontendOrigin = (
        configuredRedirect ||
        `${(process.env.FRONTEND_ORIGIN || "http://localhost:5173")
            .split(",")[0]
            .trim()
            .replace(/\/+$/, "")}/kiosk`
    ).replace(/\/+$/, "");
    const body = new URLSearchParams({
        amount: Number(amount).toFixed(2),
        currency: (process.env.HITPAY_CURRENCY || "PHP").toUpperCase(),
        name: customerName || "Walk-in Customer",
        reference_number: paymentId,
        purpose: `TheBurgerHotdog Order ${orderNumber}`,
        redirect_url: frontendOrigin,
        allow_repeated_payments: "false",
        generate_qr: "true",
    });
    for (const method of paymentMethods()) {
        body.append("payment_methods[]", method);
    }
    if (customerEmail) body.set("email", customerEmail);

    let providerResponse;
    try {
        providerResponse = await fetch(`${apiBaseUrl}/v1/payment-requests`, {
            method: "POST",
            headers: {
                "Content-Type": "application/x-www-form-urlencoded",
                "X-BUSINESS-API-KEY": apiKey,
                "X-Requested-With": "XMLHttpRequest",
            },
            body,
        });
    } catch (error) {
        throw new HttpError(
            502,
            "HitPay could not be reached. Please try again or choose cash.",
            "PAYMENT_PROVIDER_UNAVAILABLE",
        );
    }

    const provider = await providerResponse.json().catch(() => ({}));
    if (!providerResponse.ok || !provider.id || !provider.url) {
        console.error("HitPay checkout creation failed:", {
            status: providerResponse.status,
            message: provider.message || provider.error,
            errors: provider.errors,
        });
        throw new HttpError(
            502,
            "HitPay could not create the payment request. Please try again or choose cash.",
            "PAYMENT_PROVIDER_REJECTED",
        );
    }
    return provider;
}

export function verifyHitPayWebhook(rawBody, signature) {
    const salt = requiredSetting("HITPAY_WEBHOOK_SALT");
    if (!Buffer.isBuffer(rawBody) || rawBody.length === 0) {
        throw new HttpError(400, "The webhook body is invalid.", "INVALID_WEBHOOK");
    }
    const expected = createHmac("sha256", salt).update(rawBody).digest();
    let received;
    try {
        received = Buffer.from(String(signature || ""), "hex");
    } catch {
        received = Buffer.alloc(0);
    }
    const valid =
        received.length === expected.length &&
        timingSafeEqual(expected, received);
    if (!valid) {
        throw new HttpError(
            401,
            "The HitPay webhook signature is invalid.",
            "INVALID_WEBHOOK_SIGNATURE",
        );
    }
}
