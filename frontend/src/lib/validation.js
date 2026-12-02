const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const STRONG_PASSWORD_PATTERN =
    /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z\d]).{12,}$/;

export function isValidEmail(value) {
    return EMAIL_PATTERN.test(String(value || "").trim());
}

export function passwordError(value) {
    if (!STRONG_PASSWORD_PATTERN.test(String(value || ""))) {
        return "Use at least 12 characters with an uppercase letter, a lowercase letter, a number, and a symbol.";
    }
    return "";
}

export function numericInputProps() {
    return {
        inputMode: "decimal",
        onKeyDown: (event) => {
            if (["e", "E", "+", "-"].includes(event.key)) {
                event.preventDefault();
            }
        },
    };
}

export function nonNegativeNumber(value, label) {
    if (value === "" || !Number.isFinite(Number(value)) || Number(value) < 0) {
        return `${label} must be a valid number of zero or more.`;
    }
    return "";
}
