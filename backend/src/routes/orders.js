import { randomUUID } from "node:crypto";
import { Router } from "express";
import { writeAuditLog } from "../lib/audit.js";
import { authenticate, requireRole } from "../middleware/auth.js";
import { throwDatabaseError } from "../lib/databaseError.js";
import { deliverOrderEmailSafely } from "../lib/email.js";
import { assertHitPayConfigured, createHitPayCheckout } from "../lib/hitpay.js";
import { HttpError } from "../lib/httpError.js";
import { rateLimit } from "../lib/rateLimit.js";
import {
    finiteNumber,
    isoDate,
    money,
    oneOf,
    optionalEmail,
    optionalText,
    requiredString,
    uuid,
} from "../lib/validation.js";
import { supabase } from "../lib/supabase.js";

const router = Router();

const ONLINE_CHANNELS = ["qr_ph", "gcash", "maya", "card", "other"];
const DEFAULT_ORDER_LIMIT = 300;
const MAX_ORDER_LIMIT = 500;
const REPORT_PAGE_SIZE = 1000;

const kioskOrderLimit = rateLimit({
    windowMs: 10 * 60 * 1000,
    max: 60,
    key: (request) => `kiosk:${request.ip}`,
    message: "Too many orders were placed from this device. Please ask an employee for help.",
});
const kioskPaymentStatusLimit = rateLimit({
    windowMs: 10 * 60 * 1000,
    max: 600,
    key: (request) => `kiosk-payment:${request.ip}`,
    message: "Please wait a moment before checking the payment again.",
});

function parseItems(items) {
    if (!Array.isArray(items) || items.length < 1 || items.length > 50) {
        throw new HttpError(400, "Add at least one menu item to the order.", "INVALID_INPUT");
    }

    return items.map((item, index) => {
        const menuItemId = requiredString(item?.menuItemId, `Item ${index + 1}`, {
            maxLength: 64,
        });
        uuid(menuItemId, "Menu item");

        const quantity = finiteNumber(item.quantity, "Quantity", {
            min: 1,
            max: 100,
            integer: true,
        });
        const modifierCodes = item.modifierCodes ?? [];
        if (
            !Array.isArray(modifierCodes) ||
            modifierCodes.length > 10 ||
            modifierCodes.some(
                (code) => typeof code !== "string" || code.length > 40,
            )
        ) {
            throw new HttpError(400, "The selected add-ons are invalid.", "INVALID_INPUT");
        }

        return {
            menuItemId,
            quantity,
            notes: optionalText(item.notes, 200),
            modifierCodes: [...new Set(modifierCodes)],
        };
    });
}

async function assertOnlinePaymentsEnabled() {
    const { data, error } = await supabase
        .from("service_settings")
        .select("is_enabled")
        .eq("channel", "payment")
        .maybeSingle();
    if (error) throwDatabaseError(error);
    if (data && !data.is_enabled) {
        throw new HttpError(
            409,
            "Online checkout is currently unavailable. Choose cash or ask an employee for help.",
            "PAYMENT_UNAVAILABLE",
        );
    }
}

async function createOrder(request, source) {
    const diningMode = oneOf(request.body?.diningMode, "Dining option", [
        "dine_in",
        "take_out",
    ]);
    const paymentMethod = oneOf(request.body?.paymentMethod, "Payment option", [
        "cash",
        "online",
    ]);
    const paymentChannel =
        paymentMethod === "cash"
            ? "cash"
            : oneOf(
                  request.body?.paymentChannel || "qr_ph",
                  "Online payment option",
                  ONLINE_CHANNELS,
              );
    if (paymentMethod === "online") {
        await assertOnlinePaymentsEnabled();
        assertHitPayConfigured();
    }

    const customerEmail = optionalEmail(
        request.body?.customerEmail,
        "Customer email",
    );
    const customerName =
        optionalText(request.body?.customerName, 120) || "Walk-in Customer";
    const customerPhone = optionalText(request.body?.customerPhone, 40);
    const items = parseItems(request.body?.items);
    const idempotencyKey = request.body?.idempotencyKey || randomUUID();
    uuid(idempotencyKey, "Order request");

    // Only a signed-in employee can take cash. A public kiosk order always waits
    // for staff to confirm payment, so it can never be marked paid by the caller.
    const amountTendered =
        source === "employee_pos" && paymentMethod === "cash"
            ? money(request.body?.amountTendered, "Cash received")
            : null;

    const { data, error } = await supabase.rpc("create_order_with_payment", {
        p_source: source,
        p_dining_mode: diningMode,
        p_payment_method: paymentMethod,
        p_payment_channel: paymentChannel,
        p_customer_name: customerName,
        p_customer_phone: customerPhone || null,
        p_customer_email: customerEmail,
        p_created_by: request.user?.id || null,
        p_idempotency_key: idempotencyKey,
        p_amount_tendered: amountTendered,
        p_items: items,
    });
    if (error) throwDatabaseError(error);
    return data;
}

async function initializeOnlineCheckout(order, request) {
    if (!order?.paymentId) {
        throw new HttpError(
            500,
            "The order payment record could not be loaded.",
            "PAYMENT_RECORD_MISSING",
        );
    }
    const { data: payment, error } = await supabase
        .from("payment_transactions")
        .select(
            "id, status, checkout_url, qr_code_payload, payment_reference, provider_name",
        )
        .eq("id", order.paymentId)
        .maybeSingle();
    if (error) throwDatabaseError(error);
    if (!payment) {
        throw new HttpError(
            404,
            "The order payment was not found.",
            "NOT_FOUND",
        );
    }
    if (payment.checkout_url && payment.status === "pending") {
        return {
            ...order,
            checkoutUrl: payment.checkout_url,
            qrCodePayload:
                payment.qr_code_payload || payment.checkout_url,
            providerName: payment.provider_name || "hitpay",
        };
    }

    const provider = await createHitPayCheckout({
        paymentId: order.paymentId,
        orderNumber: order.orderNumber,
        amount: order.total,
        customerEmail: request.body?.customerEmail || null,
        customerName: request.body?.customerName || "Walk-in Customer",
    });
    const { error: updateError } = await supabase
        .from("payment_transactions")
        .update({
            provider_name: "hitpay",
            payment_reference: provider.id,
            checkout_url: provider.url,
            qr_code_payload: provider.qr_code_data?.qr_code || provider.url,
        })
        .eq("id", order.paymentId)
        .eq("status", "pending");
    if (updateError) throwDatabaseError(updateError);

    return {
        ...order,
        checkoutUrl: provider.url,
        qrCodePayload: provider.qr_code_data?.qr_code || provider.url,
        paymentRequestId: provider.id,
        providerName: "hitpay",
    };
}

router.post("/kiosk/orders", kioskOrderLimit, async (request, response) => {
    let order = await createOrder(request, "customer_kiosk");
    if (request.body?.paymentMethod === "online") {
        order = await initializeOnlineCheckout(order, request);
    }
    response.status(201).json({ order });
});

const staffOnly = [authenticate, requireRole("employee", "admin")];
const adminOnly = [authenticate, requireRole("admin")];

router.post("/orders", staffOnly, async (request, response) => {
    let order = await createOrder(request, "employee_pos");
    if (request.body?.paymentMethod === "online") {
        order = await initializeOnlineCheckout(order, request);
    } else if (order.paymentStatus === "paid") {
        await deliverOrderEmailSafely(order.orderId, "order_confirmation");
    }
    response.status(201).json({ order });
});

router.get("/orders", staffOnly, async (request, response) => {
    const limit = request.query.limit
        ? finiteNumber(request.query.limit, "Result limit", {
              min: 1,
              max: MAX_ORDER_LIMIT,
              integer: true,
          })
        : DEFAULT_ORDER_LIMIT;
    const { data, error } = await supabase
        .from("orders")
        .select(
            "id, order_number, source, status, dining_mode, customer_name, customer_phone, customer_email, total_amount, created_at, cancel_reason, order_items(id, item_name_snapshot, quantity, unit_price, special_note), order_notifications(id, channel, status, created_at), payment_transactions(id, transaction_number, payment_method, payment_channel, status, amount, amount_tendered, change_given, payment_reference, checkout_url, qr_code_payload, paid_at)",
        )
        .order("created_at", { ascending: false })
        .limit(limit);
    if (error) throwDatabaseError(error);
    response.json({ orders: data });
});

router.patch("/orders/:orderId/notifications", staffOnly, async (request, response) => {
    const orderId = uuid(request.params.orderId, "Order ID");
    const email = optionalEmail(request.body?.customerEmail, "Customer email");
    const updates = { customer_email: email };
    if (typeof request.body?.customerName === "string") {
        updates.customer_name =
            optionalText(request.body.customerName, 120) || "Walk-in Customer";
    }
    if (typeof request.body?.customerPhone === "string") {
        updates.customer_phone =
            optionalText(request.body.customerPhone, 40) || null;
    }

    const { data: order, error: updateError } = await supabase
        .from("orders")
        .update(updates)
        .eq("id", orderId)
        .select("id, order_number, payment_transactions(status)")
        .maybeSingle();
    if (updateError) throwDatabaseError(updateError);
    if (!order) throw new HttpError(404, "Order was not found.", "NOT_FOUND");

    if (email) {
        const { error } = await supabase.from("order_notifications").insert({
            order_id: orderId,
            notification_type: "order_confirmation",
            channel: "email",
            recipient: email,
            status: "requested",
        });
        if (error) throwDatabaseError(error);
        if (order.payment_transactions?.[0]?.status === "paid") {
            await deliverOrderEmailSafely(orderId, "order_confirmation");
        }
    }
    await writeAuditLog({
        actorProfileId: request.user.id,
        actionType: "order.notification_requested",
        targetType: "order",
        targetId: orderId,
        summary: `Order ${order.order_number} customer details updated.`,
        metadata: { emailProvided: Boolean(email) },
    });
    response.status(204).end();
});

router.patch("/orders/:orderId/status", staffOnly, async (request, response) => {
    const orderId = uuid(request.params.orderId, "Order ID");
    const nextStatus = oneOf(request.body?.status, "Order status", [
        "preparing",
        "ready",
        "completed",
        "cancelled",
    ]);
    if (nextStatus === "cancelled" && request.user.role !== "admin") {
        throw new HttpError(403, "Only an Admin can cancel an order.", "FORBIDDEN");
    }

    const { data, error } = await supabase.rpc("set_order_status", {
        p_order_id: orderId,
        p_next_status: nextStatus,
        p_reason: optionalText(request.body?.reason, 500),
        p_refund_confirmed: request.body?.refundConfirmed === true,
        p_actor_id: request.user.id,
    });
    if (error) throwDatabaseError(error);
    if (nextStatus === "ready") {
        await deliverOrderEmailSafely(orderId, "order_ready");
    }
    response.json({ order: data });
});

router.post("/payments/:paymentId/confirm", staffOnly, async (request, response) => {
    const paymentId = uuid(request.params.paymentId, "Payment ID");
    const { data: payment, error: paymentError } = await supabase
        .from("payment_transactions")
        .select("id, order_id, payment_method")
        .eq("id", paymentId)
        .maybeSingle();
    if (paymentError) throwDatabaseError(paymentError);
    if (!payment) {
        throw new HttpError(404, "The payment was not found.", "NOT_FOUND");
    }
    if (payment.payment_method !== "cash") {
        throw new HttpError(
            409,
            "Online payments are confirmed by a signed HitPay webhook, not by staff.",
            "ONLINE_PAYMENT_REQUIRES_WEBHOOK",
        );
    }
    const tendered = request.body?.amountTendered;
    const amountTendered =
        tendered === undefined || tendered === null
            ? null
            : money(tendered, "Cash received");

    const { data, error } = await supabase.rpc("confirm_order_payment", {
        p_payment_id: paymentId,
        p_actor_id: request.user.id,
        p_amount_tendered: amountTendered,
    });
    if (error) throwDatabaseError(error);
    await deliverOrderEmailSafely(payment.order_id, "order_confirmation");
    response.json({ order: data });
});

router.get("/kiosk/orders/:orderId/payment", kioskPaymentStatusLimit, async (request, response) => {
    const orderId = uuid(request.params.orderId, "Order ID");
    const { data: order, error } = await supabase
        .from("orders")
        .select(
            "id, order_number, source, status, dining_mode, total_amount, customer_email, payment_transactions(status, checkout_url, qr_code_payload, payment_reference)",
        )
        .eq("id", orderId)
        .eq("source", "customer_kiosk")
        .maybeSingle();
    if (error) throwDatabaseError(error);
    if (!order) {
        throw new HttpError(404, "The kiosk order was not found.", "NOT_FOUND");
    }
    const payment = order.payment_transactions?.[0] || {};
    response.json({
        order: {
            id: order.id,
            orderNumber: order.order_number,
            status: order.status,
            diningMode: order.dining_mode,
            total: Number(order.total_amount),
            paymentStatus: payment.status || "pending",
            checkoutUrl: payment.checkout_url || null,
            qrCodePayload:
                payment.qr_code_payload || payment.checkout_url || null,
            paymentReference: payment.payment_reference || null,
            customerEmail: order.customer_email || null,
        },
    });
});

// The payment ledger and revenue reports are Admin-only.
router.get("/transactions", adminOnly, async (request, response) => {
    const limit = request.query.limit
        ? finiteNumber(request.query.limit, "Result limit", {
              min: 1,
              max: MAX_ORDER_LIMIT,
              integer: true,
          })
        : DEFAULT_ORDER_LIMIT;
    const { data, error } = await supabase
        .from("payment_transactions")
        .select(
            "id, transaction_number, order_id, payment_method, payment_channel, status, amount, amount_tendered, change_given, payment_reference, paid_at, created_at, orders(order_number, status, customer_name, customer_email, dining_mode, order_items(item_name_snapshot, quantity, unit_price))",
        )
        .order("created_at", { ascending: false })
        .limit(limit);
    if (error) throwDatabaseError(error);
    response.json({ transactions: data });
});

router.get("/reports/daily-products", staffOnly, async (request, response) => {
    const exactDate = isoDate(request.query.date, "Selling date", {
        optional: true,
    });
    const from = exactDate || isoDate(request.query.from, "Start date");
    const to = exactDate || isoDate(request.query.to, "End date");
    if (from > to) {
        throw new HttpError(400, "Choose a valid sales date range.", "INVALID_INPUT");
    }

    const rows = [];
    for (let offset = 0; ; offset += REPORT_PAGE_SIZE) {
        const { data, error } = await supabase
            .from("daily_product_orders")
            .select("selling_date, menu_item_id, product_name, category_name, quantity_ordered, order_count, sales_amount")
            .gte("selling_date", from)
            .lte("selling_date", to)
            .order("quantity_ordered", { ascending: false })
            .range(offset, offset + REPORT_PAGE_SIZE - 1);
        if (error) throwDatabaseError(error);
        rows.push(...(data || []));
        if (!data || data.length < REPORT_PAGE_SIZE) break;
    }

    const productsByItem = new Map();
    for (const row of rows) {
        const key =
            row.menu_item_id ||
            `${row.product_name || "Unnamed item"}:${row.category_name || ""}`;
        const existing = productsByItem.get(key) || {
            menu_item_id: row.menu_item_id,
            product_name: row.product_name,
            category_name: row.category_name,
            quantity_ordered: 0,
            order_count: 0,
            sales_amount: 0,
        };
        existing.quantity_ordered += Number(row.quantity_ordered || 0);
        existing.order_count += Number(row.order_count || 0);
        existing.sales_amount += Number(row.sales_amount || 0);
        productsByItem.set(key, existing);
    }

    const products = [...productsByItem.values()]
        .sort(
            (first, second) =>
                second.quantity_ordered - first.quantity_ordered ||
                first.product_name.localeCompare(second.product_name),
        )
        .map((item) => ({
            ...item,
            sales_amount: Number(item.sales_amount.toFixed(2)),
        }));
    response.json({ from, to, products });
});

router.get("/reports/sales-trend", adminOnly, async (request, response) => {
    const from = isoDate(request.query.from, "Start date");
    const to = isoDate(request.query.to, "End date");
    if (from > to) {
        throw new HttpError(400, "Choose a valid sales date range.", "INVALID_INPUT");
    }
    const { data, error } = await supabase
        .from("sales_by_selling_date")
        .select("selling_date, sales_amount, paid_transaction_count, paid_order_count")
        .gte("selling_date", from)
        .lte("selling_date", to)
        .order("selling_date");
    if (error) throwDatabaseError(error);
    response.json({ sellingDates: data });
});

export default router;
