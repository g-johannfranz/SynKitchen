# TheBurgerHotdog — System Specification & Webpage Contents

## System Overview

Business Name: TheBurgerHotdog
Platform Type: Web-Based System
User Roles: Admin and Employee (No customer user role; no physical kiosks. Customers place walk-in orders that proceed to employees.)
IoT Hardware: Barcode / QR Code Scanner (connected to the web browser)

### Core Features

1. POS - Kiosk-Style Ordering System (Jollibee, KFC, McDo style flow handled at the counter / employee workspace)
2. Inventory Management System with Barcode / QR Scanner and Automated Recipe Composition
3. Facial Verification (required for Admins; required for Employees once an Admin enrolls their face)
4. Authentication (Admin & Employees)
5. Order Management System (Live incoming orders and status tracking)

### System Integrations

1. HitPay API — Online payment processing (alongside Cash settlement)
2. Brevo — Email notifications (order updates and receipts)
3. SMS Gateway — SMS notifications (order updates and receipts; provider to be confirmed, such as Twilio, Semaphore, or Vonage)

### Key Operational Rules

- Automated Inventory (Bill of Materials / Composition): Menu items are made up of stock components. For example, 1 burger is composed of 2 burger buns, 1 patty, and 1 ketchup. When an order is confirmed and paid, required ingredient quantities are automatically deducted, and menu items are marked out of stock when any required component runs out.
- Scanner Logging: Scanning a product's barcode or QR code (for example, lettuce or patty) auto-populates and logs the product name and expiration date into inventory.
- Client Requests: View incoming orders as they arrive (Makita ang orders na pumapasok) and view interactive dashboards with KPI cards and charts.

---

### PAGES

# Login Portal (/login)

Purpose: Authenticate Employees and Admins, and enforce Facial & ID Verification for Admin web access so employees cannot easily access the Admin side.
Page Contents:
Brand header with TheBurgerHotdog logo, tagline, and system connection status indicators for scanner readiness, HitPay payment service, and notification services.
Sign-in mode switcher between Employee Login and Admin Login.
Employee Login form containing email or employee ID input, password input, show/hide password toggle, and Sign In button.
Admin Login form containing email or admin ID input, password input, show/hide password toggle, and Continue to Verification button.
Admin Facial & ID Verification step (/admin/verify or verification panel):
Step 1 ID Verification with live camera capture or ID image upload, framing guide, ID number/type check, and status feedback.
Step 2 Facial Verification with live webcam capture, liveness prompt, face match check against registered Admin profile, and Verify and Access Admin button.
Security controls including failed attempt counter, temporary cooldown/lockout notice after repeated failures, audit log notice, and a Back to Employee Login button.

## Employee Pages

# Ordering (/employee/ordering)

Purpose: Execute the full walk-in ordering flow (Welcome Screen, Menu, Add to Cart, Payment via Cash or HitPay API, Thank-You with SMS/Email customer credentials, and Back to Welcome Screen) and view incoming orders as they arrive.
Page Contents:
Step 1 Welcome Screen: TheBurgerHotdog branding, featured burger and hotdog highlights, optional Dine-In or Take-Out selector, quick jump buttons to Incoming Orders or Inventory, and a prominent Start Order button.
Step 2 Menu: Category tabs (Burgers, Hotdogs, Combos, Sides, Drinks and Add-Ons), search bar, cart summary pill showing item count and subtotal, menu cards displaying photo, name, price, description, live stock availability badge based on automated ingredient composition (Available or Out of Stock), and Add to Cart or Customize button. Customization modal with quantity selector, special notes or add-ons (such as no onions or extra ketchup), live price update, and Confirm Add to Cart button.
Step 3 Cart: Itemized cart list showing item name, customizations or notes, unit price, quantity controls (- / +), line subtotal, and Remove button. Order summary panel showing subtotal, applicable tax or charges, and Grand Total. Back to Menu button and Proceed to Payment button.
Step 4 Payment (Cash and HitPay API): Order reference number and total due display. Payment method selector with two choices:
Cash flow: Amount Tendered input, quick cash denomination buttons, automatic Change Due calculation, and Confirm Cash Payment button.
Online flow via HitPay API: Pay with HitPay button, supported payment options, real-time status indicator (Pending, Paid, or Failed / Retry), webhook or status confirmation handling, and Back to Cart button.
Automatic inventory deduction upon payment confirmation based on each item's recipe composition (for example, 1 burger deducts 2 buns, 1 patty, 1 ketchup) and creation of the order in the active queue.
Step 5 Thank You and Customer Notification: Thank-you banner, order number, payment confirmation summary, customer notification form with optional Customer Name, Mobile Number with SMS opt-in checkbox, Email Address with Email opt-in checkbox (sent via Brevo), Send Notification button with delivery status feedback (Sent or Queued), and a Back to Welcome Screen button that resets the ordering session for the next customer.
Incoming Orders Section / Drawer / View: Live incoming orders list (makita ang orders na pumapasok) showing order number, time received, dining mode, payment method and status, ordered items with notes, sound or visual alert toggle, status filter tabs (All, Preparing, Ready, Completed), and action buttons to advance order status (Start Preparing, Mark Ready, Complete).

# Inventory (/employee/inventory)

Purpose: Scan product barcodes or QR codes with the IoT scanner to automatically log items with product name and expiration date into inventory, and monitor current stock and ingredient availability.
Page Contents:
Scanner Status Panel: Indicates active scanner connection, keyboard wedge or serial listener status, active input indicator, and manual code entry fallback.
Scan-to-Log Form: Auto-populated Scanned Code / QR field, Product Name field (auto-filled from QR/barcode payload or mapped SKU, such as lettuce, patty, bun, or ketchup), Expiration Date field (auto-parsed from scan data or date picker), Quantity field, Save to Inventory button, and Clear / Scan Next button.
Current Inventory and Ingredient Status List: Searchable and filterable table of ingredients and products displaying product name, code/SKU, current quantity and unit, expiration date, and status badges (In Stock, Low Stock, Out of Stock, Expiring Soon).
Recent Scans Log: Table of items logged during the current shift/session showing timestamp, product name, quantity, expiration date, and save status.

# Settings & Profile (/employee/settings-profile)

Purpose: View employee profile information, check device readiness and integration status, and manage session preferences.
Page Contents:
Employee Profile Card: Employee name, role badge (Employee), employee ID, and email/contact info.
Device Status: Barcode/QR scanner readiness indicator, webcam check, HitPay connection status, and Brevo/SMS service status.
Session Preferences: Sound alert toggle for incoming orders, default dining mode preference, auto-return to welcome screen preference, and Logout button.

## Admin Pages

# Dashboard (/admin/dashboard)

Purpose: Provide real-time interactive analytics and operational monitoring through KPI cards, charts, and live order and inventory summaries.
Page Contents:
KPI Cards: Current Number of Orders (active queue and daily total), Items Out of Stock (ingredients or menu items with zero stock), Low Stock and Expiring Soon Count, and Total Sales / Revenue with completed transaction count.
Interactive Charts: Sales and order volume chart with timeframe filters (Today, This Week, This Month), and Top-Selling Menu Items chart (Burgers, Hotdogs, Combos, Sides, Drinks).
Live Incoming Orders Widget: Real-time feed of incoming orders showing order ID, time, items, payment status, current prep status, and quick link to full order management.
Inventory and Expiration Alerts Panel: Lists out-of-stock items, low-stock ingredients, and items nearing expiration with quick links to inventory and composition settings.

# Manage Users (/admin/manage-users)

Purpose: Manage Employee accounts, review Admin profiles, and maintain Facial & ID Verification records and security logs.
Page Contents:
Employee Accounts: Search and filter Employee accounts, create or edit employee details, activate or deactivate access, reset passwords, and view last login timestamps. Deleting an account requires a dedicated confirmation dialog and exact name entry so it cannot be triggered by a single click.
Face Verification and Activity: Enroll or reset staff Face ID, manage Admin Face ID, and inspect recent face and sign-in audit activity. Historical activity is retained when an Employee account is deleted.

# Settings & Maintenance (/admin/settings-maintenance)

Purpose: Configure automated menu item ingredient composition (Bill of Materials), manage menu items and pricing, configure HitPay, Brevo, and SMS integrations, and perform system maintenance.
Page Contents:
Automated Inventory / Menu Recipe Composition Manager: Select a menu item (for example, Classic Burger) and configure exact ingredient quantities required per unit (for example, 2 Buns, 1 Patty, 1 Ketchup), with automatic stock deduction on paid orders and automatic Out of Stock status when any required ingredient is depleted.
Menu and Pricing Management: Add, edit, or toggle menu items, categories, prices, and customization options.
Integrations Configuration: HitPay API settings and webhook status, Brevo API key / sender settings and email logs, and SMS gateway settings and SMS logs.
System Maintenance and Hardware Settings: Barcode/QR scanner test and configuration, database/data export or backup controls, and system diagnostic logs.

# Orders Management (/admin/orders)

Purpose: Dedicated full order administration view for Admins to search historical and active orders, inspect full item and customer notification details, and manage order statuses or cancellations/refund reviews.
Page Contents: Search and filter by status, payment method, or date; full order breakdown table; customer SMS/email contact and delivery status; and order status/cancellation controls.

# Transactions (/admin/transactions)

Purpose: Admin-only payment ledger. Review Cash and online payments, verify completed payments, and see daily sales totals. Employees cannot access this page or the `/api/transactions` and `/api/reports/sales-trend` endpoints.
Page Contents:
Filter Bar: Search by Order ID or transaction reference, filter by payment method (All, Cash, Online Payment), filter by payment status (Paid, Pending, Failed, Refunded), and date filter.
Transactions Table: Transaction ID, Order ID, date and time, payment method, amount, change given (for cash) or payment reference (for online), payment status, and a receipt/details view.
Totals Summary: Count of completed transactions, Cash total, Online total, and combined total, plus a daily sales trend chart.

# Inventory & Recipe Composition Management (/admin/inventory)

Purpose: Dedicated full inventory control view for Admins to adjust stock quantities manually, audit expiration dates across all batches, and manage ingredient thresholds alongside the scan page.
Page Contents:
- Add Inventory Item modal: create a product manually or focus the item-code field and scan a barcode/QR code first.
- Add Stock modal: find an existing parent product by search or scan its code, then enter quantity, expiration date, and receiving note. A QR value in `SKU|YYYY-MM-DD|QUANTITY` form fills the expiration date and quantity automatically.
- One parent product is shown in the ledger. Its deliveries with different expiration dates appear as expandable child batches, while total stock is aggregated on the parent.
- Active/Archived tabs show products by availability. Archived products can be restored.
- Permanent deletion is available from the Archived tab only when the product has no stock batches, recipe use, modifier use, or movement history; otherwise keep it archived.
- Product details and low-stock alerts are editable without changing an existing batch expiration date. Each stock delivery creates a new batch.
- Direct link to barcode/QR scan entry and recipe composition.
