import React, { useEffect } from "react";
import {
    BrowserRouter,
    Routes,
    Route,
    Navigate,
    Outlet,
    useLocation,
} from "react-router-dom";

import "./App.css";
import { AuthProvider } from "./context/AuthContext";
import { EmployeeDataProvider } from "./context/EmployeeDataContext";
import { AdminDataProvider } from "./context/AdminDataContext";
import ProtectedRoute from "./components/ProtectedRoute";
import EmployeeLayout from "./components/employee/EmployeeLayout";
import AdminLayout from "./components/admin/AdminLayout";
import LoginPortal from "./pages/LoginPortal";

import EmployeeOrdering from "./pages/employee/EmployeeOrdering";
import CustomerKiosk from "./pages/employee/CustomerKiosk";
import EmployeeDashboard from "./pages/employee/EmployeeDashboard";
import EmployeeInventory from "./pages/employee/EmployeeInventory";
import EmployeeSettingsProfile from "./pages/employee/EmployeeSettingsProfile";

import AdminDashboard from "./pages/admin/AdminDashboard";
import AdminOrders from "./pages/admin/AdminOrders";
import AdminTransactions from "./pages/admin/AdminTransactions";
import AdminInventory from "./pages/admin/AdminInventory";
import AdminManageUsers from "./pages/admin/AdminManageUsers";
import AdminSettingsMaintenance from "./pages/admin/AdminSettingsMaintenance";
import AdminMenuRecipes from "./pages/admin/AdminMenuRecipes";
import AdminAuditLogs from "./pages/admin/AdminAuditLogs";

const PAGE_TITLES = {
    "/login": "Login",
    "/kiosk": "Customer Ordering",
    "/employee/dashboard": "Employee Dashboard",
    "/employee/ordering": "Employee POS",
    "/employee/live-orders": "Live Orders",
    "/employee/inventory": "Store Inventory",
    "/employee/settings-profile": "Profile & Settings",
    "/admin/dashboard": "Admin Dashboard",
    "/admin/orders": "Orders Management",
    "/admin/transactions": "Transactions",
    "/admin/inventory": "Inventory & Stock",
    "/admin/manage-users": "Manage Users",
    "/admin/settings-maintenance": "System & Maintenance",
    "/admin/menu-recipes": "Menu & Recipes",
    "/admin/audit-logs": "Audit Logs",
};

class RouteErrorBoundary extends React.Component {
    state = { hasError: false };

    static getDerivedStateFromError() {
        return { hasError: true };
    }

    render() {
        if (this.state.hasError) {
            return (
                <div className="p-5 text-center">
                    <h2>Something went wrong.</h2>
                    <button
                        className="btn btn-dark mt-2"
                        onClick={() => window.location.reload()}
                    >
                        Reload page
                    </button>
                </div>
            );
        }
        return this.props.children;
    }
}

function PageTitle() {
    const location = useLocation();

    useEffect(() => {
        const pageTitle = PAGE_TITLES[location.pathname] || "The Burger Hotdog";
        document.title = `${pageTitle} | The Burger Hotdog`;
    }, [location.pathname]);

    return null;
}

function Shell({ children }) {
    const location = useLocation();
    useEffect(() => {
        window.scrollTo({ top: 0, behavior: "auto" });
        window.requestAnimationFrame(() => {
            const heading = document.querySelector("main h1");
            if (!heading) return;
            heading.tabIndex = -1;
            heading.focus();
        });
    }, [location.pathname]);
    return children;
}

function EmployeeShell() {
    return (
        <Shell>
            <EmployeeLayout>
                <RouteErrorBoundary>
                    <Outlet />
                </RouteErrorBoundary>
            </EmployeeLayout>
        </Shell>
    );
}

function EmployeeDataShell() {
    return (
        <EmployeeDataProvider>
            <Outlet />
        </EmployeeDataProvider>
    );
}

function AdminShell() {
    return (
        <Shell>
            <AdminDataProvider>
                <AdminLayout>
                    <RouteErrorBoundary>
                        <Outlet />
                    </RouteErrorBoundary>
                </AdminLayout>
            </AdminDataProvider>
        </Shell>
    );
}

export default function App() {
    return (
        <AuthProvider>
            <BrowserRouter>
                <PageTitle />
                <Routes>
                    <Route path="/" element={<Navigate to="/login" replace />} />
                    <Route path="/login" element={<LoginPortal />} />

                    <Route element={<EmployeeDataShell />}>
                        <Route
                            path="/kiosk"
                            element={
                                <Shell>
                                    <CustomerKiosk />
                                </Shell>
                            }
                        />

                        <Route element={<ProtectedRoute roles={["employee"]} />}>
                            <Route element={<EmployeeShell />}>
                                <Route
                                    path="/employee"
                                    element={
                                        <Navigate
                                            to="/employee/dashboard"
                                            replace
                                        />
                                    }
                                />
                                <Route
                                    path="/employee/dashboard"
                                    element={<EmployeeDashboard />}
                                />
                                <Route
                                    path="/employee/ordering"
                                    element={
                                        <EmployeeOrdering key="register" />
                                    }
                                />
                                <Route
                                    path="/employee/live-orders"
                                    element={
                                        <EmployeeOrdering
                                            key="live-orders"
                                            initialWorkspace="queue"
                                        />
                                    }
                                />
                                <Route
                                    path="/employee/inventory"
                                    element={<EmployeeInventory />}
                                />
                                <Route
                                    path="/employee/settings-profile"
                                    element={<EmployeeSettingsProfile />}
                                />
                            </Route>
                        </Route>
                    </Route>

                    <Route element={<ProtectedRoute roles={["admin"]} />}>
                        <Route element={<AdminShell />}>
                            <Route
                                path="/admin/dashboard"
                                element={<AdminDashboard />}
                            />
                            <Route
                                path="/admin/orders"
                                element={<AdminOrders />}
                            />
                            <Route
                                path="/admin/transactions"
                                element={<AdminTransactions />}
                            />
                            <Route
                                path="/admin/inventory"
                                element={<AdminInventory />}
                            />
                            <Route
                                path="/admin/manage-users"
                                element={<AdminManageUsers />}
                            />
                            <Route
                                path="/admin/settings-maintenance"
                                element={<AdminSettingsMaintenance />}
                            />
                            <Route
                                path="/admin/menu-recipes"
                                element={<AdminMenuRecipes />}
                            />
                            <Route
                                path="/admin/audit-logs"
                                element={<AdminAuditLogs />}
                            />
                        </Route>
                    </Route>

                    <Route
                        path="*"
                        element={<Navigate to="/login" replace />}
                    />
                </Routes>
            </BrowserRouter>
        </AuthProvider>
    );
}
