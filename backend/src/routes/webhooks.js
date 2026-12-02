import { Router } from "express";
import express from "express";
import { deliverOrderEmailSafely } from "../lib/email.js";
import { throwDatabaseError } from "../lib/databaseError.js";
import { HttpError } from "../lib/httpError.js";
import { verifyHitPayWebhook } from "../lib/hitpay.js";
import { supabase } from "../lib/supabase.js";
import { uuid } from "../lib/validation.js";

const router = Router();

router.post(
    "/hitpay",
    express.raw({ type: "application/json", limit: "512kb" }),
    async (request, response) => {
        verifyHitPayWebhook(
            request.body,
            request.get("hitpay-signature"),
        );
        let event;
        try {
            event = JSON.parse(request.body.toString("utf8"));
        } catch {
            throw new HttpError(
                400,
                "The HitPay webhook payload is invalid.",
                "INVALID_WEBHOOK",
            );
        }

        if (
            request.get("hitpay-event-object") !== "payment_request" ||
            request.get("hitpay-event-type") !== "completed"
        ) {
            response.status(204).end();
            return;
        }
        if (event.status !== "completed") {
            response.status(204).end();
            return;
        }

        const paymentId = uuid(event.reference_number, "Payment reference");
        const { data: payment, error: paymentError } = await supabase
            .from("payment_transactions")
            .select("id, order_id, amount, status, payment_method, payment_reference")
            .eq("id", paymentId)
            .maybeSingle();
        if (paymentError) throwDatabaseError(paymentError);
        if (
            !payment ||
            payment.payment_method !== "online" ||
            payment.payment_reference !== event.id
        ) {
            throw new HttpError(
                409,
                "The HitPay payment does not match an active order.",
                "PAYMENT_MISMATCH",
            );
        }
        if (
            Number(event.amount) !== Number(payment.amount) ||
            String(event.currency || "").toUpperCase() !==
                String(process.env.HITPAY_CURRENCY || "PHP").toUpperCase()
        ) {
            throw new HttpError(
                409,
                "The HitPay payment amount or currency is invalid.",
                "PAYMENT_MISMATCH",
            );
        }

        const { data: order, error } = await supabase.rpc(
            "confirm_order_payment",
            {
                p_payment_id: payment.id,
                p_actor_id: null,
                p_amount_tendered: null,
            },
        );
        if (error) throwDatabaseError(error);
        await deliverOrderEmailSafely(payment.order_id, "order_confirmation");
        response.json({
            received: true,
            paymentId: payment.id,
            orderStatus: order?.orderStatus,
        });
    },
);

export default router;
