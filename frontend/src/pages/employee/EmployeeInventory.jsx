import {
    Fragment,
    useCallback,
    useEffect,
    useMemo,
    useRef,
    useState,
} from "react";
import {
    getIngredientStatus,
    useEmployeeData,
} from "../../context/EmployeeDataContext";
import { parseInventoryScannerValue } from "../../lib/inventoryScanner";
import { numericInputProps } from "../../lib/validation";
import styles from "./EmployeeInventory.module.css";

function RestockModal({ children, onClose }) {
    return (
        <div
            className={styles.modalBackdrop}
            role="dialog"
            aria-modal="true"
            aria-labelledby="restock-modal-title"
            onMouseDown={(event) => {
                if (event.target === event.currentTarget) onClose();
            }}
        >
            <div className={styles.modalCard}>
                <div className={styles.modalHeader}>
                    <div>
                        <span className={styles.eyebrow}>New delivery</span>
                        <h2 id="restock-modal-title">Restock inventory</h2>
                    </div>
                    <button
                        type="button"
                        className="btn-close"
                        aria-label="Close restock modal"
                        onClick={onClose}
                    ></button>
                </div>
                {children}
            </div>
        </div>
    );
}

export default function EmployeeInventory() {
    const {
        ingredients,
        scanLogs,
        sampleBarcodes,
        adjustIngredientStock,
    } = useEmployeeData();
    const [searchTerm, setSearchTerm] = useState("");
    const [statusFilter, setStatusFilter] = useState("All");
    const [expandedItems, setExpandedItems] = useState(() => new Set());
    const [modalOpen, setModalOpen] = useState(false);
    const [selectedItem, setSelectedItem] = useState(null);
    const [stockSearch, setStockSearch] = useState("");
    const [scanValue, setScanValue] = useState("");
    const [quantity, setQuantity] = useState("");
    const [expirationDate, setExpirationDate] = useState("");
    const [nonPerishable, setNonPerishable] = useState(false);
    const [reason, setReason] = useState("");
    const [feedback, setFeedback] = useState(null);
    const [saving, setSaving] = useState(false);
    const [lastRestockedId, setLastRestockedId] = useState(null);
    const scanInputRef = useRef(null);
    const productNameByCode = useMemo(
        () =>
            new Map(
                sampleBarcodes.map((sample) => [
                    sample.code.toUpperCase(),
                    sample.productName,
                ]),
            ),
        [sampleBarcodes],
    );

    const displayProductName = useCallback(
        (item) => {
            const name = item.name.trim();
            if (name && name.toUpperCase() !== item.sku.toUpperCase()) {
                return name;
            }
            return (
                productNameByCode.get(item.sku.toUpperCase()) ||
                name ||
                item.sku
            );
        },
        [productNameByCode],
    );

    useEffect(() => {
        if (!modalOpen) return undefined;
        scanInputRef.current?.focus();
        const handleKeyDown = (event) => {
            if (event.key === "Escape" && !saving) setModalOpen(false);
        };
        document.addEventListener("keydown", handleKeyDown);
        return () => document.removeEventListener("keydown", handleKeyDown);
    }, [modalOpen, saving]);

    useEffect(() => {
        if (!feedback) return undefined;
        const timer = window.setTimeout(() => setFeedback(null), 4000);
        return () => window.clearTimeout(timer);
    }, [feedback]);

    useEffect(() => {
        if (!lastRestockedId) return undefined;
        const timer = window.setTimeout(() => setLastRestockedId(null), 1800);
        return () => window.clearTimeout(timer);
    }, [lastRestockedId]);

    const inventorySummary = useMemo(
        () =>
            ingredients.reduce(
                (summary, item) => {
                    const status = getIngredientStatus(item);
                    summary[status] += 1;
                    return summary;
                },
                {
                    "In Stock": 0,
                    "Low Stock": 0,
                    "Out of Stock": 0,
                    "Expiring Soon": 0,
                },
            ),
        [ingredients],
    );

    const filteredIngredients = useMemo(() => {
        const query = searchTerm.trim().toLowerCase();
        return ingredients.filter((item) => {
            const status = getIngredientStatus(item);
            return (
                (statusFilter === "All" || status === statusFilter) &&
                (!query ||
                        displayProductName(item)
                            .toLowerCase()
                            .includes(query) ||
                    item.sku.toLowerCase().includes(query))
            );
        });
    }, [displayProductName, ingredients, searchTerm, statusFilter]);

    const stockMatches = useMemo(() => {
        const query = stockSearch.trim().toLowerCase();
        return ingredients
            .filter(
                (item) =>
                    !query ||
                    displayProductName(item).toLowerCase().includes(query) ||
                    item.sku.toLowerCase().includes(query),
            )
            .slice(0, 8);
    }, [displayProductName, ingredients, stockSearch]);

    const closeModal = () => {
        if (saving) return;
        setModalOpen(false);
        setSelectedItem(null);
        setStockSearch("");
        setScanValue("");
        setQuantity("");
        setExpirationDate("");
        setNonPerishable(false);
        setReason("");
    };

    const openRestock = (item = null) => {
        setSelectedItem(item);
        setStockSearch(item ? displayProductName(item) : "");
        setScanValue("");
        setQuantity("");
        setExpirationDate("");
        setNonPerishable(false);
        setReason("");
        setModalOpen(true);
    };

    const selectItem = (item) => {
        setSelectedItem(item);
        setStockSearch(displayProductName(item));
        setScanValue("");
        setFeedback(null);
        window.setTimeout(() => scanInputRef.current?.focus(), 0);
    };

    const captureScan = (rawValue = scanValue) => {
        const parsed = parseInventoryScannerValue(rawValue);
        if (!parsed.sku) {
            setFeedback({ type: "error", text: "The scanner did not read a product code." });
            return;
        }
        if (parsed.invalidDate || parsed.invalidQuantity) {
            setFeedback({
                type: "error",
                text: "Use QR format CODE|YYYY-MM-DD|quantity with a valid date and quantity.",
            });
            return;
        }

        const found = ingredients.find(
            (item) => item.sku.toUpperCase() === parsed.sku,
        );
        if (!found) {
            setSelectedItem(null);
            setStockSearch(parsed.sku);
            setFeedback({
                type: "error",
                text: `No inventory item uses ${parsed.sku}. Search for the correct product or ask an admin to create it.`,
            });
            return;
        }

        setSelectedItem(found);
        setStockSearch(displayProductName(found));
        setScanValue("");
        if (parsed.expirationDate) {
            setExpirationDate(parsed.expirationDate);
            setNonPerishable(false);
        }
        if (parsed.quantity) setQuantity(String(parsed.quantity));
        setFeedback({
            type: "success",
            text: `Matched ${displayProductName(found)}. Review the batch details before saving.`,
        });
    };

    const handleRestock = async (event) => {
        event.preventDefault();
        if (!selectedItem) {
            setFeedback({
                type: "error",
                text: "Scan or select an inventory item first.",
            });
            return;
        }
        const stockQuantity = Number(quantity);
        if (!Number.isFinite(stockQuantity) || stockQuantity <= 0) {
            setFeedback({
                type: "error",
                text: "Stock quantity must be greater than zero.",
            });
            return;
        }
        if (!Number.isFinite(stockQuantity) || stockQuantity >= 100) {
            setFeedback({
                type: "error",
                text: "Restocked quantity must be less than 100.",
            });
            return;
        }
        if (!nonPerishable && !expirationDate) {
            setFeedback({
                type: "error",
                text: "Expiration date is required unless this stock is non-perishable.",
            });
            return;
        }

        setSaving(true);
        setFeedback(null);
        try {
            await adjustIngredientStock({
                ingredientId: selectedItem.id,
                delta: stockQuantity,
                reason: reason.trim() || "Stock received",
                expirationDate,
                nonPerishable,
            });
            const restockedName = displayProductName(selectedItem);
            setLastRestockedId(selectedItem.id);
            setExpandedItems((current) => {
                const next = new Set(current);
                next.add(selectedItem.id);
                return next;
            });
            closeModal();
            setFeedback({
                type: "success",
                text: `Added ${stockQuantity} ${selectedItem.unit} to ${restockedName}.`,
            });
        } catch (error) {
            setFeedback({ type: "error", text: error.message });
        } finally {
            setSaving(false);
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

    const getBadgeClass = (status) => {
        if (status === "Out of Stock") return styles.badgeOutStock;
        if (status === "Low Stock") return styles.badgeLowStock;
        if (status === "Expiring Soon") return styles.badgeExpiring;
        return styles.badgeInStock;
    };

    return (
        <div className={styles.pageShell}>
            <div className={styles.pageHeader}>
                <div>
                    <span className={styles.eyebrow}>Stock control</span>
                    <h1 className={styles.pageTitle}>Store inventory</h1>
                    <p className="text-muted small mb-0">
                        Scan a delivery, review the batch, and keep stock levels
                        accurate.
                    </p>
                </div>
                <button
                    type="button"
                    className={styles.restockButton}
                    onClick={() => openRestock()}
                >
                    <i className="fa-solid fa-plus"></i>
                    Restock item
                </button>
            </div>

            <div className={styles.summaryGrid} aria-label="Inventory summary">
                {[
                    ["In Stock", "Healthy", "fa-box"],
                    ["Low Stock", "Needs attention", "fa-triangle-exclamation"],
                    ["Out of Stock", "Unavailable", "fa-box-open"],
                    ["Expiring Soon", "Use first", "fa-hourglass-half"],
                ].map(([status, label, icon], index) => (
                    <button
                        key={status}
                        type="button"
                        className={`${styles.summaryCard} ${styles[`summary${index}`]}`}
                        onClick={() => setStatusFilter(status)}
                        aria-pressed={statusFilter === status}
                    >
                        <span className={styles.summaryIcon}>
                            <i className={`fa-solid ${icon}`}></i>
                        </span>
                        <span>
                            <strong>{inventorySummary[status]}</strong>
                            <small>{status}</small>
                        </span>
                        <em>{label}</em>
                    </button>
                ))}
            </div>

            {feedback && !modalOpen && (
                <div
                    className={`${styles.toast} ${
                        feedback.type === "error" ? styles.toastError : ""
                    }`}
                    role={feedback.type === "error" ? "alert" : "status"}
                >
                    <i
                        className={`fa-solid ${
                            feedback.type === "error"
                                ? "fa-circle-exclamation"
                                : "fa-circle-check"
                        }`}
                    ></i>
                    <span>{feedback.text}</span>
                    <button
                        type="button"
                        aria-label="Dismiss notification"
                        onClick={() => setFeedback(null)}
                    >
                        <i className="fa-solid fa-xmark"></i>
                    </button>
                </div>
            )}

            <div className={`${styles.panelCard} ${styles.inventoryPanel}`}>
                <div className={styles.inventoryToolbar}>
                    <div>
                        <h2>Current stock</h2>
                        <p>{filteredIngredients.length} inventory items shown</p>
                    </div>
                    <div className={styles.filters}>
                        <label className={styles.searchField}>
                            <i className="fa-solid fa-magnifying-glass"></i>
                            <input
                                type="search"
                                placeholder="Search name or SKU"
                                value={searchTerm}
                                onChange={(event) =>
                                    setSearchTerm(event.target.value)
                                }
                            />
                        </label>
                        <select
                            value={statusFilter}
                            onChange={(event) =>
                                setStatusFilter(event.target.value)
                            }
                            aria-label="Filter inventory status"
                        >
                            <option value="All">All statuses</option>
                            <option value="In Stock">In Stock</option>
                            <option value="Low Stock">Low Stock</option>
                            <option value="Out of Stock">Out of Stock</option>
                            <option value="Expiring Soon">Expiring Soon</option>
                        </select>
                    </div>
                </div>

                <div className="table-responsive">
                    <table className={`table align-middle mb-0 ${styles.inventoryTable}`}>
                        <thead>
                            <tr>
                                <th>Product / batch</th>
                                <th>SKU</th>
                                <th>Stock</th>
                                <th>Next expiration</th>
                                <th>Status</th>
                                <th aria-label="Actions"></th>
                            </tr>
                        </thead>
                        <tbody>
                            {filteredIngredients.map((item) => {
                                const status = getIngredientStatus(item);
                                const batches = item.batches || [];
                                const expanded = expandedItems.has(item.id);
                                return (
                                    <Fragment key={item.id}>
                                        <tr
                                            className={`${styles.parentRow} ${
                                                lastRestockedId === item.id
                                                    ? styles.restockedRow
                                                    : ""
                                            }`}
                                        >
                                            <td>
                                                <button
                                                    type="button"
                                                    className={styles.expandButton}
                                                    onClick={() =>
                                                        toggleExpanded(item.id)
                                                    }
                                                    aria-expanded={expanded}
                                                    disabled={batches.length === 0}
                                                >
                                                    <i
                                                        className={`fa-solid fa-chevron-${
                                                            expanded
                                                                ? "down"
                                                                : "right"
                                                        }`}
                                                    ></i>
                                                    <span>
                                                        <strong>
                                                            {displayProductName(
                                                                item,
                                                            )}
                                                        </strong>
                                                        <small>
                                                            {batches.length} active{" "}
                                                            {batches.length === 1
                                                                ? "batch"
                                                                : "batches"}
                                                        </small>
                                                    </span>
                                                </button>
                                            </td>
                                            <td className={styles.sku}>
                                                {item.sku}
                                            </td>
                                            <td>
                                                <strong>{item.quantity}</strong>{" "}
                                                <small>{item.unit}</small>
                                                <span className={styles.threshold}>
                                                    Alert at{" "}
                                                    {item.lowStockThreshold}
                                                </span>
                                            </td>
                                            <td className={styles.expiration}>
                                                {item.expirationDate ||
                                                    "No active batch"}
                                            </td>
                                            <td>
                                                <span
                                                    className={`${styles.statusBadge} ${getBadgeClass(
                                                        status,
                                                    )}`}
                                                >
                                                    {status}
                                                </span>
                                            </td>
                                            <td>
                                                <button
                                                    type="button"
                                                    className={styles.rowAction}
                                                    onClick={() =>
                                                        openRestock(item)
                                                    }
                                                >
                                                    <i className="fa-solid fa-plus"></i>
                                                    Restock
                                                </button>
                                            </td>
                                        </tr>
                                        {expanded &&
                                            batches.map((batch, index) => (
                                                <tr
                                                    key={batch.id}
                                                    className={styles.batchRow}
                                                >
                                                    <td>
                                                        <span
                                                            className={
                                                                styles.batchMarker
                                                            }
                                                        ></span>
                                                        Batch {index + 1}
                                                        <small>
                                                            {batch.batchCode}
                                                        </small>
                                                    </td>
                                                    <td>{item.sku}</td>
                                                    <td>
                                                        {batch.quantity} {item.unit}
                                                    </td>
                                                    <td>
                                                        {batch.expirationDate ||
                                                            "No expiration"}
                                                    </td>
                                                    <td>
                                                        <span
                                                            className={
                                                                styles.activeBatch
                                                            }
                                                        >
                                                            Active batch
                                                        </span>
                                                    </td>
                                                    <td></td>
                                                </tr>
                                            ))}
                                    </Fragment>
                                );
                            })}
                            {filteredIngredients.length === 0 && (
                                <tr>
                                    <td
                                        colSpan="6"
                                        className={styles.emptyState}
                                    >
                                        <i className="fa-solid fa-box-open"></i>
                                        No inventory items match this filter.
                                    </td>
                                </tr>
                            )}
                        </tbody>
                    </table>
                </div>
            </div>

            <div className={styles.panelCard}>
                <div className={styles.sectionHeading}>
                    <div>
                        <span className={styles.eyebrow}>Activity</span>
                        <h2>Recent stock movements</h2>
                    </div>
                    <span className={styles.countPill}>
                        {scanLogs.length} updates
                    </span>
                </div>
                <div className="table-responsive">
                    <table className={`table table-sm mb-0 ${styles.logTable}`}>
                        <thead>
                            <tr>
                                <th>Time</th>
                                <th>Product</th>
                                <th>Change</th>
                                <th>Status</th>
                            </tr>
                        </thead>
                        <tbody>
                            {scanLogs.slice(0, 10).map((log) => (
                                <tr key={log.id}>
                                    <td>{log.timestamp}</td>
                                    <td>
                                        <strong>{log.productName}</strong>
                                        <small>{log.code.replaceAll("_", " ")}</small>
                                    </td>
                                    <td className={styles.quantityAdded}>
                                        +{log.quantity}
                                    </td>
                                    <td>
                                        <span className={styles.savedBadge}>
                                            <i className="fa-solid fa-check"></i>
                                            Saved
                                        </span>
                                    </td>
                                </tr>
                            ))}
                            {scanLogs.length === 0 && (
                                <tr>
                                    <td colSpan="4" className={styles.emptyState}>
                                        No positive stock movements yet.
                                    </td>
                                </tr>
                            )}
                        </tbody>
                    </table>
                </div>
            </div>

            {modalOpen && (
                <RestockModal onClose={closeModal}>
                    {feedback && (
                        <div
                            className={`${styles.modalFeedback} ${
                                feedback.type === "error"
                                    ? styles.modalFeedbackError
                                    : ""
                            }`}
                            role={feedback.type === "error" ? "alert" : "status"}
                        >
                            <i
                                className={`fa-solid ${
                                    feedback.type === "error"
                                        ? "fa-circle-exclamation"
                                        : "fa-circle-check"
                                }`}
                            ></i>
                            {feedback.text}
                        </div>
                    )}
                    <form onSubmit={handleRestock}>
                        <div className={styles.scanBox}>
                            <div className={styles.scanHeading}>
                                <span>
                                    <i className="fa-solid fa-barcode"></i>
                                </span>
                                <div>
                                    <strong>Scanner ready</strong>
                                    <small>
                                        Scan an exact SKU or
                                        SKU|YYYY-MM-DD|quantity
                                    </small>
                                </div>
                                <span className={styles.liveDot}>Live</span>
                            </div>
                            <div className="input-group">
                                <input
                                    ref={scanInputRef}
                                    type="text"
                                    className="form-control"
                                    value={scanValue}
                                    onChange={(event) =>
                                        setScanValue(event.target.value)
                                    }
                                    onKeyDown={(event) => {
                                        if (event.key === "Enter") {
                                            event.preventDefault();
                                            captureScan(event.currentTarget.value);
                                        }
                                    }}
                                    placeholder="Scan barcode or QR code"
                                    autoComplete="off"
                                />
                                <button
                                    type="button"
                                    className="btn btn-dark"
                                    onClick={() =>
                                        captureScan(scanInputRef.current?.value)
                                    }
                                >
                                    Capture
                                </button>
                            </div>
                        </div>

                        <div className={styles.formSection}>
                            <label className="form-label" htmlFor="stock-search">
                                Inventory item
                            </label>
                            <div className={styles.productSearch}>
                                <input
                                    id="stock-search"
                                    type="search"
                                    className="form-control"
                                    value={stockSearch}
                                    onChange={(event) => {
                                        setStockSearch(event.target.value);
                                        setSelectedItem(null);
                                    }}
                                    placeholder="Search product name or barcode"
                                />
                                {!selectedItem && stockMatches.length > 0 && (
                                    <div className={styles.productResults}>
                                        {stockMatches.map((item) => (
                                            <button
                                                key={item.id}
                                                type="button"
                                                onClick={() => selectItem(item)}
                                            >
                                                <span>
                                                    <strong>
                                                        {displayProductName(item)}
                                                    </strong>
                                                    <small>{item.sku}</small>
                                                </span>
                                                <span>
                                                    {item.quantity} {item.unit}
                                                </span>
                                            </button>
                                        ))}
                                    </div>
                                )}
                            </div>
                            {selectedItem && (
                                <div className={styles.selectedProduct}>
                                    <span>
                                        <i className="fa-solid fa-circle-check"></i>
                                    </span>
                                    <div>
                                        <strong>
                                            {displayProductName(selectedItem)}
                                        </strong>
                                        <small>
                                            {selectedItem.sku} · Current stock{" "}
                                            {selectedItem.quantity}{" "}
                                            {selectedItem.unit}
                                        </small>
                                    </div>
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setSelectedItem(null);
                                            setStockSearch("");
                                        }}
                                    >
                                        Change
                                    </button>
                                </div>
                            )}
                        </div>

                        <div className="row g-3">
                            <div className="col-12 col-sm-6">
                                <label className="form-label">
                                    Quantity received
                                </label>
                                <div className={styles.quantityField}>
                                    <input
                                        type="number"
                                        className="form-control"
                                        min="0.001"
                                        step="0.001"
                                        value={quantity}
                                        onChange={(event) =>
                                            setQuantity(event.target.value)
                                        }
                                        {...numericInputProps()}
                                        required
                                    />
                                    {selectedItem && (
                                        <span>{selectedItem.unit}</span>
                                    )}
                                </div>
                            </div>
                            <div className="col-12 col-sm-6">
                                <label className="form-label">
                                    Expiration date
                                </label>
                                <input
                                    type="date"
                                    className="form-control"
                                    value={expirationDate}
                                    onChange={(event) => {
                                        setExpirationDate(event.target.value);
                                        if (event.target.value) {
                                            setNonPerishable(false);
                                        }
                                    }}
                                    disabled={nonPerishable}
                                    required={!nonPerishable}
                                />
                                <div className="form-check mt-2">
                                    <input
                                        id="employee-non-perishable"
                                        className="form-check-input"
                                        type="checkbox"
                                        checked={nonPerishable}
                                        onChange={(event) => {
                                            const checked = event.target.checked;
                                            setNonPerishable(checked);
                                            if (checked) setExpirationDate("");
                                        }}
                                    />
                                    <label
                                        className="form-check-label"
                                        htmlFor="employee-non-perishable"
                                    >
                                        Non-perishable item
                                    </label>
                                </div>
                            </div>
                            <div className="col-12">
                                <label className="form-label">Reason / note</label>
                                <input
                                    type="text"
                                    className="form-control"
                                    maxLength={300}
                                    value={reason}
                                    onChange={(event) =>
                                        setReason(event.target.value)
                                    }
                                    placeholder="Delivery, supplier top-up, stock correction..."
                                />
                            </div>
                        </div>

                        <div className={styles.modalActions}>
                            <button
                                type="button"
                                className="btn btn-outline-dark"
                                onClick={closeModal}
                                disabled={saving}
                            >
                                Cancel
                            </button>
                            <button
                                type="submit"
                                className={styles.saveButton}
                                disabled={saving}
                            >
                                {saving ? (
                                    <>
                                        <span
                                            className="spinner-border spinner-border-sm"
                                            aria-hidden="true"
                                        ></span>
                                        Saving batch...
                                    </>
                                ) : (
                                    <>
                                        <i className="fa-solid fa-boxes-stacked"></i>
                                        Add stock batch
                                    </>
                                )}
                            </button>
                        </div>
                    </form>
                </RestockModal>
            )}
        </div>
    );
}
