import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useAdminData } from "../../context/AdminDataContext";
import {
    isValidEmail,
    numericInputProps,
} from "../../lib/validation";
import styles from "./AdminSettingsMaintenance.module.css";

export default function AdminSettingsMaintenance({
    section = "system",
}) {
    const {
        ingredients,
        menuWithStock,
        integrations,
        alertLogs,
        saveMenuRecipe,
        addMenuItem,
        updateMenuItem,
        updateIntegration,
    } = useAdminData();

    const [activeTab, setActiveTab] = useState(
        section === "catalog" ? "recipes" : "integrations",
    );
    const [statusBanner, setStatusBanner] = useState("");
    const [errorMessage, setErrorMessage] = useState("");

    const [selectedMenuId, setSelectedMenuId] = useState("");
    const [addIngredientId, setAddIngredientId] = useState("");
    const [addIngredientQty, setAddIngredientQty] = useState("1");

    const [newMenuName, setNewMenuName] = useState("");
    const [newMenuCategory, setNewMenuCategory] = useState("Burgers");
    const [newMenuPrice, setNewMenuPrice] = useState("");
    const [newMenuDesc, setNewMenuDesc] = useState("");

    const [senderEmail, setSenderEmail] = useState("");
    const [emailSenderName, setEmailSenderName] = useState("");
    const [smsProviderName, setSmsProviderName] = useState("");

    /* eslint-disable react-hooks/set-state-in-effect */
    useEffect(() => {
        setSenderEmail(integrations.email.senderEmail || "");
        setEmailSenderName(integrations.email.senderName || "");
        setSmsProviderName(integrations.sms.providerName || "");
    }, [
        integrations.email.senderEmail,
        integrations.email.senderName,
        integrations.sms.providerName,
    ]);
    /* eslint-enable react-hooks/set-state-in-effect */

    const selectedIngredientId = addIngredientId || ingredients[0]?.id || "";

    const flashBanner = (msg) => {
        setStatusBanner(msg);
        window.setTimeout(() => setStatusBanner(""), 2600);
    };

    const selectedMenu = useMemo(
        () =>
            menuWithStock.find((m) => m.id === selectedMenuId) ||
            menuWithStock[0],
        [menuWithStock, selectedMenuId],
    );
    const recipesReady = menuWithStock.filter(
        (item) => item.recipe?.length > 0,
    ).length;
    const activeMenuCount = menuWithStock.filter((item) => item.active).length;
    const catalogTabs =
        section === "catalog"
            ? [
                  { id: "recipes", label: "Ingredient Recipes" },
                  { id: "menu", label: "Menu & Prices" },
              ]
            : [
                  { id: "integrations", label: "Payments & Alerts" },
                  { id: "maintenance", label: "Maintenance & Backup" },
              ];

    const handleAddRecipeIngredient = async (e) => {
        e.preventDefault();
        if (!selectedMenu) return;
        const qty = Number(addIngredientQty);
        if (!Number.isFinite(qty) || qty <= 0 || !selectedIngredientId) {
            setErrorMessage("Choose an ingredient and enter a positive quantity.");
            return;
        }
        const existing = selectedMenu.recipe || [];
        const foundIndex = existing.findIndex(
            (r) => r.ingredientId === selectedIngredientId,
        );

        const nextRecipe =
            foundIndex >= 0
                ? existing.map((r, idx) =>
                      idx === foundIndex ? { ...r, qty } : r,
                  )
                : [...existing, { ingredientId: selectedIngredientId, qty }];

        setErrorMessage("");
        try {
            await saveMenuRecipe(selectedMenu.id, nextRecipe);
            flashBanner(`Updated ingredients for ${selectedMenu.name}.`);
        } catch (error) {
            setErrorMessage(error.message);
        }
    };

    const handleRemoveRecipeIngredient = async (ingredientId) => {
        if (!selectedMenu) return;
        const nextRecipe = (selectedMenu.recipe || []).filter(
            (r) => r.ingredientId !== ingredientId,
        );
        try {
            await saveMenuRecipe(selectedMenu.id, nextRecipe);
            flashBanner(`Removed ingredient from ${selectedMenu.name}.`);
        } catch (error) {
            setErrorMessage(error.message);
        }
    };

    const handleCreateMenuItem = async (e) => {
        e.preventDefault();
        if (!newMenuName.trim() || !newMenuPrice || Number(newMenuPrice) <= 0) {
            setErrorMessage("Enter an item name and a price greater than zero.");
            return;
        }
        try {
            await addMenuItem({
                name: newMenuName.trim(),
                category: newMenuCategory,
                price: Number(newMenuPrice),
                description:
                    newMenuDesc.trim() || "Freshly prepared at TheBurgerHotdog.",
            });
            flashBanner(`Added "${newMenuName.trim()}" to the menu.`);
            setNewMenuName("");
            setNewMenuPrice("");
            setNewMenuDesc("");
            setErrorMessage("");
        } catch (error) {
            setErrorMessage(error.message);
        }
    };

    const handleSaveSettings = async (channel, updates, message) => {
        if (
            channel === "email" &&
            updates.senderEmail &&
            !isValidEmail(updates.senderEmail)
        ) {
            setErrorMessage("Enter a valid sender email address.");
            return;
        }
        setErrorMessage("");
        try {
            await updateIntegration(channel, updates);
            flashBanner(message);
        } catch (error) {
            setErrorMessage(error.message);
        }
    };

    const handleMenuItemUpdate = async (menuId, updates) => {
        setErrorMessage("");
        try {
            await updateMenuItem(menuId, updates);
        } catch (error) {
            setErrorMessage(error.message);
        }
    };

    const handleExportBackup = () => {
        const payload = {
            exportedAt: new Date().toISOString(),
            store: "TheBurgerHotdog",
            menuItems: menuWithStock,
            ingredients,
        };
        const blob = new Blob([JSON.stringify(payload, null, 2)], {
            type: "application/json",
        });
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = "TheBurgerHotdog-Backup.json";
        link.click();
        URL.revokeObjectURL(url);
        flashBanner("Downloaded store backup file.");
    };

    return (
        <div>
            <div className="mb-3">
                <h1 className={styles.pageTitle}>
                    {section === "catalog"
                        ? "MENU & RECIPES"
                        : "SYSTEM & MAINTENANCE"}
                </h1>
                <p className="text-muted small mb-0">
                    {section === "catalog"
                        ? "Manage menu availability, pricing, and the exact ingredients deducted from stock."
                        : "Control payment and alert settings, open inventory tools, and download a store backup."}
                </p>
            </div>

            {section === "catalog" && (
                <div className={styles.summaryGrid}>
                    <div className={styles.summaryCard}>
                        <span>Menu Items</span>
                        <strong>{menuWithStock.length}</strong>
                    </div>
                    <div className={styles.summaryCard}>
                        <span>Active on Menu</span>
                        <strong>{activeMenuCount}</strong>
                    </div>
                    <div className={styles.summaryCard}>
                        <span>Recipes Configured</span>
                        <strong>{recipesReady}</strong>
                    </div>
                    <div className={styles.summaryCard}>
                        <span>Recipes Needed</span>
                        <strong>{menuWithStock.length - recipesReady}</strong>
                    </div>
                </div>
            )}

            <div
                className={`${styles.tabBar} mb-4`}
                role="tablist"
                aria-label={
                    section === "catalog"
                        ? "Menu and recipe sections"
                        : "System maintenance sections"
                }
            >
                {catalogTabs.map((tab) => (
                    <button
                        key={tab.id}
                        type="button"
                        role="tab"
                        aria-selected={activeTab === tab.id}
                        className={`${styles.tabBtn} ${
                            activeTab === tab.id ? styles.tabBtnActive : ""
                        }`}
                        onClick={() => setActiveTab(tab.id)}
                    >
                        {tab.label}
                    </button>
                ))}
            </div>

            {statusBanner && (
                <div
                    className="alert py-2 px-3 small mb-3"
                    style={{
                        backgroundColor: "#dfeee4",
                        borderColor: "var(--brand-success)",
                    }}
                >
                    <i className="fa-solid fa-circle-check text-success me-2"></i>
                    {statusBanner}
                </div>
            )}
            {errorMessage && (
                <div className="alert alert-danger py-2 px-3 small mb-3" role="alert">
                    {errorMessage}
                </div>
            )}

            {activeTab === "recipes" && selectedMenu && (
                <div className="row g-4">
                    <div className="col-12 col-lg-5">
                        <div className={styles.panelCard}>
                            <h2 className="h5 fw-bold mb-1">
                                Choose Menu Item
                            </h2>
                            <p className="small text-muted mb-3">
                                When an order is paid, these exact ingredients
                                are automatically subtracted from stock.
                            </p>

                            <label className="form-label small fw-bold">
                                Menu Item
                            </label>
                            <select
                                className="form-select mb-3"
                                value={selectedMenu.id}
                                onChange={(e) =>
                                    setSelectedMenuId(e.target.value)
                                }
                            >
                                {menuWithStock.map((m) => (
                                    <option key={m.id} value={m.id}>
                                        {m.name} (₱{m.price})
                                    </option>
                                ))}
                            </select>

                            <div className="p-3 rounded bg-white border small mb-3">
                                <div>
                                    <strong>Category:</strong>{" "}
                                    {selectedMenu.category}
                                </div>
                                <div>
                                    <strong>Servings Available Now:</strong>{" "}
                                    <span
                                        className={`fw-bold ${
                                            selectedMenu.servingsAvailable > 0
                                                ? "text-success"
                                                : "text-danger"
                                        }`}
                                    >
                                        {selectedMenu.servingsAvailable}{" "}
                                        servings
                                    </span>
                                </div>
                            </div>

                            <form onSubmit={handleAddRecipeIngredient}>
                                <label className="form-label small fw-bold">
                                    Add or Update Ingredient Needed
                                </label>
                                <div className="row g-2 mb-3">
                                    <div className="col-8">
                                        <select
                                            className="form-select form-select-sm"
                                            value={selectedIngredientId}
                                            onChange={(e) =>
                                                setAddIngredientId(
                                                    e.target.value,
                                                )
                                            }
                                        >
                                            {ingredients.map((ing) => (
                                                <option
                                                    key={ing.id}
                                                    value={ing.id}
                                                >
                                                    {ing.name} ({ing.unit})
                                                </option>
                                            ))}
                                        </select>
                                    </div>
                                    <div className="col-4">
                                        <input
                                            type="number"
                                            className="form-control form-control-sm"
                                            min="0.001"
                                            step="0.001"
                                            value={addIngredientQty}
                                            onChange={(e) =>
                                                setAddIngredientQty(
                                                    e.target.value,
                                                )
                                            }
                                            {...numericInputProps()}
                                        />
                                    </div>
                                </div>
                                <button
                                    type="submit"
                                    className={`${styles.btnPrimary} w-100 btn-sm`}
                                >
                                    Save Ingredient to Recipe
                                </button>
                            </form>
                        </div>
                    </div>

                    <div className="col-12 col-lg-7">
                        <div className={styles.panelCard}>
                            <h2 className="h5 fw-bold mb-1">
                                Ingredients for {selectedMenu.name}
                            </h2>
                            <p className="small text-muted mb-3">
                                Used automatically per 1 order of{" "}
                                {selectedMenu.name}
                            </p>

                            <div className="table-responsive">
                                <table className="table align-middle mb-0 bg-white">
                                    <thead>
                                        <tr>
                                            <th>Ingredient</th>
                                            <th>Needed per Serving</th>
                                            <th>Current Store Stock</th>
                                            <th>Remove</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {(selectedMenu.recipe || []).map(
                                            (req) => {
                                                const stock = ingredients.find(
                                                    (i) =>
                                                        i.id ===
                                                        req.ingredientId,
                                                );
                                                return (
                                                    <tr key={req.ingredientId}>
                                                        <td className="fw-semibold">
                                                            {stock
                                                                ? stock.name
                                                                : req.ingredientId}
                                                        </td>
                                                        <td>
                                                            <strong>
                                                                {req.qty}
                                                            </strong>{" "}
                                                            {stock?.unit ||
                                                                "pcs"}
                                                        </td>
                                                        <td className="small">
                                                            {stock
                                                                ? `${stock.quantity} ${stock.unit}`
                                                                : "0"}
                                                        </td>
                                                        <td>
                                                            <button
                                                                type="button"
                                                                className="btn btn-sm btn-outline-danger"
                                                                onClick={() =>
                                                                    handleRemoveRecipeIngredient(
                                                                        req.ingredientId,
                                                                    )
                                                                }
                                                            >
                                                                Remove
                                                            </button>
                                                        </td>
                                                    </tr>
                                                );
                                            },
                                        )}
                                        {(!selectedMenu.recipe ||
                                            selectedMenu.recipe.length ===
                                                0) && (
                                            <tr>
                                                <td
                                                    colSpan="4"
                                                    className="text-center text-muted py-4"
                                                >
                                                    No ingredients linked yet.
                                                    Add ingredients on the left.
                                                </td>
                                            </tr>
                                        )}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {activeTab === "menu" && (
                <div className="row g-4">
                    <div className="col-12 col-lg-4">
                        <div className={styles.panelCard}>
                            <h2 className="h5 fw-bold mb-1">
                                Add New Menu Item
                            </h2>
                            <p className="small text-muted mb-3">
                                Add a new burger, hotdog, combo, side, or drink.
                            </p>

                            <form onSubmit={handleCreateMenuItem}>
                                <div className="mb-2">
                                    <label className="form-label small fw-bold">
                                        Item Name
                                    </label>
                                    <input
                                        type="text"
                                        className="form-control form-control-sm"
                                        placeholder="e.g. Spicy Jalapeno Burger"
                                        value={newMenuName}
                                        onChange={(e) =>
                                            setNewMenuName(e.target.value)
                                        }
                                        required
                                    />
                                </div>
                                <div className="row g-2 mb-2">
                                    <div className="col-7">
                                        <label className="form-label small fw-bold">
                                            Category
                                        </label>
                                        <select
                                            className="form-select form-select-sm"
                                            value={newMenuCategory}
                                            onChange={(e) =>
                                                setNewMenuCategory(
                                                    e.target.value,
                                                )
                                            }
                                        >
                                            <option value="Burgers">
                                                Burgers
                                            </option>
                                            <option value="Hotdogs">
                                                Hotdogs
                                            </option>
                                            <option value="Combos">
                                                Combos
                                            </option>
                                            <option value="Sides">Sides</option>
                                            <option value="Drinks and Add-Ons">
                                                Drinks and Add-Ons
                                            </option>
                                        </select>
                                    </div>
                                    <div className="col-5">
                                        <label className="form-label small fw-bold">
                                            Price (₱)
                                        </label>
                                        <input
                                            type="number"
                                            className="form-control form-control-sm"
                                            min="0.01"
                                            step="0.01"
                                            placeholder="129"
                                            value={newMenuPrice}
                                            onChange={(e) =>
                                                setNewMenuPrice(e.target.value)
                                            }
                                            {...numericInputProps()}
                                            required
                                        />
                                    </div>
                                </div>
                                <div className="mb-3">
                                    <label className="form-label small fw-bold">
                                        Short Description
                                    </label>
                                    <input
                                        type="text"
                                        className="form-control form-control-sm"
                                        placeholder="Optional menu note"
                                        value={newMenuDesc}
                                        onChange={(e) =>
                                            setNewMenuDesc(e.target.value)
                                        }
                                    />
                                </div>
                                <button
                                    type="submit"
                                    className={`${styles.btnPrimary} w-100 btn-sm`}
                                >
                                    Add Menu Item
                                </button>
                            </form>
                        </div>
                    </div>

                    <div className="col-12 col-lg-8">
                        <div className={styles.panelCard}>
                            <h2 className="h5 fw-bold mb-3">
                                Menu &amp; Pricing List
                            </h2>
                            <div className="table-responsive">
                                <table className="table table-hover align-middle mb-0 bg-white">
                                    <thead>
                                        <tr>
                                            <th>Menu Item</th>
                                            <th>Category</th>
                                            <th>Price (₱)</th>
                                            <th>Stock Status</th>
                                            <th>Menu Toggle</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {menuWithStock.map((item) => (
                                            <tr key={item.id}>
                                                <td className="fw-semibold small">
                                                    {item.name}
                                                </td>
                                                <td className="small text-muted">
                                                    {item.category}
                                                </td>
                                                <td style={{ width: "110px" }}>
                                                    <input
                                                        type="number"
                                                        className="form-control form-control-sm"
                                                        key={`${item.id}-${item.price}`}
                                                        defaultValue={item.price}
                                                        min="0.01"
                                                        step="0.01"
                                                        onBlur={(event) => {
                                                            const price = Number(
                                                                event.target.value,
                                                            );
                                                            if (
                                                                Number.isFinite(price) &&
                                                                price > 0 &&
                                                                price !== item.price
                                                            ) {
                                                                handleMenuItemUpdate(
                                                                    item.id,
                                                                    { price },
                                                                );
                                                            } else if (
                                                                !Number.isFinite(
                                                                    price,
                                                                ) ||
                                                                price <= 0
                                                            ) {
                                                                event.target.value =
                                                                    String(item.price);
                                                            }
                                                        }}
                                                        {...numericInputProps()}
                                                    />
                                                </td>
                                                <td>
                                                    <span
                                                        className={`badge ${
                                                            item.inStock
                                                                ? "bg-success"
                                                                : "bg-danger"
                                                        }`}
                                                    >
                                                        {item.inStock
                                                            ? `${item.servingsAvailable} ready`
                                                            : "Out of Stock"}
                                                    </span>
                                                </td>
                                                <td>
                                                    <div className="form-check form-switch mb-0">
                                                        <input
                                                            type="checkbox"
                                                            className="form-check-input"
                                                            checked={
                                                                item.active
                                                            }
                                                            onChange={(e) =>
                                                                handleMenuItemUpdate(
                                                                    item.id,
                                                                    {
                                                                        active: e.target.checked,
                                                                    },
                                                                )
                                                            }
                                                        />
                                                    </div>
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {activeTab === "integrations" && (
                <div className="row g-4">
                    <div className="col-12 col-md-4">
                        <div className={`${styles.panelCard} h-100`}>
                            <div className="d-flex justify-content-between align-items-center mb-2">
                                <h2 className="h6 fw-bold mb-0">
                                    Online Payment
                                </h2>
                                <span className="badge bg-secondary">
                                    {integrations.payment.status}
                                </span>
                            </div>
                            <p className="small text-muted">
                                No payment processor is connected. Staff must
                                confirm received payments before an order is
                                prepared.
                            </p>
                            <div className="small mb-3">
                                <div>
                                    <strong>Online checkout:</strong>{" "}
                                    {integrations.payment.enabled
                                        ? "Enabled for manual confirmation"
                                        : "Disabled"}
                                </div>
                            </div>
                            <button
                                type="button"
                                className="btn btn-sm btn-outline-dark w-100"
                                onClick={() =>
                                    handleSaveSettings(
                                        "payment",
                                        {
                                            enabled: !integrations.payment.enabled,
                                        },
                                        integrations.payment.enabled
                                            ? "Online checkout disabled."
                                            : "Online checkout enabled for manual payment confirmation.",
                                    )
                                }
                            >
                                {integrations.payment.enabled
                                    ? "Disable Online Checkout"
                                    : "Enable Online Checkout"}
                            </button>
                        </div>
                    </div>

                    <div className="col-12 col-md-4">
                        <div className={`${styles.panelCard} h-100`}>
                            <div className="d-flex justify-content-between align-items-center mb-2">
                                <h2 className="h6 fw-bold mb-0">
                                    Customer Email Notifications
                                </h2>
                                <span className="badge bg-secondary">
                                    {integrations.email.status}
                                </span>
                            </div>
                            <p className="small text-muted">
                                Sender details can be saved here, but email
                                delivery is not configured.
                            </p>
                            <div className="mb-2">
                                <label className="form-label small fw-bold">
                                    Sender Email
                                </label>
                                <input
                                    type="email"
                                    className="form-control form-control-sm"
                                    value={senderEmail}
                                    onChange={(event) =>
                                        setSenderEmail(event.target.value)
                                    }
                                />
                            </div>
                            <div className="mb-3">
                                <label className="form-label small fw-bold">
                                    Sender Name
                                </label>
                                <input
                                    type="text"
                                    maxLength={120}
                                    className="form-control form-control-sm"
                                    value={emailSenderName}
                                    onChange={(event) =>
                                        setEmailSenderName(event.target.value)
                                    }
                                />
                            </div>
                            <button
                                type="button"
                                className="btn btn-sm btn-outline-dark w-100"
                                onClick={() =>
                                    handleSaveSettings(
                                        "email",
                                        {
                                            senderEmail,
                                            senderName: emailSenderName,
                                        },
                                        "Saved email sender details. Delivery remains unconfigured.",
                                    )
                                }
                            >
                                Save Sender Details
                            </button>
                        </div>
                    </div>

                    <div className="col-12 col-md-4">
                        <div className={`${styles.panelCard} h-100`}>
                            <div className="d-flex justify-content-between align-items-center mb-2">
                                <h2 className="h6 fw-bold mb-0">
                                    Text Message Notifications
                                </h2>
                                <span className="badge bg-secondary">
                                    {integrations.sms.status}
                                </span>
                            </div>
                            <p className="small text-muted">
                                No text message delivery service is connected.
                            </p>
                            <div className="mb-2">
                                <label className="form-label small fw-bold">
                                    Service Name
                                </label>
                                <input
                                    type="text"
                                    maxLength={120}
                                    className="form-control form-control-sm"
                                    value={smsProviderName}
                                    onChange={(event) =>
                                        setSmsProviderName(event.target.value)
                                    }
                                />
                            </div>
                            <button
                                type="button"
                                className="btn btn-sm btn-outline-dark w-100"
                                onClick={() =>
                                    handleSaveSettings(
                                        "sms",
                                        { providerName: smsProviderName },
                                        "Saved text message service details.",
                                    )
                                }
                            >
                                Save Service Details
                            </button>
                        </div>
                    </div>

                    <div className="col-12">
                        <div className={styles.panelCard}>
                            <h2 className="h6 fw-bold mb-3">
                                Recent Customer Email &amp; Text Logs
                            </h2>
                            <div className="table-responsive">
                                <table className="table table-sm align-middle mb-0 bg-white">
                                    <thead>
                                        <tr>
                                            <th>Time</th>
                                            <th>Order ID</th>
                                            <th>Alert Type</th>
                                            <th>Recipient</th>
                                            <th>Delivery Status</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {alertLogs.map((log) => (
                                            <tr key={log.id}>
                                                <td className="small text-muted">
                                                    {log.time}
                                                </td>
                                                <td className="fw-bold small">
                                                    {log.orderId}
                                                </td>
                                                <td className="small">
                                                    {log.channel}
                                                </td>
                                                <td className="small">
                                                    {log.recipient}
                                                </td>
                                                <td>
                                                    <span className={`badge ${log.status === "Sent" || log.status === "Delivered" ? "bg-success" : "bg-warning text-dark"}`}>
                                                        {log.status}
                                                    </span>
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {activeTab === "maintenance" && (
                <div className="row g-4">
                    <div className="col-12 col-md-6">
                        <div className={`${styles.panelCard} h-100`}>
                            <h2 className="h5 fw-bold mb-1">
                                Inventory Entry
                            </h2>
                            <p className="small text-muted mb-3">
                                Stock can be added or adjusted manually. A
                                barcode reader is optional and is not required
                                for inventory updates.
                            </p>
                            <Link
                                to="/admin/inventory"
                                className="btn btn-sm btn-outline-dark"
                            >
                                Open Inventory
                            </Link>
                        </div>
                    </div>

                    <div className="col-12 col-md-6">
                        <div className={`${styles.panelCard} h-100`}>
                            <h2 className="h5 fw-bold mb-1">
                                Store Data Backup
                            </h2>
                            <p className="small text-muted mb-3">
                                Download a copy of your current menu prices,
                                recipes, and inventory counts.
                            </p>
                            <button
                                type="button"
                                className={styles.btnPrimary}
                                onClick={handleExportBackup}
                            >
                                <i className="fa-solid fa-download me-2"></i>
                                Download Store Backup (.JSON)
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
