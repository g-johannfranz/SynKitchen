import { useMemo, useState } from "react";
import { useAdminData } from "../../context/AdminDataContext";
import {
    getPaymentMethodLabel,
    getPaymentStatusLabel,
} from "../../lib/paymentLabels";
import styles from "./AdminTransactions.module.css";

const PAGE_SIZE = 10;

function getStatusBadgeClass(status) {
    if (status === "Completed" || status === "Paid") return "bg-success";
    if (status === "Cancelled" || status === "Refunded" || status === "Failed") {
        return "bg-danger";
    }
    return "bg-secondary";
}

export default function AdminTransactions() {
    const { transactions, salesTrend } = useAdminData();

    const [searchQuery, setSearchQuery] = useState("");
    const [methodFilter, setMethodFilter] = useState("All");
    const [statusFilter, setStatusFilter] = useState("All");
    const [dateFilter, setDateFilter] = useState("");
    const [selectedReceipt, setSelectedReceipt] = useState(null);
    const [selectedSalesDate, setSelectedSalesDate] = useState("");
    const [page, setPage] = useState(1);

    const filteredTransactions = useMemo(() => {
        return transactions.filter((txn) => {
            const matchesMethod =
                methodFilter === "All" || txn.paymentMethod === methodFilter;
            const matchesStatus =
                statusFilter === "All" || txn.paymentStatus === statusFilter;
            const matchesDate = !dateFilter || txn.date === dateFilter;
            const q = searchQuery.toLowerCase();
            const matchesSearch =
                txn.id.toLowerCase().includes(q) ||
                txn.orderId.toLowerCase().includes(q) ||
                (txn.paymentReference || "").toLowerCase().includes(q);
            return (
                matchesMethod && matchesStatus && matchesDate && matchesSearch
            );
        });
    }, [transactions, searchQuery, methodFilter, statusFilter, dateFilter]);

    const pageCount = Math.max(1, Math.ceil(filteredTransactions.length / PAGE_SIZE));
    const currentPage = Math.min(page, pageCount);
    const pageStart = (currentPage - 1) * PAGE_SIZE;
    const visibleTransactions = filteredTransactions.slice(
        pageStart,
        pageStart + PAGE_SIZE,
    );

    const shiftTotals = useMemo(() => {
        const completed = filteredTransactions.filter(
            (transaction) =>
                transaction.paymentStatus === "Paid" &&
                transaction.orderStatus === "Completed",
        );
        const cashTotal = completed
            .filter((t) => t.paymentMethod === "Cash")
            .reduce((sum, t) => sum + t.amount, 0);
        const onlinePaymentTotal = completed
            .filter((t) => t.paymentMethod === "Online Payment")
            .reduce((sum, t) => sum + t.amount, 0);

        return {
            completedCount: completed.length,
            cashTotal,
            onlinePaymentTotal,
            combinedTotal: cashTotal + onlinePaymentTotal,
        };
    }, [filteredTransactions]);

    const dailySales = useMemo(
        () =>
            salesTrend
                .filter((point) => point.sales > 0)
                .map((point) => ({ date: point.date, sales: point.sales })),
        [salesTrend],
    );

    const chartWidth = 1000;
    const chartHeight = 180;
    const chartPadding = { left: 42, right: 24, top: 22, bottom: 32 };
    const plotWidth = chartWidth - chartPadding.left - chartPadding.right;
    const plotHeight = chartHeight - chartPadding.top - chartPadding.bottom;
    const maxDailySales = Math.max(
        1,
        ...dailySales.map((point) => point.sales),
    );
    const totalSales = dailySales.reduce((sum, point) => sum + point.sales, 0);
    const firstSellingDateSales = dailySales[0]?.sales || 0;
    const lastSellingDateSales =
        dailySales[dailySales.length - 1]?.sales || 0;
    const salesTrendPercent =
        firstSellingDateSales > 0
            ? ((lastSellingDateSales - firstSellingDateSales) /
                  firstSellingDateSales) *
              100
            : 0;
    const selectedSalesPoint =
        dailySales.find((point) => point.date === selectedSalesDate) ||
        dailySales[dailySales.length - 1];
    const chartPoints = dailySales.map((point, index) => {
        const x =
            dailySales.length === 1
                ? chartPadding.left + plotWidth / 2
                : chartPadding.left +
                  (index / (dailySales.length - 1)) * plotWidth;
        const y =
            chartPadding.top +
            (1 - point.sales / maxDailySales) * plotHeight;
        return { ...point, x, y };
    });
    const meanSales =
        dailySales.reduce((sum, point) => sum + point.sales, 0) /
        Math.max(1, dailySales.length);
    const meanIndex = (dailySales.length - 1) / 2;
    const slopeDenominator = dailySales.reduce(
        (sum, _point, index) => sum + (index - meanIndex) ** 2,
        0,
    );
    const trendSlope =
        slopeDenominator > 0
            ? dailySales.reduce(
                  (sum, point, index) =>
                      sum +
                      (index - meanIndex) * (point.sales - meanSales),
                  0,
              ) / slopeDenominator
            : 0;
    const trendlinePoints = chartPoints.map((point, index) => ({
        x: point.x,
        y:
            chartPadding.top +
            (1 -
                Math.max(
                    0,
                    meanSales + trendSlope * (index - meanIndex),
                ) /
                    maxDailySales) *
                plotHeight,
    }));
    const areaPath =
        chartPoints.length > 1
            ? [
                  `M ${chartPoints[0].x} ${chartHeight - chartPadding.bottom}`,
                  ...chartPoints.map((point) => `L ${point.x} ${point.y}`),
                  `L ${chartPoints[chartPoints.length - 1].x} ${chartHeight - chartPadding.bottom}`,
                  "Z",
              ].join(" ")
            : "";
    const dateLabel = (date, options) =>
        new Intl.DateTimeFormat("en-PH", options).format(
            new Date(`${date}T00:00:00Z`),
        );

    return (
        <div>
            <div className="mb-3">
                <h1 className={styles.pageTitle}>TRANSACTIONS</h1>
                <p className="text-muted small mb-0">
                    Review completed cash and online payments and customer
                    receipt alerts.
                </p>
            </div>

            <div className="row g-3 mb-4">
                <div className="col-6 col-xl-3">
                    <div className={styles.kpiCard}>
                        <div className="small text-muted fw-semibold">
                            Completed Orders
                        </div>
                        <div className={styles.kpiValue}>
                            {shiftTotals.completedCount}
                        </div>
                    </div>
                </div>
                <div className="col-6 col-xl-3">
                    <div className={styles.kpiCard}>
                        <div className="small text-muted fw-semibold">
                            Cash Total
                        </div>
                        <div className={styles.kpiValue}>
                            ₱{shiftTotals.cashTotal.toLocaleString()}
                        </div>
                    </div>
                </div>
                <div className="col-6 col-xl-3">
                    <div className={styles.kpiCard}>
                        <div className="small text-muted fw-semibold">
                            Online Payment Total
                        </div>
                        <div className={styles.kpiValue}>
                            ₱{shiftTotals.onlinePaymentTotal.toLocaleString()}
                        </div>
                    </div>
                </div>
                <div className="col-6 col-xl-3">
                    <div
                        className={styles.kpiCard}
                        style={{
                            backgroundColor: "var(--brand-dark)",
                            color: "var(--brand-bg)",
                        }}
                    >
                        <div className="small opacity-75 fw-semibold">
                            Combined Total
                        </div>
                        <div
                            className={styles.kpiValue}
                            style={{ color: "var(--brand-primary)" }}
                        >
                            ₱{shiftTotals.combinedTotal.toLocaleString()}
                        </div>
                    </div>
                </div>
            </div>

            <section
                className={`${styles.panelCard} ${styles.salesChartCard} mb-4`}
                aria-labelledby="sales-trend-title"
            >
                <div className={styles.chartHeader}>
                    <div>
                        <h2 id="sales-trend-title" className="h5 fw-bold mb-1">
                            Sales Trend Analysis
                        </h2>
                        <small className="text-muted">
                            Completed-order sales on actual selling dates only.
                        </small>
                    </div>
                    {selectedSalesPoint && (
                        <div className={styles.selectedSales}>
                            <span>
                                {dateLabel(selectedSalesPoint.date, {
                                    month: "short",
                                    day: "numeric",
                                    year: "numeric",
                                })}
                            </span>
                            <strong>
                                ₱{selectedSalesPoint.sales.toLocaleString()}
                            </strong>
                        </div>
                    )}
                </div>

                {dailySales.length > 0 ? (
                    <>
                        <div className={styles.trendMetrics}>
                            <div>
                                <span>Total Sales</span>
                                <strong>₱{totalSales.toLocaleString()}</strong>
                            </div>
                            <div>
                                <span>Avg. per Selling Date</span>
                                <strong>
                                    ₱
                                    {Math.round(
                                        totalSales / dailySales.length,
                                    ).toLocaleString()}
                                </strong>
                            </div>
                            <div>
                                <span>Trend from First Selling Date</span>
                                <strong
                                    className={
                                        salesTrendPercent >= 0
                                            ? styles.trendUp
                                            : styles.trendDown
                                    }
                                >
                                    <i
                                        className={`fa-solid ${
                                            salesTrendPercent >= 0
                                                ? "fa-arrow-trend-up"
                                                : "fa-arrow-trend-down"
                                        }`}
                                    ></i>{" "}
                                    {salesTrendPercent >= 0 ? "+" : ""}
                                    {salesTrendPercent.toFixed(1)}%
                                </strong>
                            </div>
                        </div>
                        <div className={styles.salesChartViewport}>
                            <svg
                                className={styles.salesChart}
                                viewBox={`0 0 ${chartWidth} ${chartHeight}`}
                                role="img"
                                aria-label="Sales trend by selling date"
                            >
                                <title>
                                    Sales trend analysis on selling dates only
                                </title>
                                <defs>
                                    <linearGradient
                                        id="sales-area-gradient"
                                        x1="0"
                                        x2="0"
                                        y1="0"
                                        y2="1"
                                    >
                                        <stop
                                            offset="0%"
                                            stopColor="var(--brand-primary)"
                                            stopOpacity="0.35"
                                        />
                                        <stop
                                            offset="100%"
                                            stopColor="var(--brand-primary)"
                                            stopOpacity="0.02"
                                        />
                                    </linearGradient>
                                </defs>
                                {[0, 1, 2, 3].map((line) => {
                                    const y =
                                        chartPadding.top +
                                        (line / 3) * plotHeight;
                                    return (
                                        <line
                                            key={line}
                                            x1={chartPadding.left}
                                            x2={chartWidth - chartPadding.right}
                                            y1={y}
                                            y2={y}
                                            className={styles.chartGridLine}
                                        />
                                    );
                                })}
                                {areaPath && (
                                    <path
                                        d={areaPath}
                                        className={styles.salesArea}
                                    />
                                )}
                                {trendlinePoints.length > 1 && (
                                    <polyline
                                        points={trendlinePoints
                                            .map(
                                                (point) =>
                                                    `${point.x},${point.y}`,
                                            )
                                            .join(" ")}
                                        className={styles.trendline}
                                    />
                                )}
                                {chartPoints.length > 1 ? (
                                    <polyline
                                        points={chartPoints
                                            .map(
                                                (point) =>
                                                    `${point.x},${point.y}`,
                                            )
                                            .join(" ")}
                                        className={styles.salesLine}
                                    />
                                ) : (
                                    <line
                                        x1={chartPoints[0].x - 18}
                                        x2={chartPoints[0].x + 18}
                                        y1={chartPoints[0].y}
                                        y2={chartPoints[0].y}
                                        className={styles.salesLine}
                                    />
                                )}
                                {chartPoints.map((point) => (
                                    <g
                                        key={point.date}
                                        className={styles.salesMarker}
                                        tabIndex={0}
                                        role="button"
                                        aria-pressed={
                                            selectedSalesPoint?.date ===
                                            point.date
                                        }
                                        aria-label={`${dateLabel(
                                            point.date,
                                            {
                                                month: "long",
                                                day: "numeric",
                                                year: "numeric",
                                            },
                                        )}: ₱${point.sales.toLocaleString()}`}
                                        onMouseEnter={() =>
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
                                        onClick={() =>
                                            setSelectedSalesDate(point.date)
                                        }
                                    >
                                        <circle
                                            cx={point.x}
                                            cy={point.y}
                                            r={
                                                selectedSalesPoint?.date ===
                                                point.date
                                                    ? "7"
                                                    : "5"
                                            }
                                            className={styles.salesPoint}
                                        >
                                            <title>
                                                {point.date}: ₱
                                                {point.sales.toLocaleString()}
                                            </title>
                                        </circle>
                                        <text
                                            x={point.x}
                                            y={point.y - 12}
                                            textAnchor="middle"
                                            className={styles.salesValue}
                                        >
                                            ₱{point.sales.toLocaleString()}
                                        </text>
                                        <text
                                            x={point.x}
                                            y={chartHeight - 14}
                                            textAnchor="middle"
                                            className={styles.salesDate}
                                        >
                                            {dateLabel(point.date, {
                                                month: "short",
                                                day: "numeric",
                                            })}
                                        </text>
                                    </g>
                                ))}
                            </svg>
                        </div>
                        <div className={styles.chartLegend}>
                            <span>
                                <i className={styles.legendSales}></i>Daily
                                sales
                            </span>
                            <span>
                                <i className={styles.legendTrend}></i>Trendline
                            </span>
                            <small>
                                Mockup dates show recorded selling days only;
                                closed dates are omitted.
                            </small>
                        </div>
                    </>
                ) : (
                    <div className={styles.emptySalesChart}>
                        No completed-order sales have been recorded.
                    </div>
                )}
            </section>

            <div className={styles.panelCard}>
                <div className="row g-2 mb-3">
                    <div className="col-12 col-md-4">
                        <input
                            type="text"
                            className="form-control form-control-sm"
                            placeholder="Search Order ID, Transaction ID, or payment reference..."
                            value={searchQuery}
                            onChange={(e) => {
                                setSearchQuery(e.target.value);
                                setPage(1);
                            }}
                        />
                    </div>
                    <div className="col-6 col-md-3">
                        <select
                            className="form-select form-select-sm"
                            value={methodFilter}
                            onChange={(e) => {
                                setMethodFilter(e.target.value);
                                setPage(1);
                            }}
                        >
                            <option value="All">All Payment Methods</option>
                            <option value="Cash">Cash</option>
                            <option value="Online Payment">Online Payment</option>
                        </select>
                    </div>
                    <div className="col-6 col-md-2">
                        <select
                            className="form-select form-select-sm"
                            value={statusFilter}
                            onChange={(e) => {
                                setStatusFilter(e.target.value);
                                setPage(1);
                            }}
                        >
                            <option value="All">All Statuses</option>
                            <option value="Paid">Paid</option>
                            <option value="Pending Payment">
                                Pending Payment
                            </option>
                            <option value="Failed">Failed</option>
                            <option value="Refunded">Refunded</option>
                        </select>
                    </div>
                    <div className="col-12 col-md-3">
                        <input
                            type="date"
                            className="form-control form-control-sm"
                            value={dateFilter}
                            onChange={(e) => {
                                setDateFilter(e.target.value);
                                setPage(1);
                            }}
                        />
                    </div>
                </div>

                <div className="table-responsive">
                    <table className="table table-hover align-middle mb-0 bg-white">
                        <thead>
                            <tr>
                                <th>Transaction ID</th>
                                <th>Order ID</th>
                                <th>Date &amp; Time</th>
                                <th>Method</th>
                                <th>Amount</th>
                                <th>Change / Reference</th>
                                <th>Payment Status</th>
                                <th>Order Status</th>
                                <th>Alerts</th>
                                <th>Receipt</th>
                            </tr>
                        </thead>
                        <tbody>
                            {visibleTransactions.map((txn) => (
                                <tr key={txn.id}>
                                    <td className="fw-semibold small">
                                        {txn.id}
                                    </td>
                                    <td className="fw-bold">{txn.orderId}</td>
                                    <td className="small text-muted">
                                        {txn.date} · {txn.time}
                                    </td>
                                    <td>
                                        {getPaymentMethodLabel(
                                            txn.paymentMethod,
                                        )}
                                    </td>
                                    <td className="fw-bold">
                                        ₱{txn.amount.toLocaleString()}
                                    </td>
                                    <td className="small">
                                        {txn.paymentMethod === "Cash"
                                            ? `Change: ₱${txn.changeGiven}`
                                            : txn.paymentReference || "—"}
                                    </td>
                                    <td>
                                        <span
                                            className={`badge ${getStatusBadgeClass(
                                                txn.paymentStatus,
                                            )}`}
                                        >
                                            {getPaymentStatusLabel(
                                                txn.paymentStatus,
                                            )}
                                        </span>
                                    </td>
                                    <td>
                                        <span
                                            className={`badge ${getStatusBadgeClass(
                                                txn.orderStatus,
                                            )}`}
                                        >
                                            {txn.orderStatus || "Unknown"}
                                        </span>
                                    </td>
                                    <td className="small">
                                        <div>Text: {txn.smsStatus}</div>
                                        <div>Email: {txn.emailStatus}</div>
                                    </td>
                                    <td>
                                        <button
                                            type="button"
                                            className="btn btn-sm btn-outline-dark"
                                            onClick={() =>
                                                setSelectedReceipt(txn)
                                            }
                                        >
                                            View Receipt
                                        </button>
                                    </td>
                                </tr>
                            ))}
                            {filteredTransactions.length === 0 && (
                                <tr>
                                    <td
                                        colSpan="10"
                                        className="text-center text-muted py-4"
                                    >
                                        No matching transactions found.
                                    </td>
                                </tr>
                            )}
                        </tbody>
                    </table>
                </div>
                {filteredTransactions.length > 0 && (
                    <div className={styles.pagination}>
                        <span>
                            Showing {pageStart + 1}-
                            {Math.min(
                                pageStart + PAGE_SIZE,
                                filteredTransactions.length,
                            )}{" "}
                            of {filteredTransactions.length}
                        </span>
                        <div>
                            <button
                                type="button"
                                className="btn btn-sm btn-outline-secondary"
                                onClick={() =>
                                    setPage(Math.max(1, currentPage - 1))
                                }
                                disabled={currentPage === 1}
                            >
                                <i className="fa-solid fa-chevron-left me-1"></i>
                                Previous
                            </button>
                            <span>
                                Page {currentPage} of {pageCount}
                            </span>
                            <button
                                type="button"
                                className="btn btn-sm btn-outline-secondary"
                                onClick={() =>
                                    setPage(Math.min(pageCount, currentPage + 1))
                                }
                                disabled={currentPage === pageCount}
                            >
                                Next
                                <i className="fa-solid fa-chevron-right ms-1"></i>
                            </button>
                        </div>
                    </div>
                )}
            </div>

            {selectedReceipt && (
                <div className={styles.modalBackdrop}>
                    <div className={styles.receiptBox}>
                        <div className="d-flex justify-content-between align-items-start border-bottom pb-3 mb-3">
                            <div>
                                <h3
                                    className="mb-0"
                                    style={{
                                        fontFamily: "var(--heading-font)",
                                        fontSize: "1.6rem",
                                    }}
                                >
                                    THEBURGERHOTDOG
                                </h3>
                                <small className="text-muted">
                                    Receipt {selectedReceipt.id} &bull; Order{" "}
                                    {selectedReceipt.orderId}
                                </small>
                            </div>
                            <button
                                type="button"
                                className="btn-close"
                                aria-label="Close receipt"
                                onClick={() => setSelectedReceipt(null)}
                            ></button>
                        </div>

                        <div className="small mb-3">
                            <div>
                                <strong>Customer:</strong>{" "}
                                {selectedReceipt.customerName}
                            </div>
                            <div>
                                <strong>Date &amp; Time:</strong>{" "}
                                {selectedReceipt.date} at {selectedReceipt.time}
                            </div>
                            <div>
                                <strong>Payment Method:</strong>{" "}
                                {getPaymentMethodLabel(
                                    selectedReceipt.paymentMethod,
                                )}
                            </div>
                            <div>
                                <strong>Order Status:</strong>{" "}
                                {selectedReceipt.orderStatus || "Unknown"}
                            </div>
                            {selectedReceipt.paymentReference && (
                                <div>
                                    <strong>Payment Reference:</strong>{" "}
                                    {selectedReceipt.paymentReference}
                                </div>
                            )}
                        </div>

                        <div className="border-top border-bottom py-2 mb-3">
                            {selectedReceipt.items.map((item, idx) => (
                                <div
                                    key={idx}
                                    className="d-flex justify-content-between small py-1"
                                >
                                    <span>
                                        {item.qty}x {item.name}
                                    </span>
                                    <span className="fw-semibold">
                                        ₱{item.price}
                                    </span>
                                </div>
                            ))}
                        </div>

                        <div className="small mb-3">
                            <div className="d-flex justify-content-between fw-bold fs-6">
                                <span>Order Amount</span>
                                <span>
                                    ₱{selectedReceipt.amount.toLocaleString()}
                                </span>
                            </div>
                            {selectedReceipt.paymentMethod === "Cash" && (
                                <>
                                    <div className="d-flex justify-content-between text-muted">
                                        <span>Cash Received</span>
                                        <span>
                                            ₱{selectedReceipt.amountTendered}
                                        </span>
                                    </div>
                                    <div className="d-flex justify-content-between text-muted">
                                        <span>Change Given</span>
                                        <span>
                                            ₱{selectedReceipt.changeGiven}
                                        </span>
                                    </div>
                                </>
                            )}
                        </div>

                        <div className="p-2 rounded bg-light small mb-3">
                            <div>
                                <strong>Text (SMS) Alert:</strong>{" "}
                                {selectedReceipt.smsStatus}
                            </div>
                            <div>
                                <strong>Email Notification:</strong>{" "}
                                {selectedReceipt.emailStatus}
                            </div>
                        </div>

                        <button
                            type="button"
                            className="btn btn-dark w-100"
                            onClick={() => setSelectedReceipt(null)}
                        >
                            Close Receipt
                        </button>
                    </div>
                </div>
            )}
        </div>
    );
}
