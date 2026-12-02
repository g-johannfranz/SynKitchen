import { useEffect, useMemo, useState } from "react";
import { useAdminData } from "../../context/AdminDataContext";
import { apiRequest } from "../../lib/api";
import {
    getPaymentMethodLabel,
    getPaymentStatusLabel,
} from "../../lib/paymentLabels";
import { businessDate, dateOffset } from "../../lib/storeData";
import { numericInputProps } from "../../lib/validation";
import styles from "./AdminOrders.module.css";

const PERIODS = [
    { id: "today", label: "Today" },
    { id: "week", label: "Last 7 days" },
    { id: "month", label: "This month" },
    { id: "thirty", label: "Last 30 days" },
    { id: "custom", label: "Custom" },
];
const ORDERS_PER_PAGE = 10;

const peso = (value) =>
    `₱${Number(value || 0).toLocaleString("en-PH", {
        minimumFractionDigits: 0,
        maximumFractionDigits: 2,
    })}`;

function reportRange(period, today, customFrom, customTo) {
    if (period === "week") return { from: dateOffset(today, -6), to: today };
    if (period === "month") return { from: `${today.slice(0, 7)}-01`, to: today };
    if (period === "thirty") return { from: dateOffset(today, -29), to: today };
    if (period === "custom") return { from: customFrom, to: customTo };
    return { from: today, to: today };
}

function mapReportProduct(item) {
    return {
        id: item.menu_item_id || item.product_name,
        name: item.product_name,
        category: item.category_name || "Uncategorized",
        sold: Number(item.quantity_ordered || 0),
        orders: Number(item.order_count || 0),
        revenue: Number(item.sales_amount || 0),
    };
}

function nextOrderStatuses(status) {
    if (status === "Preparing") return ["Ready"];
    if (status === "Ready") return ["Completed"];
    return [];
}

function StatusBadge({ status }) {
    const statusClass = {
        "Pending Payment": styles.statusPending,
        Preparing: styles.statusPreparing,
        Ready: styles.statusReady,
        Completed: styles.statusCompleted,
        Cancelled: styles.statusCancelled,
    }[status];
    return (
        <span className={`${styles.statusBadge} ${statusClass || ""}`}>
            {status}
        </span>
    );
}

export default function AdminOrders() {
    const {
        orders,
        dailyProducts,
        updateOrderStatus,
        confirmOrderPayment,
        refreshData,
        loading,
        error,
    } = useAdminData();
    const today = businessDate();

    const [searchQuery, setSearchQuery] = useState("");
    const [statusFilter, setStatusFilter] = useState("All");
    const [paymentFilter, setPaymentFilter] = useState("All");
    const [dateFilter, setDateFilter] = useState("");
    const [selectedOrder, setSelectedOrder] = useState(null);
    const [cancelReason, setCancelReason] = useState("");
    const [cashReceived, setCashReceived] = useState("");
    const [actionError, setActionError] = useState("");
    const [actionBusy, setActionBusy] = useState("");
    const [refreshing, setRefreshing] = useState(false);
    const [orderPage, setOrderPage] = useState(1);
    const [reportPeriod, setReportPeriod] = useState("today");
    const [customFrom, setCustomFrom] = useState(dateOffset(today, -6));
    const [customTo, setCustomTo] = useState(today);
    const [rangeItems, setRangeItems] = useState([]);
    const [reportLoading, setReportLoading] = useState(false);
    const [reportError, setReportError] = useState("");

    const selectedRange = useMemo(
        () => reportRange(reportPeriod, today, customFrom, customTo),
        [reportPeriod, today, customFrom, customTo],
    );
    const rangeValidationError =
        !selectedRange.from || !selectedRange.to
            ? "Choose both a start and end date."
            : selectedRange.from > selectedRange.to
              ? "The end date must be on or after the start date."
              : "";
    const topItems = reportPeriod === "today" ? dailyProducts : rangeItems;
    const visibleReportError =
        reportPeriod === "today"
            ? ""
            : rangeValidationError || reportError;

    useEffect(() => {
        if (reportPeriod === "today" || rangeValidationError) return undefined;

        let active = true;
        // This loading state synchronizes the local view with the report request.
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setReportLoading(true);
        apiRequest(
            `/reports/daily-products?from=${selectedRange.from}&to=${selectedRange.to}`,
        )
            .then((result) => {
                if (active) {
                    setReportError("");
                    setRangeItems(result.products.map(mapReportProduct));
                }
            })
            .catch((requestError) => {
                if (active) {
                    setReportError(requestError.message);
                    setRangeItems([]);
                }
            })
            .finally(() => {
                if (active) setReportLoading(false);
            });
        return () => {
            active = false;
        };
    }, [
        reportPeriod,
        rangeValidationError,
        selectedRange.from,
        selectedRange.to,
    ]);

    const filteredOrders = useMemo(() => {
        return orders.filter((order) => {
            const matchesStatus =
                statusFilter === "All" || order.status === statusFilter;
            const matchesPayment =
                paymentFilter === "All" ||
                order.paymentMethod === paymentFilter;
            const matchesDate = !dateFilter || order.date === dateFilter;
            const query = searchQuery.trim().toLowerCase();
            const matchesSearch =
                !query ||
                order.id.toLowerCase().includes(query) ||
                order.customerName.toLowerCase().includes(query) ||
                order.items.some((item) =>
                    item.name.toLowerCase().includes(query),
                );
            return (
                matchesStatus && matchesPayment && matchesDate && matchesSearch
            );
        });
    }, [orders, searchQuery, statusFilter, paymentFilter, dateFilter]);
    const orderPageCount = Math.max(
        1,
        Math.ceil(filteredOrders.length / ORDERS_PER_PAGE),
    );
    const currentOrderPage = Math.min(orderPage, orderPageCount);
    const orderPageStart = (currentOrderPage - 1) * ORDERS_PER_PAGE;
    const visibleOrders = filteredOrders.slice(
        orderPageStart,
        orderPageStart + ORDERS_PER_PAGE,
    );

    const orderSummary = useMemo(
        () => ({
            visible: filteredOrders.length,
            active: filteredOrders.filter(
                (order) =>
                    order.status === "Preparing" || order.status === "Ready",
            ).length,
            pending: filteredOrders.filter(
                (order) => order.paymentStatus === "Pending Payment",
            ).length,
            value: filteredOrders
                .filter(
                    (order) =>
                        order.status === "Completed" &&
                        order.paymentStatus === "Paid",
                )
                .reduce((sum, order) => sum + order.total, 0),
        }),
        [filteredOrders],
    );

    const chartItems = useMemo(
        () =>
            [...topItems]
                .filter((item) => item.sold > 0)
                .sort((first, second) => second.sold - first.sold)
                .slice(0, 7),
        [topItems],
    );
    const maxSold = Math.max(1, ...chartItems.map((item) => item.sold));
    const totalItemsSold = chartItems.reduce((sum, item) => sum + item.sold, 0);
    const totalReportItems = topItems.reduce(
        (sum, item) => sum + item.sold,
        0,
    );
    const totalReportRevenue = topItems.reduce(
        (sum, item) => sum + item.revenue,
        0,
    );

    const currentModalOrder = useMemo(() => {
        if (!selectedOrder) return null;
        return (
            orders.find((order) => order.id === selectedOrder.id) ||
            selectedOrder
        );
    }, [orders, selectedOrder]);

    const handleRefresh = async () => {
        if (rangeValidationError) return;
        setRefreshing(true);
        try {
            await refreshData({ silent: true });
            if (reportPeriod !== "today") {
                const result = await apiRequest(
                    `/reports/daily-products?from=${selectedRange.from}&to=${selectedRange.to}`,
                );
                setReportError("");
                setRangeItems(result.products.map(mapReportProduct));
            }
        } catch (requestError) {
            setReportError(requestError.message);
        } finally {
            setRefreshing(false);
        }
    };

    const handleStatusChange = async (orderId, nextStatus) => {
        setActionError("");
        setActionBusy(nextStatus);
        try {
            await updateOrderStatus(orderId, nextStatus);
        } catch (requestError) {
            setActionError(requestError.message);
        } finally {
            setActionBusy("");
        }
    };

    const handleCancelOrder = async (orderId) => {
        const confirmed = window.confirm(
            "Cancel this order? If it has been paid, the payment will be marked as refunded and deducted stock will be restored.",
        );
        if (!confirmed) return;
        setActionError("");
        setActionBusy("cancel");
        try {
            await updateOrderStatus(
                orderId,
                "Cancelled",
                cancelReason.trim() || "Cancelled by Admin",
                true,
            );
            setCancelReason("");
        } catch (requestError) {
            setActionError(requestError.message);
        } finally {
            setActionBusy("");
        }
    };

    const handleConfirmPayment = async (order) => {
        const amount =
            order.paymentMethod === "Cash" ? Number(cashReceived) : undefined;
        if (
            order.paymentMethod === "Cash" &&
            (!Number.isFinite(amount) || amount < order.total)
        ) {
            setActionError(
                `Cash received must be at least ${peso(order.total)}.`,
            );
            return;
        }
        setActionError("");
        setActionBusy("payment");
        try {
            await confirmOrderPayment(order.paymentId, amount);
            setCashReceived("");
        } catch (requestError) {
            setActionError(requestError.message);
        } finally {
            setActionBusy("");
        }
    };

    const resetFilters = () => {
        setSearchQuery("");
        setStatusFilter("All");
        setPaymentFilter("All");
        setDateFilter("");
        setOrderPage(1);
    };

    const rangeLabel =
        selectedRange.from === selectedRange.to
            ? selectedRange.from
            : `${selectedRange.from} to ${selectedRange.to}`;

    return (
        <div className={styles.page}>
            <header className={styles.pageHeader}>
                <div>
                    <div className={styles.eyebrow}>Order operations</div>
                    <h1 className={styles.pageTitle}>ORDERS MANAGEMENT</h1>
                    <p className={styles.pageSubtitle}>
                        Track orders, confirm payments, and move each ticket
                        through fulfillment.
                    </p>
                </div>
                <button
                    type="button"
                    className={styles.refreshButton}
                    onClick={handleRefresh}
                    disabled={refreshing || Boolean(rangeValidationError)}
                >
                    <i
                        className={`fa-solid fa-rotate ${
                            refreshing ? "fa-spin" : ""
                        }`}
                    ></i>
                    {refreshing ? "Refreshing" : "Refresh"}
                </button>
            </header>

            {error && (
                <div className="alert alert-danger small" role="alert">
                    Could not refresh order data: {error}
                </div>
            )}
            {actionError && !currentModalOrder && (
                <div className="alert alert-danger small" role="alert">
                    {actionError}
                </div>
            )}

            <section className={styles.summaryGrid} aria-label="Order summary">
                <article className={styles.summaryCard}>
                    <span className={styles.summaryIcon}>
                        <i className="fa-solid fa-receipt"></i>
                    </span>
                    <div>
                        <small>Orders shown</small>
                        <strong>{orderSummary.visible}</strong>
                    </div>
                </article>
                <article className={styles.summaryCard}>
                    <span className={`${styles.summaryIcon} ${styles.warmIcon}`}>
                        <i className="fa-solid fa-kitchen-set"></i>
                    </span>
                    <div>
                        <small>In fulfillment</small>
                        <strong>{orderSummary.active}</strong>
                    </div>
                </article>
                <article className={styles.summaryCard}>
                    <span
                        className={`${styles.summaryIcon} ${styles.orangeIcon}`}
                    >
                        <i className="fa-solid fa-credit-card"></i>
                    </span>
                    <div>
                        <small>Awaiting payment</small>
                        <strong>{orderSummary.pending}</strong>
                    </div>
                </article>
                <article className={`${styles.summaryCard} ${styles.totalCard}`}>
                    <span className={styles.summaryIcon}>
                        <i className="fa-solid fa-peso-sign"></i>
                    </span>
                    <div>
                        <small>Completed value</small>
                        <strong>{peso(orderSummary.value)}</strong>
                    </div>
                </article>
            </section>

            <section
                className={styles.analyticsCard}
                aria-labelledby="top-items-title"
            >
                <div className={styles.analyticsHeader}>
                    <div>
                        <h2 id="top-items-title">Most Ordered Menu Items</h2>
                        <p>
                            Ranked by quantity ordered from completed orders
                            only.
                        </p>
                    </div>
                    <div className={styles.periodTabs} aria-label="Report period">
                        {PERIODS.map((period) => (
                            <button
                                key={period.id}
                                type="button"
                                className={
                                    reportPeriod === period.id
                                        ? styles.periodActive
                                        : ""
                                }
                                onClick={() => setReportPeriod(period.id)}
                            >
                                {period.label}
                            </button>
                        ))}
                    </div>
                </div>

                {reportPeriod === "custom" && (
                    <div className={styles.customRange}>
                        <label>
                            From
                            <input
                                type="date"
                                value={customFrom}
                                max={today}
                                onChange={(event) =>
                                    setCustomFrom(event.target.value)
                                }
                            />
                        </label>
                        <span>to</span>
                        <label>
                            Through
                            <input
                                type="date"
                                value={customTo}
                                min={customFrom || undefined}
                                max={today}
                                onChange={(event) =>
                                    setCustomTo(event.target.value)
                                }
                            />
                        </label>
                    </div>
                )}

                <div className={styles.reportMetrics}>
                    <div>
                        <span>Items ordered</span>
                        <strong>{totalReportItems.toLocaleString()}</strong>
                    </div>
                    <div>
                        <span>Menu items</span>
                        <strong>{topItems.length}</strong>
                    </div>
                    <div>
                        <span>Gross item sales</span>
                        <strong>{peso(totalReportRevenue)}</strong>
                    </div>
                    <div className={styles.rangeMetric}>
                        <span>Reporting dates</span>
                        <strong>{rangeLabel || "Choose a range"}</strong>
                    </div>
                </div>

                <div className={styles.chartArea} aria-live="polite">
                    {reportLoading &&
                    reportPeriod !== "today" &&
                    !rangeValidationError ? (
                        <div className={styles.chartEmpty}>
                            <span className={styles.loadingSpinner}></span>
                            Loading product totals…
                        </div>
                    ) : visibleReportError ? (
                        <div className={styles.chartEmpty}>
                            {visibleReportError}
                        </div>
                    ) : chartItems.length === 0 ? (
                        <div className={styles.chartEmpty}>
                            No menu items were ordered in this period.
                        </div>
                    ) : (
                        <>
                            <div className={styles.chartToolbar}>
                                <span>Quantity ordered</span>
                                <div className={styles.chartLegend}>
                                    <i></i>
                                    Menu item volume
                                </div>
                            </div>
                            <div className={styles.verticalChart}>
                                <div className={styles.chartYAxis}>
                                    <span>{maxSold}</span>
                                    <span>{Math.ceil(maxSold / 2)}</span>
                                    <span>0</span>
                                </div>
                                <div className={styles.barChart}>
                                    {chartItems.map((item, index) => (
                                        <div
                                            className={styles.barColumn}
                                            key={item.id}
                                        >
                                            <strong
                                                className={styles.barNumber}
                                            >
                                                {item.sold}
                                            </strong>
                                            <div
                                                className={styles.barTrack}
                                                title={`${item.name}: ${item.sold} items across ${item.orders} orders`}
                                            >
                                                <span
                                                    className={styles.barFill}
                                                    style={{
                                                        height: `${Math.max(
                                                            6,
                                                            (item.sold /
                                                                maxSold) *
                                                                100,
                                                        )}%`,
                                                    }}
                                                >
                                                    <span className={styles.barRank}>
                                                        #{index + 1}
                                                    </span>
                                                </span>
                                            </div>
                                            <div className={styles.barLabel}>
                                                <strong>{item.name}</strong>
                                                <small>{item.category}</small>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            </div>
                            <div className={styles.chartFootnote}>
                                Top {chartItems.length} products account for{" "}
                                <strong>{totalItemsSold.toLocaleString()}</strong>{" "}
                                of {totalReportItems.toLocaleString()} items
                                ordered. Cancelled orders are excluded.
                            </div>
                        </>
                    )}
                </div>
            </section>

            <section className={styles.ordersCard} aria-labelledby="orders-title">
                <div className={styles.ordersHeader}>
                    <div>
                        <h2 id="orders-title">Order Queue</h2>
                        <p>
                            {filteredOrders.length > 0
                                ? `Showing ${orderPageStart + 1}-${Math.min(
                                      orderPageStart + ORDERS_PER_PAGE,
                                      filteredOrders.length,
                                  )} of ${filteredOrders.length} orders`
                                : `0 of ${orders.length} orders`}
                        </p>
                    </div>
                    <button
                        type="button"
                        className={styles.clearButton}
                        onClick={resetFilters}
                        disabled={
                            !searchQuery &&
                            statusFilter === "All" &&
                            paymentFilter === "All" &&
                            !dateFilter
                        }
                    >
                        Clear filters
                    </button>
                </div>

                <div className={styles.filters}>
                    <label className={styles.searchField}>
                        <i className="fa-solid fa-magnifying-glass"></i>
                        <input
                            type="search"
                            placeholder="Search ID, customer, or menu item"
                            aria-label="Search orders"
                            value={searchQuery}
                            onChange={(event) => {
                                setSearchQuery(event.target.value);
                                setOrderPage(1);
                            }}
                        />
                    </label>
                    <select
                        aria-label="Filter by order status"
                        value={statusFilter}
                        onChange={(event) => {
                            setStatusFilter(event.target.value);
                            setOrderPage(1);
                        }}
                    >
                        <option value="All">All order statuses</option>
                        <option value="Pending Payment">Pending payment</option>
                        <option value="Preparing">Preparing</option>
                        <option value="Ready">Ready</option>
                        <option value="Completed">Completed</option>
                        <option value="Cancelled">Cancelled</option>
                    </select>
                    <select
                        aria-label="Filter by payment method"
                        value={paymentFilter}
                        onChange={(event) => {
                            setPaymentFilter(event.target.value);
                            setOrderPage(1);
                        }}
                    >
                        <option value="All">All payments</option>
                        <option value="Cash">Cash</option>
                        <option value="Online Payment">Online payment</option>
                    </select>
                    <input
                        type="date"
                        aria-label="Filter by order date"
                        value={dateFilter}
                        max={today}
                        onChange={(event) => {
                            setDateFilter(event.target.value);
                            setOrderPage(1);
                        }}
                    />
                </div>

                <div className={styles.tableViewport}>
                    <table className={styles.orderTable}>
                        <thead>
                            <tr>
                                <th>Order</th>
                                <th>Date &amp; time</th>
                                <th>Customer</th>
                                <th>Items</th>
                                <th>Total &amp; payment</th>
                                <th>Alert</th>
                                <th>Status</th>
                                <th>
                                    <span className="visually-hidden">Action</span>
                                </th>
                            </tr>
                        </thead>
                        <tbody>
                            {visibleOrders.map((order) => (
                                <tr key={order.id}>
                                    <td>
                                        <strong className={styles.orderId}>
                                            {order.id}
                                        </strong>
                                        <small>{order.diningMode}</small>
                                    </td>
                                    <td>
                                        <strong>{order.timeReceived}</strong>
                                        <small>{order.date}</small>
                                    </td>
                                    <td>
                                        <strong>{order.customerName}</strong>
                                        <small>
                                            {order.customerPhone || "Walk-in"}
                                        </small>
                                    </td>
                                    <td>
                                        <div className={styles.itemList}>
                                            {order.items
                                                .slice(0, 3)
                                                .map((item, index) => (
                                                    <span
                                                        key={`${item.name}-${index}`}
                                                    >
                                                        <b>{item.qty}×</b>{" "}
                                                        {item.name}
                                                    </span>
                                                ))}
                                            {order.items.length > 3 && (
                                                <small>
                                                    +{order.items.length - 3} more
                                                </small>
                                            )}
                                        </div>
                                    </td>
                                    <td>
                                        <strong>{peso(order.total)}</strong>
                                        <small>
                                            {getPaymentMethodLabel(
                                                order.paymentMethod,
                                            )}
                                            {" · "}
                                            {getPaymentStatusLabel(
                                                order.paymentStatus,
                                            )}
                                        </small>
                                    </td>
                                    <td>
                                        <span className={styles.alertStatus}>
                                            <i className="fa-solid fa-envelope"></i>
                                            {order.emailStatus}
                                        </span>
                                    </td>
                                    <td>
                                        <StatusBadge status={order.status} />
                                    </td>
                                    <td className={styles.actionCell}>
                                        <button
                                            type="button"
                                            className={styles.manageButton}
                                            onClick={() => {
                                                setSelectedOrder(order);
                                                setCancelReason("");
                                                setCashReceived("");
                                                setActionError("");
                                            }}
                                        >
                                            Manage
                                        </button>
                                    </td>
                                </tr>
                            ))}
                            {!loading && filteredOrders.length === 0 && (
                                <tr>
                                    <td
                                        colSpan="8"
                                        className={styles.emptyTable}
                                    >
                                        <i className="fa-solid fa-receipt"></i>
                                        <strong>No matching orders</strong>
                                        <span>
                                            Adjust the search or clear the
                                            filters.
                                        </span>
                                    </td>
                                </tr>
                            )}
                        </tbody>
                    </table>
                </div>
                {!loading && filteredOrders.length > 0 && (
                    <div className={styles.pagination}>
                        <span>
                            Page {currentOrderPage} of {orderPageCount}
                        </span>
                        <div>
                            <button
                                type="button"
                                onClick={() =>
                                    setOrderPage(
                                        Math.max(1, currentOrderPage - 1),
                                    )
                                }
                                disabled={currentOrderPage === 1}
                            >
                                <i className="fa-solid fa-chevron-left"></i>
                                Previous
                            </button>
                            <button
                                type="button"
                                onClick={() =>
                                    setOrderPage(
                                        Math.min(
                                            orderPageCount,
                                            currentOrderPage + 1,
                                        ),
                                    )
                                }
                                disabled={currentOrderPage === orderPageCount}
                            >
                                Next
                                <i className="fa-solid fa-chevron-right"></i>
                            </button>
                        </div>
                    </div>
                )}
            </section>

            {currentModalOrder && (
                <div
                    className={styles.modalBackdrop}
                    role="presentation"
                    onMouseDown={(event) => {
                        if (event.target === event.currentTarget) {
                            setSelectedOrder(null);
                        }
                    }}
                >
                    <section
                        className={styles.modalBox}
                        role="dialog"
                        aria-modal="true"
                        aria-labelledby="manage-order-title"
                    >
                        <header className={styles.modalHeader}>
                            <div>
                                <span className={styles.eyebrow}>
                                    {currentModalOrder.diningMode}
                                </span>
                                <h2 id="manage-order-title">
                                    Order {currentModalOrder.id}
                                </h2>
                                <small>
                                    {currentModalOrder.date} at{" "}
                                    {currentModalOrder.timeReceived}
                                </small>
                            </div>
                            <button
                                type="button"
                                className="btn-close"
                                aria-label="Close order details"
                                onClick={() => setSelectedOrder(null)}
                            ></button>
                        </header>

                        <div className={styles.modalStatusRow}>
                            <StatusBadge status={currentModalOrder.status} />
                            <span>
                                {getPaymentStatusLabel(
                                    currentModalOrder.paymentStatus,
                                )}
                            </span>
                        </div>

                        <div className={styles.customerGrid}>
                            <div>
                                <small>Customer</small>
                                <strong>{currentModalOrder.customerName}</strong>
                            </div>
                            <div>
                                <small>Mobile</small>
                                <strong>
                                    {currentModalOrder.customerPhone ||
                                        "Not provided"}
                                </strong>
                            </div>
                            <div>
                                <small>Email</small>
                                <strong>
                                    {currentModalOrder.customerEmail ||
                                        "Not provided"}
                                </strong>
                            </div>
                            <div>
                                <small>Payment method</small>
                                <strong>
                                    {getPaymentMethodLabel(
                                        currentModalOrder.paymentMethod,
                                    )}
                                </strong>
                            </div>
                        </div>

                        <div className={styles.receiptItems}>
                            {currentModalOrder.items.map((item, index) => (
                                <div key={`${item.name}-${index}`}>
                                    <span>
                                        <b>{item.qty}×</b> {item.name}
                                        {item.notes && (
                                            <small>{item.notes}</small>
                                        )}
                                    </span>
                                    <strong>
                                        {peso(item.unitPrice * item.qty)}
                                    </strong>
                                </div>
                            ))}
                            <div className={styles.receiptTotal}>
                                <span>Total amount</span>
                                <strong>{peso(currentModalOrder.total)}</strong>
                            </div>
                        </div>

                        {currentModalOrder.cancelReason && (
                            <div className={styles.cancelNote}>
                                <strong>Cancel / refund note</strong>
                                <span>{currentModalOrder.cancelReason}</span>
                            </div>
                        )}

                        {actionError && (
                            <div className="alert alert-danger py-2 small">
                                {actionError}
                            </div>
                        )}

                        {currentModalOrder.paymentStatus ===
                            "Pending Payment" && (
                            <div className={styles.paymentPanel}>
                                <div>
                                    <strong>Payment is awaiting confirmation</strong>
                                    <span>
                                        Confirm only after the customer has paid.
                                    </span>
                                </div>
                                {currentModalOrder.paymentMethod === "Cash" && (
                                    <label>
                                        Cash received (₱)
                                        <input
                                            type="number"
                                            min={currentModalOrder.total}
                                            step="0.01"
                                            value={cashReceived}
                                            onChange={(event) =>
                                                setCashReceived(
                                                    event.target.value,
                                                )
                                            }
                                            {...numericInputProps()}
                                        />
                                    </label>
                                )}
                                <button
                                    type="button"
                                    className={styles.confirmButton}
                                    disabled={
                                        actionBusy === "payment" ||
                                        !currentModalOrder.paymentId
                                    }
                                    onClick={() =>
                                        handleConfirmPayment(currentModalOrder)
                                    }
                                >
                                    {actionBusy === "payment"
                                        ? "Confirming…"
                                        : "Confirm payment received"}
                                </button>
                            </div>
                        )}

                        <div className={styles.progressPanel}>
                            <div className={styles.sectionLabel}>
                                <span>Order progress</span>
                                <small>
                                    Only the valid next step is available.
                                </small>
                            </div>
                            {nextOrderStatuses(currentModalOrder.status).length >
                            0 ? (
                                <div className={styles.progressActions}>
                                    {nextOrderStatuses(
                                        currentModalOrder.status,
                                    ).map((status) => (
                                        <button
                                            key={status}
                                            type="button"
                                            disabled={Boolean(actionBusy)}
                                            onClick={() =>
                                                handleStatusChange(
                                                    currentModalOrder.id,
                                                    status,
                                                )
                                            }
                                        >
                                            {actionBusy === status
                                                ? "Updating…"
                                                : `Mark ${status}`}
                                        </button>
                                    ))}
                                </div>
                            ) : (
                                <p className={styles.progressHint}>
                                    {currentModalOrder.status ===
                                    "Pending Payment"
                                        ? "Confirm payment to move this order into preparation."
                                        : "This order has no further progress steps."}
                                </p>
                            )}
                        </div>

                        {!["Completed", "Cancelled"].includes(
                            currentModalOrder.status,
                        ) && (
                            <div className={styles.cancelPanel}>
                                <div className={styles.sectionLabel}>
                                    <span>Cancel order</span>
                                    <small>
                                        Paid orders are refunded and stock is
                                        restored.
                                    </small>
                                </div>
                                <div className={styles.cancelActions}>
                                    <input
                                        type="text"
                                        placeholder="Reason for cancellation"
                                        value={cancelReason}
                                        onChange={(event) =>
                                            setCancelReason(event.target.value)
                                        }
                                    />
                                    <button
                                        type="button"
                                        disabled={Boolean(actionBusy)}
                                        onClick={() =>
                                            handleCancelOrder(
                                                currentModalOrder.id,
                                            )
                                        }
                                    >
                                        {actionBusy === "cancel"
                                            ? "Cancelling…"
                                            : "Cancel & refund"}
                                    </button>
                                </div>
                            </div>
                        )}
                    </section>
                </div>
            )}
        </div>
    );
}
