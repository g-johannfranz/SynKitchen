import { useCallback, useEffect, useMemo, useState } from "react";
import QRCode from "qrcode";
import { useEmployeeData } from "../../context/EmployeeDataContext";
import { getPaymentMethodLabel } from "../../lib/paymentLabels";
import styles from "./CustomerKiosk.module.css";

const FLOW_STEPS = ["Menu", "Cart", "Dining", "Payment", "Done"];

function animateControlFeedback(element, clientX, clientY) {
    if (!element || element.disabled) return;
    const bounds = element.getBoundingClientRect();
    const x = clientX === undefined
        ? bounds.width / 2
        : Math.max(0, Math.min(bounds.width, clientX - bounds.left));
    const y = clientY === undefined
        ? bounds.height / 2
        : Math.max(0, Math.min(bounds.height, clientY - bounds.top));
    element.style.setProperty("--feedback-x", `${x}px`);
    element.style.setProperty("--feedback-y", `${y}px`);
    element.classList.remove(styles.controlPressed);
    void element.offsetWidth;
    element.classList.add(styles.controlPressed);
    window.setTimeout(() => element.classList.remove(styles.controlPressed), 520);
}

export default function CustomerKiosk() {
    const {
        menuWithAvailability,
        menuCategories,
        addOnOptions,
        completeOrderPayment,
        getKioskPaymentStatus,
    } = useEmployeeData();
    const [step, setStep] = useState("start");
    const [selectedCategory, setSelectedCategory] = useState("All");
    const [searchQuery, setSearchQuery] = useState("");
    const [cart, setCart] = useState([]);
    const [diningMode, setDiningMode] = useState("");
    const [paymentMethod, setPaymentMethod] = useState("");
    const [checkoutQr, setCheckoutQr] = useState("");
    const [paymentCheckError, setPaymentCheckError] = useState("");
    const [customerEmail, setCustomerEmail] = useState("");
    const [completedOrder, setCompletedOrder] = useState(null);
    const [submissionError, setSubmissionError] = useState("");
    const [submitting, setSubmitting] = useState(false);
    const [customizingItem, setCustomizingItem] = useState(null);
    const [editingLineId, setEditingLineId] = useState("");
    const [customQuantity, setCustomQuantity] = useState(1);
    const [selectedAddOns, setSelectedAddOns] = useState([]);
    const [specialInstruction, setSpecialInstruction] = useState("");
    const [cancelOrderOpen, setCancelOrderOpen] = useState(false);

    const cartItemCount = useMemo(
        () => cart.reduce((total, item) => total + item.quantity, 0),
        [cart],
    );
    const cartTotal = useMemo(
        () =>
            cart.reduce(
                (total, item) => total + item.unitPrice * item.quantity,
                0,
            ),
        [cart],
    );
    const filteredMenu = useMemo(() => {
        const query = searchQuery.trim().toLowerCase();
        return menuWithAvailability.filter((item) => {
            const matchesCategory =
                selectedCategory === "All" ||
                item.category === selectedCategory;
            const matchesSearch =
                item.name.toLowerCase().includes(query) ||
                item.description.toLowerCase().includes(query);
            return matchesCategory && matchesSearch;
        });
    }, [menuWithAvailability, selectedCategory, searchQuery]);
    const visibleCategories = useMemo(() => {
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
    useEffect(() => {
        const qrPayload =
            completedOrder?.qrCodePayload || completedOrder?.checkoutUrl;
        if (!qrPayload || step !== "online-payment") {
            return undefined;
        }
        let active = true;
        QRCode.toDataURL(qrPayload, {
            width: 420,
            margin: 1,
            color: { dark: "#202020", light: "#ffffff" },
        })
            .then((url) => {
                if (active) setCheckoutQr(url);
            })
            .catch((error) => {
                if (active) setPaymentCheckError(error.message);
            });
        return () => {
            active = false;
        };
    }, [
        completedOrder?.checkoutUrl,
        completedOrder?.qrCodePayload,
        step,
    ]);

    useEffect(() => {
        if (step !== "online-payment" || !completedOrder?.recordId) {
            return undefined;
        }
        let active = true;
        const checkPayment = async () => {
            try {
                const status = await getKioskPaymentStatus(
                    completedOrder.recordId,
                );
                if (!active) return;
                setPaymentCheckError("");
                if (status.paymentStatus === "paid") {
                    setCompletedOrder((current) => ({
                        ...current,
                        paymentStatus: "Paid",
                        status: "Preparing",
                    }));
                    setStep("done");
                }
            } catch (error) {
                if (active) setPaymentCheckError(error.message);
            }
        };
        checkPayment();
        const timer = window.setInterval(checkPayment, 2500);
        return () => {
            active = false;
            window.clearInterval(timer);
        };
    }, [completedOrder?.recordId, getKioskPaymentStatus, step]);

    const quantityInCart = (menuId, exceptLineId = "") =>
        cart
            .filter(
                (item) =>
                    item.menuId === menuId && item.lineId !== exceptLineId,
            )
            .reduce((total, item) => total + item.quantity, 0);

    const openCustomizer = (item, cartItem = null) => {
        if (!item?.available) return;
        setCustomizingItem(item);
        setEditingLineId(cartItem?.lineId || "");
        setCustomQuantity(cartItem?.quantity || 1);
        setSelectedAddOns(cartItem?.modifierCodes || []);
        setSpecialInstruction(cartItem?.notes || "");
    };

    const closeCustomizer = () => {
        setCustomizingItem(null);
        setEditingLineId("");
        setCustomQuantity(1);
        setSelectedAddOns([]);
        setSpecialInstruction("");
    };

    const customizationAddOnTotal = selectedAddOns.reduce(
        (total, code) =>
            total +
            Number(
                addOnOptions.find((option) => option.id === code)?.price || 0,
            ),
        0,
    );
    const customUnitPrice = customizingItem
        ? Number(customizingItem.price) + customizationAddOnTotal
        : 0;
    const customQuantityRemaining = customizingItem
        ? Math.max(
              1,
              customizingItem.servingsLeft -
                  quantityInCart(customizingItem.id, editingLineId),
          )
        : 1;
    const customizationLabels = selectedAddOns
        .map(
            (code) =>
                addOnOptions.find((option) => option.id === code)?.label,
        )
        .filter(Boolean);

    const addCustomizedItem = () => {
        if (!customizingItem) return;
        const quantity = Math.min(customQuantity, customQuantityRemaining);
        const nextLine = {
            lineId:
                editingLineId ||
                `${customizingItem.id}-${crypto.randomUUID()}`,
            menuId: customizingItem.id,
            name: customizingItem.name,
            unitPrice: customUnitPrice,
            quantity,
            notes: specialInstruction.trim(),
            modifierCodes: selectedAddOns,
            addOnLabels: customizationLabels,
        };
        setCart((currentCart) =>
            editingLineId
                ? currentCart.map((item) =>
                      item.lineId === editingLineId ? nextLine : item,
                  )
                : [...currentCart, nextLine],
        );
        closeCustomizer();
    };

    const updateQuantity = (lineId, delta) => {
        setCart((currentCart) => {
            const selectedLine = currentCart.find(
                (row) => row.lineId === lineId,
            );
            if (!selectedLine) return currentCart;
            if (delta > 0) {
                const menuItem = menuWithAvailability.find(
                    (item) => item.id === selectedLine.menuId,
                );
                const currentQuantity = currentCart
                    .filter((row) => row.menuId === selectedLine.menuId)
                    .reduce((sum, row) => sum + row.quantity, 0);
                if (
                    !menuItem ||
                    currentQuantity + delta > menuItem.servingsLeft
                ) {
                    return currentCart;
                }
            }
            return currentCart
                .map((row) =>
                    row.lineId === lineId
                        ? { ...row, quantity: row.quantity + delta }
                        : row,
                )
                .filter((row) => row.quantity > 0);
        });
    };

    const continueToPayment = () => {
        setPaymentMethod("");
        setStep("payment");
    };

    const placeOrder = async (event) => {
        event.preventDefault();
        if (!cart.length || !diningMode || !paymentMethod || submitting) return;
        setSubmissionError("");
        setSubmitting(true);
        try {
            const result = await completeOrderPayment({
                cartItems: cart,
                diningMode,
                paymentMethod,
                customerEmail: customerEmail.trim(),
                source: "customer_kiosk",
            });
            setCompletedOrder(result.order);
            setStep(
                paymentMethod === "Online Payment"
                    ? "online-payment"
                    : "done",
            );
        } catch (error) {
            setSubmissionError(error.message);
        } finally {
            setSubmitting(false);
        }
    };

    const startNewOrder = useCallback(() => {
        setCart([]);
        setSelectedCategory("All");
        setSearchQuery("");
        setDiningMode("");
        setPaymentMethod("");
        setCheckoutQr("");
        setPaymentCheckError("");
        setCustomerEmail("");
        setCompletedOrder(null);
        setCancelOrderOpen(false);
        setCustomizingItem(null);
        setEditingLineId("");
        setCustomQuantity(1);
        setSelectedAddOns([]);
        setSpecialInstruction("");
        setStep("start");
    }, []);

    useEffect(() => {
        if (step !== "done") return undefined;
        const timer = window.setTimeout(startNewOrder, 10000);
        return () => window.clearTimeout(timer);
    }, [startNewOrder, step]);

    const cancelCurrentOrder = () => {
        setCancelOrderOpen(false);
        startNewOrder();
    };

    const flowStepIndex = FLOW_STEPS.indexOf(
        step === "dining"
            ? "Dining"
            : step === "online-payment"
              ? "Payment"
              : step.charAt(0).toUpperCase() + step.slice(1),
    );

    return (
        <main
            className={styles.kioskShell}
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
            <header className={styles.kioskHeader}>
                <div className={styles.brand}>
                    <span className={styles.brandMark}>
                        <i className="fa-solid fa-burger"></i>
                    </span>
                    <div>
                        <div className={styles.brandName}>
                            THE<span>BURGER</span>HOTDOG
                        </div>
                        <small>Self-Service Ordering</small>
                    </div>
                </div>
                {step !== "start" && step !== "done" && (
                    <button
                        type="button"
                        key={`${step}-${cartItemCount}`}
                        className={styles.headerCart}
                        disabled={cartItemCount === 0 || step === "cart"}
                        aria-label={`Open cart with ${cartItemCount} ${
                            cartItemCount === 1 ? "item" : "items"
                        }, total ${cartTotal} pesos`}
                        aria-live="polite"
                        onClick={() => setStep("cart")}
                    >
                        <i className="fa-solid fa-bag-shopping"></i>
                        <span>
                            {cartItemCount}{" "}
                            {cartItemCount === 1 ? "item" : "items"}
                        </span>
                        <strong>₱{cartTotal.toLocaleString()}</strong>
                    </button>
                )}
            </header>

            {step !== "start" && step !== "done" && (
                <nav className={styles.stepTracker} aria-label="Order progress">
                    {FLOW_STEPS.map((label, index) => (
                        <span
                            key={label}
                            className={`${styles.step} ${
                                index <= flowStepIndex ? styles.stepActive : ""
                            }`}
                        >
                            <span>{index + 1}</span>
                            {label === "Dining" ? "Dine In / Take Out" : label}
                        </span>
                    ))}
                </nav>
            )}

            {step === "start" && (
                <section className={styles.welcomePanel}>
                    <div className={styles.welcomeIntro}>
                        <span className={styles.welcomeIcon}>
                            <i className="fa-solid fa-burger"></i>
                        </span>
                        <p className={styles.eyebrow}>Fresh from our kitchen</p>
                        <h1>
                            GOOD FOOD.
                            <br />
                            <span>YOUR WAY.</span>
                        </h1>
                        <p className={styles.welcomeCopy}>
                            Build your order, choose how you&apos;ll enjoy it,
                            and pay without waiting in line.
                        </p>
                        <button
                            type="button"
                            className={styles.primaryButton}
                            onClick={() => setStep("menu")}
                        >
                            Start Ordering
                            <i className="fa-solid fa-arrow-right"></i>
                        </button>
                    </div>
                    <div className={styles.welcomeVisual} aria-hidden="true">
                        <div className={styles.welcomeGlow}></div>
                        <span className={styles.heroFoodIcon}>
                            <i className="fa-solid fa-burger"></i>
                        </span>
                        <div className={styles.heroTicket}>
                            <span>YOUR ORDER</span>
                            <div>
                                <i className="fa-solid fa-check"></i>
                                Pick your favorites
                            </div>
                            <div>
                                <i className="fa-solid fa-check"></i>
                                Choose dine in or take out
                            </div>
                            <div>
                                <i className="fa-solid fa-check"></i>
                                Pay cash or scan QR Ph
                            </div>
                        </div>
                        <span className={styles.freshPill}>
                            <i className="fa-solid fa-fire-flame-curved"></i>
                            Made fresh for you
                        </span>
                    </div>
                </section>
            )}

            {step === "menu" && (
                <section className={styles.contentPanel}>
                    <div className={styles.sectionHeading}>
                        <div>
                            <p className={styles.eyebrow}>Made for you</p>
                            <h1>Choose your favorites</h1>
                        </div>
                        <div className={styles.menuHeaderActions}>
                            {!!cart.length && (
                                <button
                                    type="button"
                                    className={styles.cancelOrderButton}
                                    onClick={() => setCancelOrderOpen(true)}
                                >
                                    <i className="fa-solid fa-xmark"></i>
                                    Cancel Order
                                </button>
                            )}
                            <button
                                type="button"
                                className={styles.primaryButton}
                                disabled={cart.length === 0}
                                onClick={() => setStep("cart")}
                            >
                                View Cart ({cartItemCount})
                                <i className="fa-solid fa-arrow-right"></i>
                            </button>
                        </div>
                    </div>

                    <div className={styles.menuTools}>
                        <input
                            type="search"
                            aria-label="Search menu"
                            placeholder="Search the menu..."
                            value={searchQuery}
                            onChange={(event) =>
                                setSearchQuery(event.target.value)
                            }
                        />
                        <div className={styles.categoryList}>
                            {visibleCategories.map((category) => (
                                <button
                                    key={category.name}
                                    type="button"
                                    className={
                                        selectedCategory === category.name
                                            ? styles.categoryActive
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
                    </div>

                    <div className={styles.menuGrid}>
                        {filteredMenu.map((item, index) => (
                            <article
                                className={styles.menuCard}
                                key={item.id}
                                style={{ "--card-index": index }}
                            >
                                <div className={styles.menuIcon}>
                                    <i className={`fa-solid ${item.icon}`}></i>
                                </div>
                                <div className={styles.menuInfo}>
                                    <span className={styles.menuCategory}>
                                        {item.category}
                                    </span>
                                    <h2>{item.name}</h2>
                                    <p>{item.description}</p>
                                </div>
                                <div className={styles.menuFooter}>
                                    <strong>₱{item.price}</strong>
                                    <button
                                        type="button"
                                        className={styles.addButton}
                                        disabled={
                                            !item.available ||
                                            cart
                                                .filter(
                                                    (row) =>
                                                        row.menuId === item.id,
                                                )
                                                .reduce(
                                                    (sum, row) =>
                                                        sum + row.quantity,
                                                    0,
                                                ) >= item.servingsLeft
                                        }
                                        onClick={() => openCustomizer(item)}
                                    >
                                        {item.available
                                            ? "Select Item"
                                            : "Sold Out"}
                                    </button>
                                </div>
                            </article>
                        ))}
                        {filteredMenu.length === 0 && (
                            <p className={styles.emptyState}>
                                No menu items match your search.
                            </p>
                        )}
                    </div>
                </section>
            )}

            {step === "cart" && (
                <section className={`${styles.contentPanel} ${styles.narrowPanel}`}>
                    <div className={styles.sectionHeading}>
                        <div>
                            <p className={styles.eyebrow}>Review your order</p>
                            <h1>Your Cart</h1>
                        </div>
                        {!!cart.length && (
                            <button
                                type="button"
                                className={styles.cancelOrderButton}
                                onClick={() => setCancelOrderOpen(true)}
                            >
                                <i className="fa-solid fa-xmark"></i>
                                Cancel Order
                            </button>
                        )}
                    </div>
                    {cart.length ? (
                        <>
                            <div className={styles.cartList}>
                                {cart.map((item) => (
                                    <article
                                        className={styles.cartRow}
                                        key={item.lineId}
                                    >
                                        <div>
                                            <strong>{item.name}</strong>
                                            {!!item.addOnLabels?.length && (
                                                <small className={styles.customDetails}>
                                                    {item.addOnLabels.join(" · ")}
                                                </small>
                                            )}
                                            {item.notes && (
                                                <small className={styles.customDetails}>
                                                    Note: {item.notes}
                                                </small>
                                            )}
                                            <small>
                                                ₱{item.unitPrice} each
                                            </small>
                                        </div>
                                        <div className={styles.quantityControl}>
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
                                                −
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
                                                +
                                            </button>
                                        </div>
                                        <div className={styles.cartItemActions}>
                                            <button
                                                type="button"
                                                className={styles.customizeButton}
                                                onClick={() =>
                                                    openCustomizer(
                                                        menuWithAvailability.find(
                                                            (menuItem) =>
                                                                menuItem.id ===
                                                                item.menuId,
                                                        ),
                                                        item,
                                                    )
                                                }
                                            >
                                                <i className="fa-solid fa-sliders"></i>
                                                Edit
                                            </button>
                                            <strong className={styles.lineTotal}>
                                                ₱
                                                {(
                                                    item.unitPrice * item.quantity
                                                ).toLocaleString()}
                                            </strong>
                                            <button
                                                type="button"
                                                className={styles.removeItemButton}
                                                aria-label={`Remove ${item.name} from order`}
                                                onClick={() =>
                                                    setCart((currentCart) =>
                                                        currentCart.filter(
                                                            (cartItem) =>
                                                                cartItem.lineId !==
                                                                item.lineId,
                                                        ),
                                                    )
                                                }
                                            >
                                                <i className="fa-solid fa-trash-can"></i>
                                                Remove
                                            </button>
                                        </div>
                                    </article>
                                ))}
                            </div>
                            <div className={styles.totalRow}>
                                <span>Order Total</span>
                                <strong>₱{cartTotal.toLocaleString()}</strong>
                            </div>
                        </>
                    ) : (
                        <div className={styles.emptyState}>
                            Your cart is empty. Add a menu item to continue.
                        </div>
                    )}
                    <div className={styles.buttonRow}>
                        <button
                            type="button"
                            className={styles.secondaryButton}
                            onClick={() => setStep("menu")}
                        >
                            <i className="fa-solid fa-arrow-left"></i>
                            Back to Menu
                        </button>
                        <button
                            type="button"
                            className={styles.primaryButton}
                            disabled={cart.length === 0}
                            onClick={() => setStep("dining")}
                        >
                            Choose Dining Option
                            <i className="fa-solid fa-arrow-right"></i>
                        </button>
                    </div>
                </section>
            )}

            {step === "dining" && (
                <section className={`${styles.contentPanel} ${styles.narrowPanel}`}>
                    <div className={styles.sectionHeading}>
                        <div>
                            <p className={styles.eyebrow}>Almost there</p>
                            <h1>How would you like your order?</h1>
                        </div>
                    </div>
                    <div className={styles.diningGrid}>
                        <button
                            type="button"
                            className={`${styles.diningCard} ${
                                diningMode === "Dine-In"
                                    ? styles.diningSelected
                                    : ""
                            }`}
                            aria-pressed={diningMode === "Dine-In"}
                            onClick={() => setDiningMode("Dine-In")}
                        >
                            <i className="fa-solid fa-utensils"></i>
                            <strong>Dine In</strong>
                            <span>Enjoy your meal here</span>
                        </button>
                        <button
                            type="button"
                            className={`${styles.diningCard} ${
                                diningMode === "Take-Out"
                                    ? styles.diningSelected
                                    : ""
                            }`}
                            aria-pressed={diningMode === "Take-Out"}
                            onClick={() => setDiningMode("Take-Out")}
                        >
                            <i className="fa-solid fa-bag-shopping"></i>
                            <strong>Take Out</strong>
                            <span>Pack it up to go</span>
                        </button>
                    </div>
                    <div className={styles.buttonRow}>
                        <button
                            type="button"
                            className={styles.secondaryButton}
                            onClick={() => setStep("cart")}
                        >
                            <i className="fa-solid fa-arrow-left"></i>
                            Back to Cart
                        </button>
                        <button
                            type="button"
                            className={styles.primaryButton}
                            disabled={!diningMode}
                            onClick={continueToPayment}
                        >
                            Continue to Payment
                            <i className="fa-solid fa-arrow-right"></i>
                        </button>
                    </div>
                </section>
            )}

            {step === "payment" && (
                <section className={`${styles.contentPanel} ${styles.narrowPanel}`}>
                    <div className={styles.sectionHeading}>
                        <div>
                            <p className={styles.eyebrow}>
                                {diningMode === "Dine-In" ? "Dine In" : "Take Out"}
                            </p>
                            <h1>Choose payment</h1>
                        </div>
                    </div>
                    <form onSubmit={placeOrder}>
                        <div className={styles.paymentGrid}>
                            {[
                                {
                                    id: "Cash",
                                    title: "Cash",
                                    subtitle: "Pay cash at the counter",
                                    icon: "fa-money-bill-wave",
                                },
                                {
                                    id: "Online Payment",
                                    title: "Online Payment",
                                    subtitle: "Scan QR Ph with a supported bank or wallet app",
                                    icon: "fa-qrcode",
                                },
                            ].map((method) => (
                                <button
                                    type="button"
                                    key={method.id}
                                    className={`${styles.paymentCard} ${
                                        paymentMethod === method.id
                                            ? styles.paymentSelected
                                            : ""
                                    }`}
                                    aria-pressed={paymentMethod === method.id}
                                    onClick={() => {
                                        setPaymentMethod(method.id);
                                    }}
                                >
                                    <i
                                        className={`fa-solid ${method.icon}`}
                                    ></i>
                                    <span>
                                        <strong>{method.title}</strong>
                                        <small>{method.subtitle}</small>
                                    </span>
                                    {paymentMethod === method.id && (
                                        <i className="fa-solid fa-circle-check"></i>
                                    )}
                                </button>
                            ))}
                        </div>

                        <div className={styles.emailField}>
                            <label htmlFor="kiosk-customer-email">
                                Email for order updates{" "}
                                <span>(optional)</span>
                            </label>
                            <input
                                id="kiosk-customer-email"
                                type="email"
                                autoComplete="email"
                                placeholder="you@example.com"
                                value={customerEmail}
                                onChange={(event) =>
                                    setCustomerEmail(event.target.value)
                                }
                            />
                            <small>
                                We&apos;ll email your order number and let you
                                know when your order is ready.
                            </small>
                        </div>

                        {paymentMethod === "Online Payment" && (
                            <div className={styles.qrPaymentPanel}>
                                <div className={styles.qrHeading}>
                                    <span className={styles.qrBadge}>
                                        QR Ph
                                    </span>
                                    <div>
                                        <strong>Online payment</strong>
                                        <small>Secure HitPay checkout</small>
                                    </div>
                                </div>
                                <div className={styles.qrPaymentContent}>
                                    <span className={styles.paymentReadyIcon}>
                                        <i className="fa-solid fa-shield-halved"></i>
                                    </span>
                                    <div className={styles.qrInstructions}>
                                        <span className={styles.secureBadge}>
                                            SECURE CHECKOUT
                                        </span>
                                        <p>
                                            After you place the order, a unique
                                            scannable HitPay QR code will appear
                                            here. Scan it with your phone to
                                            complete payment.
                                        </p>
                                        <p className={styles.qrDisclaimer}>
                                            Preparation begins automatically
                                            only after HitPay confirms the
                                            payment.
                                        </p>
                                        <div>
                                            <span>Order total</span>
                                            <strong>
                                                ₱{cartTotal.toLocaleString()}
                                            </strong>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        )}

                        {submissionError && (
                            <div className="alert alert-danger py-2 small">
                                {submissionError}
                            </div>
                        )}
                        <div className={styles.totalRow}>
                            <span>Total Due</span>
                            <strong>₱{cartTotal.toLocaleString()}</strong>
                        </div>
                        <div className={styles.buttonRow}>
                            <button
                                type="button"
                                className={styles.secondaryButton}
                                onClick={() => setStep("dining")}
                            >
                                <i className="fa-solid fa-arrow-left"></i>
                                Change Dining Option
                            </button>
                            <button
                                type="submit"
                                className={styles.primaryButton}
                                disabled={!paymentMethod || submitting}
                            >
                                {submitting ? "Submitting Order..." : "Place Order"}
                                <i className="fa-solid fa-arrow-right"></i>
                            </button>
                        </div>
                    </form>
                </section>
            )}

            {step === "online-payment" && completedOrder && (
                <section
                    className={`${styles.contentPanel} ${styles.narrowPanel} ${styles.paymentWaitingPanel}`}
                >
                    <div className={styles.paymentPulse}>
                        <i className="fa-solid fa-wifi"></i>
                    </div>
                    <p className={styles.eyebrow}>Secure HitPay checkout</p>
                    <h1>Scan to pay</h1>
                    <p className={styles.paymentWaitingCopy}>
                        Scan this code with your phone. Keep this screen open;
                        we&apos;ll move your order to the kitchen as soon as
                        payment is confirmed.
                    </p>
                    <div className={styles.liveQrFrame}>
                        {checkoutQr ? (
                            <img
                                src={checkoutQr}
                                alt={`HitPay QR code for ${completedOrder.id}`}
                            />
                        ) : (
                            <i className="fa-solid fa-spinner fa-spin"></i>
                        )}
                    </div>
                    <div className={styles.paymentOrderSummary}>
                        <span>
                            <small>Order</small>
                            <strong>{completedOrder.id}</strong>
                        </span>
                        <span>
                            <small>Amount</small>
                            <strong>
                                ₱{completedOrder.total.toLocaleString()}
                            </strong>
                        </span>
                    </div>
                    <a
                        className={styles.primaryButton}
                        href={completedOrder.checkoutUrl}
                        target="_blank"
                        rel="noreferrer"
                    >
                        Open payment page
                        <i className="fa-solid fa-arrow-up-right-from-square"></i>
                    </a>
                    <p className={styles.waitingStatus} aria-live="polite">
                        <span></span>
                        Waiting for secure payment confirmation...
                    </p>
                    {paymentCheckError && (
                        <div className="alert alert-warning py-2 small mt-3">
                            {paymentCheckError}
                        </div>
                    )}
                </section>
            )}

            {step === "done" && completedOrder && (
                <section className={`${styles.welcomePanel} ${styles.donePanel}`}>
                    <span className={styles.doneIcon}>
                        <i className="fa-solid fa-circle-check"></i>
                    </span>
                    <p className={styles.eyebrow}>
                        {completedOrder.paymentStatus === "Paid"
                            ? "Payment complete"
                            : "Order received"}
                    </p>
                    <h1>THANK YOU!</h1>
                    <p className={styles.welcomeCopy}>
                        Order <strong>{completedOrder.id}</strong>{" "}
                        {completedOrder.paymentStatus === "Paid"
                            ? "is being prepared."
                            : "is awaiting payment. Please pay at the counter to begin preparation."}{" "}
                        Enjoy your {completedOrder.diningMode.toLowerCase()}!
                    </p>
                    {completedOrder.customerEmail && (
                        <p className={styles.emailConfirmation}>
                            Order number and ready updates requested for{" "}
                            <strong>{completedOrder.customerEmail}</strong>
                        </p>
                    )}
                    <div className={styles.doneSummary}>
                        <span>
                            {cartItemCount} items ·{" "}
                            {getPaymentMethodLabel(paymentMethod)}
                        </span>
                        <strong>₱{completedOrder.total.toLocaleString()}</strong>
                    </div>
                    <button
                        type="button"
                        className={styles.primaryButton}
                        onClick={startNewOrder}
                    >
                        <i className="fa-solid fa-rotate-left"></i>
                        Start New Order
                    </button>
                </section>
            )}

            {customizingItem && (
                <div
                    className={styles.modalBackdrop}
                    role="presentation"
                    onMouseDown={(event) => {
                        if (event.target === event.currentTarget) {
                            closeCustomizer();
                        }
                    }}
                >
                    <section
                        className={styles.customizerModal}
                        role="dialog"
                        aria-modal="true"
                        aria-labelledby="kiosk-customize-title"
                    >
                        <div className={styles.customizerHeader}>
                            <div>
                                <p className={styles.eyebrow}>
                                    Make it your way
                                </p>
                                <h2 id="kiosk-customize-title">
                                    {customizingItem.name}
                                </h2>
                                <p>{customizingItem.description}</p>
                            </div>
                            <button
                                type="button"
                                aria-label="Close customization"
                                className={styles.closeCustomizer}
                                onClick={closeCustomizer}
                            >
                                <i className="fa-solid fa-xmark"></i>
                            </button>
                        </div>

                        <div className={styles.customizerBody}>
                            <div className={styles.customizerSection}>
                                <div className={styles.customizerSectionHeading}>
                                    <div>
                                        <span>Quantity</span>
                                        <small>
                                            {customQuantityRemaining} available
                                        </small>
                                    </div>
                                    <div className={styles.customizerStepper}>
                                        <button
                                            type="button"
                                            aria-label="Decrease quantity"
                                            disabled={customQuantity <= 1}
                                            onClick={() =>
                                                setCustomQuantity((quantity) =>
                                                    Math.max(1, quantity - 1),
                                                )
                                            }
                                        >
                                            <i className="fa-solid fa-minus"></i>
                                        </button>
                                        <strong>{customQuantity}</strong>
                                        <button
                                            type="button"
                                            aria-label="Increase quantity"
                                            disabled={
                                                customQuantity >=
                                                customQuantityRemaining
                                            }
                                            onClick={() =>
                                                setCustomQuantity((quantity) =>
                                                    Math.min(
                                                        customQuantityRemaining,
                                                        quantity + 1,
                                                    ),
                                                )
                                            }
                                        >
                                            <i className="fa-solid fa-plus"></i>
                                        </button>
                                    </div>
                                </div>
                            </div>

                            <div className={styles.customizerSection}>
                                <div className={styles.customizerSectionHeading}>
                                    <div>
                                        <span>Add-ons</span>
                                        <small>Choose as many as you like</small>
                                    </div>
                                </div>
                                <div className={styles.addOnGrid}>
                                    {addOnOptions.map((option) => {
                                        const selected = selectedAddOns.includes(
                                            option.id,
                                        );
                                        return (
                                            <button
                                                type="button"
                                                key={option.id}
                                                className={`${styles.addOnOption} ${
                                                    selected
                                                        ? styles.addOnSelected
                                                        : ""
                                                }`}
                                                aria-pressed={selected}
                                                onClick={() =>
                                                    setSelectedAddOns(
                                                        (current) =>
                                                            current.includes(
                                                                option.id,
                                                            )
                                                                ? current.filter(
                                                                      (code) =>
                                                                          code !==
                                                                          option.id,
                                                                  )
                                                                : [
                                                                      ...current,
                                                                      option.id,
                                                                  ],
                                                    )
                                                }
                                            >
                                                <span>
                                                    {selected ? (
                                                        <i className="fa-solid fa-check"></i>
                                                    ) : (
                                                        <i className="fa-solid fa-plus"></i>
                                                    )}
                                                </span>
                                                <strong>{option.label}</strong>
                                                <small>
                                                    {option.price
                                                        ? `+₱${Number(
                                                              option.price,
                                                          ).toLocaleString()}`
                                                        : "Free"}
                                                </small>
                                            </button>
                                        );
                                    })}
                                    {!addOnOptions.length && (
                                        <p className={styles.noAddOns}>
                                            No add-ons are available right now.
                                        </p>
                                    )}
                                </div>
                            </div>

                            <label className={styles.specialInstruction}>
                                <span>Special instructions</span>
                                <small>Optional · up to 200 characters</small>
                                <textarea
                                    maxLength={200}
                                    placeholder="No onions, sauce on the side, or other requests..."
                                    value={specialInstruction}
                                    onChange={(event) =>
                                        setSpecialInstruction(event.target.value)
                                    }
                                ></textarea>
                            </label>
                        </div>

                        <div className={styles.customizerFooter}>
                            <div>
                                <small>
                                    {editingLineId ? "Updated total" : "Item total"}
                                </small>
                                <strong>
                                    ₱
                                    {(
                                        customUnitPrice * customQuantity
                                    ).toLocaleString()}
                                </strong>
                            </div>
                            <button
                                type="button"
                                className={styles.primaryButton}
                                onClick={addCustomizedItem}
                            >
                                <i
                                    className={`fa-solid ${
                                        editingLineId
                                            ? "fa-floppy-disk"
                                            : "fa-bag-shopping"
                                    }`}
                                ></i>
                                {editingLineId
                                    ? "Save changes"
                                    : "Add to order"}
                            </button>
                        </div>
                    </section>
                </div>
            )}

            {cancelOrderOpen && (
                <div
                    className={styles.modalBackdrop}
                    role="presentation"
                    onMouseDown={(event) => {
                        if (event.target === event.currentTarget) {
                            setCancelOrderOpen(false);
                        }
                    }}
                >
                    <section
                        className={styles.cancelModal}
                        role="alertdialog"
                        aria-modal="true"
                        aria-labelledby="cancel-order-title"
                        aria-describedby="cancel-order-description"
                    >
                        <span className={styles.cancelIcon}>
                            <i className="fa-solid fa-receipt"></i>
                        </span>
                        <p className={styles.eyebrow}>Cancel this order?</p>
                        <h2 id="cancel-order-title">
                            Your cart will be cleared.
                        </h2>
                        <p id="cancel-order-description">
                            All {cartItemCount}{" "}
                            {cartItemCount === 1 ? "item" : "items"} and their
                            selections will be removed. This cannot be undone.
                        </p>
                        <div className={styles.cancelModalActions}>
                            <button
                                type="button"
                                className={styles.secondaryButton}
                                onClick={() => setCancelOrderOpen(false)}
                            >
                                Keep Ordering
                            </button>
                            <button
                                type="button"
                                className={styles.confirmCancelButton}
                                onClick={cancelCurrentOrder}
                            >
                                <i className="fa-solid fa-trash-can"></i>
                                Cancel Order
                            </button>
                        </div>
                    </section>
                </div>
            )}

            <footer className={styles.kioskFooter}>
                <span>THEBURGERHOTDOG</span>
                <span>Freshly made. Happily served.</span>
            </footer>
        </main>
    );
}
