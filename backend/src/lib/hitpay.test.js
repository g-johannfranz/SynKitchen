import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import test from "node:test";
import {
    createHitPayCheckout,
    verifyHitPayWebhook,
} from "./hitpay.js";

test("HitPay webhook verification uses the exact signed bytes", () => {
    process.env.HITPAY_WEBHOOK_SALT = "test-webhook-salt";
    const rawBody = Buffer.from('{"status":"completed","amount":"125.00"}');
    const signature = createHmac("sha256", process.env.HITPAY_WEBHOOK_SALT)
        .update(rawBody)
        .digest("hex");

    assert.doesNotThrow(() => verifyHitPayWebhook(rawBody, signature));
    assert.throws(
        () => verifyHitPayWebhook(Buffer.from('{"status":"failed"}'), signature),
        (error) => error.code === "INVALID_WEBHOOK_SIGNATURE",
    );
    delete process.env.HITPAY_WEBHOOK_SALT;
});

test("HitPay creates a QRPH request with the local payment as its reference", async () => {
    const realFetch = globalThis.fetch;
    process.env.HITPAY_API_KEY = "test-api-key";
    process.env.HITPAY_API_BASE_URL = "https://hitpay.test";
    process.env.HITPAY_PAYMENT_METHODS = "qrph_netbank";
    process.env.HITPAY_CURRENCY = "PHP";
    process.env.FRONTEND_ORIGIN = "http://localhost:5173";

    let captured;
    globalThis.fetch = async (url, options) => {
        captured = { url, options };
        return new Response(
            JSON.stringify({
                id: "provider-request-id",
                url: "https://securecheckout.test/pay",
                qr_code_data: { qr_code: "000201010212..." },
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
        );
    };

    try {
        const result = await createHitPayCheckout({
            paymentId: "123",
            orderNumber: 42,
            amount: 125,
            customerEmail: "customer@example.com",
            customerName: "Customer",
        });
        assert.equal(result.id, "provider-request-id");
        assert.equal(captured.url, "https://hitpay.test/v1/payment-requests");
        assert.equal(
            captured.options.headers["X-BUSINESS-API-KEY"],
            "test-api-key",
        );
        const form = new URLSearchParams(captured.options.body.toString());
        assert.equal(form.get("reference_number"), "123");
        assert.equal(form.get("currency"), "PHP");
        assert.equal(form.get("amount"), "125.00");
        assert.equal(form.get("payment_methods[]"), "qrph_netbank");
        assert.equal(form.get("redirect_url"), "http://localhost:5173/kiosk");
        assert.equal(form.get("generate_qr"), "true");
    } finally {
        globalThis.fetch = realFetch;
        delete process.env.HITPAY_API_KEY;
        delete process.env.HITPAY_API_BASE_URL;
        delete process.env.HITPAY_PAYMENT_METHODS;
        delete process.env.HITPAY_CURRENCY;
        delete process.env.FRONTEND_ORIGIN;
    }
});
