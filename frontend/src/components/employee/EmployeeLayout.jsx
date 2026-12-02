import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import { useEmployeeData } from "../../context/EmployeeDataContext";
import { displayEmployeeCode } from "../../lib/employeeIds";
import styles from "./EmployeeLayout.module.css";

export default function EmployeeLayout({ children }) {
    const location = useLocation();
    const navigate = useNavigate();
    const { profile, signOut } = useAuth();
    const { activeOrdersCount, error, dismissError } = useEmployeeData();
    const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(() =>
        typeof window !== "undefined" && window.innerWidth <= 767,
    );

    const handleLogout = async () => {
        await signOut();
        navigate("/login", { replace: true });
    };

    const navItems = [
        {
            to: "/employee/dashboard",
            label: "Dashboard",
            icon: "fa-solid fa-chart-line",
            badge: null,
        },
        {
            to: "/employee/ordering",
            label: "Employee POS",
            icon: "fa-solid fa-money-bill-transfer",
            badge: null,
        },
        {
            to: "/employee/live-orders",
            label: "Live Orders",
            icon: "fa-solid fa-bell-concierge",
            badge: activeOrdersCount > 0 ? activeOrdersCount : null,
        },
        {
            to: "/employee/inventory",
            label: "Store Inventory",
            icon: "fa-solid fa-barcode",
            badge: null,
        },
        {
            to: "/employee/settings-profile",
            label: "Profile & Settings",
            icon: "fa-solid fa-user-gear",
            badge: null,
        },
    ];

    const initials = (profile?.full_name || "Staff")
        .split(" ")
        .map((part) => part[0])
        .join("")
        .slice(0, 2)
        .toUpperCase();

    return (
        <div className={styles.layoutWrapper}>
            <aside
                id="employee-navigation"
                className={`${styles.sidebar} ${isSidebarCollapsed ? styles.sidebarCollapsed : ""}`}
            >
                <div className={styles.sidebarBrand}>
                    <div className="d-flex align-items-center gap-2">
                        <div className={styles.brandMark} title="Employee Workspace">
                            <i className="fa-solid fa-burger"></i>
                        </div>
                        <div className={styles.brandCopy}>
                            <h2>
                                THE
                                <span className={styles.brandAccent}>
                                    BURGER
                                </span>
                                HOTDOG
                            </h2>
                            <p>Employee Workspace</p>
                        </div>
                    </div>
                </div>

                <nav
                    className={styles.navMenu}
                    aria-label="Employee Navigation"
                >
                    <div className={styles.navLabel}>Counter Menu</div>
                    {navItems.map((item) => {
                        const isActive = location.pathname === item.to;
                        return (
                            <Link
                                key={item.to}
                                to={item.to}
                                title={item.label}
                                className={`${styles.navItem} ${isActive ? styles.active : ""}`}
                            >
                                <span className={styles.navItemLeft}>
                                    <i className={item.icon}></i>
                                    <span className={styles.navText}>
                                        {item.label}
                                    </span>
                                </span>
                                {item.badge !== null && (
                                    <span className={styles.navBadge}>
                                        {item.badge}
                                    </span>
                                )}
                            </Link>
                        );
                    })}
                </nav>

                <div className={styles.logoutWrapper}>
                    <Link
                        to="/kiosk"
                        className={`${styles.customerOrderingLink} ${
                            location.pathname === "/kiosk" ? styles.active : ""
                        }`}
                        title="Customer Ordering"
                    >
                        <i className="fa-solid fa-cash-register"></i>
                        <span className={styles.navText}>
                            Customer Ordering
                        </span>
                    </Link>
                    <button
                        type="button"
                        className={styles.logoutBtn}
                        title="Log Out"
                        aria-label="Log Out"
                        onClick={handleLogout}
                    >
                        <i className="fa-solid fa-right-from-bracket"></i>
                        <span className={styles.navText}>Log Out</span>
                    </button>
                </div>
            </aside>

            <div
                className={`${styles.mainContent} ${isSidebarCollapsed ? styles.mainContentCollapsed : ""}`}
            >
                <header className={styles.topbar}>
                    <div className="d-flex align-items-center gap-3">
                        <button
                            type="button"
                            className={styles.menuToggle}
                            aria-label={
                                isSidebarCollapsed
                                    ? "Expand navigation"
                                    : "Collapse navigation"
                            }
                            aria-expanded={!isSidebarCollapsed}
                            aria-controls="employee-navigation"
                            title={
                                isSidebarCollapsed
                                    ? "Expand navigation"
                                    : "Collapse navigation"
                            }
                            onClick={() =>
                                setIsSidebarCollapsed((collapsed) => !collapsed)
                            }
                        >
                            <i className="fa-solid fa-bars"></i>
                        </button>

                        <span className={styles.workspacePill}>
                            Employee Workspace
                        </span>
                    </div>

                    <div className="d-flex align-items-center gap-3">
                        <div className={styles.userChip}>
                            <div className={styles.userAvatar}>{initials}</div>
                            <div className="d-none d-sm-block">
                                <div className="fw-bold small lh-sm">
                                    {profile?.full_name || "Alex Rivera"}
                                </div>
                                <div
                                    className="text-muted"
                                    style={{ fontSize: "0.72rem" }}
                                >
                                    Employee (
                                    {displayEmployeeCode(
                                        profile?.employee_code,
                                        profile?.id,
                                    )}
                                    )
                                </div>
                            </div>
                        </div>
                    </div>
                </header>

                <main className={styles.pageContent}>
                    {error && (
                        <div className="alert alert-danger d-flex justify-content-between align-items-center gap-2">
                            <span>{error}</span>
                            <button
                                type="button"
                                className="btn-close"
                                aria-label="Dismiss error"
                                onClick={dismissError}
                            ></button>
                        </div>
                    )}
                    {children}
                </main>
            </div>
        </div>
    );
}
