const API_BASE_URL =
    import.meta.env.VITE_API_BASE_URL || "http://localhost:3001/api";
export const AUTH_STORAGE_KEY = "tbh_frontend_session";

let refreshRequest = null;

// Shapes the /auth/login and /auth/refresh responses into the stored session.
export function toSession(result) {
    return {
        accessToken: result.accessToken,
        refreshToken: result.refreshToken,
        expiresAt: result.expiresAt,
        profile: result.profile,
        face: result.face,
    };
}

function readSession() {
    try {
        const saved = localStorage.getItem(AUTH_STORAGE_KEY);
        return saved ? JSON.parse(saved) : null;
    } catch {
        return null;
    }
}

function saveSession(session) {
    try {
        localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(session));
        window.dispatchEvent(
            new CustomEvent("tbh-auth-session", { detail: session }),
        );
    } catch (error) {
        console.error("Could not save the sign-in session:", error);
        throw new Error("Your session could not be saved in this browser.", {
            cause: error,
        });
    }
}

function clearSession() {
    localStorage.removeItem(AUTH_STORAGE_KEY);
    window.dispatchEvent(
        new CustomEvent("tbh-auth-session", { detail: null }),
    );
}

async function request(path, { token, method = "GET", body, retry = true } = {}) {
    const storedSession = readSession();
    const accessToken = token || storedSession?.accessToken;
    const headers = { Accept: "application/json" };
    if (body !== undefined) headers["Content-Type"] = "application/json";
    if (accessToken) headers.Authorization = `Bearer ${accessToken}`;

    const response = await fetch(`${API_BASE_URL}${path}`, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
    });

    if (response.status === 401 && retry && !path.startsWith("/auth/")) {
        const refreshed = await refreshSession(storedSession);
        if (refreshed) {
            return request(path, {
                method,
                body,
                token: refreshed.accessToken,
                retry: false,
            });
        }
        clearSession();
    }

    if (response.status === 204) return null;
    const result = await response.json().catch(() => ({}));
    if (!response.ok) {
        // The server expired this sign-in's face check; send the user back to verify.
        if (result.code === "FACE_VERIFICATION_REQUIRED" && storedSession) {
            saveSession({
                ...storedSession,
                face: { ...storedSession.face, required: true, verified: false },
            });
        }
        const error = new Error(result.error || "The request could not be completed.");
        error.status = response.status;
        error.code = result.code || "REQUEST_FAILED";
        throw error;
    }
    return result;
}

async function refreshSession(session) {
    if (!session?.refreshToken) return null;
    if (!refreshRequest) {
        refreshRequest = request("/auth/refresh", {
            method: "POST",
            body: { refreshToken: session.refreshToken },
            retry: false,
        })
            .then((result) => {
                const nextSession = toSession(result);
                saveSession(nextSession);
                return nextSession;
            })
            .catch((error) => {
                console.error("Session refresh failed:", error.message);
                return null;
            })
            .finally(() => {
                refreshRequest = null;
            });
    }
    return refreshRequest;
}

export function apiRequest(path, options) {
    return request(path, options);
}

export function persistAuthSession(session) {
    saveSession(session);
}

export function removeAuthSession() {
    clearSession();
}

export function readAuthSession() {
    return readSession();
}
