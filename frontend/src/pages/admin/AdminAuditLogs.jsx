import { useCallback, useEffect, useState } from "react";
import { apiRequest } from "../../lib/api";
import { displayDateTime } from "../../lib/storeData";
import styles from "./AdminAuditLogs.module.css";

const PAGE_SIZE = 10;

const severityDetails = {
    critical: {
        label: "Major",
        badgeClass: "bg-danger",
        rowClass: styles.auditRowCritical,
    },
    warning: {
        label: "Important",
        badgeClass: "bg-warning text-dark",
        rowClass: styles.auditRowWarning,
    },
    info: {
        label: "Routine",
        badgeClass: "bg-info text-dark",
        rowClass: styles.auditRowInfo,
    },
};

function severityFor(log) {
    return severityDetails[log.severity] || severityDetails.info;
}

export default function AdminAuditLogs() {
    const [logs, setLogs] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [search, setSearch] = useState("");
    const [page, setPage] = useState(1);

    const loadLogs = useCallback(async () => {
        setLoading(true);
        setError("");
        try {
            const result = await apiRequest("/admin/audit-logs?limit=250");
            setLogs(result.logs);
            setPage(1);
        } catch (requestError) {
            setError(requestError.message);
        } finally {
            setLoading(false);
        }
    }, []);

    // Loading remote data here is the intended synchronization with the API.
    /* eslint-disable react-hooks/set-state-in-effect */
    useEffect(() => {
        loadLogs();
    }, [loadLogs]);
    /* eslint-enable react-hooks/set-state-in-effect */

    const query = search.trim().toLowerCase();
    const filteredLogs = logs.filter((log) =>
        [
            log.action_type,
            log.target_type,
            log.summary,
            log.severity,
            log.profiles?.full_name,
            log.profiles?.email,
        ]
            .filter(Boolean)
            .some((value) => value.toLowerCase().includes(query)),
    );
    const pageCount = Math.max(1, Math.ceil(filteredLogs.length / PAGE_SIZE));
    const currentPage = Math.min(page, pageCount);
    const pageStart = (currentPage - 1) * PAGE_SIZE;
    const visibleLogs = filteredLogs.slice(pageStart, pageStart + PAGE_SIZE);

    return (
        <div>
            <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
                <div>
                    <h1 className="h3 fw-bold mb-1">AUDIT LOGS</h1>
                    <p className="text-muted small mb-0">
                        Review administrative, security, and operational changes.
                    </p>
                </div>
                <button
                    type="button"
                    className="btn btn-sm btn-outline-dark"
                    onClick={loadLogs}
                    disabled={loading}
                >
                    <i className="fa-solid fa-rotate me-1"></i>
                    Refresh
                </button>
            </div>

            {error && (
                <div className="alert alert-danger" role="alert">
                    {error}
                </div>
            )}

            <section className="card border-0 shadow-sm p-3">
                <div className="row g-2 mb-3">
                    <div className="col-12 col-md-6">
                        <label className="visually-hidden" htmlFor="audit-search">
                            Search audit logs
                        </label>
                        <input
                            id="audit-search"
                            type="search"
                            className="form-control form-control-sm"
                            placeholder="Search actor, action, or record..."
                            value={search}
                            onChange={(event) => {
                                setSearch(event.target.value);
                                setPage(1);
                            }}
                        />
                    </div>
                    <div className="col-12 col-md-6 text-md-end small text-muted align-self-center">
                        {filteredLogs.length > 0
                            ? `Showing ${pageStart + 1}-${Math.min(
                                  pageStart + PAGE_SIZE,
                                  filteredLogs.length,
                              )} of ${filteredLogs.length} matching records`
                            : "No matching records"}
                    </div>
                </div>
                <div className="d-flex flex-wrap gap-3 small text-muted mb-3">
                    <span>Change level:</span>
                    {Object.entries(severityDetails).map(([key, severity]) => (
                        <span className={styles.severityLegend} key={key}>
                            <span
                                className={`badge ${styles.severityBadge} ${severity.badgeClass}`}
                            >
                                {severity.label}
                            </span>
                        </span>
                    ))}
                </div>

                <div className="table-responsive">
                    <table className="table table-hover align-middle mb-0">
                        <thead>
                            <tr>
                                <th>Date &amp; Time</th>
                                <th>Actor</th>
                                <th>Action</th>
                                <th>Change Level</th>
                                <th>Target</th>
                                <th>Details</th>
                            </tr>
                        </thead>
                        <tbody>
                            {visibleLogs.map((log) => {
                                const severity = severityFor(log);
                                return (
                                <tr key={log.id} className={severity.rowClass}>
                                    <td className="small text-muted text-nowrap">
                                        {displayDateTime(log.created_at)}
                                    </td>
                                    <td className="small">
                                        <strong>
                                            {log.profiles?.full_name ||
                                                "System / customer"}
                                        </strong>
                                        {log.profiles?.email && (
                                            <div className="text-muted">
                                                {log.profiles.email}
                                            </div>
                                        )}
                                    </td>
                                    <td>
                                        <span className="badge text-bg-dark">
                                            {log.action_type}
                                        </span>
                                        <div className="small mt-1">
                                            {log.summary}
                                        </div>
                                    </td>
                                    <td>
                                        <span
                                            className={`badge ${styles.severityBadge} ${severity.badgeClass}`}
                                        >
                                            {severity.label}
                                        </span>
                                    </td>
                                    <td className="small">
                                        <span className="text-capitalize">
                                            {(log.target_type || "System").replaceAll(
                                                "_",
                                                " ",
                                            )}
                                        </span>
                                        {log.target_id && (
                                            <div
                                                className="text-muted text-break"
                                                style={{ maxWidth: "180px" }}
                                            >
                                                {log.target_id}
                                            </div>
                                        )}
                                    </td>
                                    <td>
                                        <details>
                                            <summary className="small text-primary">
                                                View details
                                            </summary>
                                            <pre
                                                className={`small bg-light rounded p-2 mt-2 mb-0 ${styles.details}`}
                                            >
                                                {JSON.stringify(
                                                    {
                                                        ...(log.metadata || {}),
                                                        source: log.source || "action",
                                                    },
                                                    null,
                                                    2,
                                                )}
                                            </pre>
                                        </details>
                                    </td>
                                </tr>
                                );
                            })}
                            {!loading && filteredLogs.length === 0 && (
                                <tr>
                                    <td
                                        colSpan="6"
                                        className="text-center text-muted py-4"
                                    >
                                        No audit records match your search.
                                    </td>
                                </tr>
                            )}
                        </tbody>
                    </table>
                </div>
                {!loading && filteredLogs.length > 0 && (
                    <div className={styles.pagination}>
                        <span>
                            Page {currentPage} of {pageCount}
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
                {loading && (
                    <div className="text-center text-muted py-3">
                        Loading audit logs...
                    </div>
                )}
            </section>
        </div>
    );
}
