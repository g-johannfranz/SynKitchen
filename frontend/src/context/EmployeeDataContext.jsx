/* eslint-disable react-refresh/only-export-components */
import {
    createContext,
    useCallback,
    useContext,
    useEffect,
    useMemo,
    useState,
} from "react";
import { useAuth } from "./AuthContext";
import { apiRequest } from "../lib/api";
import { businessDate, mapOrder, mapTransaction } from "../lib/storeData";
import {
    DEFAULT_EMPLOYEE_PREFERENCES,
    SAMPLE_BARCODES,
} from "../lib/mockStoreData";

const EmployeeDataContext = createContext(null);

function mapPreferences(preferences) {
    return {
        soundAlerts: preferences.sound_alerts,
    };
}

function mapMovement(movement) {
    const time = new Intl.DateTimeFormat("en-PH", {
        timeZone: "Asia/Manila",
        hour: "numeric",
        minute: "2-digit",
    }).format(new Date(movement.created_at));
    return {
        id: movement.id,
        timestamp: time,
        code: movement.movement_type,
        productName: movement.ingredients?.name || "Inventory item",
        quantity: Math.abs(Number(movement.quantity_delta)),
        expirationDate: "",
        status: "Saved",
    };
}

function uiDiningMode(mode) {
    return mode === "Dine-In" || mode === "Dine In" ? "dine_in" : "take_out";
}

function uiPaymentMethod(method) {
    return method === "Cash" || method === "cash" ? "cash" : "online";
}

export function getIngredientStatus(item) {
    if (item.quantity <= 0) return "Out of Stock";
    if (item.expirationDate) {
        const today = new Date(`${businessDate()}T00:00:00Z`);
        const expiration = new Date(`${item.expirationDate}T00:00:00Z`);
        const daysLeft = Math.ceil(
            (expiration.getTime() - today.getTime()) / 86400000,
        );
        if (daysLeft <= 2) return "Expiring Soon";
    }
    if (item.quantity <= item.lowStockThreshold) return "Low Stock";
    return "In Stock";
}

export function EmployeeDataProvider({ children }) {
    const { profile: signedInProfile, accessGranted } = useAuth();
    // Staff data is only requested once sign-in (and face check, if any) is complete.
    const profile = accessGranted ? signedInProfile : null;
    const [menuWithAvailability, setMenuWithAvailability] = useState([]);
    const [menuCategories, setMenuCategories] = useState([]);
    const [addOnOptions, setAddOnOptions] = useState([]);
    const [ingredients, setIngredients] = useState([]);
    const [orders, setOrders] = useState([]);
    const [scanLogs, setScanLogs] = useState([]);
    const [preferences, setPreferences] = useState(
        DEFAULT_EMPLOYEE_PREFERENCES,
    );
    const [dailyProducts, setDailyProducts] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    const refreshData = useCallback(
        async ({ silent = false } = {}) => {
            if (!silent) setLoading(true);
            try {
                const menuResult = await apiRequest("/menu");
                setMenuWithAvailability(menuResult.items);
                setMenuCategories(menuResult.categories || []);
                setAddOnOptions(
                    (menuResult.modifiers || []).map((modifier) => ({
                        id: modifier.code,
                        label: modifier.label,
                        price: modifier.price,
                    })),
                );

                if (!profile) {
                    setIngredients([]);
                    setOrders([]);
                    setScanLogs([]);
                    setDailyProducts([]);
                    setError("");
                    return [];
                }

                const today = businessDate();
                const [
                    orderResult,
                    inventoryResult,
                    movementResult,
                    preferenceResult,
                    productResult,
                ] = await Promise.all([
                    apiRequest("/orders"),
                    apiRequest("/inventory/ingredients"),
                    apiRequest("/inventory/movements"),
                    apiRequest("/employee/preferences"),
                    apiRequest(`/reports/daily-products?date=${today}`),
                ]);

                const mappedOrders = orderResult.orders.map(mapOrder);
                setOrders(mappedOrders);
                setIngredients(inventoryResult.ingredients);
                setScanLogs(
                    movementResult.movements
                        .filter(
                            (movement) =>
                                Number(movement.quantity_delta) > 0,
                        )
                        .map(mapMovement),
                );
                setPreferences(mapPreferences(preferenceResult.preferences));
                setDailyProducts(
                    productResult.products.map((item) => ({
                        name: item.product_name,
                        quantity: Number(item.quantity_ordered),
                        orderCount: Number(item.order_count),
                    })),
                );
                setError("");
                return mappedOrders;
            } catch (requestError) {
                setError(requestError.message);
                if (!silent) throw requestError;
            } finally {
                if (!silent) setLoading(false);
            }
        },
        [profile],
    );

    // Loading remote data here is the intended synchronization with the API.
    /* eslint-disable react-hooks/set-state-in-effect */
    useEffect(() => {
        refreshData().catch((requestError) => {
            console.error("Could not load employee data:", requestError.message);
        });
    }, [refreshData]);
    /* eslint-enable react-hooks/set-state-in-effect */

    useEffect(() => {
        if (!profile) return undefined;
        const timer = window.setInterval(() => {
            refreshData({ silent: true });
        }, 15000);
        return () => window.clearInterval(timer);
    }, [profile, refreshData]);

    const playOrderChime = useCallback(() => {
        if (!preferences.soundAlerts) return;
        try {
            const AudioCtx = window.AudioContext || window.webkitAudioContext;
            if (!AudioCtx) return;
            const context = new AudioCtx();
            const oscillator = context.createOscillator();
            const gain = context.createGain();
            oscillator.type = "sine";
            oscillator.frequency.setValueAtTime(784, context.currentTime);
            oscillator.frequency.setValueAtTime(
                1046,
                context.currentTime + 0.12,
            );
            gain.gain.setValueAtTime(0.12, context.currentTime);
            gain.gain.exponentialRampToValueAtTime(
                0.001,
                context.currentTime + 0.35,
            );
            oscillator.connect(gain);
            gain.connect(context.destination);
            oscillator.start();
            oscillator.stop(context.currentTime + 0.36);
        } catch (audioError) {
            console.info("Order alert sound is unavailable:", audioError.message);
        }
    }, [preferences.soundAlerts]);

    const completeOrderPayment = useCallback(
        async ({
            cartItems,
            diningMode,
            paymentMethod,
            customerName = "Walk-in Customer",
            customerPhone = "",
            customerEmail = "",
            amountTendered,
            source = profile ? "employee_pos" : "customer_kiosk",
        }) => {
            const method = uiPaymentMethod(paymentMethod);
            const result = await apiRequest(
                source === "employee_pos" ? "/orders" : "/kiosk/orders",
                {
                    method: "POST",
                    body: {
                        idempotencyKey: crypto.randomUUID(),
                        diningMode: uiDiningMode(diningMode),
                        paymentMethod: method,
                        paymentChannel: method === "online" ? "qr_ph" : "cash",
                        customerName,
                        customerPhone,
                        customerEmail: customerEmail.trim() || null,
                        ...(source === "employee_pos" && method === "cash"
                            ? { amountTendered: Number(amountTendered) }
                            : {}),
                        items: cartItems.map((item) => ({
                            menuItemId: item.menuId,
                            quantity: Number(item.quantity),
                            notes: item.notes || "",
                            modifierCodes: (item.modifierCodes || []).map(
                                (code) => code.toUpperCase(),
                            ),
                        })),
                    },
                },
            );
            await refreshData({ silent: true });
            if (result.order.paymentStatus === "paid") playOrderChime();

            const createdAt = new Date().toISOString();
            const order = mapOrder({
                id: result.order.orderId,
                order_number: result.order.orderNumber,
                source,
                status: result.order.orderStatus,
                dining_mode: uiDiningMode(diningMode),
                customer_name: customerName || "Walk-in Customer",
                customer_phone: customerPhone || "",
                customer_email: customerEmail || "",
                total_amount: result.order.total,
                created_at: createdAt,
                order_items: cartItems.map((item) => ({
                    item_name_snapshot: item.name,
                    quantity: item.quantity,
                    unit_price: item.unitPrice,
                    special_note: item.notes || "",
                })),
                payment_transactions: [
                    {
                        id: result.order.paymentId,
                        transaction_number: result.order.transactionNumber,
                        payment_method: method,
                        payment_channel:
                            method === "online" ? "qr_ph" : "cash",
                        status: result.order.paymentStatus,
                        amount: result.order.total,
                        amount_tendered: result.order.amountTendered,
                        change_given: result.order.changeGiven,
                        payment_reference: result.order.paymentReference,
                        checkout_url: result.order.checkoutUrl,
                        qr_code_payload: result.order.qrCodePayload,
                        created_at: createdAt,
                        paid_at:
                            result.order.paymentStatus === "paid"
                                ? createdAt
                                : null,
                    },
                ],
            });
            const transaction = mapTransaction({
                id: result.order.paymentId,
                transaction_number: result.order.transactionNumber,
                order_id: result.order.orderId,
                payment_method: method,
                payment_channel: method === "online" ? "qr_ph" : "cash",
                status: result.order.paymentStatus,
                amount: result.order.total,
                amount_tendered: result.order.amountTendered,
                change_given: result.order.changeGiven,
                payment_reference: result.order.paymentReference,
                paid_at:
                    result.order.paymentStatus === "paid" ? createdAt : null,
                created_at: createdAt,
                orders: {
                    order_number: result.order.orderNumber,
                    customer_name: customerName || "Walk-in Customer",
                    customer_email: customerEmail || "",
                    order_items: cartItems.map((item) => ({
                        item_name_snapshot: item.name,
                        quantity: item.quantity,
                        unit_price: item.unitPrice,
                    })),
                },
            });
            return {
                order: {
                    ...order,
                    checkoutUrl: result.order.checkoutUrl || "",
                    qrCodePayload: result.order.qrCodePayload || "",
                    paymentRequestId: result.order.paymentRequestId || "",
                },
                transaction,
            };
        },
        [profile, playOrderChime, refreshData],
    );

    const getKioskPaymentStatus = useCallback(async (orderRecordId) => {
        const result = await apiRequest(
            `/kiosk/orders/${orderRecordId}/payment`,
        );
        return result.order;
    }, []);

    const updateOrderNotifications = useCallback(
        async (orderId, details) => {
            const order = orders.find((item) => item.id === orderId);
            if (!order) throw new Error("Order was not found.");
            await apiRequest(`/orders/${order.recordId}/notifications`, {
                method: "PATCH",
                body: details,
            });
            await refreshData({ silent: true });
        },
        [orders, refreshData],
    );

    const advanceOrderStatus = useCallback(
        async (orderId, nextStatus, cancelReason = "", refundConfirmed = false) => {
            const order = orders.find((item) => item.id === orderId);
            if (!order) throw new Error("Order was not found.");
            const status = {
                Preparing: "preparing",
                Ready: "ready",
                Completed: "completed",
                Cancelled: "cancelled",
            }[nextStatus];
            await apiRequest(`/orders/${order.recordId}/status`, {
                method: "PATCH",
                body: {
                    status,
                    reason: cancelReason,
                    refundConfirmed,
                },
            });
            await refreshData({ silent: true });
        },
        [orders, refreshData],
    );

    const confirmOrderPayment = useCallback(
        async (paymentId, amountTendered) => {
            await apiRequest(`/payments/${paymentId}/confirm`, {
                method: "POST",
                body:
                    amountTendered === undefined
                        ? {}
                        : { amountTendered: Number(amountTendered) },
            });
            await refreshData({ silent: true });
            playOrderChime();
        },
        [playOrderChime, refreshData],
    );

    const logInventoryScan = useCallback(
        async ({
            code,
            productName,
            expirationDate,
            nonPerishable = false,
            quantity,
        }) => {
            await apiRequest("/inventory/receive", {
                method: "POST",
                body: {
                    code,
                    productName,
                    expirationDate,
                    nonPerishable,
                    quantity: Number(quantity),
                },
            });
            await refreshData({ silent: true });
        },
        [refreshData],
    );

    const adjustIngredientStock = useCallback(
        async ({
            ingredientId,
            delta,
            reason,
            expirationDate,
            nonPerishable = false,
        }) => {
            const ingredient = ingredients.find(
                (item) => item.id === ingredientId,
            );
            if (!ingredient) throw new Error("Inventory item was not found.");

            const quantity = Number(delta);
            if (!Number.isFinite(quantity) || quantity <= 0) {
                throw new Error("Stock quantity must be greater than zero.");
            }

            await apiRequest(`/inventory/ingredients/${ingredientId}/adjustments`, {
                method: "POST",
                body: {
                    quantity,
                    direction: "add",
                    reason: reason.trim() || "Stock received",
                    expirationDate: nonPerishable
                        ? null
                        : expirationDate || null,
                    nonPerishable,
                },
            });
            await refreshData({ silent: true });
        },
        [ingredients, refreshData],
    );

    const updatePreferences = useCallback(
        async (partial) => {
            const body = {};
            if (partial.soundAlerts !== undefined) {
                body.soundAlerts = partial.soundAlerts;
            }
            const result = await apiRequest("/employee/preferences", {
                method: "PATCH",
                body,
            });
            setPreferences(mapPreferences(result.preferences));
        },
        [],
    );

    const dismissError = useCallback(() => setError(""), []);
    const activeOrdersCount = useMemo(
        () =>
            orders.filter(
                (order) =>
                    order.status !== "Completed" &&
                    order.status !== "Cancelled",
            ).length,
        [orders],
    );

    return (
        <EmployeeDataContext.Provider
            value={{
                ingredients,
                menuWithAvailability,
                menuCategories,
                addOnOptions,
                orders,
                activeOrdersCount,
                scanLogs,
                sampleBarcodes: SAMPLE_BARCODES,
                preferences,
                dailyProducts,
                loading,
                error,
                dismissError,
                refreshData,
                completeOrderPayment,
                getKioskPaymentStatus,
                updateOrderNotifications,
                advanceOrderStatus,
                confirmOrderPayment,
                logInventoryScan,
                adjustIngredientStock,
                updatePreferences,
            }}
        >
            {children}
        </EmployeeDataContext.Provider>
    );
}

export function useEmployeeData() {
    const context = useContext(EmployeeDataContext);
    if (!context) {
        throw new Error(
            "useEmployeeData must be used inside EmployeeDataProvider",
        );
    }
    return context;
}
