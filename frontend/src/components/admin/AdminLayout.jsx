import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import {
    getStockBadgeStatus,
    useAdminData,
} from "../../context/AdminDataContext";
import styles from "./AdminLayout.module.css";

export default function AdminLayout({ children }) {
    const location = useLocation();
    const navigate = useNavigate();
    const { profile, signOut } = useAuth();
    const { activeOrdersCount, ingredients, error, dismissError } =
        useAdminData();

    const [isSidebarOpen, setIsSidebarOpen] = useState(false);
    const [now, setNow] = useState(() => new Date());

    const closeSidebar = () => setIsSidebarOpen(false);

    useEffect(() => {
        const timer = window.setInterval(() => setNow(new Date()), 60000);
        return () => window.clearInterval(timer);
    }, []);

    const handleLogout = async () => {
        await signOut();
        navigate("/login", { replace: true });
    };

    const stockAlertsCount = ingredients.filter(
        (item) => getStockBadgeStatus(item) !== "In Stock",
    ).length;

    const manilaDate = new Intl.DateTimeFormat("en-PH", {
        timeZone: "Asia/Manila",
        weekday: "short",
        month: "short",
        day: "numeric",
        year: "numeric",
    }).format(now);

    const manilaTime = new Intl.DateTimeFormat("en-PH", {
        timeZone: "Asia/Manila",
        hour: "numeric",
        minute: "2-digit",
    }).format(now);

    const navSections = [
        {
            label: "Overview",
            items: [
                {
                    to: "/admin/dashboard",
                    label: "Dashboard",
                    icon: "fa-solid fa-chart-line",
                    badge: null,
                },
            ],
        },
        {
            label: "Store Operations",
            items: [
                {
                    to: "/admin/orders",
                    label: "Orders Management",
                    icon: "fa-solid fa-bag-shopping",
                    badge: activeOrdersCount > 0 ? activeOrdersCount : null,
                },
                {
                    to: "/admin/transactions",
                    label: "Transactions",
                    icon: "fa-solid fa-receipt",
                    badge: null,
                },
                {
                    to: "/admin/inventory",
                    label: "Inventory & Stock",
                    icon: "fa-solid fa-boxes-stacked",
                    badge: stockAlertsCount > 0 ? stockAlertsCount : null,
                },
            ],
        },
        {
            label: "Security & Setup",
            items: [
                {
                    to: "/admin/manage-users",
                    label: "Manage Users",
                    icon: "fa-solid fa-users-gear",
                    badge: null,
                },
                {
                    to: "/admin/settings-maintenance",
                    label: "System & Maintenance",
                    icon: "fa-solid fa-sliders",
                    badge: null,
                },
                {
                    to: "/admin/menu-recipes",
                    label: "Menu & Recipes",
                    icon: "fa-solid fa-utensils",
                    badge: null,
                },
                {
                    to: "/admin/audit-logs",
                    label: "Audit Logs",
                    icon: "fa-solid fa-clipboard-list",
                    badge: null,
                },
            ],
        },
    ];

    const initials = (profile?.full_name || "Jordan Santos")
        .split(" ")
        .map((p) => p[0])
        .join("")
        .slice(0, 2)
        .toUpperCase();

    return (
        <div className={styles.layoutWrapper}>
            {isSidebarOpen && (
                <div className={styles.backdrop} onClick={closeSidebar}></div>
            )}

            <aside
                className={`${styles.sidebar} ${isSidebarOpen ? styles.sidebarOpen : ""}`}
            >
                <div className={styles.sidebarBrand}>
                    <div className="d-flex align-items-center gap-2">
                        <div className={styles.brandMark}>
                            <i className="fa-solid fa-burger"></i>
                        </div>
                        <div>
                            <h2>
                                THE
                                <span className={styles.brandAccent}>
                                    BURGER
                                </span>
                                HOTDOG
                            </h2>
                            <p>Admin Console</p>
                        </div>
                    </div>
                    <button
                        type="button"
                        className={styles.closeBtn}
                        aria-label="Close navigation menu"
                        onClick={closeSidebar}
                    >
                        <i className="fa-solid fa-xmark"></i>
                    </button>
                </div>

                <nav className={styles.navMenu} aria-label="Admin Navigation">
                    {navSections.map((section) => (
                        <div className={styles.navSection} key={section.label}>
                            <div className={styles.navSectionLabel}>
                                {section.label}
                            </div>
                            {section.items.map((item) => {
                                const isActive = location.pathname === item.to;
                                return (
                                    <Link
                                        key={item.to}
                                        to={item.to}
                                        onClick={closeSidebar}
                                        className={`${styles.navItem} ${isActive ? styles.active : ""}`}
                                    >
                                        <span className={styles.navItemLeft}>
                                            <i className={item.icon}></i>
                                            <span>{item.label}</span>
                                        </span>
                                        {item.badge !== null && (
                                            <span className={styles.navBadge}>
                                                {item.badge}
                                            </span>
                                        )}
                                    </Link>
                                );
                            })}
                        </div>
                    ))}
                </nav>

                <div className={styles.logoutWrapper}>
                    <button
                        type="button"
                        className={styles.logoutBtn}
                        onClick={handleLogout}
                    >
                        <i className="fa-solid fa-right-from-bracket"></i>
                        <span>Log Out</span>
                    </button>
                </div>
            </aside>

            <div className={styles.mainContent}>
                <header className={styles.topbar}>
                    <div className="d-flex align-items-center gap-3">
                        <button
                            type="button"
                            className={styles.menuToggle}
                            aria-label="Open menu"
                            onClick={() => setIsSidebarOpen(true)}
                        >
                            <i className="fa-solid fa-bars"></i>
                        </button>

                        <div className="d-flex flex-wrap align-items-center gap-2">
                            <span className={styles.storeStatus}>
                                <span className={styles.statusDot}></span>
                                Store Open · All Services Online
                            </span>
                            <span
                                className={`${styles.branchInfo} d-none d-md-inline`}
                            >
                                {manilaDate}, {manilaTime}
                            </span>
                        </div>
                    </div>

                    <div className={styles.userChip}>
                        <div className={styles.userAvatar}>{initials}</div>
                        <div className="d-none d-sm-block">
                            <div className="fw-bold small lh-sm">
                                {profile?.full_name || "Jordan Santos"}
                            </div>
                            <div
                                className="text-muted"
                                style={{ fontSize: "0.72rem" }}
                            >
                                Store Admin (ID &amp; Face Verified)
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
