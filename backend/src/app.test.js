import test, { after, before } from "node:test";
import assert from "node:assert/strict";

process.env.SUPABASE_URL = "http://supabase.test";
process.env.SUPABASE_SERVICE_ROLE_KEY = "service-role-test-key";

const SESSION_ID = "3f2b8a52-1c3d-4e5f-8a9b-0c1d2e3f4a5b";
const MENU_ITEM_ID = "9b2c1d4e-5f60-4a71-8b92-a3b4c5d6e7f8";
const EMPLOYEE_ID = "2f2b8a52-1c3d-4e5f-8a9b-0c1d2e3f4a5c";
const calls = [];
let account = { role: "employee", face: null, sessions: [] };
let auditActionRows = [];
let auditAuthRows = [];
let auditFaceRows = [];

const json = (body, status = 200) =>
    new Response(JSON.stringify(body), {
        status,
        headers: { "Content-Type": "application/json" },
    });

// Stands in for Supabase so route behavior can be checked without a database.
const realFetch = globalThis.fetch;
globalThis.fetch = async (input, init = {}) => {
    const url = new URL(typeof input === "string" ? input : input.url);
    if (url.hostname === "127.0.0.1") return realFetch(input, init);
    const body = init.body ? JSON.parse(init.body) : undefined;
    calls.push({
        path: url.pathname,
        query: url.searchParams.toString(),
        method: init.method || "GET",
        body,
    });

    if (url.pathname === "/auth/v1/user") {
        return json({ id: "user-1", aud: "authenticated" });
    }
    if (url.pathname === "/rest/v1/profiles") {
        if (url.searchParams.get("id") === `eq.${EMPLOYEE_ID}`) {
            return json({
                id: EMPLOYEE_ID,
                full_name: "Former Employee",
                email: "former@example.com",
                role: "employee",
            });
        }
        return json({
            id: "user-1",
            employee_code: "EMP-1",
            role: account.role,
            full_name: "Test User",
            email: "t@example.com",
            phone: null,
            is_active: true,
            face_templates: account.face,
            face_verification_sessions: account.sessions,
        });
    }
    if (url.pathname === "/rest/v1/rpc/create_order_with_payment") {
        return json({ orderId: "o1", paymentStatus: "pending" });
    }
    if (url.pathname === "/rest/v1/menu_categories") {
        if ((init.method || "GET") === "POST") {
            return json({
                id: "6b2c1d4e-5f60-4a71-8b92-a3b4c5d6e7f8",
                ...body,
            });
        }
        return json([]);
    }
    if (url.pathname === "/rest/v1/menu_items" && init.method === "POST") {
        return json({
            id: MENU_ITEM_ID,
            menu_code: "MENU-TEST",
            ...body,
        });
    }
    if (url.pathname === "/rest/v1/menu_items" && url.searchParams.has("id")) {
        return json({ id: MENU_ITEM_ID, price: 0 });
    }
    if (url.pathname === "/rest/v1/admin_action_logs" && init.method !== "POST") {
        return json(auditActionRows);
    }
    if (url.pathname === "/rest/v1/auth_audit_events") {
        return json(auditAuthRows);
    }
    if (url.pathname === "/rest/v1/admin_verification_events") {
        return json(auditFaceRows);
    }
    if (url.pathname === `/auth/v1/admin/users/${EMPLOYEE_ID}`) {
        return json({});
    }
    return json([]);
};

const { createApp } = await import("./app.js");
let server;
let baseUrl;

before(async () => {
    server = createApp().listen(0);
    await new Promise((resolve) => server.once("listening", resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());

function accessToken() {
    const payload = Buffer.from(JSON.stringify({ session_id: SESSION_ID })).toString("base64url");
    return `header.${payload}.signature`;
}

const authorized = () => ({ Authorization: `Bearer ${accessToken()}` });

test("a public kiosk order can never be marked as paid by the caller", async () => {
    const response = await fetch(`${baseUrl}/api/kiosk/orders`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
            diningMode: "dine_in",
            paymentMethod: "cash",
            amountTendered: 5000,
            items: [{ menuItemId: MENU_ITEM_ID, quantity: 1 }],
        }),
    });
    assert.equal(response.status, 201);
    const rpc = calls.findLast((call) => call.path.endsWith("create_order_with_payment"));
    assert.equal(rpc.body.p_source, "customer_kiosk");
    assert.equal(rpc.body.p_amount_tendered, null);
});

test("online checkout is rejected before order creation when HitPay is not configured", async () => {
    delete process.env.HITPAY_API_KEY;
    delete process.env.HITPAY_WEBHOOK_SALT;
    calls.length = 0;
    const response = await fetch(`${baseUrl}/api/kiosk/orders`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
            diningMode: "dine_in",
            paymentMethod: "online",
            items: [{ menuItemId: MENU_ITEM_ID, quantity: 1 }],
        }),
    });
    assert.equal(response.status, 503);
    assert.equal((await response.json()).code, "PAYMENT_PROVIDER_NOT_CONFIGURED");
    assert.equal(
        calls.some((call) => call.path.endsWith("create_order_with_payment")),
        false,
    );
});

test("transactions and sales reports are Admin only", async () => {
    account = { role: "employee", face: null, sessions: [] };
    for (const path of ["/api/transactions", "/api/reports/sales-trend?from=2026-01-01&to=2026-01-02"]) {
        const response = await fetch(`${baseUrl}${path}`, { headers: authorized() });
        assert.equal(response.status, 403, path);
    }
    const anonymous = await fetch(`${baseUrl}/api/transactions`);
    assert.equal(anonymous.status, 401);

    account = { role: "admin", face: { profile_id: "user-1" }, sessions: [{ expires_at: new Date(Date.now() + 60_000).toISOString() }] };
    const admin = await fetch(`${baseUrl}/api/transactions`, { headers: authorized() });
    assert.equal(admin.status, 200);
});

test("daily product reports support validated selling-date ranges", async () => {
    account = { role: "admin", face: null, sessions: [] };
    calls.length = 0;
    const report = await fetch(
        `${baseUrl}/api/reports/daily-products?from=2026-01-01&to=2026-01-31`,
        { headers: authorized() },
    );
    assert.equal(report.status, 200);
    assert.deepEqual(await report.json(), {
        from: "2026-01-01",
        to: "2026-01-31",
        products: [],
    });
    const reportCall = calls.find(
        (call) => call.path === "/rest/v1/daily_product_orders",
    );
    assert.ok(reportCall);
    assert.match(reportCall.query, /selling_date=gte\.2026-01-01/);
    assert.match(reportCall.query, /selling_date=lte\.2026-01-31/);

    const invalid = await fetch(
        `${baseUrl}/api/reports/daily-products?from=2026-02-01&to=2026-01-31`,
        { headers: authorized() },
    );
    assert.equal(invalid.status, 400);
});

test("enrolled staff must finish face verification before using the API", async () => {
    process.env.FACE_ID_ENABLED = "true";
    account = { role: "employee", face: { profile_id: "user-1" }, sessions: [] };
    const blocked = await fetch(`${baseUrl}/api/orders`, { headers: authorized() });
    assert.equal(blocked.status, 403);
    assert.equal((await blocked.json()).code, "FACE_VERIFICATION_REQUIRED");

    const me = await fetch(`${baseUrl}/api/auth/me`, { headers: authorized() });
    assert.equal(me.status, 200);
    assert.equal((await me.json()).face.verified, false);

    account = {
        role: "employee",
        face: { profile_id: "user-1" },
        sessions: [{ expires_at: new Date(Date.now() + 60_000).toISOString() }],
    };
    const allowed = await fetch(`${baseUrl}/api/orders`, { headers: authorized() });
    assert.equal(allowed.status, 200);
    delete process.env.FACE_ID_ENABLED;
});

test("an Admin without an enrolled face must enroll before using the API", async () => {
    process.env.FACE_ID_ENABLED = "true";
    account = { role: "admin", face: null, sessions: [] };
    const blocked = await fetch(`${baseUrl}/api/admin/users`, { headers: authorized() });
    assert.equal(blocked.status, 403);
    assert.equal((await blocked.json()).code, "FACE_VERIFICATION_REQUIRED");
    delete process.env.FACE_ID_ENABLED;
});

test("only Admins can delete employee accounts", async () => {
    account = { role: "employee", face: null, sessions: [] };
    const forbidden = await fetch(`${baseUrl}/api/admin/users/${EMPLOYEE_ID}`, {
        method: "DELETE",
        headers: authorized(),
    });
    assert.equal(forbidden.status, 403);

    const anonymous = await fetch(`${baseUrl}/api/admin/users/${EMPLOYEE_ID}`, {
        method: "DELETE",
    });
    assert.equal(anonymous.status, 401);

    account = { role: "admin", face: null, sessions: [] };
    calls.length = 0;
    const deleted = await fetch(`${baseUrl}/api/admin/users/${EMPLOYEE_ID}`, {
        method: "DELETE",
        headers: authorized(),
    });
    assert.equal(deleted.status, 204);
    assert.ok(
        calls.some(
            (call) =>
                call.path === `/auth/v1/admin/users/${EMPLOYEE_ID}` &&
                call.method === "DELETE",
        ),
    );
    const audit = calls.find((call) => call.path === "/rest/v1/admin_action_logs");
    assert.equal(audit.body.action_type, "account.employee_deleted");
    assert.equal(audit.body.severity, "critical");
});

test("Admin audit logs combine security events and sort them by time", async () => {
    account = { role: "admin", face: null, sessions: [] };
    auditActionRows = [
        {
            id: "action-1",
            actor_profile_id: "user-1",
            action_type: "settings.service_updated",
            target_type: "service_setting",
            target_id: null,
            summary: "email service settings updated.",
            metadata: {},
            severity: "warning",
            created_at: "2026-12-02T08:00:00.000Z",
            profiles: { full_name: "Test Admin" },
        },
    ];
    auditAuthRows = [
        {
            id: "auth-1",
            profile_id: null,
            attempted_role: "admin",
            event_type: "sign_in_failed",
            device_label: "Test browser",
            occurred_at: "2026-12-02T09:00:00.000Z",
            profiles: null,
        },
    ];
    auditFaceRows = [
        {
            id: "face-1",
            admin_profile_id: "user-1",
            result: "failed",
            device_label: "Test camera",
            created_at: "2026-12-02T07:00:00.000Z",
            profiles: { full_name: "Test Admin" },
        },
    ];

    const response = await fetch(`${baseUrl}/api/admin/audit-logs?limit=10`, {
        headers: authorized(),
    });
    assert.equal(response.status, 200);
    const { logs } = await response.json();
    assert.deepEqual(
        logs.map((log) => log.id),
        ["auth-auth-1", "action-1", "face-face-1"],
    );
    assert.equal(logs[0].severity, "warning");
    assert.equal(logs[0].source, "security");
    assert.equal(logs[1].severity, "warning");
    assert.equal(logs[2].action_type, "face.verification_failed");

    auditActionRows = [];
    auditAuthRows = [];
    auditFaceRows = [];
});

test("an expiration date cannot be applied directly to a parent inventory item", async () => {
    account = { role: "employee", face: null, sessions: [] };
    const response = await fetch(
        `${baseUrl}/api/inventory/ingredients/${MENU_ITEM_ID}`,
        {
            method: "PATCH",
            headers: {
                ...authorized(),
                "Content-Type": "application/json",
            },
            body: JSON.stringify({ expirationDate: "2026-12-14" }),
        },
    );
    assert.equal(response.status, 409);
    assert.equal((await response.json()).code, "BATCH_EXPIRATION_REQUIRED");
});

test("stock additions require an expiration date or non-perishable confirmation", async () => {
    account = { role: "employee", face: null, sessions: [] };
    const url = `${baseUrl}/api/inventory/ingredients/${MENU_ITEM_ID}/adjustments`;
    const headers = {
        ...authorized(),
        "Content-Type": "application/json",
    };

    const missingExpiration = await fetch(url, {
        method: "POST",
        headers,
        body: JSON.stringify({
            quantity: 5,
            direction: "add",
            reason: "Stock received",
        }),
    });
    assert.equal(missingExpiration.status, 400);
    assert.equal(
        (await missingExpiration.json()).code,
        "EXPIRATION_REQUIRED",
    );

    calls.length = 0;
    const nonPerishable = await fetch(url, {
        method: "POST",
        headers,
        body: JSON.stringify({
            quantity: 5,
            direction: "add",
            reason: "Stock received",
            nonPerishable: true,
        }),
    });
    assert.equal(nonPerishable.status, 204);
    const adjustment = calls.find((call) =>
        call.path.endsWith("adjust_inventory_stock"),
    );
    assert.equal(adjustment.body.p_expiration_date, null);
});

test("archived inventory management is Admin only", async () => {
    account = { role: "employee", face: null, sessions: [] };
    const employee = await fetch(
        `${baseUrl}/api/inventory/ingredients/archived`,
        { headers: authorized() },
    );
    assert.equal(employee.status, 403);

    account = { role: "admin", face: null, sessions: [] };
    const admin = await fetch(
        `${baseUrl}/api/inventory/ingredients/archived`,
        { headers: authorized() },
    );
    assert.equal(admin.status, 200);
});

test("batch quantity corrections are Admin only and preserve the correction note", async () => {
    account = { role: "employee", face: null, sessions: [] };
    const batchUrl = `${baseUrl}/api/inventory/batches/${EMPLOYEE_ID}`;
    const employee = await fetch(batchUrl, {
        method: "PATCH",
        headers: {
            ...authorized(),
            "Content-Type": "application/json",
        },
        body: JSON.stringify({ quantity: 4, reason: "Counted by hand" }),
    });
    assert.equal(employee.status, 403);

    account = { role: "admin", face: null, sessions: [] };
    calls.length = 0;
    const admin = await fetch(batchUrl, {
        method: "PATCH",
        headers: {
            ...authorized(),
            "Content-Type": "application/json",
        },
        body: JSON.stringify({ quantity: 4, reason: "Counted by hand" }),
    });
    assert.equal(admin.status, 204);
    const rpc = calls.find((call) =>
        call.path.endsWith("set_inventory_batch_quantity"),
    );
    assert.deepEqual(rpc.body, {
        p_batch_id: EMPLOYEE_ID,
        p_quantity: 4,
        p_reason: "Counted by hand",
        p_actor_id: "user-1",
    });
});

test("menu drafts can be created without publishing a zero-priced item", async () => {
    account = { role: "admin", face: null, sessions: [] };
    const invalidActiveDraft = await fetch(`${baseUrl}/api/admin/menu-items`, {
        method: "POST",
        headers: {
            ...authorized(),
            "Content-Type": "application/json",
        },
        body: JSON.stringify({
            name: "Invalid active item",
            category: "Burgers",
            price: 0,
            active: true,
        }),
    });
    assert.equal(invalidActiveDraft.status, 400);

    calls.length = 0;
    const draft = await fetch(`${baseUrl}/api/admin/menu-items`, {
        method: "POST",
        headers: {
            ...authorized(),
            "Content-Type": "application/json",
        },
        body: JSON.stringify({
            name: "Breakfast Burger",
            category: "Burgers",
            description: "",
            price: 0,
            active: false,
            icon: "fa-burger",
        }),
    });
    assert.equal(draft.status, 201);
    const insert = calls.find(
        (call) => call.path === "/rest/v1/menu_items" && call.method === "POST",
    );
    assert.equal(insert.body.price, 0);
    assert.equal(insert.body.is_active, false);
    assert.equal(insert.body.icon_key, "fa-burger");

    const published = await fetch(
        `${baseUrl}/api/admin/menu-items/${MENU_ITEM_ID}`,
        {
            method: "PATCH",
            headers: {
                ...authorized(),
                "Content-Type": "application/json",
            },
            body: JSON.stringify({ active: true }),
        },
    );
    assert.equal(published.status, 400);
    assert.equal((await published.json()).code, "INVALID_INPUT");
});

test("admins can create categories with a supported icon", async () => {
    account = { role: "admin", face: null, sessions: [] };
    calls.length = 0;
    const response = await fetch(`${baseUrl}/api/admin/menu-categories`, {
        method: "POST",
        headers: {
            ...authorized(),
            "Content-Type": "application/json",
        },
        body: JSON.stringify({ name: "Desserts", icon: "fa-ice-cream" }),
    });

    assert.equal(response.status, 201);
    const payload = await response.json();
    assert.equal(payload.category.name, "Desserts");
    assert.equal(payload.category.icon, "fa-ice-cream");
    const insert = calls.find(
        (call) =>
            call.path === "/rest/v1/menu_categories" &&
            call.method === "POST",
    );
    assert.equal(insert.body.icon_key, "fa-ice-cream");

    const invalid = await fetch(`${baseUrl}/api/admin/menu-categories`, {
        method: "POST",
        headers: {
            ...authorized(),
            "Content-Type": "application/json",
        },
        body: JSON.stringify({ name: "Unsafe", icon: "custom-javascript" }),
    });
    assert.equal(invalid.status, 400);
});
