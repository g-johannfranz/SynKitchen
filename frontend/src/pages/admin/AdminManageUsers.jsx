import { useEffect, useMemo, useRef, useState } from "react";
import FaceCapture from "../../components/FaceCapture";
import IdentityDocumentInput from "../../components/IdentityDocumentInput";
import { useAdminData } from "../../context/AdminDataContext";
import { useAuth } from "../../context/AuthContext";
import { passwordError } from "../../lib/validation";
import styles from "./AdminManageUsers.module.css";

function FaceStatus({ account }) {
    return (
        <span
            className={`${styles.faceStatus} ${
                account.faceEnrolled ? styles.faceEnrolled : ""
            }`}
            title={account.faceEnrolledAt || "No face template has been saved"}
        >
            <i
                className={`fa-solid ${
                    account.faceEnrolled ? "fa-circle-check" : "fa-circle-minus"
                } me-1`}
            ></i>
            {account.faceEnrolled ? "Enrolled" : "Not enrolled"}
        </span>
    );
}

function Modal({ title, children, onClose, busy = false, closing = false }) {
    return (
        <div
            className={`${styles.modalBackdrop} ${
                closing ? styles.modalBackdropClosing : ""
            }`}
            role="dialog"
            aria-modal="true"
            aria-labelledby="user-modal-title"
            onMouseDown={(event) => {
                if (!busy && event.target === event.currentTarget) onClose();
            }}
        >
            <div
                className={`${styles.modalBox} ${
                    closing ? styles.modalBoxClosing : ""
                }`}
            >
                <div className={styles.modalHeader}>
                    <h2 id="user-modal-title">{title}</h2>
                    <button
                        type="button"
                        className="btn-close"
                        aria-label="Close"
                        onClick={onClose}
                        disabled={busy}
                    ></button>
                </div>
                {children}
            </div>
        </div>
    );
}

function ActivityTable({
    columns,
    entries,
    emptyText,
    renderRow,
    pageSize = Number.POSITIVE_INFINITY,
}) {
    const [page, setPage] = useState(1);
    const pageCount = Math.max(1, Math.ceil(entries.length / pageSize));
    const currentPage = Math.min(page, pageCount);
    const paginated = Number.isFinite(pageSize);
    const pageStart = paginated ? (currentPage - 1) * pageSize : 0;
    const visibleEntries =
        paginated ? entries.slice(pageStart, pageStart + pageSize) : entries;

    return (
        <>
            <div className="table-responsive">
                <table className={styles.activityTable}>
                    <thead>
                        <tr>{columns.map((column) => <th key={column}>{column}</th>)}</tr>
                    </thead>
                    <tbody>
                        {visibleEntries.map(renderRow)}
                        {visibleEntries.length === 0 && (
                            <tr>
                                <td colSpan={columns.length} className={styles.emptyState}>
                                    <i className="fa-regular fa-folder-open"></i>
                                    <span>{emptyText}</span>
                                </td>
                            </tr>
                        )}
                    </tbody>
                </table>
            </div>
            {paginated && entries.length > 0 && (
                <div className={styles.tablePagination}>
                    <span>
                        Showing {pageStart + 1}-
                        {Math.min(pageStart + pageSize, entries.length)} of{" "}
                        {entries.length}
                    </span>
                    <div>
                        <button
                            type="button"
                            onClick={() =>
                                setPage(Math.max(1, currentPage - 1))
                            }
                            disabled={currentPage === 1}
                            aria-label="Previous activity page"
                        >
                            <i className="fa-solid fa-chevron-left"></i>
                        </button>
                        <span>
                            Page {currentPage} of {pageCount}
                        </span>
                        <button
                            type="button"
                            onClick={() =>
                                setPage(Math.min(pageCount, currentPage + 1))
                            }
                            disabled={currentPage === pageCount}
                            aria-label="Next activity page"
                        >
                            <i className="fa-solid fa-chevron-right"></i>
                        </button>
                    </div>
                </div>
            )}
        </>
    );
}

export default function AdminManageUsers() {
    const { profile } = useAuth();
    const {
        employees,
        admins,
        faceEvents,
        verificationLogs,
        addEmployee,
        updateEmployee,
        deleteEmployee,
        resetEmployeePassword,
        enrollFace,
        resetFace,
    } = useAdminData();

    const [newEmployee, setNewEmployee] = useState({
        name: "",
        email: "",
        phone: "",
        password: "",
    });
    const [notice, setNotice] = useState("");
    const [error, setError] = useState("");
    const [search, setSearch] = useState("");
    const [statusFilter, setStatusFilter] = useState("all");
    const [addEmployeeOpen, setAddEmployeeOpen] = useState(false);
    const [editTarget, setEditTarget] = useState(null);
    const [editEmployeeForm, setEditEmployeeForm] = useState(null);
    const [resetTarget, setResetTarget] = useState(null);
    const [resetPassword, setResetPassword] = useState("");
    const [faceTarget, setFaceTarget] = useState(null);
    const [identityImage, setIdentityImage] = useState("");
    const [statusTarget, setStatusTarget] = useState(null);
    const [deleteTarget, setDeleteTarget] = useState(null);
    const [deleteConfirmation, setDeleteConfirmation] = useState("");
    const [busyAction, setBusyAction] = useState("");
    const [modalClosing, setModalClosing] = useState(false);
    const closeTimerRef = useRef(null);

    const activeCount = employees.filter((employee) => employee.active).length;
    const filteredEmployees = useMemo(() => {
        const query = search.trim().toLowerCase();
        return employees.filter((employee) => {
            const matchesSearch =
                !query ||
                employee.fullName.toLowerCase().includes(query) ||
                employee.email.toLowerCase().includes(query) ||
                (employee.employeeCode || "").toLowerCase().includes(query);
            const matchesStatus =
                statusFilter === "all" ||
                (statusFilter === "active" && employee.active) ||
                (statusFilter === "inactive" && !employee.active);
            return matchesSearch && matchesStatus;
        });
    }, [employees, search, statusFilter]);

    useEffect(
        () => () => {
            if (closeTimerRef.current) {
                window.clearTimeout(closeTimerRef.current);
            }
        },
        [],
    );

    const closeModal = (afterClose) => {
        if (modalClosing) return;
        setModalClosing(true);
        closeTimerRef.current = window.setTimeout(() => {
            afterClose();
            setModalClosing(false);
        }, 160);
    };

    const showError = (requestError) => {
        setNotice("");
        setError(requestError.message);
    };

    const updateNewEmployee = (field, value) => {
        setNewEmployee((current) => ({ ...current, [field]: value }));
    };

    const handleCreateEmployee = async (event) => {
        event.preventDefault();
        const passwordIssue = passwordError(newEmployee.password);
        if (passwordIssue) {
            setNotice("");
            setError(passwordIssue);
            return;
        }
        setBusyAction("create");
        setError("");
        try {
            await addEmployee({
                fullName: newEmployee.name.trim(),
                email: newEmployee.email.trim(),
                phone: newEmployee.phone.trim(),
                password: newEmployee.password,
            });
            setNotice(`Employee account created for ${newEmployee.name.trim()}.`);
            closeModal(() => {
                setAddEmployeeOpen(false);
                setNewEmployee({
                    name: "",
                    email: "",
                    phone: "",
                    password: "",
                });
            });
        } catch (requestError) {
            showError(requestError);
        } finally {
            setBusyAction("");
        }
    };

    const handleToggleEmployeeActive = async (employee) => {
        setBusyAction(`status-${employee.id}`);
        setError("");
        try {
            await updateEmployee(employee.id, { active: !employee.active });
            setNotice(
                `${employee.fullName} is now ${
                    !employee.active ? "active" : "inactive"
                }.`,
            );
            if (statusTarget?.id === employee.id) {
                closeModal(() => setStatusTarget(null));
            }
        } catch (requestError) {
            showError(requestError);
        } finally {
            setBusyAction("");
        }
    };

    const handleEditEmployee = async (event) => {
        event.preventDefault();
        if (!editTarget || !editEmployeeForm) return;
        setBusyAction("edit");
        setError("");
        try {
            await updateEmployee(editTarget.id, {
                fullName: editEmployeeForm.name.trim(),
                email: editEmployeeForm.email.trim(),
                phone: editEmployeeForm.phone.trim(),
            });
            setNotice(`Employee details updated for ${editEmployeeForm.name.trim()}.`);
            closeModal(() => {
                setEditTarget(null);
                setEditEmployeeForm(null);
            });
        } catch (requestError) {
            showError(requestError);
        } finally {
            setBusyAction("");
        }
    };

    const handleResetPassword = async (event) => {
        event.preventDefault();
        if (!resetTarget) return;
        const passwordIssue = passwordError(resetPassword);
        if (passwordIssue) {
            setNotice("");
            setError(passwordIssue);
            return;
        }
        setBusyAction("password");
        setError("");
        try {
            await resetEmployeePassword(resetTarget.id, resetPassword);
            setNotice(`Password updated for ${resetTarget.fullName}.`);
            closeModal(() => {
                setResetTarget(null);
                setResetPassword("");
            });
        } catch (requestError) {
            showError(requestError);
        } finally {
            setBusyAction("");
        }
    };

    const handleDeleteEmployee = async (event) => {
        event.preventDefault();
        if (
            !deleteTarget ||
            deleteConfirmation.trim() !== deleteTarget.fullName
        ) {
            return;
        }
        setBusyAction("delete");
        setError("");
        try {
            await deleteEmployee(deleteTarget.id);
            setNotice(`${deleteTarget.fullName}'s employee account was deleted.`);
            closeModal(() => {
                setDeleteTarget(null);
                setDeleteConfirmation("");
            });
        } catch (requestError) {
            showError(requestError);
        } finally {
            setBusyAction("");
        }
    };

    const handleResetFace = async (account) => {
        if (
            !window.confirm(
                `Remove the enrolled face for ${account.fullName}? They will need to enroll again.`,
            )
        ) {
            return;
        }
        setBusyAction(`face-${account.id}`);
        setError("");
        try {
            await resetFace(account.id);
            setNotice(`Face ID reset for ${account.fullName}.`);
        } catch (requestError) {
            showError(requestError);
        } finally {
            setBusyAction("");
        }
    };

    const handleFaceCapture = async (capture) => {
        await enrollFace(faceTarget.id, { ...capture, identityImage });
        setNotice(`Face ID saved for ${faceTarget.fullName}.`);
        closeModal(() => {
            setFaceTarget(null);
            setIdentityImage("");
        });
    };

    const openDelete = (employee) => {
        setDeleteTarget(employee);
        setDeleteConfirmation("");
        setError("");
    };

    const openEdit = (employee) => {
        setEditTarget(employee);
        setEditEmployeeForm({
            name: employee.fullName,
            email: employee.email,
            phone: employee.phone,
        });
        setError("");
    };

    return (
        <div className={styles.page}>
            <header className={styles.pageHeader}>
                <div>
                    <p className={styles.eyebrow}>Account administration</p>
                    <h1 className={styles.pageTitle}>MANAGE USERS &amp; SECURITY</h1>
                    <p className={styles.pageSubtitle}>
                        Manage staff access, passwords, Face ID, and sign-in activity.
                    </p>
                </div>
                <div className={styles.headerIcon} aria-hidden="true">
                    <i className="fa-solid fa-users-gear"></i>
                </div>
            </header>

            {notice && (
                <div className={`${styles.feedback} ${styles.feedbackSuccess}`} role="status">
                    <i className="fa-solid fa-circle-check"></i>
                    <span>{notice}</span>
                    <button type="button" onClick={() => setNotice("")} aria-label="Dismiss">
                        <i className="fa-solid fa-xmark"></i>
                    </button>
                </div>
            )}
            {error && (
                <div className={`${styles.feedback} ${styles.feedbackError}`} role="alert">
                    <i className="fa-solid fa-circle-exclamation"></i>
                    <span>{error}</span>
                    <button type="button" onClick={() => setError("")} aria-label="Dismiss">
                        <i className="fa-solid fa-xmark"></i>
                    </button>
                </div>
            )}

            <div className={styles.summaryGrid}>
                <div className={styles.summaryCard}>
                    <span className={styles.summaryIcon}><i className="fa-solid fa-user-tie"></i></span>
                    <div><strong>{employees.length}</strong><span>Employee accounts</span></div>
                </div>
                <div className={styles.summaryCard}>
                    <span className={`${styles.summaryIcon} ${styles.successIcon}`}><i className="fa-solid fa-user-check"></i></span>
                    <div><strong>{activeCount}</strong><span>Active employees</span></div>
                </div>
                <div className={styles.summaryCard}>
                    <span className={`${styles.summaryIcon} ${styles.infoIcon}`}><i className="fa-solid fa-face-smile"></i></span>
                    <div><strong>{employees.filter((item) => item.faceEnrolled).length}</strong><span>Employees with Face ID</span></div>
                </div>
            </div>

            <section className={styles.panelCard}>
                    <div className={styles.accountsHeader}>
                        <div className={styles.sectionHeading}>
                            <span className={styles.sectionIcon}><i className="fa-solid fa-address-book"></i></span>
                            <div>
                                <h2>Employee Accounts</h2>
                                <p>{filteredEmployees.length} of {employees.length} shown</p>
                            </div>
                        </div>
                        <div className={styles.listFilters}>
                            <button
                                type="button"
                                className={styles.addButton}
                                onClick={() => {
                                    setAddEmployeeOpen(true);
                                    setError("");
                                }}
                            >
                                <i className="fa-solid fa-user-plus"></i>
                                Add employee
                            </button>
                            <label className={styles.searchBox}>
                                <i className="fa-solid fa-magnifying-glass"></i>
                                <span className="visually-hidden">Search employees</span>
                                <input
                                    type="search"
                                    placeholder="Search name, email, or ID"
                                    value={search}
                                    onChange={(event) => setSearch(event.target.value)}
                                />
                            </label>
                            <select
                                aria-label="Filter by account status"
                                value={statusFilter}
                                onChange={(event) => setStatusFilter(event.target.value)}
                            >
                                <option value="all">All statuses</option>
                                <option value="active">Active</option>
                                <option value="inactive">Inactive</option>
                            </select>
                        </div>
                    </div>

                    <div className={styles.employeeList}>
                        {filteredEmployees.map((employee) => (
                            <article className={styles.employeeRow} key={employee.id}>
                                <div className={styles.avatar} aria-hidden="true">
                                    {employee.fullName.charAt(0).toUpperCase()}
                                </div>
                                <div className={styles.employeeIdentity}>
                                    <div className={styles.employeeNameLine}>
                                        <h3>{employee.fullName}</h3>
                                        <span className={`${styles.statusBadge} ${employee.active ? styles.activeStatus : styles.inactiveStatus}`}>
                                            {employee.active ? "Active" : "Inactive"}
                                        </span>
                                    </div>
                                    <p>{employee.email}</p>
                                    <div className={styles.employeeMeta}>
                                        <span><i className="fa-solid fa-id-badge"></i>{employee.employeeCode || employee.id}</span>
                                        <span><i className="fa-regular fa-clock"></i>{employee.lastLogin}</span>
                                    </div>
                                </div>
                                <div className={styles.faceColumn}>
                                    <FaceStatus account={employee} />
                                </div>
                                <div className={styles.rowActions}>
                                    <button
                                        type="button"
                                        className={styles.actionButton}
                                        onClick={() => openEdit(employee)}
                                        disabled={Boolean(busyAction)}
                                        aria-busy={busyAction === "edit"}
                                    >
                                        <i className="fa-solid fa-pen"></i> Edit
                                    </button>
                                    <button
                                        type="button"
                                        className={styles.actionButton}
                                        onClick={() => {
                                            if (employee.active) {
                                                setStatusTarget(employee);
                                                setError("");
                                                return;
                                            }
                                            handleToggleEmployeeActive(employee);
                                        }}
                                        disabled={Boolean(busyAction)}
                                        aria-busy={busyAction === `status-${employee.id}`}
                                    >
                                        {busyAction === `status-${employee.id}` ? (
                                            <><span className="spinner-border spinner-border-sm" aria-hidden="true"></span> Updating...</>
                                        ) : (
                                            <><i className={`fa-solid ${employee.active ? "fa-user-slash" : "fa-user-check"}`}></i>{employee.active ? "Deactivate" : "Activate"}</>
                                        )}
                                    </button>
                                    <button
                                        type="button"
                                        className={styles.actionButton}
                                        onClick={() => {
                                            setResetTarget(employee);
                                            setResetPassword("");
                                            setError("");
                                        }}
                                        disabled={Boolean(busyAction)}
                                    >
                                        <i className="fa-solid fa-key"></i> Password
                                    </button>
                                    <button
                                        type="button"
                                        className={styles.actionButton}
                                        onClick={() => {
                                            setIdentityImage("");
                                            setFaceTarget(employee);
                                        }}
                                        disabled={Boolean(busyAction)}
                                    >
                                        <i className="fa-solid fa-face-viewfinder"></i>
                                        {employee.faceEnrolled ? "Re-enroll Face" : "Enroll Face"}
                                    </button>
                                    {employee.faceEnrolled && (
                                        <button
                                            type="button"
                                            className={styles.actionButton}
                                            onClick={() => handleResetFace(employee)}
                                            disabled={Boolean(busyAction)}
                                            aria-busy={busyAction === `face-${employee.id}`}
                                        >
                                            {busyAction === `face-${employee.id}` ? (
                                                <><span className="spinner-border spinner-border-sm" aria-hidden="true"></span> Resetting...</>
                                            ) : (
                                                <><i className="fa-solid fa-rotate-left"></i> Reset Face</>
                                            )}
                                        </button>
                                    )}
                                    <span className={styles.actionDivider}></span>
                                    <button
                                        type="button"
                                        className={styles.deleteButton}
                                        onClick={() => openDelete(employee)}
                                        disabled={Boolean(busyAction)}
                                    >
                                        <i className="fa-solid fa-trash-can"></i> Delete
                                    </button>
                                </div>
                            </article>
                        ))}
                        {filteredEmployees.length === 0 && (
                            <div className={styles.emptyState}>
                                <i className="fa-solid fa-users-slash"></i>
                                <span>
                                    {employees.length === 0
                                        ? "No employee accounts have been created yet."
                                        : "No employees match these filters."}
                                </span>
                            </div>
                        )}
                    </div>
            </section>

            <section className={`${styles.panelCard} ${styles.securityPanel}`}>
                <div className={styles.sectionHeading}>
                    <span className={styles.sectionIcon}><i className="fa-solid fa-shield-halved"></i></span>
                    <div>
                        <h2>Admin Face ID</h2>
                        <p>Enrollment controls are ready before Face ID is enabled on the server.</p>
                    </div>
                </div>
                <div className={styles.adminGrid}>
                    {admins.map((admin) => (
                        <article className={styles.adminCard} key={admin.id}>
                            <div className={styles.avatar}>{admin.fullName.charAt(0).toUpperCase()}</div>
                            <div>
                                <strong>{admin.fullName}</strong>
                                {admin.id === profile?.id && <span className={styles.youBadge}>You</span>}
                                <p>{admin.email}</p>
                                <FaceStatus account={admin} />
                            </div>
                            <div className={styles.adminActions}>
                                <button type="button" className={styles.actionButton} onClick={() => {
                                    setIdentityImage("");
                                    setFaceTarget(admin);
                                }} disabled={Boolean(busyAction)}>
                                    <i className="fa-solid fa-face-viewfinder"></i>
                                    {admin.faceEnrolled ? "Re-enroll" : "Enroll"}
                                </button>
                                {admin.faceEnrolled && admin.id !== profile?.id && (
                                    <button
                                        type="button"
                                        className={styles.actionButton}
                                        onClick={() => handleResetFace(admin)}
                                        disabled={Boolean(busyAction)}
                                        aria-busy={busyAction === `face-${admin.id}`}
                                    >
                                        {busyAction === `face-${admin.id}` ? (
                                            <><span className="spinner-border spinner-border-sm" aria-hidden="true"></span> Resetting...</>
                                        ) : (
                                            <><i className="fa-solid fa-rotate-left"></i> Reset</>
                                        )}
                                    </button>
                                )}
                            </div>
                        </article>
                    ))}
                </div>
            </section>

            <div className={styles.activityGrid}>
                <section className={styles.panelCard}>
                    <div className={styles.sectionHeading}>
                        <span className={styles.sectionIcon}><i className="fa-solid fa-camera"></i></span>
                        <div><h2>Face Verification Activity</h2><p>Latest 100 face checks.</p></div>
                    </div>
                    <ActivityTable
                        columns={["Date & time", "Account", "Result", "Device"]}
                        entries={faceEvents}
                        emptyText="No face checks recorded yet."
                        renderRow={(entry) => (
                            <tr key={entry.id}>
                                <td>{entry.timestamp}</td>
                                <td><strong>{entry.accountName}</strong><small>{entry.role}</small></td>
                                <td><span className={`${styles.eventResult} ${entry.result === "passed" ? styles.passed : styles.failed}`}>{entry.result}</span></td>
                                <td>{entry.device}</td>
                            </tr>
                        )}
                    />
                </section>
                <section className={styles.panelCard}>
                    <div className={styles.sectionHeading}>
                        <span className={styles.sectionIcon}><i className="fa-solid fa-right-to-bracket"></i></span>
                        <div><h2>Sign-In Activity</h2><p>Latest 100 successful and failed attempts.</p></div>
                    </div>
                    <ActivityTable
                        columns={["Date & time", "Account", "Role", "Activity"]}
                        entries={verificationLogs}
                        pageSize={10}
                        emptyText="No sign-in activity recorded yet."
                        renderRow={(entry) => (
                            <tr key={entry.id}>
                                <td>{entry.timestamp}</td>
                                <td><strong>{entry.adminName}</strong>{entry.email && <small>{entry.email}</small>}</td>
                                <td>{entry.role}</td>
                                <td>{entry.action}</td>
                            </tr>
                        )}
                    />
                </section>
            </div>

            {faceTarget && (
                <Modal title={`Face ID for ${faceTarget.fullName}`} onClose={() => closeModal(() => {
                    setFaceTarget(null);
                    setIdentityImage("");
                })} closing={modalClosing}>
                    <p className={styles.modalIntro}>
                        Upload the person's ID, then capture them on this device.
                        The scan asks them to turn their head briefly.
                    </p>
                    <IdentityDocumentInput onChange={setIdentityImage} />
                    <FaceCapture
                        actionLabel="Capture face"
                        disabled={!identityImage}
                        disabledMessage="Upload the ID photo first"
                        onCapture={handleFaceCapture}
                    />
                </Modal>
            )}

            {addEmployeeOpen && (
                <Modal
                    title="Add Employee"
                    onClose={() => closeModal(() => setAddEmployeeOpen(false))}
                    busy={busyAction === "create"}
                    closing={modalClosing}
                >
                    <p className={styles.modalIntro}>
                        Create a secure employee login.
                    </p>
                    <form onSubmit={handleCreateEmployee} className={styles.modalForm}>
                        <div className={styles.formGrid}>
                            <label>
                                <span>Full name</span>
                                <input
                                    type="text"
                                    value={newEmployee.name}
                                    onChange={(event) => updateNewEmployee("name", event.target.value)}
                                    maxLength={120}
                                    autoComplete="name"
                                    autoFocus
                                    required
                                />
                            </label>
                            <label>
                                <span>Email address</span>
                                <input
                                    type="email"
                                    value={newEmployee.email}
                                    onChange={(event) => updateNewEmployee("email", event.target.value)}
                                    maxLength={254}
                                    autoComplete="email"
                                    required
                                />
                            </label>
                            <label>
                                <span>Mobile number <small>optional</small></span>
                                <input
                                    type="tel"
                                    value={newEmployee.phone}
                                    onChange={(event) => updateNewEmployee("phone", event.target.value)}
                                    maxLength={40}
                                    autoComplete="tel"
                                />
                            </label>
                        </div>
                        <label>
                            <span>Temporary password</span>
                            <input
                                type="password"
                                value={newEmployee.password}
                                onChange={(event) => updateNewEmployee("password", event.target.value)}
                                autoComplete="new-password"
                                minLength={12}
                                required
                            />
                            <small className={styles.fieldHelp}>
                                Use 12+ characters with uppercase, lowercase, number, and symbol.
                            </small>
                        </label>
                        <div className={styles.modalActions}>
                            <button
                                type="button"
                                className={styles.secondaryButton}
                                onClick={() => closeModal(() => setAddEmployeeOpen(false))}
                                disabled={busyAction === "create"}
                            >
                                Cancel
                            </button>
                            <button type="submit" className={styles.primaryButton} disabled={busyAction === "create"}>
                                {busyAction === "create" ? (
                                    <><span className="spinner-border spinner-border-sm" aria-hidden="true"></span> Creating...</>
                                ) : (
                                    <><i className="fa-solid fa-user-plus"></i> Create employee</>
                                )}
                            </button>
                        </div>
                    </form>
                </Modal>
            )}

            {editTarget && editEmployeeForm && (
                <Modal title={`Edit ${editTarget.fullName}`} onClose={() => closeModal(() => setEditTarget(null))} busy={busyAction === "edit"} closing={modalClosing}>
                    <form onSubmit={handleEditEmployee} className={styles.modalForm}>
                        <label>
                            <span>Full name</span>
                            <input
                                type="text"
                                value={editEmployeeForm.name}
                                onChange={(event) => setEditEmployeeForm((current) => ({ ...current, name: event.target.value }))}
                                maxLength={120}
                                autoFocus
                                required
                            />
                        </label>
                        <label>
                            <span>Email address</span>
                            <input
                                type="email"
                                value={editEmployeeForm.email}
                                onChange={(event) => setEditEmployeeForm((current) => ({ ...current, email: event.target.value }))}
                                maxLength={254}
                                required
                            />
                        </label>
                        <label>
                            <span>Mobile number <small>optional</small></span>
                            <input
                                type="tel"
                                value={editEmployeeForm.phone}
                                onChange={(event) => setEditEmployeeForm((current) => ({ ...current, phone: event.target.value }))}
                                maxLength={40}
                            />
                        </label>
                        <button type="submit" className={styles.primaryButton} disabled={busyAction === "edit"}>
                            {busyAction === "edit" ? "Saving..." : "Save employee details"}
                        </button>
                    </form>
                </Modal>
            )}

            {resetTarget && (
                <Modal title={`Set Password for ${resetTarget.fullName}`} onClose={() => closeModal(() => setResetTarget(null))} busy={busyAction === "password"} closing={modalClosing}>
                    <form onSubmit={handleResetPassword} className={styles.modalForm}>
                        <label>
                            <span>New password</span>
                            <input
                                type="password"
                                value={resetPassword}
                                onChange={(event) => setResetPassword(event.target.value)}
                                autoComplete="new-password"
                                minLength={12}
                                autoFocus
                                required
                            />
                        </label>
                        <p className={styles.fieldHelp}>Use 12+ characters with uppercase, lowercase, number, and symbol.</p>
                        <button type="submit" className={styles.primaryButton} disabled={busyAction === "password"}>
                            {busyAction === "password" ? "Saving..." : "Save password"}
                        </button>
                    </form>
                </Modal>
            )}

            {statusTarget && (
                <Modal
                    title={`Deactivate ${statusTarget.fullName}?`}
                    onClose={() => closeModal(() => setStatusTarget(null))}
                    busy={busyAction === `status-${statusTarget.id}`}
                    closing={modalClosing}
                >
                    <p className={styles.modalIntro}>
                        Confirm that this employee should temporarily lose access.
                    </p>
                    <div className={styles.confirmationWarning}>
                        <span><i className="fa-solid fa-user-lock"></i></span>
                        <div>
                            <strong>Sign-in access will be disabled.</strong>
                            <p>
                                {statusTarget.fullName} will not be able to sign in until an Admin
                                activates the account again. Their data and activity history
                                will remain unchanged.
                            </p>
                        </div>
                    </div>
                    <div className={styles.modalActions}>
                        <button
                            type="button"
                            className={styles.secondaryButton}
                            onClick={() => closeModal(() => setStatusTarget(null))}
                            disabled={busyAction === `status-${statusTarget.id}`}
                        >
                            Keep active
                        </button>
                        <button
                            type="button"
                            className={styles.confirmStatusButton}
                            onClick={() => handleToggleEmployeeActive(statusTarget)}
                            disabled={busyAction === `status-${statusTarget.id}`}
                        >
                            {busyAction === `status-${statusTarget.id}` ? (
                                <><span className="spinner-border spinner-border-sm" aria-hidden="true"></span> Deactivating...</>
                            ) : (
                                <><i className="fa-solid fa-user-slash"></i> Deactivate employee</>
                            )}
                        </button>
                    </div>
                </Modal>
            )}

            {deleteTarget && (
                <Modal
                    title="Delete employee account?"
                    onClose={() => closeModal(() => setDeleteTarget(null))}
                    busy={busyAction === "delete"}
                    closing={modalClosing}
                >
                    <p className={styles.modalIntro}>
                        Review this action carefully before permanently deleting the account.
                    </p>
                    <div className={styles.deleteWarning}>
                        <span><i className="fa-solid fa-triangle-exclamation"></i></span>
                        <div>
                            <strong>This permanently removes access.</strong>
                            <p>
                                {deleteTarget.fullName} will no longer be able to sign in. Historical
                                orders and security activity will be preserved.
                            </p>
                        </div>
                    </div>
                    <form onSubmit={handleDeleteEmployee} className={styles.modalForm}>
                        <label>
                            <span>
                                Type <strong>{deleteTarget.fullName}</strong> to confirm
                            </span>
                            <input
                                type="text"
                                value={deleteConfirmation}
                                onChange={(event) => setDeleteConfirmation(event.target.value)}
                                autoComplete="off"
                                autoFocus
                            />
                        </label>
                        <div className={styles.modalActions}>
                            <button type="button" className={styles.secondaryButton} onClick={() => closeModal(() => setDeleteTarget(null))} disabled={busyAction === "delete"}>
                                Keep account
                            </button>
                            <button
                                type="submit"
                                className={styles.confirmDeleteButton}
                                disabled={
                                    busyAction === "delete" ||
                                    deleteConfirmation.trim() !== deleteTarget.fullName
                                }
                            >
                                <i className="fa-solid fa-trash-can"></i>
                                {busyAction === "delete" ? "Deleting..." : "Delete permanently"}
                            </button>
                        </div>
                    </form>
                </Modal>
            )}
        </div>
    );
}
