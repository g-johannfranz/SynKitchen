import { Navigate, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "../context/AuthContext";

export default function ProtectedRoute({ roles = [] }) {
    const { session, profile, accessGranted, loading } = useAuth();
    const location = useLocation();

    if (loading) {
        return (
            <div className="d-flex min-vh-100 align-items-center justify-content-center">
                <span className="spinner-border text-dark" role="status">
                    <span className="visually-hidden">Checking sign-in...</span>
                </span>
            </div>
        );
    }

    if (!session || !profile) {
        return <Navigate to="/login" state={{ from: location }} replace />;
    }

    // Signed in, but the face check is still pending: finish it on the login page.
    if (!accessGranted) {
        return <Navigate to="/login" replace />;
    }

    if (roles.length > 0 && !roles.includes(profile.role)) {
        const fallback =
            profile.role === "admin"
                ? "/admin/dashboard"
                : "/employee/dashboard";
        return <Navigate to={fallback} replace />;
    }

    return <Outlet />;
}
