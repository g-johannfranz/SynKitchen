/* eslint-disable react-refresh/only-export-components */
import { createContext, useContext, useEffect, useState } from "react";
import {
    apiRequest,
    persistAuthSession,
    readAuthSession,
    removeAuthSession,
    toSession,
} from "../lib/api";

const AuthContext = createContext(null);

function hasFaceAccess(face) {
    return !face?.required || Boolean(face.verified);
}

export function AuthProvider({ children }) {
    const [session, setSession] = useState(() => readAuthSession());
    const [loading, setLoading] = useState(Boolean(readAuthSession()));

    useEffect(() => {
        const handleSessionUpdate = (event) => setSession(event.detail);
        window.addEventListener("tbh-auth-session", handleSessionUpdate);

        const saved = readAuthSession();
        if (!saved?.accessToken) {
            return () =>
                window.removeEventListener(
                    "tbh-auth-session",
                    handleSessionUpdate,
                );
        }

        let cancelled = false;
        const verifySession = async () => {
            try {
                const result = await apiRequest("/auth/me", {
                    token: saved.accessToken,
                    retry: false,
                });
                if (!cancelled) {
                    const nextSession = {
                        ...saved,
                        profile: result.profile,
                        face: result.face,
                    };
                    persistAuthSession(nextSession);
                    setSession(nextSession);
                }
            } catch {
                try {
                    const result = await apiRequest("/auth/refresh", {
                        method: "POST",
                        body: { refreshToken: saved.refreshToken },
                        retry: false,
                    });
                    if (!cancelled) {
                        const nextSession = toSession(result);
                        persistAuthSession(nextSession);
                        setSession(nextSession);
                    }
                } catch (error) {
                    console.error("Could not restore the sign-in session:", error.message);
                    if (!cancelled) {
                        removeAuthSession();
                        setSession(null);
                    }
                }
            } finally {
                if (!cancelled) setLoading(false);
            }
        };
        verifySession();

        return () => {
            cancelled = true;
            window.removeEventListener(
                "tbh-auth-session",
                handleSessionUpdate,
            );
        };
    }, []);

    const storeSession = (nextSession) => {
        persistAuthSession(nextSession);
        setSession(nextSession);
    };

    const signIn = async (role, identifier, password) => {
        const result = await apiRequest("/auth/login", {
            method: "POST",
            body: { role, identifier, password },
            retry: false,
        });
        storeSession(toSession(result));
        return { profile: result.profile, face: result.face };
    };

    // Sends a face descriptor and marks this sign-in as face-verified.
    const submitFace = async (path, capture) => {
        const body = Array.isArray(capture) ? { descriptor: capture } : capture;
        await apiRequest(path, { method: "POST", body });
        const current = readAuthSession();
        storeSession({
            ...current,
            face: {
                ...current.face,
                enrolled: true,
                enrollmentRequired: false,
                verified: true,
            },
        });
    };
    const verifyFace = (descriptor) => submitFace("/face/verify", descriptor);
    const enrollFace = (capture) => submitFace("/face/enroll", capture);

    const signOut = async () => {
        const accessToken = session?.accessToken;
        try {
            if (accessToken) {
                await apiRequest("/auth/logout", {
                    method: "POST",
                    token: accessToken,
                    retry: false,
                });
            }
        } finally {
            removeAuthSession();
            setSession(null);
        }
    };

    const face = session?.face || null;

    return (
        <AuthContext.Provider
            value={{
                session,
                profile: session?.profile || null,
                face,
                // True once sign-in and any required face check are complete.
                accessGranted: Boolean(
                    session?.profile && hasFaceAccess(face),
                ),
                loading,
                signIn,
                signOut,
                verifyFace,
                enrollFace,
            }}
        >
            {children}
        </AuthContext.Provider>
    );
}

export function useAuth() {
    const context = useContext(AuthContext);
    if (!context) {
        throw new Error("useAuth must be used inside AuthProvider");
    }
    return context;
}
