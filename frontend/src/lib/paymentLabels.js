export function getPaymentMethodLabel(method) {
    return method === "HitPay" ? "Online Payment" : method;
}

export function getPaymentStatusLabel(status) {
    const labels = {
        Idle: "Ready for Payment",
        Pending: "Pending Payment",
        Failed: "Payment Failed",
    };
    return labels[status] || status;
}
