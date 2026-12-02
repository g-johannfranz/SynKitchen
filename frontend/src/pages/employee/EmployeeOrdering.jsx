import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useEmployeeData } from "../../context/EmployeeDataContext";
import { getPaymentMethodLabel } from "../../lib/paymentLabels";
import { numericInputProps } from "../../lib/validation";
import styles from "./EmployeeOrdering.module.css";

const ACTIVE_STATUSES = ["Pending Payment", "Preparing", "Ready"];

const peso = (value) =>
    `₱${Number(value || 0).toLocaleString("en-PH", {
        minimumFractionDigits: 0,
        maximumFractionDigits: 2,
    })}`;

function animateControlFeedback(element, clientX, clientY) {
    if (!element || element.disabled) return;
    const bounds = element.getBoundingClientRect();
    const x =
        clientX === undefined
            ? bounds.width / 2
            : Math.max(0, Math.min(bounds.width, clientX - bounds.left));
    const y =
        clientY === undefined
            ? bounds.height / 2
            : Math.max(0, Math.min(bounds.height, clientY - bounds.top));
    element.style.setProperty("--feedback-x", `${x}px`);
    element.style.setProperty("--feedback-y", `${y}px`);
    element.classList.remove(styles.controlPressed);
    void element.offsetWidth;
    element.classList.add(styles.controlPressed);
    window.setTimeout(
        () => element.classList.remove(styles.controlPressed),
        520,
    );
}

function OrderStatus({ status }) {
    const statusClass = {
        "Pending Payment": styles.pending,
        Preparing: styles.preparing,
        Ready: styles.ready,
        Completed: styles.completed,
        Cancelled: styles.cancelled,
    }[status];
    return (
        <span className={`${styles.statusBadge} ${statusClass || ""}`}>
            {status}
        </span>
    );
}

export default function EmployeeOrdering({ initialWorkspace = "register" }) {
    const searchRef = useRef(null);
    const navigate = useNavigate();
    const [searchParams] = useSearchParams();
    const {
        menuWithAvailability,
        menuCategories,
        addOnOptions,
        orders,
        loading,
        refreshData,
        completeOrderPayment,
        advanceOrderStatus,
        confirmOrderPayment,
    } = useEmployeeData();

    const workspace = initialWorkspace;
    const [diningMode, setDiningMode] = useState("Dine-In");
    const [selectedCategory, setSelectedCategory] = useState("All");
    const [searchQuery, setSearchQuery] = useState("");
    const [cart, setCart] = useState([]);
    const [customizingItem, setCustomizingItem] = useState(null);
    const [customQty, setCustomQty] = useState(1);
    const [selectedAddOns, setSelectedAddOns] = useState([]);
    const [customNote, setCustomNote] = useState("");
    const [closingModal, setClosingModal] = useState("");

    const [checkoutOpen, setCheckoutOpen] = useState(false);
    const [paymentMethod, setPaymentMethod] = useState("Cash");
    const [amountTendered, setAmountTendered] = useState("");
    const [customerName, setCustomerName] = useState("");
    const [customerPhone, setCustomerPhone] = useState("");
    const [customerEmail, setCustomerEmail] = useState("");
    const [paymentError, setPaymentError] = useState("");
    const [processingPayment, setProcessingPayment] = useState(false);
    const [pendingOnlinePayment, setPendingOnlinePayment] = useState(null);
    const [completedOrder, setCompletedOrder] = useState(null);

    const [queueFilter, setQueueFilter] = useState(() => {
        const requestedFilter = searchParams.get("filter");
        return [
            "Active",
            "Needs payment",
            "Preparing",
            "Ready",
            "Completed",
        ].includes(requestedFilter)
            ? requestedFilter
            : "Active";
    });
    const [incomingCashReceived, setIncomingCashReceived] = useState({});
    const [busyOrderId, setBusyOrderId] = useState("");
    const [queueError, setQueueError] = useState("");
    const [refreshing, setRefreshing] = useState(false);

    useEffect(() => {
        if (workspace !== "register") return undefined;
        const focusSearch = (event) => {
            if (
                event.key !== "/" ||
                event.metaKey ||
                event.ctrlKey ||
                event.altKey ||
                ["INPUT", "TEXTAREA", "SELECT"].includes(
                    document.activeElement?.tagName,
                )
            ) {
                return;
            }
            event.preventDefault();
            window.requestAnimationFrame(() => searchRef.current?.focus());
        };

        window.addEventListener("keydown", focusSearch);
        return () => window.removeEventListener("keydown", focusSearch);
    }, [workspace]);

    const categories = useMemo(() => {
        const usedCategories = new Set(
            menuWithAvailability.map((item) => item.category),
        );
        return [
            { name: "All", icon: "fa-border-all" },
            ...menuCategories.filter((category) =>
                usedCategories.has(category.name),
            ),
        ];
    }, [menuCategories, menuWithAvailability]);

    const filteredMenu = useMemo(() => {
        const query = searchQuery.trim().toLowerCase();
        return menuWithAvailability.filter(
            (item) =>
                (selectedCategory === "All" ||
                    item.category === selectedCategory) &&
                (!query ||
                    item.name.toLowerCase().includes(query) ||
                    item.description.toLowerCase().includes(query)),
        );
    }, [menuWithAvailability, searchQuery, selectedCategory]);

    const cartItemCount = cart.reduce(
        (total, item) => total + item.quantity,
        0,
    );
    const cartTotal = cart.reduce(
        (total, item) => total + item.unitPrice * item.quantity,
        0,
    );
    const numericTendered = Number(amountTendered) || 0;
    const changeDue = Math.max(0, numericTendered - cartTotal);

    const activeOrders = orders.filter((order) =>
        ACTIVE_STATUSES.includes(order.status),
    );
    const paymentQueueCount = orders.filter(
        (order) => order.paymentStatus === "Pending Payment",
    ).length;
    const preparingCount = orders.filter(
        (order) => order.status === "Preparing",
    ).length;
    const readyCount = orders.filter((order) => order.status === "Ready").length;

    const queueOrders = useMemo(() => {
        const priority = {
            "Pending Payment": 0,
            Preparing: 1,
            Ready: 2,
            Completed: 3,
            Cancelled: 4,
        };
        return orders
            .filter((order) => {
                if (queueFilter === "Active") {
                    return ACTIVE_STATUSES.includes(order.status);
                }
                if (queueFilter === "Needs payment") {
                    return order.paymentStatus === "Pending Payment";
                }
                return order.status === queueFilter;
            })
            .sort(
                (first, second) =>
                    (priority[first.status] ?? 9) -
                    (priority[second.status] ?? 9),
            );
    }, [orders, queueFilter]);

    useEffect(() => {
        if (workspace !== "queue") return;
        const orderRecordId = searchParams.get("order");
        if (!orderRecordId) return;
        const order = queueOrders.find(
            (item) => item.recordId === orderRecordId,
        );
        if (!order) return;
        window.requestAnimationFrame(() => {
            document
                .getElementById(`live-order-${orderRecordId}`)
                ?.scrollIntoView({ behavior: "smooth", block: "center" });
        });
    }, [queueOrders, searchParams, workspace]);

    const quantityInCart = (menuId) =>
        cart
            .filter((item) => item.menuId === menuId)
            .reduce((total, item) => total + item.quantity, 0);

    const addToCart = (item) => {
        if (!item.available || quantityInCart(item.id) >= item.servingsLeft) {
            return;
        }
        setCart((current) => {
            const existing = current.find(
                (row) =>
                    row.menuId === item.id &&
                    !row.notes &&
                    !(row.modifierCodes || []).length,
            );
            if (existing) {
                return current.map((row) =>
                    row.lineId === existing.lineId
                        ? { ...row, quantity: row.quantity + 1 }
                        : row,
                );
            }
            return [
                ...current,
                {
                    lineId: `${item.id}-${crypto.randomUUID()}`,
                    menuId: item.id,
                    name: item.name,
                    unitPrice: item.price,
                    quantity: 1,
                    notes: "",
                    modifierCodes: [],
                },
            ];
        });
    };

    const openCustomizer = (item) => {
        if (!item.available) return;
        setClosingModal("");
        setCustomizingItem(item);
        setCustomQty(1);
        setSelectedAddOns([]);
        setCustomNote("");
    };

    const closeModalWithAnimation = (modalName, close) => {
        if (closingModal) return;
        setClosingModal(modalName);
        window.setTimeout(() => {
            close();
            setClosingModal("");
        }, 220);
    };

    const closeCustomizer = () => {
        closeModalWithAnimation("customizer", () => setCustomizingItem(null));
    };

    const customUnitPrice = useMemo(() => {
        if (!customizingItem) return 0;
        return selectedAddOns.reduce((total, modifierCode) => {
            const modifier = addOnOptions.find(
                (option) => option.id === modifierCode,
            );
            return total + (modifier?.price || 0);
        }, customizingItem.price);
    }, [addOnOptions, customizingItem, selectedAddOns]);

    const addCustomizedItem = () => {
        if (!customizingItem) return;
        const available =
            customizingItem.servingsLeft - quantityInCart(customizingItem.id);
        const quantity = Math.min(customQty, available);
        if (quantity <= 0) {
            closeCustomizer();
            return;
        }
        const addOnLabels = selectedAddOns
            .map(
                (modifierCode) =>
                    addOnOptions.find(
                        (option) => option.id === modifierCode,
                    )?.label,
            )
            .filter(Boolean);
        const notes = [...addOnLabels, customNote.trim()]
            .filter(Boolean)
            .join(" · ");

        setCart((current) => [
            ...current,
            {
                lineId: `${customizingItem.id}-${crypto.randomUUID()}`,
                menuId: customizingItem.id,
                name: customizingItem.name,
                unitPrice: customUnitPrice,
                quantity,
                notes,
                modifierCodes: selectedAddOns,
            },
        ]);
        closeCustomizer();
    };

    const updateQuantity = (lineId, delta) => {
        setCart((current) => {
            const selectedLine = current.find(
                (row) => row.lineId === lineId,
            );
            if (!selectedLine) return current;
            const nextQuantity = selectedLine.quantity + delta;
            if (delta > 0) {
                const menuItem = menuWithAvailability.find(
                    (item) => item.id === selectedLine.menuId,
                );
                if (
                    !menuItem ||
                    quantityInCart(selectedLine.menuId) >= menuItem.servingsLeft
                ) {
                    return current;
                }
            }
            return current
                .map((row) =>
                    row.lineId === lineId
                        ? { ...row, quantity: nextQuantity }
                        : row,
                )
                .filter((row) => row.quantity > 0);
        });
    };

    const clearCart = () => {
        setCart([]);
        setDiningMode("Dine-In");
        setPaymentError("");
        setCheckoutOpen(false);
        setClosingModal("");
        setAmountTendered("");
        setCustomerName("");
        setCustomerPhone("");
        setCustomerEmail("");
        window.requestAnimationFrame(() => searchRef.current?.focus());
    };

    const openCheckout = () => {
        if (!cart.length) return;
        setPaymentMethod("Cash");
        setAmountTendered(String(cartTotal));
        setPaymentError("");
        setPendingOnlinePayment(null);
        setCompletedOrder(null);
        setClosingModal("");
        setCheckoutOpen(true);
    };

    const orderCustomerDetails = {
        customerName: customerName.trim() || "Walk-in Customer",
        customerPhone: customerPhone.trim(),
        customerEmail: customerEmail.trim(),
    };

    const confirmCashPayment = async () => {
        if (numericTendered < cartTotal) {
            setPaymentError(
                `Cash received must be at least ${peso(cartTotal)}.`,
            );
            return;
        }
        setProcessingPayment(true);
        setPaymentError("");
        try {
            const result = await completeOrderPayment({
                cartItems: cart,
                diningMode,
                paymentMethod: "Cash",
                amountTendered: numericTendered,
                ...orderCustomerDetails,
            });
            setCompletedOrder(result.order);
        } catch (error) {
            setPaymentError(error.message);
        } finally {
            setProcessingPayment(false);
        }
    };

    const createOnlinePayment = async () => {
        if (pendingOnlinePayment) return;
        setProcessingPayment(true);
        setPaymentError("");
        try {
            const result = await completeOrderPayment({
                cartItems: cart,
                diningMode,
                paymentMethod: "Online Payment",
                ...orderCustomerDetails,
            });
            setPendingOnlinePayment(result);
        } catch (error) {
            setPaymentError(error.message);
        } finally {
            setProcessingPayment(false);
        }
    };

    const finishOrder = () => {
        closeModalWithAnimation("checkout", () => {
            setCompletedOrder(null);
            setPendingOnlinePayment(null);
            clearCart();
        });
    };

    const parkPendingOnlineOrder = () => {
        setPendingOnlinePayment(null);
        clearCart();
        setQueueFilter("Needs payment");
        navigate("/employee/live-orders");
    };

    const closeCheckout = () => {
        if (processingPayment || pendingOnlinePayment) return;
        closeModalWithAnimation("checkout", () => {
            setCheckoutOpen(false);
            setPaymentError("");
        });
    };

    const refreshOrders = async () => {
        setRefreshing(true);
        setQueueError("");
        try {
            await refreshData({ silent: true });
        } catch (error) {
            setQueueError(error.message);
        } finally {
            setRefreshing(false);
        }
    };

    const handleIncomingPayment = async (order) => {
        const tendered =
            order.paymentMethod === "Cash"
                ? Number(incomingCashReceived[order.id])
                : undefined;
        if (
            order.paymentMethod === "Cash" &&
            (!Number.isFinite(tendered) || tendered < order.total)
        ) {
            setQueueError(
                `Enter at least ${peso(order.total)} for ${order.id}.`,
            );
            return;
        }
        setBusyOrderId(order.id);
        setQueueError("");
        try {
            await confirmOrderPayment(order.paymentId, tendered);
            setIncomingCashReceived((current) => {
                const next = { ...current };
                delete next[order.id];
                return next;
            });
        } catch (error) {
            setQueueError(error.message);
        } finally {
            setBusyOrderId("");
        }
    };

    const handleStatus = async (order, nextStatus) => {
        setBusyOrderId(order.id);
        setQueueError("");
        try {
            await advanceOrderStatus(order.id, nextStatus);
        } catch (error) {
            setQueueError(error.message);
        } finally {
            setBusyOrderId("");
        }
    };

    useEffect(() => {
        if (!pendingOnlinePayment) return undefined;
        const paymentId = pendingOnlinePayment.transaction.paymentId;
        const confirmFromQueue = async () => {
            const refreshedOrders = await refreshData({ silent: true });
            const paidOrder = (refreshedOrders || []).find(
                (order) =>
                    order.paymentId === paymentId &&
                    order.paymentStatus === "Paid",
            );
            if (paidOrder) {
                setCompletedOrder(paidOrder);
                setPendingOnlinePayment(null);
            }
        };
        const timer = window.setInterval(() => {
            confirmFromQueue().catch((error) =>
                setPaymentError(error.message),
            );
        }, 3000);
        return () => window.clearInterval(timer);
    }, [pendingOnlinePayment, refreshData]);

    return (
        <div
            className={styles.posShell}
            onPointerDownCapture={(event) => {
                animateControlFeedback(
                    event.target.closest("button, a"),
                    event.clientX,
                    event.clientY,
                );
            }}
            onKeyDownCapture={(event) => {
                if (event.key !== "Enter" && event.key !== " ") return;
                animateControlFeedback(event.target.closest("button, a"));
            }}
        >
            <header className={styles.pageHeader}>
                <div>
                    <span className={styles.eyebrow}>Counter operations</span>
                    <h1>
                        {workspace === "queue"
                            ? "Live Orders"
                            : "Employee POS"}
                    </h1>
                    <p>
                        {workspace === "queue"
                            ? "Confirm payments and move kiosk and counter orders through the kitchen."
                            : "Fast entry for walk-ins with automatic inventory and payment handling."}
                    </p>
                </div>
                {workspace === "queue" && (
                    <span className={styles.liveQueuePill}>
                        <i className="fa-solid fa-signal"></i>
                        {activeOrders.length} active
                    </span>
                )}
            </header>

            {workspace === "register" ? (
                <div className={styles.registerGrid}>
                    <section className={styles.catalogPanel}>
                        <div className={styles.catalogToolbar}>
                            <label className={styles.searchBox}>
                                <i className="fa-solid fa-magnifying-glass"></i>
                                <input
                                    ref={searchRef}
                                    type="search"
                                    aria-label="Search menu"
                                    placeholder="Search menu..."
                                    value={searchQuery}
                                    onChange={(event) =>
                                        setSearchQuery(event.target.value)
                                    }
                                />
                                <kbd>/</kbd>
                            </label>
                            <div className={styles.diningToggle}>
                                {["Dine-In", "Take-Out"].map((mode) => (
                                    <button
                                        key={mode}
                                        type="button"
                                        className={
                                            diningMode === mode
                                                ? styles.activeDining
                                                : ""
                                        }
                                        onClick={() => setDiningMode(mode)}
                                    >
                                        <i
                                            className={`fa-solid ${
                                                mode === "Dine-In"
                                                    ? "fa-utensils"
                                                    : "fa-bag-shopping"
                                            }`}
                                        ></i>
                                        {mode}
                                    </button>
                                ))}
                            </div>
                        </div>

                        <div className={styles.categoryRail}>
                            {categories.map((category) => (
                                <button
                                    key={category.name}
                                    type="button"
                                    className={
                                        selectedCategory === category.name
                                            ? styles.activeCategory
                                            : ""
                                    }
                                    onClick={() =>
                                        setSelectedCategory(category.name)
                                    }
                                >
                                    <i className={`fa-solid ${category.icon}`} />
                                    {category.name}
                                </button>
                            ))}
                        </div>

                        {loading && menuWithAvailability.length === 0 ? (
                            <div className={styles.emptyPanel}>
                                <i className="fa-solid fa-spinner fa-spin"></i>
                                <strong>Loading the menu...</strong>
                            </div>
                        ) : filteredMenu.length ? (
                            <div className={styles.productGrid}>
                                {filteredMenu.map((item, index) => {
                                    const inCart = quantityInCart(item.id);
                                    const atLimit =
                                        inCart >= item.servingsLeft;
                                    return (
                                        <article
                                            key={item.id}
                                            className={`${styles.productCard} ${
                                                !item.available
                                                    ? styles.unavailableCard
                                                    : ""
                                            }`}
                                            style={{ "--card-index": index }}
                                        >
                                            <button
                                                type="button"
                                                className={styles.productMain}
                                                disabled={
                                                    !item.available || atLimit
                                                }
                                                onClick={() => addToCart(item)}
                                            >
                                                <span
                                                    className={
                                                        styles.productIcon
                                                    }
                                                >
                                                    <i
                                                        className={`fa-solid ${item.icon}`}
                                                    ></i>
                                                </span>
                                                <span
                                                    className={
                                                        styles.productCopy
                                                    }
                                                >
                                                    <small>{item.category}</small>
                                                    <strong>{item.name}</strong>
                                                    <span>
                                                        {item.description}
                                                    </span>
                                                </span>
                                            </button>
                                            <div
                                                className={styles.productFooter}
                                            >
                                                <div>
                                                    <strong>
                                                        {peso(item.price)}
                                                    </strong>
                                                    <small
                                                        className={
                                                            item.available
                                                                ? styles.inStock
                                                                : styles.outOfStock
                                                        }
                                                    >
                                                        {item.available
                                                            ? `${item.servingsLeft} left`
                                                            : "Sold out"}
                                                    </small>
                                                </div>
                                                <div
                                                    className={
                                                        styles.productActions
                                                    }
                                                >
                                                    {inCart > 0 && (
                                                        <span>
                                                            {inCart} in order
                                                        </span>
                                                    )}
                                                    <button
                                                        type="button"
                                                        aria-label={`Customize ${item.name}`}
                                                        title="Customize item"
                                                        disabled={
                                                            !item.available ||
                                                            atLimit
                                                        }
                                                        onClick={() =>
                                                            openCustomizer(item)
                                                        }
                                                    >
                                                        <i className="fa-solid fa-sliders"></i>
                                                    </button>
                                                    <button
                                                        type="button"
                                                        aria-label={`Add ${item.name}`}
                                                        disabled={
                                                            !item.available ||
                                                            atLimit
                                                        }
                                                        onClick={() =>
                                                            addToCart(item)
                                                        }
                                                    >
                                                        <i className="fa-solid fa-plus"></i>
                                                    </button>
                                                </div>
                                            </div>
                                        </article>
                                    );
                                })}
                            </div>
                        ) : (
                            <div className={styles.emptyPanel}>
                                <i className="fa-solid fa-magnifying-glass"></i>
                                <strong>No menu items found</strong>
                                <span>Try another category or search term.</span>
                                <button
                                    type="button"
                                    onClick={() => {
                                        setSelectedCategory("All");
                                        setSearchQuery("");
                                    }}
                                >
                                    Clear filters
                                </button>
                            </div>
                        )}
                    </section>

                    <aside className={styles.ticketPanel}>
                        <div className={styles.ticketHeader}>
                            <div>
                                <span className={styles.eyebrow}>Current sale</span>
                                <h2>Order ticket</h2>
                            </div>
                            <span className={styles.itemCount}>
                                {cartItemCount}
                            </span>
                        </div>

                        <div className={styles.ticketMode}>
                            <i
                                className={`fa-solid ${
                                    diningMode === "Dine-In"
                                        ? "fa-utensils"
                                        : "fa-bag-shopping"
                                }`}
                            ></i>
                            {diningMode}
                            <span>Walk-in counter</span>
                        </div>

                        <div className={styles.ticketItems}>
                            {cart.length ? (
                                cart.map((item) => (
                                    <article
                                        key={item.lineId}
                                        className={styles.ticketItem}
                                    >
                                        <div className={styles.ticketItemTop}>
                                            <div>
                                                <strong>{item.name}</strong>
                                                <span>
                                                    {peso(item.unitPrice)} each
                                                </span>
                                            </div>
                                            <strong>
                                                {peso(
                                                    item.unitPrice *
                                                        item.quantity,
                                                )}
                                            </strong>
                                        </div>
                                        {item.notes && (
                                            <p>{item.notes}</p>
                                        )}
                                        <div className={styles.ticketItemBottom}>
                                            <button
                                                type="button"
                                                aria-label={`Remove one ${item.name}`}
                                                onClick={() =>
                                                    updateQuantity(
                                                        item.lineId,
                                                        -1,
                                                    )
                                                }
                                            >
                                                <i className="fa-solid fa-minus"></i>
                                            </button>
                                            <strong>{item.quantity}</strong>
                                            <button
                                                type="button"
                                                aria-label={`Add one ${item.name}`}
                                                onClick={() =>
                                                    updateQuantity(
                                                        item.lineId,
                                                        1,
                                                    )
                                                }
                                            >
                                                <i className="fa-solid fa-plus"></i>
                                            </button>
                                            <button
                                                type="button"
                                                className={styles.removeItem}
                                                aria-label={`Remove ${item.name} from order`}
                                                onClick={() =>
                                                    setCart((current) =>
                                                        current.filter(
                                                            (row) =>
                                                                row.lineId !==
                                                                item.lineId,
                                                        ),
                                                    )
                                                }
                                            >
                                                Remove
                                            </button>
                                        </div>
                                    </article>
                                ))
                            ) : (
                                <div className={styles.emptyTicket}>
                                    <span>
                                        <i className="fa-solid fa-receipt"></i>
                                    </span>
                                    <strong>Ticket is empty</strong>
                                    <p>Tap a menu item to start this order.</p>
                                </div>
                            )}
                        </div>

                        <div className={styles.ticketTotals}>
                            <div>
                                <span>Subtotal</span>
                                <strong>{peso(cartTotal)}</strong>
                            </div>
                            <div className={styles.grandTotal}>
                                <span>Total due</span>
                                <strong>{peso(cartTotal)}</strong>
                            </div>
                            <button
                                type="button"
                                className={styles.chargeButton}
                                disabled={!cart.length}
                                onClick={openCheckout}
                            >
                                <span>Charge</span>
                                <strong>{peso(cartTotal)}</strong>
                                <i className="fa-solid fa-arrow-right"></i>
                            </button>
                            <button
                                type="button"
                                className={styles.clearButton}
                                disabled={!cart.length}
                                onClick={clearCart}
                            >
                                Clear order
                            </button>
                        </div>
                    </aside>
                </div>
            ) : (
                <section className={styles.queueWorkspace}>
                    <div className={styles.queueSummary}>
                        <article>
                            <span>Needs payment</span>
                            <strong>{paymentQueueCount}</strong>
                            <small>Confirm before kitchen prep</small>
                        </article>
                        <article>
                            <span>Preparing</span>
                            <strong>{preparingCount}</strong>
                            <small>Tickets in progress</small>
                        </article>
                        <article>
                            <span>Ready</span>
                            <strong>{readyCount}</strong>
                            <small>Call customers for pickup</small>
                        </article>
                    </div>

                    <div className={styles.queueToolbar}>
                        <div className={styles.queueFilters}>
                            {[
                                "Active",
                                "Needs payment",
                                "Preparing",
                                "Ready",
                                "Completed",
                            ].map((filter) => (
                                <button
                                    key={filter}
                                    type="button"
                                    className={
                                        queueFilter === filter
                                            ? styles.activeQueueFilter
                                            : ""
                                    }
                                    onClick={() => setQueueFilter(filter)}
                                >
                                    {filter}
                                </button>
                            ))}
                        </div>
                        <button
                            type="button"
                            className={styles.refreshButton}
                            disabled={refreshing}
                            onClick={refreshOrders}
                        >
                            <i
                                className={`fa-solid fa-rotate ${
                                    refreshing ? "fa-spin" : ""
                                }`}
                            ></i>
                            Refresh
                        </button>
                    </div>

                    {queueError && (
                        <div className={styles.errorBanner} role="alert">
                            <i className="fa-solid fa-circle-exclamation"></i>
                            <span>{queueError}</span>
                            <button
                                type="button"
                                aria-label="Dismiss queue error"
                                onClick={() => setQueueError("")}
                            >
                                <i className="fa-solid fa-xmark"></i>
                            </button>
                        </div>
                    )}

                    {queueOrders.length ? (
                        <div className={styles.orderGrid}>
                            {queueOrders.map((order) => {
                                const needsPayment =
                                    order.paymentStatus === "Pending Payment";
                                return (
                                    <article
                                        key={order.id}
                                        id={`live-order-${order.recordId}`}
                                        className={styles.liveOrderCard}
                                    >
                                        <div className={styles.liveOrderHeader}>
                                            <div>
                                                <strong>{order.id}</strong>
                                                <span>
                                                    {order.timeReceived} ·{" "}
                                                    {order.diningMode}
                                                </span>
                                            </div>
                                            <OrderStatus
                                                status={order.status}
                                            />
                                        </div>
                                        <div className={styles.customerRow}>
                                            <i className="fa-solid fa-user"></i>
                                            <span>
                                                {order.customerName ||
                                                    "Walk-in Customer"}
                                            </span>
                                            <span>
                                                {getPaymentMethodLabel(
                                                    order.paymentMethod,
                                                )}
                                            </span>
                                        </div>
                                        <ul className={styles.orderItemList}>
                                            {order.items.map((item, index) => (
                                                <li
                                                    key={`${order.id}-${index}`}
                                                >
                                                    <span>{item.qty}×</span>
                                                    <div>
                                                        <strong>
                                                            {item.name}
                                                        </strong>
                                                        {item.notes && (
                                                            <small>
                                                                {item.notes}
                                                            </small>
                                                        )}
                                                    </div>
                                                </li>
                                            ))}
                                        </ul>

                                        {needsPayment && (
                                            <div className={styles.paymentQueue}>
                                                {order.paymentMethod === "Cash" ? (
                                                    <>
                                                    <label>
                                                        Cash received
                                                        <div>
                                                            <span>₱</span>
                                                            <input
                                                                type="number"
                                                                min={order.total}
                                                                step="0.01"
                                                                inputMode="decimal"
                                                                placeholder={String(
                                                                    order.total,
                                                                )}
                                                                value={
                                                                    incomingCashReceived[
                                                                        order.id
                                                                    ] || ""
                                                                }
                                                                onChange={(
                                                                    event,
                                                                ) =>
                                                                    setIncomingCashReceived(
                                                                        (
                                                                            current,
                                                                        ) => ({
                                                                            ...current,
                                                                            [order.id]:
                                                                                event
                                                                                    .target
                                                                                    .value,
                                                                        }),
                                                                    )
                                                                }
                                                                {...numericInputProps()}
                                                            />
                                                        </div>
                                                    </label>
                                                    <button
                                                        type="button"
                                                        disabled={
                                                            !order.paymentId ||
                                                            busyOrderId === order.id
                                                        }
                                                        onClick={() =>
                                                            handleIncomingPayment(
                                                                order,
                                                            )
                                                        }
                                                    >
                                                        {busyOrderId === order.id
                                                            ? "Confirming..."
                                                            : "Confirm cash payment"}
                                                    </button>
                                                    </>
                                                ) : (
                                                    <div className={styles.onlineWait}>
                                                        <span>
                                                            <i className="fa-solid fa-shield-halved"></i>
                                                            Waiting for HitPay
                                                            confirmation
                                                        </span>
                                                        {order.checkoutUrl && (
                                                            <a
                                                                href={order.checkoutUrl}
                                                                target="_blank"
                                                                rel="noreferrer"
                                                            >
                                                                Open checkout
                                                                <i className="fa-solid fa-arrow-up-right-from-square"></i>
                                                            </a>
                                                        )}
                                                    </div>
                                                )}
                                            </div>
                                        )}

                                        <div className={styles.liveOrderFooter}>
                                            <strong>{peso(order.total)}</strong>
                                            {order.status === "Preparing" && (
                                                <button
                                                    type="button"
                                                    className={styles.readyButton}
                                                    disabled={
                                                        busyOrderId === order.id
                                                    }
                                                    onClick={() =>
                                                        handleStatus(
                                                            order,
                                                            "Ready",
                                                        )
                                                    }
                                                >
                                                    {busyOrderId === order.id
                                                        ? "Updating..."
                                                        : "Mark ready"}
                                                </button>
                                            )}
                                            {order.status === "Ready" && (
                                                <button
                                                    type="button"
                                                    disabled={
                                                        busyOrderId === order.id
                                                    }
                                                    onClick={() =>
                                                        handleStatus(
                                                            order,
                                                            "Completed",
                                                        )
                                                    }
                                                >
                                                    {busyOrderId === order.id
                                                        ? "Updating..."
                                                        : "Complete pickup"}
                                                </button>
                                            )}
                                            {needsPayment && (
                                                <span>Awaiting payment</span>
                                            )}
                                        </div>
                                    </article>
                                );
                            })}
                        </div>
                    ) : (
                        <div className={styles.queueEmpty}>
                            <i className="fa-solid fa-circle-check"></i>
                            <strong>No orders in this view</strong>
                            <span>
                                New counter and kiosk orders will appear here
                                automatically.
                            </span>
                        </div>
                    )}
                </section>
            )}

            {customizingItem && (
                <div
                    className={`${styles.modalBackdrop} ${
                        closingModal === "customizer" ? styles.modalClosing : ""
                    }`}
                    role="presentation"
                    onMouseDown={(event) => {
                        if (event.target === event.currentTarget) {
                            closeCustomizer();
                        }
                    }}
                >
                    <section
                        className={`${styles.modal} ${
                            closingModal === "customizer"
                                ? styles.modalClosing
                                : ""
                        }`}
                        role="dialog"
                        aria-modal="true"
                        aria-labelledby="customize-title"
                    >
                        <div className={styles.modalHeader}>
                            <div>
                                <span className={styles.eyebrow}>Customize item</span>
                                <h2 id="customize-title">
                                    {customizingItem.name}
                                </h2>
                            </div>
                            <button
                                type="button"
                                aria-label="Close customization"
                                onClick={closeCustomizer}
                            >
                                <i className="fa-solid fa-xmark"></i>
                            </button>
                        </div>
                        <p className={styles.modalDescription}>
                            {customizingItem.description}
                        </p>
                        <div className={styles.customizerRow}>
                            <span>Quantity</span>
                            <div className={styles.stepper}>
                                <button
                                    type="button"
                                    onClick={() =>
                                        setCustomQty((quantity) =>
                                            Math.max(1, quantity - 1),
                                        )
                                    }
                                >
                                    <i className="fa-solid fa-minus"></i>
                                </button>
                                <strong>{customQty}</strong>
                                <button
                                    type="button"
                                    onClick={() =>
                                        setCustomQty((quantity) =>
                                            Math.min(
                                                Math.max(
                                                    1,
                                                    customizingItem.servingsLeft -
                                                        quantityInCart(
                                                            customizingItem.id,
                                                        ),
                                                ),
                                                quantity + 1,
                                            ),
                                        )
                                    }
                                >
                                    <i className="fa-solid fa-plus"></i>
                                </button>
                            </div>
                        </div>
                        <div className={styles.customizerSection}>
                            <strong>Add-ons</strong>
                            <div className={styles.addOnList}>
                                {addOnOptions.map((option) => (
                                    <label key={option.id}>
                                        <input
                                            type="checkbox"
                                            checked={selectedAddOns.includes(
                                                option.id,
                                            )}
                                            onChange={() =>
                                                setSelectedAddOns((current) =>
                                                    current.includes(option.id)
                                                        ? current.filter(
                                                              (id) =>
                                                                  id !==
                                                                  option.id,
                                                          )
                                                        : [
                                                              ...current,
                                                              option.id,
                                                          ],
                                                )
                                            }
                                        />
                                        <span>{option.label}</span>
                                        <strong>
                                            {option.price
                                                ? `+${peso(option.price)}`
                                                : "Free"}
                                        </strong>
                                    </label>
                                ))}
                            </div>
                        </div>
                        <label className={styles.noteField}>
                            <span>Special note</span>
                            <input
                                type="text"
                                placeholder="No onions, cut in half..."
                                value={customNote}
                                onChange={(event) =>
                                    setCustomNote(event.target.value)
                                }
                            />
                        </label>
                        <button
                            type="button"
                            className={styles.modalPrimary}
                            onClick={addCustomizedItem}
                        >
                            Add to ticket · {peso(customUnitPrice * customQty)}
                        </button>
                    </section>
                </div>
            )}

            {checkoutOpen && (
                <div
                    className={`${styles.modalBackdrop} ${
                        closingModal === "checkout" ? styles.modalClosing : ""
                    }`}
                >
                    <section
                        className={`${styles.modal} ${styles.checkoutModal} ${
                            closingModal === "checkout"
                                ? styles.modalClosing
                                : ""
                        }`}
                        role="dialog"
                        aria-modal="true"
                        aria-labelledby="checkout-title"
                    >
                        {completedOrder ? (
                            <div className={styles.receiptSuccess}>
                                <span>
                                    <i className="fa-solid fa-check"></i>
                                </span>
                                <div className={styles.eyebrow}>Order paid</div>
                                <h2 id="checkout-title">
                                    {completedOrder.id}
                                </h2>
                                <p>
                                    {peso(completedOrder.total)} received. The
                                    order is now in the kitchen queue.
                                </p>
                                <div className={styles.receiptSummary}>
                                    <span>{diningMode}</span>
                                    <strong>
                                        {cartItemCount}{" "}
                                        {cartItemCount === 1 ? "item" : "items"}
                                    </strong>
                                    <span>
                                        {getPaymentMethodLabel(paymentMethod)}
                                    </span>
                                </div>
                                <button
                                    type="button"
                                    className={styles.modalPrimary}
                                    onClick={finishOrder}
                                >
                                    Start next order
                                </button>
                            </div>
                        ) : (
                            <>
                                <div className={styles.modalHeader}>
                                    <div>
                                        <span className={styles.eyebrow}>
                                            Checkout
                                        </span>
                                        <h2 id="checkout-title">Collect payment</h2>
                                    </div>
                                    <button
                                        type="button"
                                        aria-label="Close checkout"
                                        disabled={
                                            processingPayment ||
                                            Boolean(pendingOnlinePayment)
                                        }
                                        onClick={closeCheckout}
                                    >
                                        <i className="fa-solid fa-xmark"></i>
                                    </button>
                                </div>
                                <div className={styles.checkoutTotal}>
                                    <span>{diningMode} · {cartItemCount} items</span>
                                    <strong>{peso(cartTotal)}</strong>
                                </div>

                                <div className={styles.customerFields}>
                                    <label>
                                        <span>Customer name (optional)</span>
                                        <input
                                            type="text"
                                            autoComplete="off"
                                            placeholder="Walk-in customer"
                                            disabled={
                                                processingPayment ||
                                                Boolean(pendingOnlinePayment)
                                            }
                                            value={customerName}
                                            onChange={(event) =>
                                                setCustomerName(
                                                    event.target.value,
                                                )
                                            }
                                        />
                                    </label>
                                    <label>
                                        <span>Phone (optional)</span>
                                        <input
                                            type="tel"
                                            autoComplete="off"
                                            placeholder="09XXXXXXXXX"
                                            disabled={
                                                processingPayment ||
                                                Boolean(pendingOnlinePayment)
                                            }
                                            value={customerPhone}
                                            onChange={(event) =>
                                                setCustomerPhone(
                                                    event.target.value,
                                                )
                                            }
                                        />
                                    </label>
                                    <label className={styles.emailColumn}>
                                        <span>Email for receipt (optional)</span>
                                        <input
                                            type="email"
                                            autoComplete="email"
                                            placeholder="customer@example.com"
                                            disabled={
                                                processingPayment ||
                                                Boolean(pendingOnlinePayment)
                                            }
                                            value={customerEmail}
                                            onChange={(event) =>
                                                setCustomerEmail(
                                                    event.target.value,
                                                )
                                            }
                                        />
                                    </label>
                                </div>

                                <div className={styles.paymentChoices}>
                                    <button
                                        type="button"
                                        className={
                                            paymentMethod === "Cash"
                                                ? styles.selectedPayment
                                                : ""
                                        }
                                        disabled={Boolean(pendingOnlinePayment)}
                                        onClick={() => {
                                            setPaymentMethod("Cash");
                                            setPaymentError("");
                                            if (!amountTendered) {
                                                setAmountTendered(
                                                    String(cartTotal),
                                                );
                                            }
                                        }}
                                    >
                                        <i className="fa-solid fa-money-bill-wave"></i>
                                        <span>
                                            <strong>Cash</strong>
                                            <small>Calculate change</small>
                                        </span>
                                    </button>
                                    <button
                                        type="button"
                                        className={
                                            paymentMethod === "Online Payment"
                                                ? styles.selectedPayment
                                                : ""
                                        }
                                        disabled={Boolean(pendingOnlinePayment)}
                                        onClick={() => {
                                            setPaymentMethod("Online Payment");
                                            setPaymentError("");
                                        }}
                                    >
                                        <i className="fa-solid fa-qrcode"></i>
                                        <span>
                                            <strong>Online</strong>
                                            <small>QR Ph / e-wallet / card</small>
                                        </span>
                                    </button>
                                </div>

                                {paymentError && (
                                    <div className={styles.errorBanner} role="alert">
                                        <i className="fa-solid fa-circle-exclamation"></i>
                                        <span>{paymentError}</span>
                                    </div>
                                )}

                                {paymentMethod === "Cash" ? (
                                    <div className={styles.cashPanel}>
                                        <label>
                                            <span>Cash received</span>
                                            <div className={styles.moneyInput}>
                                                <span>₱</span>
                                                <input
                                                    type="number"
                                                    min={cartTotal}
                                                    step="0.01"
                                                    inputMode="decimal"
                                                    autoFocus
                                                    value={amountTendered}
                                                    onChange={(event) =>
                                                        setAmountTendered(
                                                            event.target.value,
                                                        )
                                                    }
                                                    {...numericInputProps()}
                                                />
                                            </div>
                                        </label>
                                        <div className={styles.quickCash}>
                                            {[cartTotal, 200, 500, 1000].map(
                                                (amount, index) => (
                                                    <button
                                                        key={`${amount}-${index}`}
                                                        type="button"
                                                        onClick={() =>
                                                            setAmountTendered(
                                                                String(amount),
                                                            )
                                                        }
                                                    >
                                                        {index === 0
                                                            ? "Exact"
                                                            : peso(amount)}
                                                    </button>
                                                ),
                                            )}
                                        </div>
                                        <div className={styles.changeRow}>
                                            <span>Change</span>
                                            <strong>{peso(changeDue)}</strong>
                                        </div>
                                        <button
                                            type="button"
                                            className={styles.modalPrimary}
                                            disabled={processingPayment}
                                            onClick={confirmCashPayment}
                                        >
                                            {processingPayment
                                                ? "Processing..."
                                                : `Confirm ${peso(cartTotal)}`}
                                        </button>
                                    </div>
                                ) : (
                                    <div className={styles.onlinePanel}>
                                        <div>
                                            <i className="fa-solid fa-qrcode"></i>
                                            <strong>
                                                {pendingOnlinePayment
                                                    ? "Payment request created"
                                                    : "Collect online payment"}
                                            </strong>
                                            <p>
                                                {pendingOnlinePayment
                                                    ? `${pendingOnlinePayment.order.id} is pending. HitPay will confirm it securely and move it to Preparing automatically.`
                                                    : "Create a secure payment request for the customer. The kitchen queue updates automatically after the webhook confirms payment."}
                                            </p>
                                        </div>
                                        {pendingOnlinePayment ? (
                                            <>
                                                <a
                                                    className={styles.modalPrimary}
                                                    href={
                                                        pendingOnlinePayment.order
                                                            .checkoutUrl
                                                    }
                                                    target="_blank"
                                                    rel="noreferrer"
                                                >
                                                    Open secure checkout
                                                    <i className="fa-solid fa-arrow-up-right-from-square"></i>
                                                </a>
                                                <button
                                                    type="button"
                                                    className={styles.parkButton}
                                                    onClick={
                                                        parkPendingOnlineOrder
                                                    }
                                                >
                                                    Leave in live payment queue
                                                </button>
                                            </>
                                        ) : (
                                            <button
                                                type="button"
                                                className={styles.modalPrimary}
                                                disabled={processingPayment}
                                                onClick={createOnlinePayment}
                                            >
                                                {processingPayment
                                                    ? "Creating secure payment..."
                                                    : `Create payment request · ${peso(
                                                          cartTotal,
                                                      )}`}
                                            </button>
                                        )}
                                    </div>
                                )}
                            </>
                        )}
                    </section>
                </div>
            )}
        </div>
    );
}
