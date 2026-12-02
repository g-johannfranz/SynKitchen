import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
    getStockBadgeStatus,
    useAdminData,
} from "../../context/AdminDataContext";
import { numericInputProps } from "../../lib/validation";
import styles from "./AdminInventory.module.css";

const EMPTY_ITEM = {
    sku: "",
    name: "",
    category: "",
    unit: "",
    lowStockThreshold: "0",
};

const STOCK_MOVEMENTS_PAGE_SIZE = 10;

function parseScannerValue(rawValue) {
    const value = [...String(rawValue || "")]
        .filter((character) => {
            const code = character.charCodeAt(0);
            return code > 31 && code !== 127;
        })
        .join("")
        .replace(/^\][A-Za-z0-9]/, "")
        .trim();
    const [sku = "", dateOrName = "", quantityOrCategory = ""] =
        value.split("|").map((part) => part.trim());
    const expirationDate = /^\d{4}-\d{2}-\d{2}$/.test(dateOrName)
        ? dateOrName
        : "";

    return {
        sku: sku.toUpperCase(),
        expirationDate,
        quantity: expirationDate ? quantityOrCategory : dateOrName || "",
    };
}

function Modal({ eyebrow, title, children, onClose, wide = false, closing = false }) {
    return (
        <div
            className={`${styles.modalBackdrop} ${
                closing ? styles.modalBackdropClosing : ""
            }`}
            role="dialog"
            aria-modal="true"
            aria-labelledby="inventory-modal-title"
            onMouseDown={(event) => {
                if (event.target === event.currentTarget) onClose();
            }}
        >
            <div
                className={`${styles.modalBox} ${wide ? styles.modalWide : ""} ${
                    closing ? styles.modalBoxClosing : ""
                }`}
            >
                <div className={styles.modalHeader}>
                    <div>
                        {eyebrow && (
                            <span className={styles.eyebrow}>{eyebrow}</span>
                        )}
                        <h2 id="inventory-modal-title">{title}</h2>
                    </div>
                    <button
                        type="button"
                        className="btn-close"
                        aria-label="Close"
                        onClick={onClose}
                    ></button>
                </div>
                {children}
            </div>
        </div>
    );
}

export default function AdminInventory() {
    const {
        ingredients,
        archivedIngredients,
        stockAdjustments,
        adjustIngredientStock,
        updateBatchQuantity,
        createIngredient,
        updateIngredient,
        archiveIngredient,
        restoreIngredient,
        deleteIngredientPermanently,
    } = useAdminData();

    const [searchTerm, setSearchTerm] = useState("");
    const [statusFilter, setStatusFilter] = useState("All");
    const [inventoryView, setInventoryView] = useState("active");
    const [expandedItems, setExpandedItems] = useState(() => new Set());
    const [modal, setModal] = useState(null);
    const [selectedItem, setSelectedItem] = useState(null);
    const [selectedBatch, setSelectedBatch] = useState(null);
    const [itemForm, setItemForm] = useState(EMPTY_ITEM);
    const [scanValue, setScanValue] = useState("");
    const [stockSearch, setStockSearch] = useState("");
    const [stockQuantity, setStockQuantity] = useState("");
    const [stockExpiration, setStockExpiration] = useState("");
    const [stockNonPerishable, setStockNonPerishable] = useState(false);
    const [stockReason, setStockReason] = useState("");
    const [feedbackMsg, setFeedbackMsg] = useState("");
    const [errorMsg, setErrorMsg] = useState("");
    const [confirmation, setConfirmation] = useState(null);
    const [modalClosing, setModalClosing] = useState(false);
    const [stockMovementsPage, setStockMovementsPage] = useState(1);
    const closeTimerRef = useRef(null);
    const scanInputRef = useRef(null);

    const filteredStock = useMemo(() => {
        const query = searchTerm.trim().toLowerCase();
        const source =
            inventoryView === "archived" ? archivedIngredients : ingredients;
        return source.filter((item) => {
            const status = getStockBadgeStatus(item);
            return (
                (statusFilter === "All" || status === statusFilter) &&
                (!query ||
                    item.name.toLowerCase().includes(query) ||
                    item.sku.toLowerCase().includes(query))
            );
        });
    }, [
        archivedIngredients,
        ingredients,
        inventoryView,
        searchTerm,
        statusFilter,
    ]);

    const stockMatches = useMemo(() => {
        const query = stockSearch.trim().toLowerCase();
        if (!query) return ingredients.slice(0, 8);
        return ingredients
            .filter(
                (item) =>
                    item.name.toLowerCase().includes(query) ||
                    item.sku.toLowerCase().includes(query),
            )
            .slice(0, 8);
    }, [ingredients, stockSearch]);

    const stockMovementsPageCount = Math.max(
        1,
        Math.ceil(stockAdjustments.length / STOCK_MOVEMENTS_PAGE_SIZE),
    );
    const currentStockMovementsPage = Math.min(
        stockMovementsPage,
        stockMovementsPageCount,
    );
    const stockMovementsStart =
        (currentStockMovementsPage - 1) * STOCK_MOVEMENTS_PAGE_SIZE;
    const visibleStockAdjustments = stockAdjustments.slice(
        stockMovementsStart,
        stockMovementsStart + STOCK_MOVEMENTS_PAGE_SIZE,
    );

    useEffect(() => {
        if (modal === "add-item" || modal === "add-stock") {
            window.setTimeout(() => scanInputRef.current?.focus(), 0);
        }
    }, [modal]);

    useEffect(() => {
        if (!feedbackMsg) return undefined;
        const timer = window.setTimeout(() => setFeedbackMsg(""), 3000);
        return () => window.clearTimeout(timer);
    }, [feedbackMsg]);

    useEffect(
        () => () => {
            if (closeTimerRef.current) {
                window.clearTimeout(closeTimerRef.current);
            }
        },
        [],
    );

    const closeModal = () => {
        if (modalClosing) return;
        setModalClosing(true);
        closeTimerRef.current = window.setTimeout(() => {
            setModal(null);
            setConfirmation(null);
            setSelectedItem(null);
            setSelectedBatch(null);
            setScanValue("");
            setStockSearch("");
            setStockQuantity("");
            setStockExpiration("");
            setStockNonPerishable(false);
            setStockReason("");
            setErrorMsg("");
            setModalClosing(false);
        }, 160);
    };

    const openAddItem = () => {
        if (closeTimerRef.current) window.clearTimeout(closeTimerRef.current);
        setModalClosing(false);
        setItemForm(EMPTY_ITEM);
        setModal("add-item");
    };

    const openAddStock = (item = null) => {
        if (closeTimerRef.current) window.clearTimeout(closeTimerRef.current);
        setModalClosing(false);
        setSelectedItem(item);
        setStockSearch(item?.name || "");
        setStockQuantity("");
        setStockExpiration("");
        setStockNonPerishable(false);
        setStockReason("");
        setScanValue("");
        setModal("add-stock");
    };

    const openEditItem = (item) => {
        if (closeTimerRef.current) window.clearTimeout(closeTimerRef.current);
        setModalClosing(false);
        setSelectedItem(item);
        setItemForm({
            sku: item.sku,
            name: item.name,
            category: item.category,
            unit: item.unit,
            lowStockThreshold: String(item.lowStockThreshold),
        });
        setModal("edit-item");
    };

    const openEditBatch = (item, batch) => {
        if (closeTimerRef.current) window.clearTimeout(closeTimerRef.current);
        setModalClosing(false);
        setSelectedItem(item);
        setSelectedBatch(batch);
        setStockQuantity(String(batch.quantity));
        setStockReason("");
        setErrorMsg("");
        setModal("edit-batch");
    };

    const updateItemField = (field, value) => {
        setItemForm((current) => ({ ...current, [field]: value }));
    };

    const duplicateItem = useMemo(() => {
        if (modal !== "add-item") return null;
        const sku = itemForm.sku.trim().toUpperCase();
        const name = itemForm.name.trim().replace(/\s+/g, " ").toLowerCase();
        return (
            [...ingredients, ...archivedIngredients].find(
                (item) =>
                    (sku && item.sku.toUpperCase() === sku) ||
                    (name &&
                        item.name
                            .trim()
                            .replace(/\s+/g, " ")
                            .toLowerCase() === name),
            ) || null
        );
    }, [
        archivedIngredients,
        ingredients,
        itemForm.name,
        itemForm.sku,
        modal,
    ]);

    const applyNewItemScan = (rawValue = scanValue) => {
        const parsed = parseScannerValue(rawValue);
        if (!parsed.sku) return;
        const existing = [...ingredients, ...archivedIngredients].find(
            (item) => item.sku.toUpperCase() === parsed.sku,
        );
        if (existing) {
            updateItemField("sku", existing.sku);
            updateItemField("name", existing.name);
            setScanValue("");
            setFeedbackMsg(
                existing.active
                    ? `${existing.name} already exists. Do you want to add stock to this product?`
                    : `${existing.name} is archived. Restore it instead.`,
            );
            return;
        }
        updateItemField("sku", parsed.sku);
        setScanValue("");
        setFeedbackMsg("Barcode captured. Complete the product details.");
    };

    const applyStockScan = (rawValue = scanValue) => {
        const parsed = parseScannerValue(rawValue);
        if (!parsed.sku) return;
        const found = ingredients.find(
            (item) => item.sku.toUpperCase() === parsed.sku,
        );
        if (!found) {
            setErrorMsg(
                `No inventory item uses ${parsed.sku}. Add the parent product first.`,
            );
            return;
        }

        setSelectedItem(found);
        setStockSearch(found.name);
        if (parsed.expirationDate) {
            setStockExpiration(parsed.expirationDate);
            setStockNonPerishable(false);
        }
        if (parsed.quantity && Number(parsed.quantity) > 0) {
            setStockQuantity(parsed.quantity);
        }
        setScanValue("");
        setErrorMsg("");
        setFeedbackMsg(
            `Scanned ${found.name}${parsed.expirationDate ? " with expiration date and quantity" : ""}.`,
        );
    };

    const handleCreateIngredient = async (event) => {
        event.preventDefault();
        if (duplicateItem) {
            setErrorMsg(
                duplicateItem.active
                    ? `${duplicateItem.name} already exists. Add stock to the existing product instead.`
                    : `${duplicateItem.name} is archived. Restore it instead.`,
            );
            return;
        }
        const threshold = Number(itemForm.lowStockThreshold);
        if (!Number.isFinite(threshold) || threshold < 0) {
            setErrorMsg("Low-stock alert must be zero or more.");
            return;
        }

        setErrorMsg("");
        try {
            await createIngredient({
                ...itemForm,
                sku: itemForm.sku.trim(),
                name: itemForm.name.trim(),
                category: itemForm.category.trim(),
                unit: itemForm.unit.trim(),
                quantity: 0,
                lowStockThreshold: threshold,
                expirationDate: null,
            });
            setFeedbackMsg(`Added ${itemForm.name.trim()} to inventory.`);
            closeModal();
        } catch (requestError) {
            setErrorMsg(requestError.message);
        }
    };

    const handleEditIngredient = async (event) => {
        event.preventDefault();
        setErrorMsg("");
        try {
            await updateIngredient(selectedItem.id, {
                name: itemForm.name.trim(),
                category: itemForm.category.trim(),
                unit: itemForm.unit.trim(),
                lowStockThreshold: Number(itemForm.lowStockThreshold),
            });
            setFeedbackMsg(`Updated ${itemForm.name.trim()}.`);
            closeModal();
        } catch (requestError) {
            setErrorMsg(requestError.message);
        }
    };

    const handleAddStock = async (event) => {
        event.preventDefault();
        if (!selectedItem) {
            setErrorMsg("Search or scan a product before adding stock.");
            return;
        }
        const quantity = Number(stockQuantity);
        if (!Number.isFinite(quantity) || quantity <= 0) {
            setErrorMsg("Stock quantity must be greater than zero.");
            return;
        }
        if (!stockNonPerishable && !stockExpiration) {
            setErrorMsg(
                "Expiration date is required unless this stock is non-perishable.",
            );
            return;
        }
        setErrorMsg("");
        try {
            await adjustIngredientStock({
                ingredientId: selectedItem.id,
                delta: quantity,
                reason: stockReason.trim() || "Stock received",
                expirationDate: stockExpiration,
                nonPerishable: stockNonPerishable,
            });
            setFeedbackMsg(
                `Added ${quantity} ${selectedItem.unit} of ${selectedItem.name} as a new batch.`,
            );
            setExpandedItems((current) => {
                const next = new Set(current);
                next.add(selectedItem.id);
                return next;
            });
            closeModal();
        } catch (requestError) {
            setErrorMsg(requestError.message);
        }
    };

    const handleEditBatch = async (event) => {
        event.preventDefault();
        if (!selectedBatch) return;
        const quantity = Number(stockQuantity);
        if (!Number.isFinite(quantity) || quantity < 0) {
            setErrorMsg("Batch quantity must be zero or greater.");
            return;
        }
        setErrorMsg("");
        try {
            await updateBatchQuantity(
                selectedBatch.id,
                quantity,
                stockReason.trim(),
            );
            setFeedbackMsg(
                `Updated ${selectedBatch.batchCode} to ${quantity} ${selectedItem.unit}.`,
            );
            closeModal();
        } catch (requestError) {
            setErrorMsg(requestError.message);
        }
    };

    const requestArchiveIngredient = (item) => {
        setErrorMsg("");
        setConfirmation({ type: "archive", item });
    };

    const requestDeleteIngredient = (item) => {
        setErrorMsg("");
        setConfirmation({ type: "delete", item });
    };

    const handleArchiveIngredient = async (item) => {
        setErrorMsg("");
        try {
            await archiveIngredient(item.id);
            setFeedbackMsg(`${item.name} was archived.`);
            closeModal();
        } catch (requestError) {
            setErrorMsg(requestError.message);
        }
    };

    const handleRestoreIngredient = async (item) => {
        setErrorMsg("");
        try {
            await restoreIngredient(item.id);
            setFeedbackMsg(`${item.name} was restored to active inventory.`);
        } catch (requestError) {
            setErrorMsg(requestError.message);
        }
    };

    const handleDeleteIngredient = async (item) => {
        setErrorMsg("");
        try {
            await deleteIngredientPermanently(item.id);
            setFeedbackMsg(`${item.name} was permanently deleted.`);
            closeModal();
        } catch (requestError) {
            setErrorMsg(requestError.message);
        }
    };

    const toggleExpanded = (itemId) => {
        setExpandedItems((current) => {
            const next = new Set(current);
            if (next.has(itemId)) next.delete(itemId);
            else next.add(itemId);
            return next;
        });
    };

    const statusBadgeClass = (status) => {
        if (status === "Out of Stock") return "bg-danger";
        if (status === "Low Stock") return "bg-warning text-dark";
        if (status === "Expiring Soon") return "bg-info text-dark";
        return "bg-success";
    };

    return (
        <div>
            <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
                <div>
                    <h1 className={styles.pageTitle}>
                        INVENTORY &amp; EXPIRATION LEDGER
                    </h1>
                    <p className="text-muted small mb-0">
                        One product, with every delivery and expiration date
                        kept as a separate stock batch.
                    </p>
                </div>
                <div className="d-flex flex-wrap gap-2">
                    <Link
                        to="/admin/menu-recipes"
                        className="btn btn-sm btn-dark"
                    >
                        <i className="fa-solid fa-utensils me-1"></i>
                        Edit Menu Recipes
                    </Link>
                    <button
                        type="button"
                        className="btn btn-sm btn-outline-dark"
                        onClick={() => openAddStock()}
                    >
                        <i className="fa-solid fa-boxes-stacked me-1"></i>
                        Add Stock
                    </button>
                    <button
                        type="button"
                        className="btn btn-sm btn-warning fw-bold"
                        onClick={openAddItem}
                    >
                        <i className="fa-solid fa-plus me-1"></i>
                        Add Inventory Item
                    </button>
                </div>
            </div>

            <div className={`${styles.inventoryTabs} mb-3`} role="tablist">
                <button
                    type="button"
                    role="tab"
                    aria-selected={inventoryView === "active"}
                    className={inventoryView === "active" ? styles.activeTab : ""}
                    onClick={() => setInventoryView("active")}
                >
                    Active Products
                    <span className="badge bg-dark ms-2">{ingredients.length}</span>
                </button>
                <button
                    type="button"
                    role="tab"
                    aria-selected={inventoryView === "archived"}
                    className={inventoryView === "archived" ? styles.activeTab : ""}
                    onClick={() => setInventoryView("archived")}
                >
                    Archived
                    <span className="badge bg-secondary ms-2">
                        {archivedIngredients.length}
                    </span>
                </button>
            </div>

            {inventoryView === "archived" && (
                <div className="alert alert-warning py-2 px-3 small mb-3">
                    Archived products stay here for review and can be restored.
                    Permanent deletion is allowed only when the product has no
                    stock, recipe, modifier, or movement history.
                </div>
            )}

            {feedbackMsg && (
                <div className="alert alert-success py-2 px-3 small mb-3">
                    <i className="fa-solid fa-circle-check me-2"></i>
                    {feedbackMsg}
                </div>
            )}
            {errorMsg && !modal && (
                <div className="alert alert-danger py-2 px-3 small mb-3" role="alert">
                    {errorMsg}
                </div>
            )}

            <div className={`${styles.panelCard} mb-4`}>
                <div className="row g-2 mb-3">
                    <div className="col-12 col-md-7">
                        <input
                            type="search"
                            className="form-control form-control-sm"
                            placeholder="Search product name or barcode..."
                            value={searchTerm}
                            onChange={(event) => setSearchTerm(event.target.value)}
                        />
                    </div>
                    <div className="col-12 col-md-5">
                        <select
                            className="form-select form-select-sm"
                            value={statusFilter}
                            onChange={(event) => setStatusFilter(event.target.value)}
                        >
                            <option value="All">All Stock Statuses</option>
                            <option value="In Stock">In Stock</option>
                            <option value="Low Stock">Low Stock</option>
                            <option value="Out of Stock">Out of Stock</option>
                            <option value="Expiring Soon">Expiring Soon</option>
                        </select>
                    </div>
                </div>

                <div className="table-responsive">
                    <table className="table table-hover align-middle mb-0 bg-white">
                        <thead>
                            <tr>
                                <th>Product / Batch</th>
                                <th>Code</th>
                                <th>Stock</th>
                                <th>Expiration</th>
                                <th>Status</th>
                                <th>Action</th>
                            </tr>
                        </thead>
                        <tbody>
                            {filteredStock.map((item) => {
                                const status = getStockBadgeStatus(item);
                                const batches = item.batches || [];
                                const expanded = expandedItems.has(item.id);
                                return (
                                    <Fragment key={item.id}>
                                        <tr className={styles.parentRow}>
                                            <td>
                                                <button
                                                    type="button"
                                                    className={styles.expandButton}
                                                    onClick={() => toggleExpanded(item.id)}
                                                    aria-expanded={expanded}
                                                    disabled={batches.length === 0}
                                                >
                                                    <i
                                                        className={`fa-solid fa-chevron-${expanded ? "down" : "right"}`}
                                                    ></i>
                                                    <span>
                                                        <strong>{item.name}</strong>
                                                        <small className="d-block text-muted">
                                                            {batches.length} stock{" "}
                                                            {batches.length === 1 ? "batch" : "batches"}
                                                        </small>
                                                    </span>
                                                </button>
                                            </td>
                                            <td className="small text-muted">{item.sku}</td>
                                            <td>
                                                <strong>{item.quantity}</strong> {item.unit}
                                                <small className="d-block text-muted">
                                                    alert at {item.lowStockThreshold} {item.unit}
                                                </small>
                                            </td>
                                            <td className="small">
                                                {item.expirationDate || "No active batch"}
                                                {batches.length > 1 && (
                                                    <small className="d-block text-muted">
                                                        earliest date shown
                                                    </small>
                                                )}
                                            </td>
                                            <td>
                                                <span className={`badge ${statusBadgeClass(status)}`}>
                                                    {status}
                                                </span>
                                            </td>
                                            <td>
                                                <div className="d-flex flex-wrap gap-1">
                                                    {inventoryView === "active" ? (
                                                        <>
                                                            <button
                                                                type="button"
                                                                className="btn btn-sm btn-outline-success"
                                                                onClick={() =>
                                                                    openAddStock(item)
                                                                }
                                                            >
                                                                Add Stock
                                                            </button>
                                                            <button
                                                                type="button"
                                                                className="btn btn-sm btn-outline-dark"
                                                                onClick={() =>
                                                                    openEditItem(item)
                                                                }
                                                            >
                                                                Edit
                                                            </button>
                                                            <button
                                                                type="button"
                                                                className="btn btn-sm btn-outline-danger"
                                                                onClick={() =>
                                                                    requestArchiveIngredient(item)
                                                                }
                                                            >
                                                                Archive
                                                            </button>
                                                        </>
                                                    ) : (
                                                        <>
                                                            <button
                                                                type="button"
                                                                className="btn btn-sm btn-outline-success"
                                                                onClick={() =>
                                                                    handleRestoreIngredient(item)
                                                                }
                                                            >
                                                                Restore
                                                            </button>
                                                            <button
                                                                type="button"
                                                                className="btn btn-sm btn-danger"
                                                                onClick={() =>
                                                                    requestDeleteIngredient(item)
                                                                }
                                                            >
                                                                Delete Permanently
                                                            </button>
                                                        </>
                                                    )}
                                                </div>
                                            </td>
                                        </tr>
                                        {expanded &&
                                            batches.map((batch, index) => (
                                                <tr
                                                    key={batch.id}
                                                    className={styles.batchRow}
                                                >
                                                    <td>
                                                        <span className={styles.batchMarker}></span>
                                                        <strong>Batch {index + 1}</strong>
                                                        <small className="d-block text-muted">
                                                            {batch.batchCode}
                                                        </small>
                                                    </td>
                                                    <td className="small text-muted">
                                                        {item.sku}
                                                    </td>
                                                    <td>
                                                        <strong>{batch.quantity}</strong> {item.unit}
                                                    </td>
                                                    <td>{batch.expirationDate || "No expiration"}</td>
                                                    <td>
                                                        <span
                                                            className={`badge ${
                                                                batch.active
                                                                    ? "bg-light text-dark border"
                                                                    : "bg-secondary"
                                                            }`}
                                                        >
                                                            {batch.active
                                                                ? "Active batch"
                                                                : "Depleted batch"}
                                                        </span>
                                                    </td>
                                                    <td>
                                                        <button
                                                            type="button"
                                                            className="btn btn-sm btn-outline-dark"
                                                            onClick={() =>
                                                                openEditBatch(
                                                                    item,
                                                                    batch,
                                                                )
                                                            }
                                                        >
                                                            Edit quantity
                                                        </button>
                                                    </td>
                                                </tr>
                                            ))}
                                    </Fragment>
                                );
                            })}
                            {filteredStock.length === 0 && (
                                <tr>
                                    <td colSpan="6" className="text-center text-muted py-4">
                                        {inventoryView === "archived"
                                            ? "No archived products."
                                            : "No products match this search."}
                                    </td>
                                </tr>
                            )}
                        </tbody>
                    </table>
                </div>
            </div>

            <div className={styles.panelCard}>
                <h2 className="h5 fw-bold mb-1">Recent Stock Movements</h2>
                <p className="small text-muted mb-3">
                    Delivery, adjustment, order usage, and restoration history.
                </p>
                <div className="table-responsive">
                    <table className="table table-sm align-middle mb-0 bg-white">
                        <thead>
                            <tr>
                                <th>Date &amp; Time</th>
                                <th>Ingredient</th>
                                <th>Change</th>
                                <th>Reason Note</th>
                                <th>Updated By</th>
                            </tr>
                        </thead>
                        <tbody>
                            {visibleStockAdjustments.map((adjustment) => (
                                <tr key={adjustment.id}>
                                    <td className="small text-muted">
                                        {adjustment.timestamp}
                                    </td>
                                    <td className="fw-semibold small">
                                        {adjustment.ingredientName}
                                    </td>
                                    <td
                                        className={`fw-bold small ${
                                            adjustment.change.startsWith("+")
                                                ? "text-success"
                                                : "text-danger"
                                        }`}
                                    >
                                        {adjustment.change}
                                    </td>
                                    <td className="small">{adjustment.reason}</td>
                                    <td className="small text-muted">
                                        {adjustment.by}
                                    </td>
                                </tr>
                            ))}
                            {visibleStockAdjustments.length === 0 && (
                                <tr>
                                    <td
                                        colSpan="5"
                                        className="text-center text-muted py-4"
                                    >
                                        No stock movements recorded yet.
                                    </td>
                                </tr>
                            )}
                        </tbody>
                    </table>
                </div>
                {stockAdjustments.length > 0 && (
                    <div className={styles.pagination}>
                        <span>
                            Showing {stockMovementsStart + 1}-
                            {Math.min(
                                stockMovementsStart +
                                    STOCK_MOVEMENTS_PAGE_SIZE,
                                stockAdjustments.length,
                            )}{" "}
                            of {stockAdjustments.length}
                        </span>
                        <div>
                            <button
                                type="button"
                                className="btn btn-sm btn-outline-secondary"
                                onClick={() =>
                                    setStockMovementsPage(
                                        Math.max(
                                            1,
                                            currentStockMovementsPage - 1,
                                        ),
                                    )
                                }
                                disabled={currentStockMovementsPage === 1}
                                aria-label="Previous stock movements page"
                            >
                                <i className="fa-solid fa-chevron-left me-1"></i>
                                Previous
                            </button>
                            <span>
                                Page {currentStockMovementsPage} of{" "}
                                {stockMovementsPageCount}
                            </span>
                            <button
                                type="button"
                                className="btn btn-sm btn-outline-secondary"
                                onClick={() =>
                                    setStockMovementsPage(
                                        Math.min(
                                            stockMovementsPageCount,
                                            currentStockMovementsPage + 1,
                                        ),
                                    )
                                }
                                disabled={
                                    currentStockMovementsPage ===
                                    stockMovementsPageCount
                                }
                                aria-label="Next stock movements page"
                            >
                                Next
                                <i className="fa-solid fa-chevron-right ms-1"></i>
                            </button>
                        </div>
                    </div>
                )}
            </div>

            {(modal === "add-item" || modal === "edit-item") && (
                <Modal
                    closing={modalClosing}
                    eyebrow={
                        modal === "add-item"
                            ? "New inventory product"
                            : "Product details"
                    }
                    title={modal === "add-item" ? "Add Inventory Item" : `Edit ${selectedItem?.name}`}
                    onClose={closeModal}
                >
                    {errorMsg && (
                        <div className="alert alert-danger py-2 px-3 small" role="alert">
                            {errorMsg}
                        </div>
                    )}
                    <form
                        onSubmit={
                            modal === "add-item"
                                ? handleCreateIngredient
                                : handleEditIngredient
                        }
                    >
                        {modal === "add-item" && (
                            <div className={`${styles.scanBox} mb-3`}>
                                <label className="form-label small fw-bold">
                                    Scan a barcode or QR code
                                </label>
                                <div className="input-group input-group-sm">
                                    <input
                                        ref={scanInputRef}
                                        type="text"
                                        className="form-control"
                                        value={scanValue}
                                        onChange={(event) => setScanValue(event.target.value)}
                                        onKeyDown={(event) => {
                                            if (event.key === "Enter") {
                                                event.preventDefault();
                                                applyNewItemScan(
                                                    event.currentTarget.value,
                                                );
                                            }
                                        }}
                                        placeholder="Focus here, then scan"
                                    />
                                    <button
                                        type="button"
                                        className="btn btn-outline-dark"
                                        onClick={() =>
                                            applyNewItemScan(
                                                scanInputRef.current?.value,
                                            )
                                        }
                                    >
                                        Capture
                                    </button>
                                </div>
                                <small className="text-muted">
                                    Existing codes show a prompt before opening
                                    Add Stock.
                                </small>
                            </div>
                        )}
                        <div className="row g-2">
                            <div className="col-12">
                                <label className="form-label small fw-bold">Item Code</label>
                                <input
                                    className="form-control"
                                    value={itemForm.sku}
                                    onKeyDown={(event) => {
                                        if (
                                            event.key === "Enter" &&
                                            modal === "add-item"
                                        ) {
                                            event.preventDefault();
                                            applyNewItemScan(
                                                event.currentTarget.value,
                                            );
                                        }
                                    }}
                                    onChange={(event) =>
                                        updateItemField(
                                            "sku",
                                            event.target.value.toUpperCase(),
                                        )
                                    }
                                    maxLength={40}
                                    disabled={modal === "edit-item"}
                                    required
                                />
                                {duplicateItem &&
                                    itemForm.sku.trim().toUpperCase() ===
                                        duplicateItem.sku.toUpperCase() && (
                                        <small className="text-danger">
                                            This item code already belongs to{" "}
                                            {duplicateItem.name}.
                                        </small>
                                    )}
                            </div>
                            <div className="col-12">
                                <label className="form-label small fw-bold">Product Name</label>
                                <input
                                    className="form-control"
                                    value={itemForm.name}
                                    onChange={(event) =>
                                        updateItemField("name", event.target.value)
                                    }
                                    maxLength={120}
                                    required
                                />
                                {duplicateItem &&
                                    itemForm.name.trim().toLowerCase() ===
                                        duplicateItem.name.trim().toLowerCase() && (
                                        <small className="text-danger">
                                            This product name already exists.
                                        </small>
                                    )}
                            </div>
                            <div className="col-6">
                                <label className="form-label small fw-bold">Category</label>
                                <input
                                    className="form-control"
                                    value={itemForm.category}
                                    onChange={(event) =>
                                        updateItemField("category", event.target.value)
                                    }
                                    maxLength={80}
                                    placeholder="Meat, Produce, Bakery..."
                                    required
                                />
                            </div>
                            <div className="col-6">
                                <label className="form-label small fw-bold">Unit</label>
                                <input
                                    className="form-control"
                                    value={itemForm.unit}
                                    onChange={(event) =>
                                        updateItemField("unit", event.target.value)
                                    }
                                    maxLength={24}
                                    placeholder="pcs, packs, grams..."
                                    required
                                />
                            </div>
                            <div className="col-12">
                                <label className="form-label small fw-bold">
                                    Low-Stock Alert At
                                </label>
                                <input
                                    type="number"
                                    className="form-control"
                                    min="0"
                                    step="0.001"
                                    value={itemForm.lowStockThreshold}
                                    onChange={(event) =>
                                        updateItemField(
                                            "lowStockThreshold",
                                            event.target.value,
                                        )
                                    }
                                    {...numericInputProps()}
                                    required
                                />
                            </div>
                        </div>
                        {duplicateItem && (
                            <div className={`${styles.duplicateWarning} mt-3`}>
                                <div>
                                    <strong>{duplicateItem.name}</strong>
                                    <span className="d-block small text-muted">
                                        Item {duplicateItem.sku}{" "}
                                        {duplicateItem.active
                                            ? "already exists in inventory."
                                            : "is archived."}
                                    </span>
                                </div>
                                <button
                                    type="button"
                                    className={`btn btn-sm ${
                                        duplicateItem.active
                                            ? "btn-success"
                                            : "btn-warning"
                                    }`}
                                    onClick={async () => {
                                        if (!duplicateItem.active) {
                                            try {
                                                await restoreIngredient(
                                                    duplicateItem.id,
                                                );
                                                setFeedbackMsg(
                                                    `${duplicateItem.name} was restored.`,
                                                );
                                                closeModal();
                                            } catch (requestError) {
                                                setErrorMsg(requestError.message);
                                            }
                                            return;
                                        }
                                        openAddStock(duplicateItem);
                                    }}
                                >
                                    {duplicateItem.active
                                        ? "Add Stock Instead"
                                        : "Restore Product"}
                                </button>
                            </div>
                        )}
                        <button
                            type="submit"
                            className={`${styles.btnPrimary} w-100 mt-3`}
                        >
                            {modal === "add-item" ? "Create Parent Product" : "Save Product"}
                        </button>
                    </form>
                </Modal>
            )}

            {modal === "add-stock" && (
                <Modal
                    closing={modalClosing}
                    eyebrow="New delivery"
                    title="Add Stock Batch"
                    onClose={closeModal}
                    wide
                >
                    {errorMsg && (
                        <div className="alert alert-danger py-2 px-3 small" role="alert">
                            {errorMsg}
                        </div>
                    )}
                    <form onSubmit={handleAddStock}>
                        <div className={`${styles.scanBox} mb-3`}>
                            <label className="form-label small fw-bold">
                                Scan barcode / QR code
                            </label>
                            <div className="input-group">
                                <input
                                    ref={scanInputRef}
                                    type="text"
                                    className="form-control"
                                    value={scanValue}
                                    onChange={(event) => setScanValue(event.target.value)}
                                    onKeyDown={(event) => {
                                        if (event.key === "Enter") {
                                            event.preventDefault();
                                            applyStockScan(
                                                event.currentTarget.value,
                                            );
                                        }
                                    }}
                                    placeholder="SKU or SKU|YYYY-MM-DD|quantity"
                                />
                                <button
                                    type="button"
                                    className="btn btn-outline-dark"
                                    onClick={() =>
                                        applyStockScan(
                                            scanInputRef.current?.value,
                                        )
                                    }
                                >
                                    Capture
                                </button>
                            </div>
                            <small className="text-muted">
                                If the QR includes an expiration date, it fills automatically.
                            </small>
                        </div>

                        <div className="mb-3">
                            <label className="form-label small fw-bold">
                                Or search the product
                            </label>
                            <input
                                type="search"
                                className="form-control"
                                value={stockSearch}
                                onChange={(event) => {
                                    setStockSearch(event.target.value);
                                    setSelectedItem(null);
                                }}
                                placeholder="Search by product name or barcode"
                            />
                            {!selectedItem && (
                                <div className={styles.productResults}>
                                    {stockMatches.map((item) => (
                                        <button
                                            key={item.id}
                                            type="button"
                                            onClick={() => {
                                                setSelectedItem(item);
                                                setStockSearch(item.name);
                                            }}
                                        >
                                            <span>
                                                <strong>{item.name}</strong>
                                                <small>{item.sku}</small>
                                            </span>
                                            <span>
                                                {item.quantity} {item.unit}
                                            </span>
                                        </button>
                                    ))}
                                    {stockMatches.length === 0 && (
                                        <p className="text-muted small px-2 py-2 mb-0">
                                            No product found. Add the parent item first.
                                        </p>
                                    )}
                                </div>
                            )}
                        </div>

                        {selectedItem && (
                            <div className={`${styles.selectedProduct} mb-3`}>
                                <div>
                                    <strong>{selectedItem.name}</strong>
                                    <small className="d-block text-muted">
                                        {selectedItem.sku} · {selectedItem.quantity}{" "}
                                        {selectedItem.unit} currently
                                    </small>
                                </div>
                                <button
                                    type="button"
                                    className="btn btn-sm btn-outline-secondary"
                                    onClick={() => setSelectedItem(null)}
                                >
                                    Change
                                </button>
                            </div>
                        )}

                        <div className="row g-2">
                            <div className="col-6">
                                <label className="form-label small fw-bold">
                                    Quantity to Add
                                </label>
                                <input
                                    type="number"
                                    className="form-control"
                                    min="0.001"
                                    step="0.001"
                                    value={stockQuantity}
                                    onChange={(event) => setStockQuantity(event.target.value)}
                                    {...numericInputProps()}
                                    required
                                />
                            </div>
                            <div className="col-6">
                                <label className="form-label small fw-bold">
                                    Expiration Date
                                </label>
                                <input
                                    type="date"
                                    className="form-control"
                                    value={stockExpiration}
                                    onChange={(event) => {
                                        setStockExpiration(event.target.value);
                                        if (event.target.value) {
                                            setStockNonPerishable(false);
                                        }
                                    }}
                                    disabled={stockNonPerishable}
                                    required={!stockNonPerishable}
                                />
                                <div className="form-check mt-2">
                                    <input
                                        id="admin-non-perishable"
                                        className="form-check-input"
                                        type="checkbox"
                                        checked={stockNonPerishable}
                                        onChange={(event) => {
                                            const checked =
                                                event.target.checked;
                                            setStockNonPerishable(checked);
                                            if (checked) setStockExpiration("");
                                        }}
                                    />
                                    <label
                                        className="form-check-label"
                                        htmlFor="admin-non-perishable"
                                    >
                                        Non-perishable item
                                    </label>
                                </div>
                            </div>
                            <div className="col-12">
                                <label className="form-label small fw-bold">
                                    Receiving Note
                                </label>
                                <input
                                    type="text"
                                    className="form-control"
                                    value={stockReason}
                                    onChange={(event) => setStockReason(event.target.value)}
                                    placeholder="Supplier, delivery, or other important note"
                                    maxLength={300}
                                />
                            </div>
                        </div>

                        <button
                            type="submit"
                            className={`${styles.btnPrimary} w-100 mt-3`}
                            disabled={!selectedItem}
                        >
                            Add as Separate Stock Batch
                        </button>
                    </form>
                </Modal>
            )}

            {modal === "edit-batch" && selectedBatch && (
                <Modal
                    closing={modalClosing}
                    eyebrow="Stock correction"
                    title={`Edit ${selectedBatch.batchCode}`}
                    onClose={closeModal}
                >
                    {errorMsg && (
                        <div
                            className="alert alert-danger py-2 px-3 small"
                            role="alert"
                        >
                            {errorMsg}
                        </div>
                    )}
                    <form onSubmit={handleEditBatch}>
                        <div className={`${styles.selectedProduct} mb-3`}>
                            <div>
                                <strong>{selectedItem?.name}</strong>
                                <small className="d-block text-muted">
                                    {selectedItem?.sku} · Current quantity:{" "}
                                    {selectedBatch.quantity} {selectedItem?.unit}
                                </small>
                            </div>
                        </div>
                        <div className="mb-3">
                            <label className="form-label small fw-bold">
                                Correct Quantity
                            </label>
                            <input
                                type="number"
                                className="form-control"
                                min="0"
                                step="0.001"
                                value={stockQuantity}
                                onChange={(event) =>
                                    setStockQuantity(event.target.value)
                                }
                                {...numericInputProps()}
                                autoFocus
                                required
                            />
                            <small className="text-muted">
                                This replaces this batch's current quantity.
                            </small>
                        </div>
                        <div className="mb-3">
                            <label className="form-label small fw-bold">
                                Correction Note
                            </label>
                            <input
                                type="text"
                                className="form-control"
                                value={stockReason}
                                onChange={(event) =>
                                    setStockReason(event.target.value)
                                }
                                placeholder="Reason for this stock correction"
                                maxLength={300}
                            />
                        </div>
                        <button
                            type="submit"
                            className={`${styles.btnPrimary} w-100`}
                        >
                            Save Batch Quantity
                        </button>
                    </form>
                </Modal>
            )}

            {confirmation && (
                <Modal
                    closing={modalClosing}
                    eyebrow={
                        confirmation.type === "delete"
                            ? "Permanent action"
                            : "Inventory availability"
                    }
                    title={
                        confirmation.type === "delete"
                            ? "Delete product permanently?"
                            : "Archive this product?"
                    }
                    onClose={closeModal}
                >
                    {errorMsg && (
                        <div
                            className="alert alert-danger py-2 px-3 small"
                            role="alert"
                        >
                            {errorMsg}
                        </div>
                    )}
                    <div
                        className={`${styles.confirmationProduct} ${
                            confirmation.type === "delete"
                                ? styles.confirmationDanger
                                : ""
                        }`}
                    >
                        <div className={styles.confirmationIcon}>
                            <i
                                className={`fa-solid ${
                                    confirmation.type === "delete"
                                        ? "fa-trash-can"
                                        : "fa-box-archive"
                                }`}
                            ></i>
                        </div>
                        <div>
                            <strong>{confirmation.item.name}</strong>
                            <small className="d-block text-muted">
                                {confirmation.item.sku} ·{" "}
                                {confirmation.item.quantity}{" "}
                                {confirmation.item.unit}
                            </small>
                        </div>
                    </div>
                    <p className={styles.confirmationCopy}>
                        {confirmation.type === "delete"
                            ? "This cannot be undone. Products with stock batches, recipes, modifiers, or movement history cannot be deleted and should remain archived."
                            : "The product will leave active inventory. Its stock, batches, and movement history will be preserved, and you can restore it from the Archived tab."}
                    </p>
                    <div className={styles.confirmationActions}>
                        <button
                            type="button"
                            className="btn btn-outline-secondary"
                            onClick={closeModal}
                        >
                            Cancel
                        </button>
                        <button
                            type="button"
                            className={
                                confirmation.type === "delete"
                                    ? "btn btn-danger"
                                    : "btn btn-warning"
                            }
                            onClick={() =>
                                confirmation.type === "delete"
                                    ? handleDeleteIngredient(confirmation.item)
                                    : handleArchiveIngredient(confirmation.item)
                            }
                        >
                            <i
                                className={`fa-solid ${
                                    confirmation.type === "delete"
                                        ? "fa-trash-can"
                                        : "fa-box-archive"
                                } me-2`}
                            ></i>
                            {confirmation.type === "delete"
                                ? "Delete permanently"
                                : "Archive product"}
                        </button>
                    </div>
                </Modal>
            )}
        </div>
    );
}
