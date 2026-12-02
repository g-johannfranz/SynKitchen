import { useEffect, useMemo, useRef, useState } from "react";
import { useAdminData } from "../../context/AdminDataContext";
import { MENU_ICONS } from "../../lib/menuIcons";
import { numericInputProps } from "../../lib/validation";
import styles from "./AdminMenuRecipes.module.css";

function IconPicker({ value, onChange, label }) {
    return (
        <fieldset className={styles.iconPicker}>
            <legend>{label}</legend>
            <div className={styles.iconChoices}>
                {MENU_ICONS.map(([icon, name]) => (
                    <button
                        type="button"
                        key={icon}
                        className={value === icon ? styles.iconChoiceActive : ""}
                        aria-label={`Use ${name} icon`}
                        aria-pressed={value === icon}
                        title={name}
                        onClick={() => onChange(icon)}
                    >
                        <i className={`fa-solid ${icon}`} />
                        <span>{name}</span>
                    </button>
                ))}
            </div>
        </fieldset>
    );
}

function MenuItemModal({ children, closing, onClose }) {
    return (
        <div
            className={`${styles.modalBackdrop} ${
                closing ? styles.modalBackdropClosing : ""
            }`}
            role="dialog"
            aria-modal="true"
            aria-labelledby="menu-item-modal-title"
            onMouseDown={(event) => {
                if (event.target === event.currentTarget) onClose();
            }}
        >
            <div
                className={`${styles.modalBox} ${
                    closing ? styles.modalBoxClosing : ""
                }`}
            >
                <div className={styles.modalHeader}>
                    <div>
                        <span className={styles.modalEyebrow}>New catalog item</span>
                        <h2 id="menu-item-modal-title">Create a menu item</h2>
                    </div>
                    <button
                        type="button"
                        className={styles.closeButton}
                        onClick={onClose}
                        aria-label="Close add menu item modal"
                    >
                        <i className="fa-solid fa-xmark" />
                    </button>
                </div>
                {children}
            </div>
        </div>
    );
}

export default function AdminMenuRecipes() {
    const {
        ingredients,
        menuWithStock,
        menuCategories,
        saveMenuRecipe,
        addMenuItem,
        addMenuCategory,
        updateMenuItem,
    } = useAdminData();

    const [selectedId, setSelectedId] = useState("");
    const [search, setSearch] = useState("");
    const [showCreate, setShowCreate] = useState(false);
    const [newName, setNewName] = useState("");
    const [newCategory, setNewCategory] = useState("");
    const [newIcon, setNewIcon] = useState("fa-burger");
    const [newDescription, setNewDescription] = useState("");
    const [showCategoryCreate, setShowCategoryCreate] = useState(false);
    const [categoryName, setCategoryName] = useState("");
    const [categoryIcon, setCategoryIcon] = useState("fa-utensils");
    const [modalClosing, setModalClosing] = useState(false);
    const [ingredientId, setIngredientId] = useState("");
    const [ingredientQuantity, setIngredientQuantity] = useState("1");
    const [price, setPrice] = useState("");
    const [editingPriceFor, setEditingPriceFor] = useState("");
    const [message, setMessage] = useState("");
    const [error, setError] = useState("");
    const [busy, setBusy] = useState(false);
    const closeTimerRef = useRef(null);

    const selected = useMemo(
        () =>
            menuWithStock.find((item) => item.id === selectedId) ||
            menuWithStock[0],
        [menuWithStock, selectedId],
    );
    const visibleMenu = menuWithStock.filter((item) =>
        `${item.name} ${item.category}`
            .toLowerCase()
            .includes(search.trim().toLowerCase()),
    );
    const selectedIngredient = ingredientId || ingredients[0]?.id || "";
    const displayedPrice =
        editingPriceFor === selected?.id ? price : String(selected?.price || "");
    const configuredRecipes = menuWithStock.filter(
        (item) => item.recipe?.length,
    ).length;
    const availableNewCategory =
        newCategory || menuCategories[0]?.name || "";
    const availableNewIcon =
        newCategory || !menuCategories.length
            ? newIcon
            : menuCategories[0].icon;

    const closeCreate = () => {
        if (modalClosing) return;
        setModalClosing(true);
        closeTimerRef.current = window.setTimeout(() => {
            setShowCreate(false);
            setShowCategoryCreate(false);
            setModalClosing(false);
        }, 160);
    };

    useEffect(() => {
        if (!showCreate) return undefined;
        const handleKeyDown = (event) => {
            if (event.key === "Escape" && !busy) closeCreate();
        };
        document.addEventListener("keydown", handleKeyDown);
        return () => document.removeEventListener("keydown", handleKeyDown);
    });

    useEffect(
        () => () => {
            if (closeTimerRef.current) {
                window.clearTimeout(closeTimerRef.current);
            }
        },
        [],
    );

    const openCreate = () => {
        if (closeTimerRef.current) window.clearTimeout(closeTimerRef.current);
        setModalClosing(false);
        setShowCreate(true);
        setError("");
    };

    const selectItem = (itemId) => {
        setSelectedId(itemId);
        setEditingPriceFor("");
        setMessage("");
        setError("");
    };

    const createItem = async (event) => {
        event.preventDefault();
        if (!newName.trim()) {
            setError("Enter a name for the menu item.");
            return;
        }
        setBusy(true);
        setError("");
        try {
            const created = await addMenuItem({
                name: newName.trim(),
                category: availableNewCategory,
                description: newDescription.trim(),
                price: 0,
                active: false,
                icon: availableNewIcon,
            });
            setSelectedId(created.id);
            closeCreate();
            setNewName("");
            setNewDescription("");
            setEditingPriceFor(created.id);
            setPrice("");
            setMessage("Menu item created. Add its ingredients, then set the selling price.");
        } catch (requestError) {
            setError(requestError.message);
        } finally {
            setBusy(false);
        }
    };

    const createCategory = async () => {
        if (!categoryName.trim()) {
            setError("Enter a name for the new category.");
            return;
        }
        setBusy(true);
        setError("");
        try {
            const created = await addMenuCategory({
                name: categoryName.trim(),
                icon: categoryIcon,
            });
            setNewCategory(created.name);
            setNewIcon(created.icon);
            setCategoryName("");
            setShowCategoryCreate(false);
            setMessage(`Category "${created.name}" created.`);
        } catch (requestError) {
            setError(requestError.message);
        } finally {
            setBusy(false);
        }
    };

    const addIngredient = async (event) => {
        event.preventDefault();
        const quantity = Number(ingredientQuantity);
        if (!selected || !selectedIngredient || quantity <= 0) {
            setError("Choose an inventory item and enter a quantity greater than zero.");
            return;
        }
        const existing = selected.recipe || [];
        const nextRecipe = existing.some(
            (entry) => entry.ingredientId === selectedIngredient,
        )
            ? existing.map((entry) =>
                  entry.ingredientId === selectedIngredient
                      ? { ...entry, qty: quantity }
                      : entry,
              )
            : [...existing, { ingredientId: selectedIngredient, qty: quantity }];

        setBusy(true);
        setError("");
        try {
            await saveMenuRecipe(selected.id, nextRecipe);
            setMessage("Recipe updated. Inventory will be deducted automatically.");
        } catch (requestError) {
            setError(requestError.message);
        } finally {
            setBusy(false);
        }
    };

    const removeIngredient = async (ingredientToRemove) => {
        if (!selected) return;
        setBusy(true);
        setError("");
        try {
            await saveMenuRecipe(
                selected.id,
                (selected.recipe || []).filter(
                    (entry) => entry.ingredientId !== ingredientToRemove,
                ),
            );
            setMessage("Ingredient removed from the recipe.");
        } catch (requestError) {
            setError(requestError.message);
        } finally {
            setBusy(false);
        }
    };

    const savePriceAndStatus = async (event) => {
        event.preventDefault();
        const nextPrice = Number(displayedPrice);
        if (!selected || nextPrice <= 0) {
            setError("Enter a selling price greater than zero.");
            return;
        }
        if (!selected.recipe?.length) {
            setError("Add at least one inventory ingredient before publishing the menu item.");
            return;
        }
        setBusy(true);
        setError("");
        try {
            await updateMenuItem(selected.id, {
                price: nextPrice,
                active: true,
            });
            setEditingPriceFor("");
            setMessage(`${selected.name} is now available on the menu.`);
        } catch (requestError) {
            setError(requestError.message);
        } finally {
            setBusy(false);
        }
    };

    const toggleAvailability = async () => {
        if (!selected) return;
        setBusy(true);
        setError("");
        try {
            await updateMenuItem(selected.id, { active: !selected.active });
            setMessage(
                `${selected.name} ${selected.active ? "removed from" : "added to"} the menu.`,
            );
        } catch (requestError) {
            setError(requestError.message);
        } finally {
            setBusy(false);
        }
    };

    return (
        <div className={styles.page}>
            <header className={styles.header}>
                <div>
                    <h1 className={styles.title}>MENU &amp; RECIPES</h1>
                    <p>
                        Create an item, choose ingredients from inventory,
                        then set the selling price.
                    </p>
                </div>
                <button
                    type="button"
                    className={styles.primaryButton}
                    onClick={openCreate}
                >
                    <i className="fa-solid fa-plus" />
                    Add Menu Item
                </button>
            </header>

            <div className={styles.stats}>
                <div><span>Total menu items</span><strong>{menuWithStock.length}</strong></div>
                <div><span>Available now</span><strong>{menuWithStock.filter((item) => item.inStock).length}</strong></div>
                <div><span>Recipes configured</span><strong>{configuredRecipes}</strong></div>
                <div><span>Missing recipes</span><strong>{menuWithStock.length - configuredRecipes}</strong></div>
            </div>

            {message && (
                <div className={styles.success} role="status">
                    <i className="fa-solid fa-circle-check" />
                    {message}
                </div>
            )}
            {error && <div className={styles.error} role="alert">{error}</div>}

            {showCreate && (
                <MenuItemModal
                    closing={modalClosing}
                    onClose={() => {
                        if (!busy) closeCreate();
                    }}
                >
                    <form className={styles.createForm} onSubmit={createItem}>
                        <p className={styles.modalIntro}>
                            The item stays hidden until its recipe and selling
                            price are complete.
                        </p>
                        <label>
                            Item name
                            <input
                                autoFocus
                                value={newName}
                                onChange={(event) => setNewName(event.target.value)}
                                placeholder="e.g. Classic Cheeseburger"
                                required
                            />
                        </label>
                        <label>
                            <span className={styles.labelRow}>
                                <span>Category</span>
                                <button
                                    type="button"
                                    className={styles.textButton}
                                    onClick={() =>
                                        setShowCategoryCreate((current) => !current)
                                    }
                                >
                                    <i className={`fa-solid ${showCategoryCreate ? "fa-xmark" : "fa-plus"}`} />
                                    {showCategoryCreate ? "Cancel" : "New category"}
                                </button>
                            </span>
                            <div className={styles.selectWithIcon}>
                                <i
                                    className={`fa-solid ${
                                        menuCategories.find(
                                            (category) =>
                                                category.name ===
                                                availableNewCategory,
                                        )?.icon || "fa-utensils"
                                    }`}
                                />
                                <select
                                    value={availableNewCategory}
                                    onChange={(event) => {
                                        const category = menuCategories.find(
                                            (entry) =>
                                                entry.name === event.target.value,
                                        );
                                        setNewCategory(event.target.value);
                                        if (category) setNewIcon(category.icon);
                                    }}
                                    disabled={!menuCategories.length}
                                    required
                                >
                                    {!menuCategories.length && (
                                        <option value="">
                                            Create a category first
                                        </option>
                                    )}
                                    {menuCategories.map((category) => (
                                        <option
                                            key={category.id}
                                            value={category.name}
                                        >
                                            {category.name}
                                        </option>
                                    ))}
                                </select>
                            </div>
                        </label>

                        {showCategoryCreate && (
                            <div className={styles.categoryCreator}>
                                <label>
                                    Category name
                                    <input
                                        value={categoryName}
                                        onChange={(event) =>
                                            setCategoryName(event.target.value)
                                        }
                                        placeholder="e.g. Desserts"
                                        maxLength={80}
                                    />
                                </label>
                                <IconPicker
                                    label="Choose a category icon"
                                    value={categoryIcon}
                                    onChange={setCategoryIcon}
                                />
                                <button
                                    type="button"
                                    className={styles.secondaryButton}
                                    onClick={createCategory}
                                    disabled={busy}
                                >
                                    <i className="fa-solid fa-circle-plus" />
                                    Create Category
                                </button>
                            </div>
                        )}

                        <label className={styles.descriptionField}>
                            Short description
                            <input
                                value={newDescription}
                                onChange={(event) => setNewDescription(event.target.value)}
                                placeholder="Optional description for staff and customers"
                            />
                        </label>
                        <IconPicker
                            label="Choose an item icon"
                            value={availableNewIcon}
                            onChange={setNewIcon}
                        />
                        {error && (
                            <div className={styles.modalError} role="alert">
                                {error}
                            </div>
                        )}
                        <div className={styles.modalActions}>
                            <button
                                type="button"
                                className={styles.secondaryButton}
                                onClick={closeCreate}
                                disabled={busy}
                            >
                                Cancel
                            </button>
                            <button
                                type="submit"
                                className={styles.darkButton}
                                disabled={busy || !availableNewCategory}
                            >
                                {busy ? (
                                    <i className="fa-solid fa-spinner fa-spin" />
                                ) : (
                                    <i className="fa-solid fa-arrow-right" />
                                )}
                                Create Draft
                            </button>
                        </div>
                    </form>
                </MenuItemModal>
            )}

            <div className={styles.workspace}>
                <aside className={styles.catalog}>
                    <div className={styles.catalogHeading}>
                        <div>
                            <h2>Menu list</h2>
                            <span>{menuWithStock.length} items</span>
                        </div>
                        <div className={styles.search}>
                            <i className="fa-solid fa-magnifying-glass" />
                            <input
                                aria-label="Search menu items"
                                value={search}
                                onChange={(event) => setSearch(event.target.value)}
                                placeholder="Search menu..."
                            />
                        </div>
                    </div>

                    <div className={styles.menuItems}>
                        {visibleMenu.map((item) => (
                            <button
                                type="button"
                                key={item.id}
                                className={`${styles.menuItem} ${
                                    selected?.id === item.id ? styles.menuItemActive : ""
                                }`}
                                onClick={() => selectItem(item.id)}
                            >
                                <div className={styles.menuItemIcon}>
                                    <i className={`fa-solid ${item.icon || "fa-burger"}`} />
                                </div>
                                <div className={styles.menuItemBody}>
                                    <strong>{item.name}</strong>
                                    <span>{item.category}</span>
                                    <small>
                                        {item.recipe?.length || 0} ingredients ·{" "}
                                        {item.active ? `${item.servingsAvailable} servings` : "Draft / hidden"}
                                    </small>
                                </div>
                                <b>{item.price > 0 ? `₱${item.price.toFixed(2)}` : "Set price"}</b>
                            </button>
                        ))}
                        {visibleMenu.length === 0 && (
                            <div className={styles.emptyList}>No menu items match your search.</div>
                        )}
                    </div>
                </aside>

                <main className={styles.editor}>
                    {selected ? (
                        <>
                            <div className={styles.editorHeader}>
                                <div>
                                    <span className={styles.eyebrow}>{selected.category}</span>
                                    <h2>{selected.name}</h2>
                                    <p>{selected.description || "No description added."}</p>
                                </div>
                                <button
                                    type="button"
                                    className={`${styles.availability} ${
                                        selected.active ? styles.available : styles.hidden
                                    }`}
                                    onClick={toggleAvailability}
                                    disabled={
                                        busy ||
                                        (!selected.active &&
                                            (!selected.recipe?.length || selected.price <= 0))
                                    }
                                >
                                    <i className={`fa-solid ${selected.active ? "fa-eye" : "fa-eye-slash"}`} />
                                    {selected.active ? "On menu" : "Draft / hidden"}
                                </button>
                            </div>

                            <section className={styles.editorSection}>
                                <div className={styles.sectionHeading}>
                                    <span className={styles.stepNumber}>2</span>
                                    <div>
                                        <h3>Choose the ingredients</h3>
                                        <p>Only items already added to Inventory appear here.</p>
                                    </div>
                                </div>

                                <form className={styles.ingredientForm} onSubmit={addIngredient}>
                                    <label>
                                        Inventory ingredient
                                        <select
                                            value={selectedIngredient}
                                            onChange={(event) => setIngredientId(event.target.value)}
                                            disabled={ingredients.length === 0}
                                        >
                                            {ingredients.length === 0 && (
                                                <option value="">No inventory items available</option>
                                            )}
                                            {ingredients.map((ingredient) => (
                                                <option key={ingredient.id} value={ingredient.id}>
                                                    {ingredient.name} ({ingredient.unit}) · {ingredient.quantity} in stock
                                                </option>
                                            ))}
                                        </select>
                                    </label>
                                    <label>
                                        Quantity per order
                                        <input
                                            type="number"
                                            min="0.001"
                                            step="0.001"
                                            value={ingredientQuantity}
                                            onChange={(event) => setIngredientQuantity(event.target.value)}
                                            {...numericInputProps()}
                                        />
                                    </label>
                                    <button type="submit" className={styles.primaryButton} disabled={busy || !ingredients.length}>
                                        <i className="fa-solid fa-plus" />
                                        Add to Recipe
                                    </button>
                                </form>

                                <div className={styles.recipeList}>
                                    {(selected.recipe || []).map((entry) => {
                                        const ingredient = ingredients.find(
                                            (item) => item.id === entry.ingredientId,
                                        );
                                        return (
                                            <div className={styles.recipeRow} key={entry.ingredientId}>
                                                <div className={styles.recipeIcon}>
                                                    <i className="fa-solid fa-cube" />
                                                </div>
                                                <div>
                                                    <strong>{ingredient?.name || "Unknown ingredient"}</strong>
                                                    <span>
                                                        Uses {entry.qty} {ingredient?.unit || "units"} per order
                                                    </span>
                                                </div>
                                                <button
                                                    type="button"
                                                    onClick={() => removeIngredient(entry.ingredientId)}
                                                    disabled={busy}
                                                    aria-label={`Remove ${ingredient?.name || "ingredient"}`}
                                                >
                                                    <i className="fa-solid fa-trash-can" />
                                                </button>
                                            </div>
                                        );
                                    })}
                                    {!selected.recipe?.length && (
                                        <div className={styles.emptyRecipe}>
                                            <i className="fa-solid fa-basket-shopping" />
                                            <strong>No ingredients yet</strong>
                                            <span>Add at least one ingredient above.</span>
                                        </div>
                                    )}
                                </div>
                            </section>

                            <section className={styles.editorSection}>
                                <form className={styles.priceForm} onSubmit={savePriceAndStatus}>
                                    <div className={styles.sectionHeading}>
                                        <span className={styles.stepNumber}>3</span>
                                        <div>
                                            <h3>Set the selling price</h3>
                                            <p>Saving with a recipe will publish the item to the menu.</p>
                                        </div>
                                    </div>
                                    <label>
                                        Price
                                        <span className={styles.priceInput}>
                                            <b>₱</b>
                                            <input
                                                type="number"
                                                min="0.01"
                                                step="0.01"
                                                value={displayedPrice}
                                                onFocus={() => {
                                                    setEditingPriceFor(selected.id);
                                                    setPrice(String(selected.price || ""));
                                                }}
                                                onChange={(event) => {
                                                    setEditingPriceFor(selected.id);
                                                    setPrice(event.target.value);
                                                }}
                                                {...numericInputProps()}
                                            />
                                        </span>
                                    </label>
                                    <button
                                        type="submit"
                                        className={styles.darkButton}
                                        disabled={busy}
                                    >
                                        <i className="fa-solid fa-floppy-disk" />
                                        Save &amp; Publish
                                    </button>
                                </form>
                                <p className={styles.helpText}>
                                    <i className="fa-solid fa-circle-info" />
                                    Current stock supports {selected.servingsAvailable} servings at the saved recipe.
                                </p>
                            </section>
                        </>
                    ) : (
                        <div className={styles.emptyEditor}>
                            <i className="fa-solid fa-utensils" />
                            <h2>Create your first menu item</h2>
                            <p>Add a draft, choose its inventory ingredients, and set its price.</p>
                            <button type="button" className={styles.primaryButton} onClick={openCreate}>
                                Add Menu Item
                            </button>
                        </div>
                    )}
                </main>
            </div>
        </div>
    );
}
