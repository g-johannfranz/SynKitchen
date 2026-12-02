function isIsoDate(value) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const parsed = new Date(`${value}T00:00:00Z`);
    return (
        Number.isFinite(parsed.getTime()) &&
        parsed.toISOString().slice(0, 10) === value
    );
}

export function parseInventoryScannerValue(rawValue) {
    const cleaned = [...String(rawValue || "")]
        .filter((character) => {
            const code = character.charCodeAt(0);
            return code > 31 && code !== 127;
        })
        .join("")
        .trim()
        .replace(/^\][A-Za-z0-9]{2}/, "");
    const parts = cleaned.split("|").map((part) => part.trim());
    const [sku = "", payloadDate = "", payloadQuantity = ""] = parts;
    const expirationDate = isIsoDate(payloadDate) ? payloadDate : "";
    const quantity =
        payloadQuantity && Number.isFinite(Number(payloadQuantity))
            ? Number(payloadQuantity)
            : null;

    return {
        sku: sku.toUpperCase(),
        expirationDate,
        quantity: quantity && quantity > 0 ? quantity : null,
        invalidDate: Boolean(payloadDate && !expirationDate),
        invalidQuantity: Boolean(payloadQuantity && (!quantity || quantity <= 0)),
    };
}
