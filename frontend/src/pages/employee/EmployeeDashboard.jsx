import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
    getIngredientStatus,
    useEmployeeData,
} from "../../context/EmployeeDataContext";
import { businessDate } from "../../lib/storeData";
import { getPaymentMethodLabel } from "../../lib/paymentLabels";
import styles from "./EmployeeDashboard.module.css";

const STATUS_ORDER = {
    "Pending Payment": 0,
    Preparing: 1,
    Ready: 2,
};

const peso = (value) =>
    `₱${Number(value || 0).toLocaleString("en-PH", {
        minimumFractionDigits: 0,
        maximumFractionDigits: 2,
    })}`;

function daysUntil(date) {
    if (!date) return null;
    const today = new Date(`${businessDate()}T00:00:00Z`);
    const target = new Date(`${date}T00:00:00Z`);
    return Math.ceil((target.getTime() - today.getTime()) / 86400000);
}

function StatusBadge({ status }) {
    const className = {
        "Pending Payment": styles.statusPending,
        Preparing: styles.statusPreparing,
        Ready: styles.statusReady,
    }[status];

    return (
        <span className={`${styles.statusBadge} ${className || ""}`}>
            {status}
        </span>
    );
}

export default function EmployeeDashboard() {
    const {
        orders,
        ingredients,
        menuWithAvailability,
        dailyProducts,
        loading,
        refreshData,
        advanceOrderStatus,
    } = useEmployeeData();
    const [selectedOrderId, setSelectedOrderId] = useState(null);
    const [refreshing, setRefreshing] = useState(false);
    const [updatingOrderId, setUpdatingOrderId] = useState("");
    const [actionError, setActionError] = useState("");

    const today = businessDate();
    const activeOrders = useMemo(
        () =>
            orders
                .filter(
                    (order) =>
                        order.status !== "Completed" &&
                        order.status !== "Cancelled",
                )
                .sort(
                    (first, second) =>
                        (STATUS_ORDER[first.status] ?? 3) -
                        (STATUS_ORDER[second.status] ?? 3),
                ),
        [orders],
    );
    const paymentQueue = activeOrders.filter(
        (order) =>
            order.status === "Pending Payment" ||
            order.paymentStatus === "Pending Payment",
    );
    const preparingOrders = activeOrders.filter(
        (order) => order.status === "Preparing",
    );
    const readyOrders = activeOrders.filter(
        (order) => order.status === "Ready",
    );
    const stockAlerts = useMemo(
        () =>
            ingredients
                .filter((item) => getIngredientStatus(item) !== "In Stock")
                .sort((first, second) => {
                    const firstOut = first.quantity <= 0 ? 0 : 1;
                    const secondOut = second.quantity <= 0 ? 0 : 1;
                    if (firstOut !== secondOut) return firstOut - secondOut;
                    const firstExpiry = daysUntil(first.expirationDate);
                    const secondExpiry = daysUntil(second.expirationDate);
                    if (firstExpiry !== null && secondExpiry !== null) {
                        return firstExpiry - secondExpiry;
                    }
                    if (firstExpiry !== null) return -1;
                    if (secondExpiry !== null) return 1;
                    return first.quantity - second.quantity;
                }),
        [ingredients],
    );
    const unavailableItems = menuWithAvailability.filter(
        (item) => !item.available,
    );
    const todayOrders = orders.filter((order) => order.date === today);
    const selectedOrder =
        activeOrders.find((order) => order.id === selectedOrderId) ||
        activeOrders[0] ||
        null;
    const topProducts = useMemo(
        () => dailyProducts.slice().sort((a, b) => b.quantity - a.quantity).slice(0, 5),
        [dailyProducts],
    );
    const productMax = Math.max(1, ...topProducts.map((item) => item.quantity));
    const totalItemsSold = dailyProducts.reduce(
        (sum, item) => sum + item.quantity,
        0,
    );
    const sellingDateLabel = new Intl.DateTimeFormat("en-PH", {
        timeZone: "Asia/Manila",
        weekday: "long",
        month: "short",
        day: "numeric",
    }).format(new Date(`${today}T08:00:00Z`));

    const handleRefresh = async () => {
        setRefreshing(true);
        setActionError("");
        try {
            await refreshData({ silent: true });
        } catch (error) {
            setActionError(error.message);
        } finally {
            setRefreshing(false);
        }
    };

    const handleAdvance = async (order, nextStatus) => {
        setUpdatingOrderId(order.id);
        setActionError("");
        try {
            await advanceOrderStatus(order.id, nextStatus);
        } catch (error) {
            setActionError(error.message);
        } finally {
            setUpdatingOrderId("");
        }
    };

    return (
        <div className={styles.dashboard}>
            <div className={styles.pageHeader}>
                <div>
                    <div className={styles.eyebrow}>Shift command center</div>
                    <h1 className={styles.pageTitle}>Employee Dashboard</h1>
                    <p className={styles.pageSubtitle}>
                        Payment, kitchen, pickup, and stock priorities for{" "}
                        {sellingDateLabel}.
                    </p>
                </div>
                <div className={styles.headerActions}>
                    <button
                        type="button"
                        className={styles.refreshButton}
                        disabled={loading || refreshing}
                        onClick={handleRefresh}
                    >
                        <i
                            className={`fa-solid fa-rotate ${
                                refreshing ? "fa-spin" : ""
                            }`}
                        ></i>
                        Refresh
                    </button>
                    <Link
                        to="/employee/ordering"
                        className={styles.primaryButton}
                    >
                        <i className="fa-solid fa-plus"></i>
                        New counter order
                    </Link>
                </div>
            </div>

            {actionError && (
                <div className={`${styles.alertBanner} ${styles.errorBanner}`}>
                    <i className="fa-solid fa-circle-exclamation"></i>
                    <span>{actionError}</span>
                    <button
                        type="button"
                        aria-label="Dismiss error"
                        onClick={() => setActionError("")}
                    >
                        <i className="fa-solid fa-xmark"></i>
                    </button>
                </div>
            )}

            <section className={styles.kpiGrid} aria-label="Shift priorities">
                <article className={`${styles.kpiCard} ${styles.urgentKpi}`}>
                    <div className={styles.kpiTopline}>
                        <span>Needs payment</span>
                        <i className="fa-solid fa-wallet"></i>
                    </div>
                    <strong>{paymentQueue.length}</strong>
                    <small>Confirm payment before preparation</small>
                </article>
                <article className={styles.kpiCard}>
                    <div className={styles.kpiTopline}>
                        <span>Preparing</span>
                        <i className="fa-solid fa-fire-burner"></i>
                    </div>
                    <strong>{preparingOrders.length}</strong>
                    <small>Tickets currently in the kitchen</small>
                </article>
                <article className={`${styles.kpiCard} ${styles.readyKpi}`}>
                    <div className={styles.kpiTopline}>
                        <span>Ready for pickup</span>
                        <i className="fa-solid fa-bell-concierge"></i>
                    </div>
                    <strong>{readyOrders.length}</strong>
                    <small>Call customers and complete orders</small>
                </article>
                <article className={styles.kpiCard}>
                    <div className={styles.kpiTopline}>
                        <span>Stock alerts</span>
                        <i className="fa-solid fa-box-open"></i>
                    </div>
                    <strong>{stockAlerts.length}</strong>
                    <small>{unavailableItems.length} menu items unavailable</small>
                </article>
            </section>

            {(paymentQueue.length > 0 ||
                readyOrders.length > 0 ||
                unavailableItems.length > 0) && (
                <section className={styles.attentionStrip}>
                    <div className={styles.attentionHeading}>
                        <span className={styles.attentionIcon}>
                            <i className="fa-solid fa-bolt"></i>
                        </span>
                        <div>
                            <strong>Needs your attention</strong>
                            <small>Resolve payment, kitchen, then pickup needs.</small>
                        </div>
                    </div>
                    <div className={styles.attentionItems}>
                        {paymentQueue.length > 0 && (
                            <Link to="/employee/live-orders?filter=Needs%20payment">
                                <span>{paymentQueue.length}</span>
                                payment{paymentQueue.length === 1 ? "" : "s"} waiting
                                <i className="fa-solid fa-arrow-right"></i>
                            </Link>
                        )}
                        {readyOrders.length > 0 && (
                            <Link to="/employee/live-orders?filter=Ready">
                                <span>{readyOrders.length}</span>
                                order{readyOrders.length === 1 ? "" : "s"} ready
                                <i className="fa-solid fa-arrow-right"></i>
                            </Link>
                        )}
                        {unavailableItems.length > 0 && (
                            <Link to="/employee/inventory">
                                <span>{unavailableItems.length}</span>
                                unavailable item{unavailableItems.length === 1 ? "" : "s"}
                                <i className="fa-solid fa-arrow-right"></i>
                            </Link>
                        )}
                    </div>
                </section>
            )}

            <div className={styles.mainGrid}>
                <section className={styles.panel}>
                    <div className={styles.panelHeader}>
                        <div>
                            <div className={styles.panelEyebrow}>Live workflow</div>
                            <h2>Order queue</h2>
                            <p>Prioritized by payment, preparation, then pickup.</p>
                        </div>
                        <span className={styles.countBadge}>
                            {activeOrders.length} active
                        </span>
                    </div>

                    {activeOrders.length > 0 ? (
                        <div className={styles.queueList}>
                            {activeOrders.map((order) => {
                                const isPending =
                                    order.status === "Pending Payment" ||
                                    order.paymentStatus === "Pending Payment";
                                const isSelected = selectedOrder?.id === order.id;
                                return (
                                    <article
                                        key={order.id}
                                        className={`${styles.queueRow} ${
                                            isSelected ? styles.queueRowSelected : ""
                                        }`}
                                    >
                                        <button
                                            type="button"
                                            className={styles.queueSelect}
                                            onClick={() =>
                                                setSelectedOrderId(order.id)
                                            }
                                            aria-label={`Preview ${order.id}`}
                                            aria-pressed={isSelected}
                                        >
                                            <span className={styles.orderMark}>
                                                <i
                                                    className={`fa-solid ${
                                                        isPending
                                                            ? "fa-credit-card"
                                                            : order.status ===
                                                                "Ready"
                                                              ? "fa-bell"
                                                              : "fa-bag-shopping"
                                                    }`}
                                                ></i>
                                            </span>
                                            <span className={styles.queueDetails}>
                                                <span className={styles.queueTitle}>
                                                    <strong>{order.id}</strong>
                                                    <StatusBadge
                                                        status={order.status}
                                                    />
                                                </span>
                                                <span className={styles.queueMeta}>
                                                    {order.customerName} ·{" "}
                                                    {order.timeReceived} ·{" "}
                                                    {order.diningMode}
                                                </span>
                                                <span className={styles.itemSummary}>
                                                    {order.items
                                                        .map(
                                                            (item) =>
                                                                `${item.qty}× ${item.name}`,
                                                        )
                                                        .join(", ")}
                                                </span>
                                            </span>
                                            <span className={styles.queuePayment}>
                                                <strong>{peso(order.total)}</strong>
                                                <small>
                                                    {getPaymentMethodLabel(
                                                        order.paymentMethod,
                                                    )}{" "}
                                                    · {order.paymentStatus}
                                                </small>
                                            </span>
                                        </button>
                                        <div className={styles.queueAction}>
                                            {isPending ? (
                                                <Link
                                                    to={`/employee/live-orders?filter=Needs%20payment&order=${order.recordId}`}
                                                >
                                                    Confirm payment
                                                </Link>
                                            ) : order.status === "Preparing" ? (
                                                <button
                                                    type="button"
                                                    disabled={
                                                        updatingOrderId ===
                                                        order.id
                                                    }
                                                    onClick={() =>
                                                        handleAdvance(
                                                            order,
                                                            "Ready",
                                                        )
                                                    }
                                                >
                                                    {updatingOrderId === order.id
                                                        ? "Updating..."
                                                        : "Mark ready"}
                                                </button>
                                            ) : (
                                                <button
                                                    type="button"
                                                    disabled={
                                                        updatingOrderId ===
                                                        order.id
                                                    }
                                                    onClick={() =>
                                                        handleAdvance(
                                                            order,
                                                            "Completed",
                                                        )
                                                    }
                                                >
                                                    {updatingOrderId === order.id
                                                        ? "Updating..."
                                                        : "Complete order"}
                                                </button>
                                            )}
                                        </div>
                                    </article>
                                );
                            })}
                        </div>
                    ) : (
                        <div className={styles.emptyState}>
                            <span>
                                <i className="fa-solid fa-circle-check"></i>
                            </span>
                            <strong>Queue is clear</strong>
                            <small>New customer orders will appear here automatically.</small>
                            <div className={styles.emptyActions}>
                                <Link to="/employee/ordering">
                                    <i className="fa-solid fa-plus"></i>
                                    Create counter order
                                </Link>
                                <Link to="/kiosk">
                                    <i className="fa-solid fa-cash-register"></i>
                                    Open kiosk
                                </Link>
                            </div>
                        </div>
                    )}
                </section>

                <aside className={styles.sideColumn}>
                    <section className={styles.panel}>
                        <div className={styles.panelHeader}>
                            <div>
                                <div className={styles.panelEyebrow}>Selected ticket</div>
                                <h2>{selectedOrder?.id || "Order details"}</h2>
                            </div>
                            {selectedOrder && (
                                <StatusBadge status={selectedOrder.status} />
                            )}
                        </div>
                        {selectedOrder ? (
                            <div className={styles.orderPreview}>
                                <div className={styles.customerBlock}>
                                    <div>
                                        <small>Customer</small>
                                        <strong>{selectedOrder.customerName}</strong>
                                    </div>
                                    <div>
                                        <small>Received</small>
                                        <strong>{selectedOrder.timeReceived}</strong>
                                    </div>
                                </div>
                                <div className={styles.previewItems}>
                                    {selectedOrder.items.map((item, index) => (
                                        <div
                                            key={`${selectedOrder.id}-${item.name}-${index}`}
                                        >
                                            <span>
                                                <strong>{item.qty}×</strong>{" "}
                                                {item.name}
                                                {item.notes && (
                                                    <small>{item.notes}</small>
                                                )}
                                            </span>
                                            <strong>
                                                {peso(item.unitPrice * item.qty)}
                                            </strong>
                                        </div>
                                    ))}
                                </div>
                                <div className={styles.previewTotal}>
                                    <span>
                                        {getPaymentMethodLabel(
                                            selectedOrder.paymentMethod,
                                        )}{" "}
                                        · {selectedOrder.paymentStatus}
                                    </span>
                                    <strong>{peso(selectedOrder.total)}</strong>
                                </div>
                            </div>
                        ) : (
                            <div className={styles.compactEmpty}>
                                Select an active order to see its items.
                            </div>
                        )}
                    </section>

                    <section className={styles.panel}>
                        <div className={styles.panelHeader}>
                            <div>
                                <div className={styles.panelEyebrow}>Inventory watch</div>
                                <h2>Stock priorities</h2>
                                <p>Out, low, and near expiry.</p>
                            </div>
                            <Link
                                to="/employee/inventory"
                                className={styles.textLink}
                            >
                                View stock
                            </Link>
                        </div>
                        {stockAlerts.length > 0 ? (
                            <div className={styles.stockList}>
                                {stockAlerts.slice(0, 5).map((item) => {
                                    const expiryDays = daysUntil(
                                        item.expirationDate,
                                    );
                                    const status = getIngredientStatus(item);
                                    return (
                                        <div key={item.id}>
                                            <span
                                                className={`${styles.stockIcon} ${
                                                    item.quantity <= 0
                                                        ? styles.stockDanger
                                                        : ""
                                                }`}
                                            >
                                                <i className="fa-solid fa-box"></i>
                                            </span>
                                            <span>
                                                <strong>{item.name}</strong>
                                                <small>
                                                    {status}
                                                    {expiryDays !== null &&
                                                        expiryDays <= 2 &&
                                                        ` · ${
                                                            expiryDays < 0
                                                                ? `${Math.abs(
                                                                      expiryDays,
                                                                  )}d overdue`
                                                                : expiryDays ===
                                                                    0
                                                                  ? "expires today"
                                                                  : `expires in ${expiryDays}d`
                                                        }`}
                                                </small>
                                            </span>
                                            <b>
                                                {item.quantity.toLocaleString()}{" "}
                                                {item.unit}
                                            </b>
                                        </div>
                                    );
                                })}
                            </div>
                        ) : (
                            <div className={styles.compactEmpty}>
                                No low-stock or expiry warnings.
                            </div>
                        )}
                    </section>
                </aside>
            </div>

            <div className={styles.bottomGrid}>
                <section className={styles.panel}>
                    <div className={styles.panelHeader}>
                        <div>
                            <div className={styles.panelEyebrow}>Today at the counter</div>
                            <h2>Most ordered</h2>
                            <p>{totalItemsSold} items across {dailyProducts.length} products.</p>
                        </div>
                    </div>
                    {topProducts.length > 0 ? (
                        <div className={styles.productList}>
                            {topProducts.map((item, index) => (
                                <div key={item.name}>
                                    <span className={styles.productRank}>
                                        {index + 1}
                                    </span>
                                    <span className={styles.productInfo}>
                                        <strong>{item.name}</strong>
                                        <span className={styles.productTrack}>
                                            <span
                                                style={{
                                                    width: `${Math.max(
                                                        8,
                                                        (item.quantity /
                                                            productMax) *
                                                            100,
                                                    )}%`,
                                                }}
                                            ></span>
                                        </span>
                                    </span>
                                    <b>{item.quantity}</b>
                                </div>
                            ))}
                        </div>
                    ) : (
                        <div className={styles.compactEmpty}>
                            No products have been ordered yet today.
                        </div>
                    )}
                </section>

                <section className={styles.panel}>
                    <div className={styles.panelHeader}>
                        <div>
                            <div className={styles.panelEyebrow}>Menu impact</div>
                            <h2>Unavailable now</h2>
                            <p>Items hidden from selling until stock is restored.</p>
                        </div>
                        <span className={styles.countBadge}>
                            {unavailableItems.length}
                        </span>
                    </div>
                    {unavailableItems.length > 0 ? (
                        <div className={styles.unavailableList}>
                            {unavailableItems.slice(0, 5).map((item) => (
                                <div key={item.id}>
                                    <i className={`fa-solid ${item.icon}`}></i>
                                    <span>
                                        <strong>{item.name}</strong>
                                        <small>
                                            Missing:{" "}
                                            {item.missingIngredients?.join(", ") ||
                                                "recipe stock"}
                                        </small>
                                    </span>
                                </div>
                            ))}
                            <Link to="/employee/inventory">
                                Review inventory
                                <i className="fa-solid fa-arrow-right"></i>
                            </Link>
                        </div>
                    ) : (
                        <div className={styles.compactEmpty}>
                            All active menu items are currently available.
                        </div>
                    )}
                </section>
            </div>

            <footer className={styles.shiftSummary}>
                <span>
                    <i className="fa-solid fa-clipboard-check"></i>
                    {todayOrders.length} order{todayOrders.length === 1 ? "" : "s"} today
                </span>
                <span>
                    <i className="fa-solid fa-circle-check"></i>
                    Data refreshes automatically every 15 seconds
                </span>
            </footer>
        </div>
    );
}
