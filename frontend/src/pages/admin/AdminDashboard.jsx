import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
    getStockBadgeStatus,
    useAdminData,
} from "../../context/AdminDataContext";
import { businessDate, dateOffset } from "../../lib/storeData";
import { getPaymentMethodLabel } from "../../lib/paymentLabels";
import styles from "./AdminDashboard.module.css";

const PERIODS = [
    { label: "7 days", days: 7 },
    { label: "14 days", days: 14 },
    { label: "30 days", days: 30 },
];

const peso = (value) =>
    `₱${Number(value || 0).toLocaleString("en-PH", {
        minimumFractionDigits: 0,
        maximumFractionDigits: 2,
    })}`;

const shortDate = (date) =>
    new Intl.DateTimeFormat("en-PH", {
        timeZone: "Asia/Manila",
        month: "short",
        day: "numeric",
    }).format(new Date(`${date}T00:00:00Z`));

function getDaysUntilExpiry(date) {
    if (!date) return null;
    const today = new Date(`${businessDate()}T00:00:00Z`);
    const expiration = new Date(`${date}T00:00:00Z`);
    return Math.ceil((expiration.getTime() - today.getTime()) / 86400000);
}

function StatusBadge({ status }) {
    const className = {
        "Pending Payment": styles.statusPending,
        Preparing: styles.statusPreparing,
        Ready: styles.statusReady,
        Completed: styles.statusCompleted,
        Cancelled: styles.statusCancelled,
    }[status];

    return (
        <span className={`${styles.statusBadge} ${className || ""}`}>
            {status}
        </span>
    );
}

export default function AdminDashboard() {
    const {
        orders,
        activeOrdersCount,
        ingredients,
        menuWithStock,
        dailyProducts,
        salesTrend,
        todayTransactions,
        loading,
        refreshData,
    } = useAdminData();

    const [periodDays, setPeriodDays] = useState(7);
    const [selectedSalesDate, setSelectedSalesDate] = useState("");
    const [category, setCategory] = useState("All");
    const [refreshing, setRefreshing] = useState(false);

    const today = businessDate();
    const yesterday = dateOffset(today, -1);
    const todaySalesPoint = salesTrend.find((point) => point.date === today);
    const yesterdaySales =
        salesTrend.find((point) => point.date === yesterday)?.sales || 0;
    const todaySales = todaySalesPoint?.sales || 0;
    const completedOrdersToday = todaySalesPoint?.orders || 0;
    const averageTicket =
        completedOrdersToday > 0 ? todaySales / completedOrdersToday : 0;
    const salesChange =
        yesterdaySales > 0
            ? ((todaySales - yesterdaySales) / yesterdaySales) * 100
            : null;

    const stockAlerts = useMemo(
        () =>
            ingredients
                .filter((item) => getStockBadgeStatus(item) !== "In Stock")
                .sort((first, second) => {
                    const firstOut = first.quantity <= 0 ? 0 : 1;
                    const secondOut = second.quantity <= 0 ? 0 : 1;
                    if (firstOut !== secondOut) return firstOut - secondOut;
                    const firstExpiry = getDaysUntilExpiry(first.expirationDate);
                    const secondExpiry = getDaysUntilExpiry(second.expirationDate);
                    if (firstExpiry !== null && secondExpiry !== null) {
                        return firstExpiry - secondExpiry;
                    }
                    if (firstExpiry !== null) return -1;
                    if (secondExpiry !== null) return 1;
                    return first.quantity - second.quantity;
                }),
        [ingredients],
    );

    const unavailableMenuItems = useMemo(
        () => menuWithStock.filter((item) => item.active && !item.inStock),
        [menuWithStock],
    );

    const salesSeries = useMemo(() => {
        const byDate = new Map(
            salesTrend.map((point) => [point.date, point]),
        );
        return Array.from({ length: periodDays }, (_, index) => {
            const date = dateOffset(today, index - periodDays + 1);
            const point = byDate.get(date);
            return {
                date,
                sales: point?.sales || 0,
                orders: point?.orders || 0,
            };
        });
    }, [periodDays, salesTrend, today]);

    const periodSales = salesSeries.reduce(
        (total, point) => total + point.sales,
        0,
    );
    const periodOrders = salesSeries.reduce(
        (total, point) => total + point.orders,
        0,
    );
    const maxSales = Math.max(1, ...salesSeries.map((point) => point.sales));
    const chartWidth = 760;
    const chartHeight = 250;
    const chartPadding = { left: 54, right: 18, top: 22, bottom: 38 };
    const plotWidth = chartWidth - chartPadding.left - chartPadding.right;
    const plotHeight = chartHeight - chartPadding.top - chartPadding.bottom;
    const chartPoints = salesSeries.map((point, index) => ({
        ...point,
        x:
            chartPadding.left +
            (salesSeries.length === 1
                ? plotWidth / 2
                : (index / (salesSeries.length - 1)) * plotWidth),
        y:
            chartPadding.top +
            (1 - point.sales / maxSales) * plotHeight,
    }));
    const linePath = chartPoints
        .map(
            (point, index) =>
                `${index === 0 ? "M" : "L"} ${point.x} ${point.y}`,
        )
        .join(" ");
    const areaPath =
        chartPoints.length > 0
            ? [
                  `M ${chartPoints[0].x} ${chartHeight - chartPadding.bottom}`,
                  ...chartPoints.map((point) => `L ${point.x} ${point.y}`),
                  `L ${chartPoints.at(-1).x} ${chartHeight - chartPadding.bottom}`,
                  "Z",
              ].join(" ")
            : "";
    const selectedSalesPoint =
        chartPoints.find((point) => point.date === selectedSalesDate) ||
        chartPoints.at(-1);

    const orderStatusCounts = useMemo(() => {
        const initial = {
            "Pending Payment": 0,
            Preparing: 0,
            Ready: 0,
            Completed: 0,
            Cancelled: 0,
        };
        orders
            .filter((order) => order.date === today)
            .forEach((order) => {
                if (order.status in initial) initial[order.status] += 1;
            });
        return initial;
    }, [orders, today]);
    const todayOrderCount = Object.values(orderStatusCounts).reduce(
        (sum, count) => sum + count,
        0,
    );
    const activeStatusCounts = useMemo(
        () =>
            orders.reduce(
                (counts, order) => {
                    if (order.status === "Preparing") counts.preparing += 1;
                    if (order.status === "Ready") counts.ready += 1;
                    return counts;
                },
                { preparing: 0, ready: 0 },
            ),
        [orders],
    );
    const fulfillmentTotal = Math.max(1, todayOrderCount);
    const pendingPaymentCount = orderStatusCounts["Pending Payment"];
    const orderDistribution = [
        {
            label: "Pending",
            count: pendingPaymentCount,
            color: "#6b7280",
        },
        {
            label: "Preparing",
            count: orderStatusCounts.Preparing,
            color: "#e6a82e",
        },
        {
            label: "Ready",
            count: orderStatusCounts.Ready,
            color: "#4285a5",
        },
        {
            label: "Completed",
            count: orderStatusCounts.Completed,
            color: "#477a56",
        },
        {
            label: "Cancelled",
            count: orderStatusCounts.Cancelled,
            color: "#c94332",
        },
    ];
    let donutCursor = 0;
    const donutSegments = orderDistribution
        .map((item) => {
            const start = donutCursor;
            donutCursor += (item.count / fulfillmentTotal) * 100;
            return `${item.color} ${start}% ${donutCursor}%`;
        })
        .join(", ");

    const paymentMix = useMemo(() => {
        return todayTransactions.reduce(
            (result, transaction) => {
                const isCash = transaction.paymentMethod === "Cash";
                const key = isCash ? "cash" : "online";
                result[key].amount += transaction.amount;
                result[key].count += 1;
                return result;
            },
            {
                cash: { amount: 0, count: 0 },
                online: { amount: 0, count: 0 },
            },
        );
    }, [todayTransactions]);
    const settledTotal = paymentMix.cash.amount + paymentMix.online.amount;
    const paymentDenominator = Math.max(1, settledTotal);

    const categories = useMemo(
        () => [
            "All",
            ...new Set(
                dailyProducts.map((item) => item.category).filter(Boolean),
            ),
        ],
        [dailyProducts],
    );
    const topProducts = useMemo(
        () =>
            dailyProducts
                .filter(
                    (item) => category === "All" || item.category === category,
                )
                .sort((first, second) => second.sold - first.sold)
                .slice(0, 6),
        [category, dailyProducts],
    );
    const maxProductSales = Math.max(
        1,
        ...topProducts.map((item) => item.sold),
    );

    const recentOrders = useMemo(
        () =>
            [...orders]
                .filter(
                    (order) =>
                        order.status !== "Completed" &&
                        order.status !== "Cancelled",
                )
                .concat(
                    orders.filter(
                        (order) =>
                            order.status === "Completed" ||
                            order.status === "Cancelled",
                    ),
                )
                .slice(0, 5),
        [orders],
    );

    const handleRefresh = async () => {
        setRefreshing(true);
        try {
            await refreshData({ silent: true });
        } finally {
            setRefreshing(false);
        }
    };

    if (loading) {
        return (
            <div className={styles.loadingState} aria-live="polite">
                <span className={styles.loadingSpinner}></span>
                <strong>Loading store dashboard</strong>
                <span>Syncing sales, orders, and inventory…</span>
            </div>
        );
    }

    return (
        <div className={styles.dashboard}>
            <header className={styles.pageHeader}>
                <div>
                    <div className={styles.eyebrow}>Store command center</div>
                    <h1 className={styles.pageTitle}>ADMIN DASHBOARD</h1>
                    <p className={styles.pageSubtitle}>
                        Live performance and the operational items that need
                        your attention.
                    </p>
                </div>
                <div className={styles.headerActions}>
                    <button
                        type="button"
                        className={styles.refreshButton}
                        onClick={handleRefresh}
                        disabled={refreshing}
                    >
                        <i
                            className={`fa-solid fa-rotate ${
                                refreshing ? "fa-spin" : ""
                            }`}
                        ></i>
                        {refreshing ? "Refreshing" : "Refresh"}
                    </button>
                    <Link to="/admin/orders" className={styles.primaryButton}>
                        <i className="fa-solid fa-bag-shopping"></i>
                        Manage orders
                    </Link>
                </div>
            </header>

            <section className={styles.kpiGrid} aria-label="Today's summary">
                <article className={`${styles.kpiCard} ${styles.revenueCard}`}>
                    <div className={styles.kpiHeading}>
                        <span>Today's net sales</span>
                        <span className={styles.kpiIcon}>
                            <i className="fa-solid fa-peso-sign"></i>
                        </span>
                    </div>
                    <strong className={styles.kpiValue}>
                        {peso(todaySales)}
                    </strong>
                    <div className={styles.kpiFoot}>
                        {salesChange === null ? (
                            <span>No comparable sales yesterday</span>
                        ) : (
                            <span
                                className={
                                    salesChange >= 0
                                        ? styles.positive
                                        : styles.negative
                                }
                            >
                                <i
                                    className={`fa-solid ${
                                        salesChange >= 0
                                            ? "fa-arrow-trend-up"
                                            : "fa-arrow-trend-down"
                                    }`}
                                ></i>
                                {Math.abs(salesChange).toFixed(1)}%
                            </span>
                        )}
                        <span>vs yesterday</span>
                    </div>
                </article>

                <article className={styles.kpiCard}>
                    <div className={styles.kpiHeading}>
                        <span>Completed orders</span>
                        <span className={`${styles.kpiIcon} ${styles.blueIcon}`}>
                            <i className="fa-solid fa-receipt"></i>
                        </span>
                    </div>
                    <strong className={styles.kpiValue}>
                        {completedOrdersToday}
                    </strong>
                    <div className={styles.kpiFoot}>
                        <span>{pendingPaymentCount} awaiting payment</span>
                    </div>
                </article>

                <article className={styles.kpiCard}>
                    <div className={styles.kpiHeading}>
                        <span>Average ticket</span>
                        <span
                            className={`${styles.kpiIcon} ${styles.greenIcon}`}
                        >
                            <i className="fa-solid fa-basket-shopping"></i>
                        </span>
                    </div>
                    <strong className={styles.kpiValue}>
                        {peso(averageTicket)}
                    </strong>
                    <div className={styles.kpiFoot}>
                        <span>Per completed customer order</span>
                    </div>
                </article>

                <article className={styles.kpiCard}>
                    <div className={styles.kpiHeading}>
                        <span>Active queue</span>
                        <span
                            className={`${styles.kpiIcon} ${styles.orangeIcon}`}
                        >
                            <i className="fa-solid fa-fire-burner"></i>
                        </span>
                    </div>
                    <strong className={styles.kpiValue}>
                        {activeOrdersCount}
                    </strong>
                    <div className={styles.kpiFoot}>
                        <span>{activeStatusCounts.preparing} preparing</span>
                        <span>·</span>
                        <span>{activeStatusCounts.ready} ready</span>
                    </div>
                </article>
            </section>

            <section
                className={styles.attentionStrip}
                aria-label="Operational alerts"
            >
                <Link to="/admin/orders" className={styles.attentionItem}>
                    <span className={styles.attentionIcon}>
                        <i className="fa-solid fa-clock"></i>
                    </span>
                    <span>
                        <strong>{pendingPaymentCount}</strong>
                        <small>payments waiting</small>
                    </span>
                </Link>
                <Link to="/admin/inventory" className={styles.attentionItem}>
                    <span className={`${styles.attentionIcon} ${styles.dangerIcon}`}>
                        <i className="fa-solid fa-boxes-stacked"></i>
                    </span>
                    <span>
                        <strong>{stockAlerts.length}</strong>
                        <small>ingredient alerts</small>
                    </span>
                </Link>
                <Link
                    to="/admin/menu-recipes"
                    className={styles.attentionItem}
                >
                    <span
                        className={`${styles.attentionIcon} ${styles.warningIcon}`}
                    >
                        <i className="fa-solid fa-utensils"></i>
                    </span>
                    <span>
                        <strong>{unavailableMenuItems.length}</strong>
                        <small>menu items unavailable</small>
                    </span>
                </Link>
                <Link
                    to="/admin/transactions"
                    className={styles.attentionItem}
                >
                    <span
                        className={`${styles.attentionIcon} ${styles.successIcon}`}
                    >
                        <i className="fa-solid fa-wallet"></i>
                    </span>
                    <span>
                        <strong>{todayTransactions.length}</strong>
                        <small>completed orders paid today</small>
                    </span>
                </Link>
            </section>

            <section className={styles.analyticsGrid}>
                <article className={`${styles.panel} ${styles.salesPanel}`}>
                    <div className={styles.panelHeader}>
                        <div>
                            <h2>Sales performance</h2>
                            <p>
                                Completed-order revenue and customer orders by
                                selling date.
                            </p>
                        </div>
                        <div className={styles.periodTabs}>
                            {PERIODS.map((period) => (
                                <button
                                    type="button"
                                    key={period.days}
                                    className={
                                        periodDays === period.days
                                            ? styles.periodActive
                                            : ""
                                    }
                                    onClick={() => {
                                        setPeriodDays(period.days);
                                        setSelectedSalesDate("");
                                    }}
                                >
                                    {period.label}
                                </button>
                            ))}
                        </div>
                    </div>

                    <div className={styles.chartSummary}>
                        <div>
                            <span>Period revenue</span>
                            <strong>{peso(periodSales)}</strong>
                        </div>
                        <div>
                            <span>Completed orders</span>
                            <strong>{periodOrders}</strong>
                        </div>
                        {selectedSalesPoint && (
                            <div className={styles.selectedPoint}>
                                <span>{shortDate(selectedSalesPoint.date)}</span>
                                <strong>
                                    {peso(selectedSalesPoint.sales)}
                                </strong>
                                <small>
                                    {selectedSalesPoint.orders} completed orders
                                </small>
                            </div>
                        )}
                    </div>

                    <div className={styles.chartWrap}>
                        <svg
                            className={styles.salesChart}
                            viewBox={`0 0 ${chartWidth} ${chartHeight}`}
                            role="img"
                            aria-label={`Sales trend for the last ${periodDays} days`}
                        >
                            <defs>
                                <linearGradient
                                    id="dashboard-sales-area"
                                    x1="0"
                                    y1="0"
                                    x2="0"
                                    y2="1"
                                >
                                    <stop offset="0%" stopColor="#e6a82e" stopOpacity="0.42" />
                                    <stop offset="100%" stopColor="#e6a82e" stopOpacity="0.03" />
                                </linearGradient>
                            </defs>
                            {[0, 0.5, 1].map((ratio) => {
                                const y =
                                    chartPadding.top + ratio * plotHeight;
                                const value = maxSales * (1 - ratio);
                                return (
                                    <g key={ratio}>
                                        <line
                                            x1={chartPadding.left}
                                            x2={chartWidth - chartPadding.right}
                                            y1={y}
                                            y2={y}
                                            className={styles.chartGridLine}
                                        />
                                        <text
                                            x={chartPadding.left - 9}
                                            y={y + 4}
                                            className={styles.chartAxisLabel}
                                            textAnchor="end"
                                        >
                                            {value >= 1000
                                                ? `${(value / 1000).toFixed(
                                                      value % 1000 === 0
                                                          ? 0
                                                          : 1,
                                                  )}k`
                                                : Math.round(value)}
                                        </text>
                                    </g>
                                );
                            })}
                            {areaPath && (
                                <path
                                    d={areaPath}
                                    fill="url(#dashboard-sales-area)"
                                />
                            )}
                            <path d={linePath} className={styles.chartLine} />
                            {chartPoints.map((point, index) => (
                                <g key={point.date}>
                                    <circle
                                        cx={point.x}
                                        cy={point.y}
                                        r={
                                            selectedSalesPoint?.date ===
                                            point.date
                                                ? 6
                                                : 4
                                        }
                                        className={styles.chartPoint}
                                    />
                                    <circle
                                        cx={point.x}
                                        cy={point.y}
                                        r="14"
                                        className={styles.chartHitTarget}
                                        role="button"
                                        tabIndex="0"
                                        aria-label={`${shortDate(point.date)}: ${peso(
                                            point.sales,
                                        )}, ${point.orders} orders`}
                                        onClick={() =>
                                            setSelectedSalesDate(point.date)
                                        }
                                        onFocus={() =>
                                            setSelectedSalesDate(point.date)
                                        }
                                        onKeyDown={(event) => {
                                            if (
                                                event.key === "Enter" ||
                                                event.key === " "
                                            ) {
                                                event.preventDefault();
                                                setSelectedSalesDate(
                                                    point.date,
                                                );
                                            }
                                        }}
                                    />
                                    {(periodDays <= 7 ||
                                        index === 0 ||
                                        index === chartPoints.length - 1 ||
                                        index % Math.ceil(periodDays / 5) ===
                                            0) && (
                                        <text
                                            x={point.x}
                                            y={chartHeight - 12}
                                            className={styles.chartDateLabel}
                                            textAnchor="middle"
                                        >
                                            {shortDate(point.date)}
                                        </text>
                                    )}
                                </g>
                            ))}
                        </svg>
                    </div>
                </article>

                <article className={styles.panel}>
                    <div className={styles.panelHeader}>
                        <div>
                            <h2>Order flow today</h2>
                            <p>Where today's orders are in the kitchen queue.</p>
                        </div>
                    </div>
                    <div className={styles.flowChart}>
                        <div
                            className={styles.donut}
                            style={{
                                background: todayOrderCount
                                    ? `conic-gradient(${donutSegments})`
                                    : "#eae5db",
                            }}
                        >
                            <div className={styles.donutCenter}>
                                <strong>{todayOrderCount}</strong>
                                <span>orders</span>
                            </div>
                        </div>
                        <div className={styles.flowLegend}>
                            {orderDistribution.map((item) => (
                                <div key={item.label}>
                                    <span
                                        className={styles.legendDot}
                                        style={{ backgroundColor: item.color }}
                                    ></span>
                                    <span>{item.label}</span>
                                    <strong>{item.count}</strong>
                                </div>
                            ))}
                        </div>
                    </div>
                    <Link
                        to="/admin/orders"
                        className={styles.panelLink}
                    >
                        Open order management
                        <i className="fa-solid fa-arrow-right"></i>
                    </Link>
                </article>
            </section>

            <section className={styles.operationsGrid}>
                <article className={`${styles.panel} ${styles.recentPanel}`}>
                    <div className={styles.panelHeader}>
                        <div>
                            <h2>Recent orders</h2>
                            <p>Active tickets first, followed by the latest completed orders.</p>
                        </div>
                        <Link to="/admin/orders" className={styles.textLink}>
                            View all
                        </Link>
                    </div>
                    <div className={styles.orderTableWrap}>
                        <table className={styles.orderTable}>
                            <thead>
                                <tr>
                                    <th>Order</th>
                                    <th>Customer</th>
                                    <th>Items</th>
                                    <th>Payment</th>
                                    <th>Status</th>
                                </tr>
                            </thead>
                            <tbody>
                                {recentOrders.map((order) => (
                                    <tr key={order.id}>
                                        <td>
                                            <strong>{order.id}</strong>
                                            <small>{order.timeReceived}</small>
                                        </td>
                                        <td>{order.customerName}</td>
                                        <td>
                                            <span className={styles.itemsPreview}>
                                                {order.items
                                                    .map(
                                                        (item) =>
                                                            `${item.qty}× ${item.name}`,
                                                    )
                                                    .join(", ")}
                                            </span>
                                        </td>
                                        <td>
                                            <strong>{peso(order.total)}</strong>
                                            <small>
                                                {getPaymentMethodLabel(
                                                    order.paymentMethod,
                                                )}
                                            </small>
                                        </td>
                                        <td>
                                            <StatusBadge
                                                status={order.status}
                                            />
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                        {recentOrders.length === 0 && (
                            <div className={styles.emptyState}>
                                No orders have been recorded yet.
                            </div>
                        )}
                    </div>
                </article>

                <article className={styles.panel}>
                    <div className={styles.panelHeader}>
                        <div>
                            <h2>Payment mix</h2>
                            <p>Today's completed revenue by tender type.</p>
                        </div>
                    </div>
                    <div className={styles.paymentTotal}>
                        <span>Total settled</span>
                        <strong>{peso(settledTotal)}</strong>
                    </div>
                    <div className={styles.paymentBar} aria-label="Payment method split">
                        <span
                            className={styles.cashBar}
                            style={{
                                width: `${
                                    (paymentMix.cash.amount /
                                        paymentDenominator) *
                                    100
                                }%`,
                            }}
                        ></span>
                        <span
                            className={styles.onlineBar}
                            style={{
                                width: `${
                                    (paymentMix.online.amount /
                                        paymentDenominator) *
                                    100
                                }%`,
                            }}
                        ></span>
                    </div>
                    <div className={styles.paymentLegend}>
                        <div>
                            <span className={styles.legendDot} style={{ backgroundColor: "#202020" }}></span>
                            <span>Cash</span>
                            <strong>{peso(paymentMix.cash.amount)}</strong>
                            <small>{paymentMix.cash.count} payments</small>
                        </div>
                        <div>
                            <span className={styles.legendDot} style={{ backgroundColor: "#e6a82e" }}></span>
                            <span>Online</span>
                            <strong>{peso(paymentMix.online.amount)}</strong>
                            <small>{paymentMix.online.count} payments</small>
                        </div>
                    </div>
                    <Link
                        to="/admin/transactions"
                        className={styles.panelLink}
                    >
                        Review transactions
                        <i className="fa-solid fa-arrow-right"></i>
                    </Link>
                </article>
            </section>

            <section className={styles.bottomGrid}>
                <article className={styles.panel}>
                    <div className={styles.panelHeader}>
                        <div>
                            <h2>Today's best sellers</h2>
                            <p>Menu items ranked by units sold.</p>
                        </div>
                        <select
                            className={styles.categorySelect}
                            value={category}
                            onChange={(event) =>
                                setCategory(event.target.value)
                            }
                            aria-label="Filter top-selling items by category"
                        >
                            {categories.map((option) => (
                                <option key={option} value={option}>
                                    {option === "All"
                                        ? "All categories"
                                        : option}
                                </option>
                            ))}
                        </select>
                    </div>
                    <div className={styles.productList}>
                        {topProducts.map((item, index) => (
                            <div className={styles.productRow} key={item.id}>
                                <span className={styles.productRank}>
                                    {index + 1}
                                </span>
                                <div className={styles.productInfo}>
                                    <div>
                                        <strong>{item.name}</strong>
                                        <span>{peso(item.revenue)}</span>
                                    </div>
                                    <div className={styles.productTrack}>
                                        <span
                                            style={{
                                                width: `${
                                                    (item.sold /
                                                        maxProductSales) *
                                                    100
                                                }%`,
                                            }}
                                        ></span>
                                    </div>
                                </div>
                                <strong className={styles.productCount}>
                                    {item.sold}
                                    <small>sold</small>
                                </strong>
                            </div>
                        ))}
                        {topProducts.length === 0 && (
                            <div className={styles.emptyState}>
                                No completed product sales for this selection.
                            </div>
                        )}
                    </div>
                </article>

                <article className={`${styles.panel} ${styles.stockPanel}`}>
                    <div className={styles.panelHeader}>
                        <div>
                            <h2>Inventory risks</h2>
                            <p>Prioritized by stockout and expiration date.</p>
                        </div>
                        <Link to="/admin/inventory" className={styles.textLink}>
                            Open inventory
                        </Link>
                    </div>
                    <div className={styles.stockList}>
                        {stockAlerts.slice(0, 6).map((item) => {
                            const status = getStockBadgeStatus(item);
                            const daysLeft = getDaysUntilExpiry(
                                item.expirationDate,
                            );
                            return (
                                <div className={styles.stockRow} key={item.id}>
                                    <span
                                        className={`${styles.stockIcon} ${
                                            status === "Out of Stock"
                                                ? styles.stockDanger
                                                : styles.stockWarning
                                        }`}
                                    >
                                        <i
                                            className={`fa-solid ${
                                                status === "Out of Stock"
                                                    ? "fa-circle-xmark"
                                                    : "fa-triangle-exclamation"
                                            }`}
                                        ></i>
                                    </span>
                                    <div>
                                        <strong>{item.name}</strong>
                                        <small>
                                            {item.quantity} {item.unit} remaining
                                            {item.expirationDate
                                                ? ` · ${shortDate(
                                                      item.expirationDate,
                                                  )} expiry${
                                                      daysLeft !== null &&
                                                      daysLeft < 0
                                                          ? " (overdue)"
                                                          : ""
                                                  }`
                                                : ""}
                                        </small>
                                    </div>
                                    <span
                                        className={`${styles.stockBadge} ${
                                            status === "Out of Stock"
                                                ? styles.stockBadgeDanger
                                                : styles.stockBadgeWarning
                                        }`}
                                    >
                                        {status}
                                    </span>
                                </div>
                            );
                        })}
                        {stockAlerts.length === 0 && (
                            <div className={styles.allClear}>
                                <i className="fa-solid fa-circle-check"></i>
                                <strong>Inventory is looking healthy</strong>
                                <span>No low-stock or expiring ingredients.</span>
                            </div>
                        )}
                    </div>
                </article>
            </section>
        </div>
    );
}
