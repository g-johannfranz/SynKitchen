import { useEffect, useState } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import FaceCapture from "../components/FaceCapture";
import IdentityDocumentInput from "../components/IdentityDocumentInput";
import { useAuth } from "../context/AuthContext";
import { isValidEmail } from "../lib/validation";
import styles from "./LoginPortal.module.css";

const MAX_ATTEMPTS = 5;
const LOCKOUT_SECONDS = 60;
const LOGIN_SECURITY_KEY = "tbh_login_security";
const ROLES = {
    employee: {
        label: "Employee",
        heading: "Start your shift",
        description: "Sign in to take orders and keep the floor moving.",
        identifierLabel: "Email or staff ID",
        placeholder: "you@theburgerhotdog.com or staff ID",
        icon: "fa-user",
    },
    admin: {
        label: "Admin",
        heading: "Manage the store",
        description: "Sign in to access operations, staff, and reports.",
        identifierLabel: "Admin email or ID",
        placeholder: "admin@theburgerhotdog.com or admin ID",
        icon: "fa-user-shield",
    },
};

function BrandPanel() {
    return (
        <aside className={styles.brandPanel}>
            <div className={styles.brandGlow} aria-hidden="true"></div>
            <Link className={styles.brandLockup} to="/kiosk" aria-label="Open customer ordering">
                <span className={styles.brandBadge}>
                    <i className="fa-solid fa-burger"></i>
                </span>
                <span>
                    <strong>THE<span>BURGER</span>HOTDOG</strong>
                    <small>Counter ordering &amp; stock system</small>
                </span>
            </Link>

            <div className={styles.brandMessage}>
                <span className={styles.brandEyebrow}>
                    <i className="fa-solid fa-bolt"></i>
                    Built for busy counters
                </span>
                <h1>Good food.<br />Great shifts.</h1>
                <p>One secure place to serve customers, manage stock, and run the store.</p>
                <div className={styles.featureList}>
                    <span><i className="fa-solid fa-circle-check"></i> Fast staff access</span>
                    <span><i className="fa-solid fa-circle-check"></i> Secure role verification</span>
                    <span><i className="fa-solid fa-circle-check"></i> Live store operations</span>
                </div>
            </div>

            <Link className={styles.kioskLink} to="/kiosk">
                <span>
                    <i className="fa-solid fa-cash-register"></i>
                    <span>
                        Customer ordering
                        <small>Open the self-service kiosk</small>
                    </span>
                </span>
                <i className="fa-solid fa-arrow-up-right-from-square"></i>
            </Link>
        </aside>
    );
}

function FaceStep({ profile, face, onVerify, onEnroll, onCancel }) {
    const enrolling = !face?.enrolled;
    const [identityImage, setIdentityImage] = useState("");
    const handleCapture = (capture) =>
        enrolling
            ? onEnroll({ ...capture, identityImage })
            : onVerify(capture.descriptor);
    return (
        <div className={styles.loginShell}>
            <BrandPanel />
            <main className={styles.authPanel}>
                <section className={`${styles.authCard} ${styles.faceCard}`}>
                    <div className={styles.faceIcon}>
                        <i className="fa-solid fa-expand"></i>
                    </div>
                    <span className={styles.authEyebrow}>Identity check</span>
                    <h2>{enrolling ? "Set up Face ID" : "Verify it's you"}</h2>
                    <p className={styles.authIntro}>
                        {enrolling
                            ? `${profile.full_name}, register your face once to finish setting up secure access.`
                            : `${profile.full_name}, complete a quick face check to continue to your workspace.`}
                    </p>
                    {enrolling && (
                        <IdentityDocumentInput onChange={setIdentityImage} />
                    )}
                    <FaceCapture
                        actionLabel={enrolling ? "Register my face" : "Verify my face"}
                        disabled={enrolling && !identityImage}
                        disabledMessage="Upload an ID photo first"
                        onCapture={handleCapture}
                    />
                    <button
                        type="button"
                        className={styles.secondaryButton}
                        onClick={onCancel}
                    >
                        <i className="fa-solid fa-arrow-left"></i>
                        Use a different account
                    </button>
                </section>
            </main>
        </div>
    );
}

const createRoleState = () => ({
    employee: { identifier: "", password: "", feedback: "", feedbackKey: 0 },
    admin: { identifier: "", password: "", feedback: "", feedbackKey: 0 },
});

const createEmptySecurityState = () => ({
    employee: { failedAttempts: 0, lockoutSeconds: 0 },
    admin: { failedAttempts: 0, lockoutSeconds: 0 },
});

const createSecurityState = () => {
    const fallback = createEmptySecurityState();
    try {
        const saved = JSON.parse(localStorage.getItem(LOGIN_SECURITY_KEY));
        const now = Date.now();
        return Object.fromEntries(
            Object.entries(fallback).map(([roleName, defaultState]) => {
                const entry = saved?.[roleName];
                const savedAttempts = Number.isInteger(entry?.failedAttempts)
                    ? Math.max(0, Math.min(MAX_ATTEMPTS, entry.failedAttempts))
                    : defaultState.failedAttempts;
                const hadLockout = Number.isFinite(entry?.lockoutUntil);
                const lockoutSeconds = hadLockout
                    ? Math.min(
                        LOCKOUT_SECONDS,
                        Math.max(0, Math.ceil((entry.lockoutUntil - now) / 1000)),
                    )
                    : 0;
                return [
                    roleName,
                    {
                        failedAttempts: hadLockout && lockoutSeconds === 0
                            ? 0
                            : savedAttempts,
                        lockoutSeconds,
                    },
                ];
            }),
        );
    } catch {
        return fallback;
    }
};

export default function LoginPortal() {
    const navigate = useNavigate();
    const {
        signIn,
        signOut,
        session,
        profile,
        face,
        accessGranted,
        verifyFace,
        enrollFace,
        loading,
    } = useAuth();
    const [role, setRole] = useState("employee");
    const [forms, setForms] = useState(createRoleState);
    const [security, setSecurity] = useState(createSecurityState);
    const [showPassword, setShowPassword] = useState(false);
    const [submitting, setSubmitting] = useState(false);

    useEffect(() => {
        const now = Date.now();
        const stored = Object.fromEntries(
            Object.entries(security).map(([roleName, entry]) => [
                roleName,
                {
                    failedAttempts: entry.failedAttempts,
                    lockoutUntil: entry.lockoutSeconds > 0
                        ? now + entry.lockoutSeconds * 1000
                        : null,
                },
            ]),
        );
        try {
            localStorage.setItem(LOGIN_SECURITY_KEY, JSON.stringify(stored));
        } catch (error) {
            console.error("Could not save sign-in security state:", error);
        }
    }, [security]);

    useEffect(() => {
        const hasLockout = Object.values(security).some(
            (entry) => entry.lockoutSeconds > 0,
        );
        if (!hasLockout) return undefined;

        const timer = window.setInterval(() => {
            setSecurity((current) => {
                const next = {};
                for (const roleName of Object.keys(current)) {
                    const remaining = Math.max(
                        0,
                        current[roleName].lockoutSeconds - 1,
                    );
                    next[roleName] = {
                        failedAttempts: remaining === 0
                            ? 0
                            : current[roleName].failedAttempts,
                        lockoutSeconds: remaining,
                    };
                }
                return next;
            });
        }, 1000);
        return () => window.clearInterval(timer);
    }, [security]);

    if (!loading && session && profile && accessGranted) {
        return (
            <Navigate
                to={profile.role === "admin"
                    ? "/admin/dashboard"
                    : "/employee/dashboard"}
                replace
            />
        );
    }

    if (!loading && session && profile) {
        return (
            <FaceStep
                profile={profile}
                face={face}
                onVerify={verifyFace}
                onEnroll={enrollFace}
                onCancel={() => signOut().catch(() => {})}
            />
        );
    }

    const activeForm = forms[role];
    const activeSecurity = security[role];
    const roleDetails = ROLES[role];
    const submitDisabled = submitting || activeSecurity.lockoutSeconds > 0;
    const inputDisabled = submitting;

    const updateActiveForm = (field, value) => {
        setForms((current) => ({
            ...current,
            [role]: {
                ...current[role],
                [field]: value,
                feedback: "",
            },
        }));
    };

    const selectRole = (nextRole) => {
        if (submitting || nextRole === role) return;
        setRole(nextRole);
        setShowPassword(false);
    };

    const handleSubmit = async (event) => {
        event.preventDefault();
        if (submitDisabled) return;

        const identifier = activeForm.identifier.trim();
        if (identifier.includes("@") && !isValidEmail(identifier)) {
            setForms((current) => ({
                ...current,
                [role]: {
                    ...current[role],
                    feedback: "That email doesn't look right. Check it and try again.",
                    feedbackKey: current[role].feedbackKey + 1,
                },
            }));
            return;
        }

        setSubmitting(true);
        setForms((current) => ({
            ...current,
            [role]: { ...current[role], feedback: "" },
        }));

        try {
            const result = await signIn(role, identifier, activeForm.password);
            setSecurity(createEmptySecurityState());
            setForms(createRoleState());
            const faceCheckPending =
                result.face?.required && !result.face?.verified;
            if (!faceCheckPending) {
                navigate(
                    result.profile.role === "admin"
                        ? "/admin/dashboard"
                        : "/employee/dashboard",
                    { replace: true },
                );
            }
        } catch (error) {
            const nextAttempts = activeSecurity.failedAttempts + 1;
            const locked = nextAttempts >= MAX_ATTEMPTS;
            setSecurity((current) => ({
                ...current,
                [role]: {
                    failedAttempts: nextAttempts,
                    lockoutSeconds: locked ? LOCKOUT_SECONDS : 0,
                },
            }));
            setForms((current) => ({
                ...current,
                [role]: {
                    ...current[role],
                    password: "",
                    feedback: locked
                        ? "Sign-in is temporarily paused after several unsuccessful attempts."
                        : error.message,
                    feedbackKey: current[role].feedbackKey + 1,
                },
            }));
        } finally {
            setSubmitting(false);
        }
    };

    return (
        <div className={styles.loginShell}>
            <BrandPanel />
            <main className={styles.authPanel}>
                <div className={styles.mobileBrand}>
                    <span className={styles.brandBadge}>
                        <i className="fa-solid fa-burger"></i>
                    </span>
                    <strong>THE<span>BURGER</span>HOTDOG</strong>
                </div>

                <section className={styles.authCard}>
                    <span className={styles.authEyebrow}>Secure staff access</span>
                    <h2>{roleDetails.heading}</h2>
                    <p className={styles.authIntro}>{roleDetails.description}</p>

                    <div className={styles.roleSelector} role="tablist" aria-label="Choose your role">
                        {Object.entries(ROLES).map(([value, details]) => (
                            <button
                                key={value}
                                type="button"
                                role="tab"
                                aria-selected={role === value}
                                className={role === value ? styles.roleSelected : ""}
                                onClick={() => selectRole(value)}
                                disabled={submitting}
                            >
                                <span className={styles.roleIcon}>
                                    <i className={`fa-solid ${details.icon}`}></i>
                                </span>
                                <span>
                                    <strong>{details.label}</strong>
                                    <small>{value === "employee" ? "Orders & stock" : "Operations & people"}</small>
                                </span>
                                {role === value && (
                                    <i className={`fa-solid fa-circle-check ${styles.roleCheck}`}></i>
                                )}
                            </button>
                        ))}
                    </div>

                    <form
                        className={styles.loginForm}
                        onSubmit={handleSubmit}
                        key={role}
                    >
                        {(activeForm.feedback || activeSecurity.lockoutSeconds > 0) && (
                            <div
                                key={activeForm.feedbackKey}
                                className={`${styles.feedback} ${activeSecurity.lockoutSeconds > 0 ? styles.feedbackLocked : ""}`}
                                role="alert"
                            >
                                <span className={styles.feedbackIcon}>
                                    <i className={`fa-solid ${activeSecurity.lockoutSeconds > 0 ? "fa-hourglass-half" : "fa-xmark"}`}></i>
                                </span>
                                <span>
                                    <strong>
                                        {activeSecurity.lockoutSeconds > 0
                                            ? "Please wait"
                                            : "Sign-in unsuccessful"}
                                    </strong>
                                    {activeSecurity.lockoutSeconds > 0
                                        ? "You can update your details, but try signing in again when the pause ends."
                                        : activeForm.feedback}
                                </span>
                            </div>
                        )}

                        <div className={styles.field}>
                            <label htmlFor={`${role}-identifier`}>
                                {roleDetails.identifierLabel}
                            </label>
                            <div className={styles.inputWrap}>
                                <i className="fa-regular fa-id-badge"></i>
                                <input
                                    id={`${role}-identifier`}
                                    type="text"
                                    placeholder={roleDetails.placeholder}
                                    value={activeForm.identifier}
                                    onChange={(event) =>
                                        updateActiveForm("identifier", event.target.value)
                                    }
                                    autoComplete="username"
                                    autoCapitalize="none"
                                    spellCheck="false"
                                    maxLength={254}
                                    required
                                    disabled={inputDisabled}
                                />
                            </div>
                        </div>

                        <div className={styles.field}>
                            <label htmlFor={`${role}-password`}>Password</label>
                            <div className={styles.inputWrap}>
                                <i className="fa-solid fa-lock"></i>
                                <input
                                    id={`${role}-password`}
                                    type={showPassword ? "text" : "password"}
                                    placeholder="Enter your password"
                                    value={activeForm.password}
                                    onChange={(event) =>
                                        updateActiveForm("password", event.target.value)
                                    }
                                    autoComplete="current-password"
                                    maxLength={128}
                                    required
                                    disabled={inputDisabled}
                                />
                                <button
                                    type="button"
                                    className={styles.passwordToggle}
                                    onClick={() =>
                                        setShowPassword((visible) => !visible)
                                    }
                                    aria-label={showPassword ? "Hide password" : "Show password"}
                                    disabled={submitting}
                                >
                                    <i className={`fa-regular ${showPassword ? "fa-eye-slash" : "fa-eye"}`}></i>
                                </button>
                            </div>
                        </div>

                        {activeSecurity.lockoutSeconds > 0 && (
                            <div className={styles.lockoutTrack} aria-hidden="true">
                                <span
                                    style={{
                                        width: `${100 - (activeSecurity.lockoutSeconds / LOCKOUT_SECONDS) * 100}%`,
                                    }}
                                ></span>
                            </div>
                        )}

                        <button
                            type="submit"
                            className={styles.loginButton}
                            disabled={submitDisabled}
                        >
                            {submitting ? (
                                <>
                                    <span className={styles.spinner}></span>
                                    Checking access...
                                </>
                            ) : activeSecurity.lockoutSeconds > 0 ? (
                                "Sign-in paused"
                            ) : (
                                <>
                                    Sign in as {roleDetails.label}
                                    <i className="fa-solid fa-arrow-right"></i>
                                </>
                            )}
                        </button>
                    </form>

                    <div className={styles.securityNote}>
                        <i className="fa-solid fa-shield-halved"></i>
                        <span>
                            <strong>Protected staff access</strong>
                            Credentials are verified securely. Some accounts also require Face ID.
                        </span>
                    </div>
                </section>

                <p className={styles.supportText}>
                    Having trouble signing in? Contact your store administrator.
                </p>
            </main>
        </div>
    );
}
