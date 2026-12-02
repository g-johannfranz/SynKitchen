/* eslint-disable react-refresh/only-export-components */
import {
    createContext,
    useCallback,
    useContext,
    useEffect,
    useMemo,
    useState,
} from "react";
import { apiRequest } from "../lib/api";
import { displayEmployeeCode } from "../lib/employeeIds";
import {
    businessDate,
    dateOffset,
    displayDateTime,
    displayTime,
    mapOrder,
    mapTransaction,
} from "../lib/storeData";

const AdminDataContext = createContext(null);

function mapProfile(user) {
    return {
        id: user.id,
        employeeCode: displayEmployeeCode(user.employee_code, user.id),
        fullName: user.full_name,
        email: user.email,
        phone: user.phone || "",
        active: user.is_active,
        faceEnrolled: Boolean(user.face_enrolled_at),
        faceEnrolledAt: user.face_enrolled_at
            ? displayDateTime(user.face_enrolled_at)
            : "",
        lastLogin: user.last_login_at
            ? displayDateTime(user.last_login_at)
            : "Never logged in",
    };
}

function mapFaceEvent(event) {
    return {
        id: event.id,
        timestamp: displayDateTime(event.created_at),
        accountName: event.profiles?.full_name || "Unknown staff account",
        role: event.profiles?.role || "",
        result: event.result,
        device: event.device_label || "Unknown device",
    };
}

function mapAuthEvent(event) {
    return {
        id: event.id,
        timestamp: displayDateTime(event.occurred_at),
        adminName: event.profiles?.full_name || "Unknown staff account",
        email: event.profiles?.email || "",
        action: event.event_type.replaceAll("_", " "),
        role: event.attempted_role || "Unknown",
    };
}

function mapMovement(movement) {
    const quantity = Number(movement.quantity_delta);
    const movementLabels = {
        delivery: "Stock received",
        manual_adjustment: "Manual adjustment",
        spoilage: "Spoilage removal",
        order_deduction: "Order usage",
        order_restoration: "Order cancellation return",
        correction: "Stock correction",
    };
    return {
        id: movement.id,
        timestamp: displayDateTime(movement.created_at),
        ingredientName: movement.ingredients?.name || "Inventory item",
        change: `${quantity > 0 ? "+" : ""}${quantity} ${movement.ingredients?.unit || ""}`.trim(),
        reason:
            movement.reason ||
            movementLabels[movement.movement_type] ||
            movement.movement_type.replaceAll("_", " "),
        by: movement.profiles?.full_name || "System",
    };
}

function mapSetting(setting, channel) {
    const statusLabels = {
        unknown:
            channel === "payment" ? "Manual confirmation" : "Not configured",
        connected: "Connected",
        disconnected: "Not connected",
        failed: "Unavailable",
    };
    return {
        enabled: setting.is_enabled,
        providerName: setting.provider_name || "",
        businessName: setting.account_name || "",
        senderName: setting.sender_name || "",
        senderEmail: setting.sender_email || "",
        senderId: setting.sender_id || "",
        status:
            statusLabels[setting.connection_status] ||
            setting.connection_status ||
            "Not configured",
    };
}

function mapNotification(notification) {
    const channelLabels = { email: "Email", sms: "Text message" };
    const statusLabels = {
        requested: "Not sent",
        queued: "Queued",
        sent: "Sent",
        delivered: "Delivered",
        failed: "Not sent",
    };
    return {
        id: notification.id,
        time: displayTime(notification.created_at),
        orderId: `ORD-${String(notification.orders?.order_number || "").padStart(4, "0")}`,
        channel: channelLabels[notification.channel] || notification.channel,
        recipient: notification.recipient,
        status: statusLabels[notification.status] || "Not sent",
    };
}

function mapMenuItem(item) {
    return {
        ...item,
        active: item.active,
        featured: item.featured,
    };
}

export function getStockBadgeStatus(item) {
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

export function AdminDataProvider({ children }) {
    const [ingredients, setIngredients] = useState([]);
    const [archivedIngredients, setArchivedIngredients] = useState([]);
    const [menuItems, setMenuItems] = useState([]);
    const [menuCategories, setMenuCategories] = useState([]);
    const [orders, setOrders] = useState([]);
    const [employees, setEmployees] = useState([]);
    const [admins, setAdmins] = useState([]);
    const [faceEvents, setFaceEvents] = useState([]);
    const [verificationLogs, setVerificationLogs] = useState([]);
    const [stockAdjustments, setStockAdjustments] = useState([]);
    const [integrations, setIntegrations] = useState({
        payment: {
            enabled: true,
            businessName: "",
            status: "Not configured",
        },
        email: { enabled: false, senderEmail: "", status: "Not configured" },
        sms: { enabled: false, providerName: "", status: "Not configured" },
    });
    const [alertLogs, setAlertLogs] = useState([]);
    const [transactions, setTransactions] = useState([]);
    const [salesTrend, setSalesTrend] = useState([]);
    const [dailyProducts, setDailyProducts] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    const refreshData = useCallback(
        async ({ silent = false } = {}) => {
            if (!silent) setLoading(true);
            try {
                const today = businessDate();
                const [
                    inventoryResult,
                    archivedInventoryResult,
                    menuResult,
                    orderResult,
                    userResult,
                    authResult,
                    movementResult,
                    settingsResult,
                    notificationResult,
                    transactionResult,
                    salesResult,
                    productResult,
                    faceResult,
                ] = await Promise.all([
                    apiRequest("/inventory/ingredients"),
                    apiRequest("/inventory/ingredients/archived"),
                    apiRequest("/admin/menu-items"),
                    apiRequest("/orders"),
                    apiRequest("/admin/users"),
                    apiRequest("/admin/auth-events"),
                    apiRequest("/inventory/movements"),
                    apiRequest("/admin/settings"),
                    apiRequest("/admin/notifications"),
                    apiRequest("/transactions"),
                    apiRequest(
                        `/reports/sales-trend?from=${dateOffset(today, -30)}&to=${today}`,
                    ),
                    apiRequest(`/reports/daily-products?date=${today}`),
                    apiRequest("/admin/face-events"),
                ]);

                const mappedOrders = orderResult.orders.map(mapOrder);
                const settingsByChannel = Object.fromEntries(
                    settingsResult.settings.map((setting) => [
                        setting.channel,
                        mapSetting(setting, setting.channel),
                    ]),
                );
                setIngredients(inventoryResult.ingredients);
                setArchivedIngredients(archivedInventoryResult.ingredients);
                setMenuItems(menuResult.menuItems.map(mapMenuItem));
                setMenuCategories(menuResult.categories || []);
                setOrders(mappedOrders);
                setEmployees(
                    userResult.users
                        .filter((user) => user.role === "employee")
                        .map(mapProfile),
                );
                setAdmins(
                    userResult.users
                        .filter((user) => user.role === "admin")
                        .map(mapProfile),
                );
                setFaceEvents(faceResult.events.map(mapFaceEvent));
                setVerificationLogs(authResult.events.map(mapAuthEvent));
                setStockAdjustments(
                    movementResult.movements.map(mapMovement),
                );
                setIntegrations({
                    payment: settingsByChannel.payment || {
                        enabled: true,
                        businessName: "",
                        status: "Not configured",
                    },
                    email: settingsByChannel.email || {
                        enabled: false,
                        senderEmail: "",
                        status: "Not configured",
                    },
                    sms: settingsByChannel.sms || {
                        enabled: false,
                        providerName: "",
                        status: "Not configured",
                    },
                });
                setAlertLogs(
                    notificationResult.notifications.map(mapNotification),
                );
                setTransactions(
                    transactionResult.transactions.map(mapTransaction),
                );
                setSalesTrend(
                    salesResult.sellingDates.map((point) => ({
                        date: point.selling_date,
                        sales: Number(point.sales_amount),
                        orders: Number(point.paid_order_count),
                        transactions: Number(point.paid_transaction_count),
                    })),
                );
                setDailyProducts(
                    productResult.products.map((item) => ({
                        id: item.menu_item_id,
                        name: item.product_name,
                        category: item.category_name || "",
                        sold: Number(item.quantity_ordered),
                        revenue: Number(item.sales_amount || 0),
                    })),
                );
                setError("");
            } catch (requestError) {
                setError(requestError.message);
                if (!silent) throw requestError;
            } finally {
                if (!silent) setLoading(false);
            }
        },
        [],
    );

    // Loading remote data here is the intended synchronization with the API.
    /* eslint-disable react-hooks/set-state-in-effect */
    useEffect(() => {
        refreshData().catch((requestError) => {
            console.error("Could not load Admin data:", requestError.message);
        });
    }, [refreshData]);
    /* eslint-enable react-hooks/set-state-in-effect */

    useEffect(() => {
        const timer = window.setInterval(() => {
            refreshData({ silent: true });
        }, 15000);
        return () => window.clearInterval(timer);
    }, [refreshData]);

    const menuWithStock = useMemo(() => {
        const stockById = new Map(ingredients.map((item) => [item.id, item]));
        return menuItems.map((menu) => {
            const recipe = menu.recipe || [];
            const servingsAvailable =
                recipe.length > 0
                    ? Math.min(
                          ...recipe.map((entry) => {
                              const ingredient = stockById.get(
                                  entry.ingredientId,
                              );
                              return ingredient
                                  ? Math.floor(
                                        ingredient.quantity / entry.qty,
                                    )
                                  : 0;
                          }),
                      )
                    : 0;
            return {
                ...menu,
                servingsAvailable,
                inStock: menu.active && servingsAvailable > 0,
            };
        });
    }, [ingredients, menuItems]);

    const updateOrderStatus = useCallback(
        async (
            orderId,
            nextStatus,
            cancelReason = "",
            refundConfirmed = false,
        ) => {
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
            lowStockThreshold,
            name,
            category,
            unit,
        }) => {
            const ingredient = ingredients.find(
                (item) => item.id === ingredientId,
            );
            if (!ingredient) throw new Error("Inventory item was not found.");
            const details = {};
            if (lowStockThreshold !== undefined) {
                details.lowStockThreshold = Number(lowStockThreshold);
            }
            if (name !== undefined) details.name = name;
            if (category !== undefined) details.category = category;
            if (unit !== undefined) details.unit = unit;
            if (Object.keys(details).length) {
                await apiRequest(`/inventory/ingredients/${ingredientId}`, {
                    method: "PATCH",
                    body: details,
                });
            }
            const quantityDelta = Number(delta);
            if (!Number.isFinite(quantityDelta)) {
                throw new Error("Enter a valid stock adjustment.");
            }
            if (quantityDelta !== 0) {
                await apiRequest(
                    `/inventory/ingredients/${ingredientId}/adjustments`,
                    {
                        method: "POST",
                        body: {
                            quantity: Math.abs(quantityDelta),
                            direction: quantityDelta > 0 ? "add" : "remove",
                            reason: reason || "Manual stock adjustment",
                            expirationDate: nonPerishable
                                ? null
                                : expirationDate || null,
                            nonPerishable,
                        },
                    },
                );
            }
            await refreshData({ silent: true });
        },
        [ingredients, refreshData],
    );

    const updateIngredient = useCallback(
        async (ingredientId, updates) => {
            await apiRequest(`/inventory/ingredients/${ingredientId}`, {
                method: "PATCH",
                body: updates,
            });
            await refreshData({ silent: true });
        },
        [refreshData],
    );

    const updateBatchQuantity = useCallback(
        async (batchId, quantity, reason) => {
            await apiRequest(`/inventory/batches/${batchId}`, {
                method: "PATCH",
                body: {
                    quantity: Number(quantity),
                    reason: reason || undefined,
                },
            });
            await refreshData({ silent: true });
        },
        [refreshData],
    );

    const archiveIngredient = useCallback(
        async (ingredientId) => {
            await apiRequest(`/inventory/ingredients/${ingredientId}`, {
                method: "DELETE",
            });
            await refreshData({ silent: true });
        },
        [refreshData],
    );

    const restoreIngredient = useCallback(
        async (ingredientId) => {
            await apiRequest(`/inventory/ingredients/${ingredientId}/restore`, {
                method: "PATCH",
            });
            await refreshData({ silent: true });
        },
        [refreshData],
    );

    const deleteIngredientPermanently = useCallback(
        async (ingredientId) => {
            await apiRequest(
                `/inventory/ingredients/${ingredientId}/permanent`,
                { method: "DELETE" },
            );
            await refreshData({ silent: true });
        },
        [refreshData],
    );

    const createIngredient = useCallback(
        async (item) => {
            const result = await apiRequest("/inventory/ingredients", {
                method: "POST",
                body: {
                    sku: item.sku,
                    name: item.name,
                    category: item.category,
                    unit: item.unit,
                    lowStockThreshold: Number(item.lowStockThreshold),
                    initialQuantity: Number(item.quantity),
                    expirationDate: item.expirationDate || null,
                },
            });
            await refreshData({ silent: true });
            return result.ingredient;
        },
        [refreshData],
    );

    const saveMenuRecipe = useCallback(
        async (menuId, nextRecipe) => {
            await apiRequest(`/admin/menu-items/${menuId}/recipe`, {
                method: "PUT",
                body: {
                    recipe: nextRecipe.map((item) => ({
                        ingredientId: item.ingredientId,
                        quantity: Number(item.qty),
                    })),
                },
            });
            await refreshData({ silent: true });
        },
        [refreshData],
    );

    const addMenuItem = useCallback(
        async (newMenu) => {
            const result = await apiRequest("/admin/menu-items", {
                method: "POST",
                body: {
                    name: newMenu.name,
                    category: newMenu.category,
                    price: Number(newMenu.price),
                    description: newMenu.description || "",
                    active: newMenu.active,
                    icon: newMenu.icon,
                },
            });
            await refreshData({ silent: true });
            return result.menuItem;
        },
        [refreshData],
    );

    const updateMenuItem = useCallback(
        async (menuId, updates) => {
            const body = {};
            if (updates.name !== undefined) body.name = updates.name;
            if (updates.description !== undefined) {
                body.description = updates.description;
            }
            if (updates.price !== undefined) body.price = Number(updates.price);
            if (updates.active !== undefined) body.active = updates.active;
            if (updates.icon !== undefined) body.icon = updates.icon;
            await apiRequest(`/admin/menu-items/${menuId}`, {
                method: "PATCH",
                body,
            });
            await refreshData({ silent: true });
        },
        [refreshData],
    );

    const addMenuCategory = useCallback(
        async (category) => {
            const result = await apiRequest("/admin/menu-categories", {
                method: "POST",
                body: {
                    name: category.name,
                    icon: category.icon,
                },
            });
            await refreshData({ silent: true });
            return result.category;
        },
        [refreshData],
    );

    const addEmployee = useCallback(
        async (employee) => {
            const result = await apiRequest("/admin/users", {
                method: "POST",
                body: {
                    fullName: employee.fullName,
                    email: employee.email,
                    password: employee.password,
                    phone: employee.phone || "",
                },
            });
            await refreshData({ silent: true });
            return result.user;
        },
        [refreshData],
    );

    const updateEmployee = useCallback(
        async (employeeId, updates) => {
            const body = {};
            if (updates.fullName !== undefined) body.fullName = updates.fullName;
            if (updates.email !== undefined) body.email = updates.email;
            if (updates.phone !== undefined) body.phone = updates.phone;
            if (updates.active !== undefined) body.isActive = updates.active;
            await apiRequest(`/admin/users/${employeeId}`, {
                method: "PATCH",
                body,
            });
            await refreshData({ silent: true });
        },
        [refreshData],
    );

    const deleteEmployee = useCallback(
        async (employeeId) => {
            await apiRequest(`/admin/users/${employeeId}`, {
                method: "DELETE",
            });
            await refreshData({ silent: true });
        },
        [refreshData],
    );

    const resetEmployeePassword = useCallback(
        async (employeeId, password) => {
            await apiRequest(`/admin/users/${employeeId}/password`, {
                method: "PUT",
                body: { password },
            });
            await refreshData({ silent: true });
        },
        [refreshData],
    );

    const enrollFace = useCallback(
        async (profileId, capture) => {
            await apiRequest(`/admin/users/${profileId}/face`, {
                method: "PUT",
                body: capture,
            });
            await refreshData({ silent: true });
        },
        [refreshData],
    );

    const resetFace = useCallback(
        async (profileId) => {
            await apiRequest(`/admin/users/${profileId}/face`, {
                method: "DELETE",
            });
            await refreshData({ silent: true });
        },
        [refreshData],
    );

    const updateIntegration = useCallback(
        async (key, updates) => {
            const fieldMap = {
                enabled: "isEnabled",
                providerName: "providerName",
                businessName: "accountName",
                senderName: "senderName",
                senderEmail: "senderEmail",
                senderId: "senderId",
                status: "connectionStatus",
            };
            const body = Object.fromEntries(
                Object.entries(updates).map(([field, value]) => [
                    fieldMap[field] || field,
                    value,
                ]),
            );
            await apiRequest(`/admin/settings/${key}`, {
                method: "PATCH",
                body,
            });
            await refreshData({ silent: true });
        },
        [refreshData],
    );

    const activeOrdersCount = useMemo(
        () =>
            orders.filter(
                (order) =>
                    order.status !== "Completed" &&
                    order.status !== "Cancelled",
            ).length,
        [orders],
    );
    const today = businessDate();
    const todayOrders = useMemo(
        () => orders.filter((order) => order.date === today),
        [orders, today],
    );
    const todayTransactions = useMemo(
        () =>
            transactions.filter(
                (transaction) =>
                    transaction.date === today &&
                    transaction.paymentStatus === "Paid" &&
                    transaction.orderStatus === "Completed",
            ),
        [transactions, today],
    );
    const salesAnalyticsByPeriod = useMemo(() => {
        const weekStart = dateOffset(today, -6);
        const monthStart = `${today.slice(0, 7)}-01`;
        const toPoint = (point) => ({
            label: new Intl.DateTimeFormat("en-PH", {
                timeZone: "Asia/Manila",
                month: "short",
                day: "numeric",
            }).format(new Date(`${point.date}T00:00:00Z`)),
            sales: point.sales,
            orders: point.orders,
        });
        return {
            Today: salesTrend.filter((point) => point.date === today).map(toPoint),
            "This Week": salesTrend
                .filter((point) => point.date >= weekStart)
                .map(toPoint),
            "This Month": salesTrend
                .filter((point) => point.date >= monthStart)
                .map(toPoint),
        };
    }, [salesTrend, today]);

    const dismissError = useCallback(() => setError(""), []);

    return (
        <AdminDataContext.Provider
            value={{
                ingredients,
                archivedIngredients,
                menuItems,
                menuWithStock,
                menuCategories,
                orders,
                activeOrdersCount,
                employees,
                admins,
                faceEvents,
                verificationLogs,
                stockAdjustments,
                integrations,
                alertLogs,
                transactions,
                todayOrders,
                todayTransactions,
                salesTrend,
                salesAnalyticsByPeriod,
                dailyProducts,
                loading,
                error,
                dismissError,
                refreshData,
                updateOrderStatus,
                confirmOrderPayment,
                adjustIngredientStock,
                createIngredient,
                updateIngredient,
                updateBatchQuantity,
                archiveIngredient,
                restoreIngredient,
                deleteIngredientPermanently,
                saveMenuRecipe,
                addMenuItem,
                addMenuCategory,
                updateMenuItem,
                addEmployee,
                updateEmployee,
                deleteEmployee,
                resetEmployeePassword,
                enrollFace,
                resetFace,
                updateIntegration,
            }}
        >
            {children}
        </AdminDataContext.Provider>
    );
}

export function useAdminData() {
    const context = useContext(AdminDataContext);
    if (!context) {
        throw new Error("useAdminData must be used inside AdminDataProvider");
    }
    return context;
}
