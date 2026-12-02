import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import { useEmployeeData } from "../../context/EmployeeDataContext";
import styles from "./EmployeeSettingsProfile.module.css";

export default function EmployeeSettingsProfile() {
    const navigate = useNavigate();
    const { profile, face, signOut } = useAuth();
    const { preferences, updatePreferences } = useEmployeeData();
    const [cameraState, setCameraState] = useState("idle");
    const [cameraMessage, setCameraMessage] = useState(
        "Confirm this device can access its camera before face check-in.",
    );
    const [saveState, setSaveState] = useState("idle");
    const [saveMessage, setSaveMessage] = useState("");
    const noticeTimer = useRef(null);

    useEffect(
        () => () => {
            if (noticeTimer.current) window.clearTimeout(noticeTimer.current);
        },
        [],
    );

    const handleTestCamera = async () => {
        setCameraState("testing");
        setCameraMessage("Checking camera access...");
        try {
            if (!navigator.mediaDevices?.getUserMedia) {
                setCameraState("error");
                setCameraMessage("No supported camera was found on this device.");
                return;
            }
            const stream = await navigator.mediaDevices.getUserMedia({
                video: true,
            });
            stream.getTracks().forEach((track) => track.stop());
            setCameraState("ready");
            setCameraMessage("Camera access is working on this device.");
        } catch {
            setCameraState("error");
            setCameraMessage(
                "Camera access is blocked. Allow camera permission in your browser settings.",
            );
        }
    };

    const handlePreferenceChange = async (partial) => {
        if (noticeTimer.current) window.clearTimeout(noticeTimer.current);
        setSaveState("saving");
        setSaveMessage("");
        try {
            await updatePreferences(partial);
            setSaveState("saved");
            setSaveMessage("Preferences saved");
            noticeTimer.current = window.setTimeout(() => {
                setSaveState("idle");
                setSaveMessage("");
            }, 2400);
        } catch (error) {
            setSaveState("error");
            setSaveMessage(error.message);
        }
    };

    const handleLogout = async () => {
        await signOut();
        navigate("/login", { replace: true });
    };

    const fullName = profile?.full_name || "Employee";
    const initials = fullName
        .split(" ")
        .filter(Boolean)
        .map((part) => part[0])
        .join("")
        .slice(0, 2)
        .toUpperCase();
    const faceStatus = !face?.required
        ? "Not required for this account"
        : face.enrollmentRequired
          ? "Face enrollment required"
          : face.verified
            ? "Verified for this session"
            : "Verification required";

    return (
        <div className={styles.page}>
            <header className={styles.pageHeader}>
                <div>
                    <div className={styles.eyebrow}>Account &amp; workspace</div>
                    <h1 className={styles.pageTitle}>Profile &amp; Settings</h1>
                    <p className={styles.pageSubtitle}>
                        Manage the preferences used by this employee account.
                    </p>
                </div>
                <div className={styles.accountChip}>
                    <span className={styles.onlineDot}></span>
                    Signed in
                </div>
            </header>

            <div className={styles.layoutGrid}>
                <aside className={styles.sideColumn}>
                    <section className={styles.profileCard}>
                        <div className={styles.profileHero}>
                            <div className={styles.profileAvatar}>{initials}</div>
                            <span className={styles.roleBadge}>Employee</span>
                            <h2>{fullName}</h2>
                            <p>{profile?.employee_code || "Staff account"}</p>
                        </div>

                        <div className={styles.profileDetails}>
                            <div className={styles.detailRow}>
                                <span className={styles.detailIcon}>
                                    <i className="fa-solid fa-envelope"></i>
                                </span>
                                <span>
                                    <small>Email address</small>
                                    <strong>{profile?.email || "Not available"}</strong>
                                </span>
                            </div>
                            {profile?.phone && (
                                <div className={styles.detailRow}>
                                    <span className={styles.detailIcon}>
                                        <i className="fa-solid fa-phone"></i>
                                    </span>
                                    <span>
                                        <small>Phone number</small>
                                        <strong>{profile.phone}</strong>
                                    </span>
                                </div>
                            )}
                        </div>

                        <div className={styles.accountNote}>
                            <i className="fa-solid fa-circle-info"></i>
                            <p>
                                Account details can only be changed by an
                                administrator.
                            </p>
                        </div>

                        <button
                            type="button"
                            className={styles.logoutButton}
                            onClick={handleLogout}
                        >
                            <i className="fa-solid fa-right-from-bracket"></i>
                            Log out
                        </button>
                    </section>
                </aside>

                <div className={styles.mainColumn}>
                    <section className={styles.panel}>
                        <div className={styles.panelHeader}>
                            <div>
                                <div className={styles.panelEyebrow}>
                                    Daily workflow
                                </div>
                                <h2>Order preferences</h2>
                                <p>
                                    Changes apply to this employee account.
                                </p>
                            </div>
                            <span
                                className={`${styles.saveStatus} ${
                                    saveState === "error"
                                        ? styles.saveError
                                        : ""
                                }`}
                                role="status"
                                aria-live="polite"
                            >
                                {saveState === "saving" && (
                                    <i className="fa-solid fa-spinner fa-spin"></i>
                                )}
                                {saveState === "saved" && (
                                    <i className="fa-solid fa-check"></i>
                                )}
                                {saveMessage}
                            </span>
                        </div>

                        <div className={styles.preferenceList}>
                            <label className={styles.preferenceRow} htmlFor="prefSound">
                                <span className={styles.preferenceIcon}>
                                    <i className="fa-solid fa-volume-high"></i>
                                </span>
                                <span className={styles.preferenceCopy}>
                                    <strong>New order sound</strong>
                                    <small>
                                        Play an alert when an order arrives.
                                    </small>
                                </span>
                                <span className={styles.switch}>
                                    <input
                                        id="prefSound"
                                        type="checkbox"
                                        checked={preferences.soundAlerts}
                                        disabled={saveState === "saving"}
                                        onChange={(event) =>
                                            handlePreferenceChange({
                                                soundAlerts:
                                                    event.target.checked,
                                            })
                                        }
                                    />
                                    <span aria-hidden="true"></span>
                                </span>
                            </label>

                        </div>
                    </section>

                    <section className={styles.panel}>
                        <div className={styles.panelHeader}>
                            <div>
                                <div className={styles.panelEyebrow}>
                                    Workspace access
                                </div>
                                <h2>Security &amp; device readiness</h2>
                                <p>
                                    Check the tools needed for this device.
                                </p>
                            </div>
                        </div>

                        <div className={styles.readinessList}>
                            <div className={styles.readinessRow}>
                                <span className={styles.readinessIcon}>
                                    <i className="fa-solid fa-shield-halved"></i>
                                </span>
                                <div className={styles.readinessCopy}>
                                    <strong>Face verification</strong>
                                    <small>{faceStatus}</small>
                                </div>
                                <span
                                    className={`${styles.statusBadge} ${
                                        !face?.required || face.verified
                                            ? styles.statusGood
                                            : styles.statusAttention
                                    }`}
                                >
                                    {!face?.required || face.verified
                                        ? "Ready"
                                        : "Action needed"}
                                </span>
                            </div>

                            <div className={styles.readinessRow}>
                                <span className={styles.readinessIcon}>
                                    <i className="fa-solid fa-camera"></i>
                                </span>
                                <div className={styles.readinessCopy}>
                                    <strong>Device camera</strong>
                                    <small>{cameraMessage}</small>
                                </div>
                                <button
                                    type="button"
                                    className={styles.testButton}
                                    onClick={handleTestCamera}
                                    disabled={cameraState === "testing"}
                                >
                                    {cameraState === "testing"
                                        ? "Checking..."
                                        : cameraState === "ready"
                                          ? "Test again"
                                          : "Test camera"}
                                </button>
                            </div>
                        </div>
                    </section>
                </div>
            </div>
        </div>
    );
}
