export function businessDate(value = new Date()) {
    const parts = new Intl.DateTimeFormat("en-CA", {
        timeZone: "Asia/Manila",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
    }).formatToParts(value);
    const dateParts = Object.fromEntries(
        parts.map(({ type, value: partValue }) => [type, partValue]),
    );
    return `${dateParts.year}-${dateParts.month}-${dateParts.day}`;
}

export function dateOffset(dateString, days) {
    const date = new Date(`${dateString}T00:00:00Z`);
    date.setUTCDate(date.getUTCDate() + days);
    return date.toISOString().slice(0, 10);
}

export function displayDateTime(value) {
    return new Intl.DateTimeFormat("en-PH", {
        timeZone: "Asia/Manila",
        month: "short",
        day: "numeric",
        year: "numeric",
        hour: "numeric",
        minute: "2-digit",
    }).format(new Date(value));
}

export function displayTime(value) {
    return new Intl.DateTimeFormat("en-PH", {
        timeZone: "Asia/Manila",
        hour: "numeric",
        minute: "2-digit",
    }).format(new Date(value));
}

export function displayOrderStatus(status) {
    const labels = {
        pending_payment: "Pending Payment",
        preparing: "Preparing",
        ready: "Ready",
        completed: "Completed",
        cancelled: "Cancelled",
    };
    return labels[status] || status;
}

export function displayPaymentStatus(status) {
    const labels = {
        pending: "Pending Payment",
        paid: "Paid",
        failed: "Failed",
        refunded: "Refunded",
        requested: "Requested",
        queued: "Queued",
        sent: "Sent",
        delivered: "Delivered",
    };
    return labels[status] || status;
}

export function displayPaymentMethod(method) {
    return method === "cash" ? "Cash" : "Online Payment";
}

export function mapOrder(row) {
    const payment = row.payment_transactions?.[0] || {};
    const number = String(row.order_number).padStart(4, "0");
    const notifications = row.order_notifications || [];
    const emailNotification = [...notifications]
        .reverse()
        .find((notification) => notification.channel === "email");
    const createdAt = row.created_at;

    return {
        id: `ORD-${number}`,
        recordId: row.id,
        paymentId: payment.id || null,
        paymentReference: payment.payment_reference || "",
        checkoutUrl: payment.checkout_url || "",
        qrCodePayload:
            payment.qr_code_payload || payment.checkout_url || "",
        timeReceived: displayTime(createdAt),
        date: businessDate(new Date(createdAt)),
        diningMode: row.dining_mode === "dine_in" ? "Dine-In" : "Take-Out",
        paymentMethod: displayPaymentMethod(payment.payment_method),
        paymentChannel: payment.payment_channel || "",
        paymentStatus: displayPaymentStatus(payment.status),
        status: displayOrderStatus(row.status),
        total: Number(row.total_amount),
        customerName: row.customer_name,
        customerPhone: row.customer_phone || "",
        customerEmail: row.customer_email || "",
        smsStatus: "Not Requested",
        emailStatus: emailNotification
            ? displayPaymentStatus(emailNotification.status)
            : "Not Requested",
        cancelReason: row.cancel_reason || "",
        items: (row.order_items || []).map((item) => ({
            name: item.item_name_snapshot,
            qty: Number(item.quantity),
            unitPrice: Number(item.unit_price),
            notes: item.special_note || "",
        })),
    };
}

export function mapTransaction(row) {
    const order = row.orders || {};
    const number = String(row.transaction_number).padStart(4, "0");
    const transactionDate = row.paid_at || row.created_at;
    return {
        id: `TXN-${number}`,
        paymentId: row.id,
        orderId: `ORD-${String(order.order_number || "").padStart(4, "0")}`,
        date: businessDate(new Date(transactionDate)),
        time: displayTime(transactionDate),
        paymentMethod: displayPaymentMethod(row.payment_method),
        paymentChannel: row.payment_channel,
        amount: Number(row.amount),
        amountTendered: Number(row.amount_tendered || 0),
        changeGiven: Number(row.change_given || 0),
        paymentReference: row.payment_reference || "",
        paymentStatus: displayPaymentStatus(row.status),
        orderStatus: displayOrderStatus(order.status),
        smsStatus: "Not Requested",
        emailStatus: "Not Requested",
        customerName: order.customer_name || "Walk-in Customer",
        customerEmail: order.customer_email || "",
        items: (order.order_items || []).map((item) => ({
            name: item.item_name_snapshot,
            qty: Number(item.quantity),
            price: Number(item.unit_price) * Number(item.quantity),
        })),
    };
}
