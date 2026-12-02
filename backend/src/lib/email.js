import { HttpError } from "./httpError.js";
import { throwDatabaseError } from "./databaseError.js";
import { supabase } from "./supabase.js";

const BREVO_ENDPOINT = "https://api.brevo.com/v3/smtp/email";

function escapeHtml(value) {
    return String(value ?? "")
        .replaceAll("&", "&amp;")
        .replaceAll("<", "&lt;")
        .replaceAll(">", "&gt;")
        .replaceAll('"', "&quot;")
        .replaceAll("'", "&#039;");
}

function requireSetting(name) {
    const value = process.env[name]?.trim();
    if (!value) {
        throw new HttpError(
            503,
            `Email delivery is not configured. Set ${name} on the server.`,
            "EMAIL_PROVIDER_NOT_CONFIGURED",
        );
    }
    return value;
}

function pesos(amount) {
    return new Intl.NumberFormat("en-PH", {
        style: "currency",
        currency: "PHP",
    }).format(Number(amount || 0));
}

function emailContent(order, notificationType) {
    const orderNumber = `ORD-${String(order.order_number).padStart(4, "0")}`;
    const items = (order.order_items || [])
        .map(
            (item) =>
                `<tr><td style="padding:8px 0;border-bottom:1px solid #eee">${escapeHtml(item.quantity)} × ${escapeHtml(item.item_name_snapshot)}</td><td style="padding:8px 0;border-bottom:1px solid #eee;text-align:right">${escapeHtml(pesos(Number(item.quantity) * Number(item.unit_price)))}</td></tr>`,
        )
        .join("");
    const ready = notificationType === "order_ready";
    const subject = ready
        ? `${orderNumber} is ready for pickup`
        : `Order received: ${orderNumber}`;
    const headline = ready ? "Your order is ready!" : "Thanks for your order!";
    const message = ready
        ? "Please proceed to the counter to collect your order."
        : `Payment is confirmed and your order is now in the kitchen queue.`;

    return {
        subject,
        textContent: `${headline}\n\n${message}\n\nOrder: ${orderNumber}\nTotal: ${pesos(order.total_amount)}`,
        htmlContent: `
            <div style="font-family:Arial,sans-serif;background:#f7f1e5;padding:28px;color:#202020">
              <div style="max-width:560px;margin:auto;background:#fff;border-radius:18px;overflow:hidden;border-top:6px solid #e6a82e">
                <div style="padding:28px">
                  <p style="margin:0 0 6px;color:#a15b00;font-size:12px;font-weight:700;text-transform:uppercase">TheBurgerHotdog</p>
                  <h1 style="margin:0 0 8px;font-size:28px">${escapeHtml(headline)}</h1>
                  <p style="margin:0 0 22px;color:#665f55;line-height:1.5">${escapeHtml(message)}</p>
                  <div style="background:#202020;color:#fff;border-radius:12px;padding:14px 16px;margin-bottom:18px">
                    <span style="color:#d8d0c4;font-size:12px">ORDER NUMBER</span>
                    <strong style="display:block;color:#e6a82e;font-size:24px">${escapeHtml(orderNumber)}</strong>
                  </div>
                  <table style="width:100%;border-collapse:collapse;font-size:14px">${items}</table>
                  <div style="display:flex;justify-content:space-between;padding-top:14px;font-size:17px;font-weight:700">
                    <span>Total</span><span>${escapeHtml(pesos(order.total_amount))}</span>
                  </div>
                </div>
              </div>
            </div>
        `,
    };
}

async function sendBrevoEmail(notification, order) {
    const apiKey = requireSetting("BREVO_API_KEY");
    const senderEmail = requireSetting("BREVO_SENDER_EMAIL");
    const content = emailContent(order, notification.notification_type);
    const response = await fetch(process.env.BREVO_API_URL || BREVO_ENDPOINT, {
        method: "POST",
        headers: {
            Accept: "application/json",
            "Content-Type": "application/json",
            "api-key": apiKey,
        },
        body: JSON.stringify({
            sender: {
                email: senderEmail,
                name: process.env.BREVO_SENDER_NAME || "TheBurgerHotdog",
            },
            to: [
                {
                    email: notification.recipient,
                    name: order.customer_name || undefined,
                },
            ],
            subject: content.subject,
            htmlContent: content.htmlContent,
            textContent: content.textContent,
            tags: ["theburgerhotdog", notification.notification_type],
        }),
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) {
        throw new HttpError(
            502,
            result.message || "Brevo could not send the order email.",
            "EMAIL_PROVIDER_REJECTED",
        );
    }
    return result;
}

export async function deliverOrderEmail(orderId, notificationType) {
    const { data: notification, error: notificationError } = await supabase
        .from("order_notifications")
        .select("*")
        .eq("order_id", orderId)
        .eq("notification_type", notificationType)
        .in("status", ["requested", "failed"])
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
    if (notificationError) throwDatabaseError(notificationError);
    if (!notification) return null;

    const { data: claim, error: claimError } = await supabase
        .from("order_notifications")
        .update({
            status: "queued",
            provider_name: "brevo",
            attempt_count: Number(notification.attempt_count || 0) + 1,
        })
        .eq("id", notification.id)
        .in("status", ["requested", "failed"])
        .select("id")
        .maybeSingle();
    if (claimError) throwDatabaseError(claimError);
    if (!claim) return null;

    try {
        const { data: order, error: orderError } = await supabase
            .from("orders")
            .select(
                "id, order_number, customer_name, total_amount, order_items(item_name_snapshot, quantity, unit_price)",
            )
            .eq("id", orderId)
            .maybeSingle();
        if (orderError) throwDatabaseError(orderError);
        if (!order) {
            throw new HttpError(404, "Order was not found for email delivery.", "NOT_FOUND");
        }

        const result = await sendBrevoEmail(notification, order);
        const { error: updateError } = await supabase
            .from("order_notifications")
            .update({
                status: "sent",
                provider_message_id:
                    result.messageId || result.messageIds?.[0] || null,
                sent_at: new Date().toISOString(),
                error_message: null,
            })
            .eq("id", notification.id);
        if (updateError) throwDatabaseError(updateError);
        return result;
    } catch (error) {
        const { error: failureError } = await supabase
            .from("order_notifications")
            .update({
                status: "failed",
                error_message: String(error.message || "Email delivery failed.").slice(
                    0,
                    1000,
                ),
            })
            .eq("id", notification.id);
        if (failureError) {
            console.error("Could not persist email delivery failure:", failureError.message);
        }
        throw error;
    }
}

export async function deliverOrderEmailSafely(orderId, notificationType) {
    try {
        return await deliverOrderEmail(orderId, notificationType);
    } catch (error) {
        console.error(
            `Order email delivery failed (${notificationType}, ${orderId}):`,
            error.message,
        );
        return null;
    }
}
