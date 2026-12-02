import { randomUUID } from "node:crypto";
import { Router } from "express";
import { writeAuditLog } from "../lib/audit.js";
import { throwDatabaseError } from "../lib/databaseError.js";
import { parseDescriptor } from "../lib/face.js";
import { saveFaceTemplate } from "../lib/faceStore.js";
import { verifyIdentityEnrollment } from "../lib/identityVerification.js";
import { HttpError } from "../lib/httpError.js";
import {
    buildStockMap,
    mapRecipe,
    servingsLeft,
} from "../lib/menuAvailability.js";
import {
    finiteNumber,
    money,
    oneOf,
    optionalEmail,
    optionalText,
    requiredEmail,
    requiredString,
    strongPassword,
    uuid,
} from "../lib/validation.js";
import {
    DEFAULT_MENU_ICON,
    MENU_ICON_KEYS,
} from "../lib/menuIcons.js";
import { authenticate, requireRole } from "../middleware/auth.js";
import { supabase } from "../lib/supabase.js";

const router = Router();
const channels = ["payment", "email", "sms"];
const USER_COLUMNS =
    "id, employee_code, role, full_name, email, phone, is_active, last_login_at";

router.use("/admin", authenticate, requireRole("admin"));
router.use("/employee", authenticate, requireRole("employee", "admin"));

router.get("/admin/users", async (_request, response) => {
    const { data, error } = await supabase
        .from("profiles")
        .select(`${USER_COLUMNS}, face_templates!face_templates_profile_id_fkey(enrolled_at)`)
        .order("full_name");
    if (error) throwDatabaseError(error);
    response.json({
        users: data.map(({ face_templates: face, ...user }) => ({
            ...user,
            face_enrolled_at: face?.enrolled_at || null,
        })),
    });
});

router.post("/admin/users", async (request, response) => {
    const fullName = requiredString(request.body?.fullName, "Full name", {
        maxLength: 120,
    });
    const email = requiredEmail(request.body?.email);
    const password = strongPassword(request.body?.password);
    const phone = optionalText(request.body?.phone, 40);
    const employeeCode = `EMP-${randomUUID().slice(0, 6).toUpperCase()}`;

    const { data, error } = await supabase.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: { full_name: fullName },
    });
    if (error || !data.user) {
        if (error?.code === "email_exists") {
            throw new HttpError(409, "An account already uses that email.", "DUPLICATE_RECORD");
        }
        console.error("Employee account creation failed:", error?.message);
        throw new HttpError(500, "The employee account could not be created.", "ACCOUNT_CREATE_FAILED");
    }

    const { data: profile, error: profileError } = await supabase
        .from("profiles")
        .update({
            employee_code: employeeCode,
            role: "employee",
            full_name: fullName,
            email,
            phone: phone || null,
            is_active: true,
        })
        .eq("id", data.user.id)
        .select(USER_COLUMNS)
        .single();

    if (profileError) {
        const { error: deleteError } = await supabase.auth.admin.deleteUser(
            data.user.id,
        );
        if (deleteError) {
            console.error("Employee account rollback failed:", deleteError.message);
        }
        throwDatabaseError(profileError);
    }

    await writeAuditLog({
        actorProfileId: request.user.id,
        actionType: "account.employee_created",
        targetType: "profile",
        targetId: profile.id,
        summary: `Employee account ${profile.full_name} created.`,
        metadata: { email, employeeCode },
    });
    response.status(201).json({ user: profile });
});

router.patch("/admin/users/:profileId", async (request, response) => {
    const profileId = uuid(request.params.profileId, "Account ID");
    const updates = {};
    if (request.body?.fullName !== undefined) {
        updates.full_name = requiredString(request.body.fullName, "Full name", {
            maxLength: 120,
        });
    }
    if (request.body?.email !== undefined) {
        updates.email = requiredEmail(request.body.email);
    }
    if (request.body?.phone !== undefined) {
        updates.phone = optionalText(request.body.phone, 40) || null;
    }
    if (request.body?.isActive !== undefined) {
        if (typeof request.body.isActive !== "boolean") {
            throw new HttpError(400, "Account status must be active or inactive.", "INVALID_INPUT");
        }
        updates.is_active = request.body.isActive;
    }
    if (!Object.keys(updates).length) {
        throw new HttpError(400, "Add at least one account detail to update.", "INVALID_INPUT");
    }

    let previousEmail;
    if (updates.email) {
        const { data: currentProfile, error: currentError } = await supabase
            .from("profiles")
            .select("id, email")
            .eq("id", profileId)
            .eq("role", "employee")
            .maybeSingle();
        if (currentError) throwDatabaseError(currentError);
        if (!currentProfile) {
            throw new HttpError(404, "Employee account was not found.", "NOT_FOUND");
        }
        previousEmail = currentProfile.email;
        const { error: authUpdateError } =
            await supabase.auth.admin.updateUserById(profileId, {
                email: updates.email,
                email_confirm: true,
            });
        if (authUpdateError) throwDatabaseError(authUpdateError);
    }

    const { data, error } = await supabase
        .from("profiles")
        .update(updates)
        .eq("id", profileId)
        .eq("role", "employee")
        .select(USER_COLUMNS)
        .maybeSingle();
    if (error) {
        if (updates.email && previousEmail) {
            const { error: rollbackError } =
                await supabase.auth.admin.updateUserById(profileId, {
                    email: previousEmail,
                    email_confirm: true,
                });
            if (rollbackError) {
                console.error(
                    "Employee email rollback failed:",
                    rollbackError.message,
                );
            }
        }
        throwDatabaseError(error);
    }
    if (!data) throw new HttpError(404, "Employee account was not found.", "NOT_FOUND");

    await writeAuditLog({
        actorProfileId: request.user.id,
        actionType: "account.employee_updated",
        targetType: "profile",
        targetId: profileId,
        summary: `Employee account ${data.full_name} updated.`,
        metadata: updates,
    });
    response.json({ user: data });
});

router.delete("/admin/users/:profileId", async (request, response) => {
    const profileId = uuid(request.params.profileId, "Account ID");
    const { data: profile, error: profileError } = await supabase
        .from("profiles")
        .select("id, full_name, email, role")
        .eq("id", profileId)
        .maybeSingle();
    if (profileError) throwDatabaseError(profileError);
    if (!profile) {
        throw new HttpError(404, "Employee account was not found.", "NOT_FOUND");
    }
    if (profile.role !== "employee") {
        throw new HttpError(
            409,
            "Only Employee accounts can be deleted here.",
            "INVALID_ACCOUNT_TYPE",
        );
    }

    const { error } = await supabase.auth.admin.deleteUser(profileId);
    if (error) {
        console.error("Employee account deletion failed:", error.message);
        throw new HttpError(
            500,
            "The employee account could not be deleted.",
            "ACCOUNT_DELETE_FAILED",
        );
    }

    await writeAuditLog({
        actorProfileId: request.user.id,
        actionType: "account.employee_deleted",
        targetType: "profile",
        targetId: profileId,
        summary: `Employee account ${profile.full_name} deleted.`,
        metadata: { email: profile.email },
    });
    response.status(204).end();
});

router.put("/admin/users/:profileId/password", async (request, response) => {
    const profileId = uuid(request.params.profileId, "Account ID");
    const password = strongPassword(request.body?.password, "New password");
    const { data: profile, error: profileError } = await supabase
        .from("profiles")
        .select("id, full_name, role")
        .eq("id", profileId)
        .eq("role", "employee")
        .maybeSingle();
    if (profileError) throwDatabaseError(profileError);
    if (!profile) throw new HttpError(404, "Employee account was not found.", "NOT_FOUND");

    const { error } = await supabase.auth.admin.updateUserById(profileId, {
        password,
    });
    if (error) throwDatabaseError(error);
    await writeAuditLog({
        actorProfileId: request.user.id,
        actionType: "account.password_reset",
        targetType: "profile",
        targetId: profileId,
        summary: `Password reset for ${profile.full_name}.`,
    });
    response.status(204).end();
});

router.get("/admin/auth-events", async (_request, response) => {
    const { data, error } = await supabase
        .from("auth_audit_events")
        .select(
            "id, profile_id, attempted_role, event_type, device_label, occurred_at, profiles(full_name, email, employee_code)",
        )
        .order("occurred_at", { ascending: false })
        .limit(100);
    if (error) throwDatabaseError(error);
    response.json({ events: data });
});

router.get("/admin/face-events", async (_request, response) => {
    const { data, error } = await supabase
        .from("admin_verification_events")
        .select(
            "id, admin_profile_id, verified_by, check_type, result, device_label, created_at, profiles!admin_verification_events_admin_profile_id_fkey(full_name, email, employee_code, role)",
        )
        .eq("check_type", "face_check")
        .order("created_at", { ascending: false })
        .limit(100);
    if (error) throwDatabaseError(error);
    response.json({ events: data });
});

// Enrolls or replaces the face of any staff account (Admins included).
router.put("/admin/users/:profileId/face", async (request, response) => {
    const profileId = uuid(request.params.profileId, "Account ID");
    const descriptor = parseDescriptor(request.body?.descriptor);
    const { data: profile, error } = await supabase
        .from("profiles")
        .select("id, full_name, role")
        .eq("id", profileId)
        .maybeSingle();
    if (error) throwDatabaseError(error);
    if (!profile) throw new HttpError(404, "Account was not found.", "NOT_FOUND");

    const identity = await verifyIdentityEnrollment({
        fullName: profile.full_name,
        identityImage: request.body?.identityImage,
        liveImage: request.body?.liveImage,
    });
    await saveFaceTemplate({
        profileId,
        descriptor,
        enrolledBy: request.user.id,
    });
    await writeAuditLog({
        actorProfileId: request.user.id,
        actionType: "face.enrolled",
        targetType: "profile",
        targetId: profileId,
        summary: `Face enrolled for ${profile.full_name}.`,
        metadata: {
            self: profileId === request.user.id,
            identityProvider: identity.provider,
            identityConfidence: identity.confidence,
        },
    });
    response.status(204).end();
});

router.delete("/admin/users/:profileId/face", async (request, response) => {
    const profileId = uuid(request.params.profileId, "Account ID");
    if (profileId === request.user.id) {
        throw new HttpError(
            409,
            "Ask another Admin to reset your face enrollment.",
            "FORBIDDEN",
        );
    }
    const { data, error } = await supabase
        .from("face_templates")
        .delete()
        .eq("profile_id", profileId)
        .select("profile_id, profiles!face_templates_profile_id_fkey(full_name)")
        .maybeSingle();
    if (error) throwDatabaseError(error);
    if (!data) throw new HttpError(404, "No enrolled face was found.", "NOT_FOUND");

    await supabase
        .from("face_verification_sessions")
        .delete()
        .eq("profile_id", profileId);
    await writeAuditLog({
        actorProfileId: request.user.id,
        actionType: "face.reset",
        targetType: "profile",
        targetId: profileId,
        summary: `Face enrollment reset for ${data.profiles?.full_name || "account"}.`,
    });
    response.status(204).end();
});


router.get("/admin/notifications", async (_request, response) => {
    const { data, error } = await supabase
        .from("order_notifications")
        .select(
            "id, order_id, notification_type, channel, recipient, status, created_at, orders(order_number)",
        )
        .order("created_at", { ascending: false })
        .limit(100);
    if (error) throwDatabaseError(error);
    response.json({ notifications: data });
});

router.get("/admin/audit-logs", async (request, response) => {
    const limit = finiteNumber(request.query.limit || 100, "Result limit", {
        min: 1,
        max: 500,
        integer: true,
    });
    const [actionResult, authResult, faceResult] = await Promise.all([
        supabase
            .from("admin_action_logs")
            .select(
                "id, actor_profile_id, action_type, target_type, target_id, summary, metadata, severity, created_at, profiles!admin_action_logs_actor_profile_id_fkey(full_name, email, role, employee_code)",
            )
            .order("created_at", { ascending: false })
            .limit(limit),
        supabase
            .from("auth_audit_events")
            .select(
                "id, profile_id, attempted_role, event_type, device_label, occurred_at, profiles(full_name, email, role, employee_code)",
            )
            .in("event_type", ["sign_in_failed", "account_locked"])
            .order("occurred_at", { ascending: false })
            .limit(limit),
        supabase
            .from("admin_verification_events")
            .select(
                "id, admin_profile_id, result, device_label, created_at, profiles!admin_verification_events_admin_profile_id_fkey(full_name, email, role, employee_code)",
            )
            .eq("check_type", "face_check")
            .eq("result", "failed")
            .order("created_at", { ascending: false })
            .limit(limit),
    ]);
    if (actionResult.error) throwDatabaseError(actionResult.error);
    if (authResult.error) throwDatabaseError(authResult.error);
    if (faceResult.error) throwDatabaseError(faceResult.error);

    const actionLogs = (actionResult.data || []).map((log) => ({
        ...log,
        severity: log.severity || "info",
        source: "action",
    }));
    const authLogs = (authResult.data || []).map((event) => ({
        id: `auth-${event.id}`,
        actor_profile_id: event.profile_id,
        action_type:
            event.event_type === "account_locked"
                ? "auth.account_locked"
                : "auth.sign_in_failed",
        target_type: "profile",
        target_id: event.profile_id,
        summary:
            event.event_type === "account_locked"
                ? "Sign-in attempt rejected because the account is inactive."
                : "A sign-in attempt failed.",
        metadata: {
            attemptedRole: event.attempted_role,
            deviceLabel: event.device_label,
        },
        severity:
            event.event_type === "account_locked" ? "critical" : "warning",
        created_at: event.occurred_at,
        profiles: event.profiles,
        source: "security",
    }));
    const faceLogs = (faceResult.data || []).map((event) => ({
        id: `face-${event.id}`,
        actor_profile_id: event.admin_profile_id,
        action_type: "face.verification_failed",
        target_type: "profile",
        target_id: event.admin_profile_id,
        summary: "A face verification check failed.",
        metadata: { deviceLabel: event.device_label },
        severity: "warning",
        created_at: event.created_at,
        profiles: event.profiles,
        source: "security",
    }));

    const logs = [...actionLogs, ...authLogs, ...faceLogs]
        .sort(
            (first, second) =>
                new Date(second.created_at).getTime() -
                new Date(first.created_at).getTime(),
        )
        .slice(0, limit);
    response.json({ logs });
});

router.get("/admin/menu-items", async (_request, response) => {
    const [menuResult, categoryResult, stockResult] = await Promise.all([
        supabase
            .from("menu_items")
            .select(
                "id, menu_code, name, description, price, icon_key, is_featured, is_active, menu_categories(name, icon_key), menu_recipes(ingredient_id, quantity_per_item, ingredients(id, name))",
            )
            .order("name"),
        supabase
            .from("menu_categories")
            .select("id, name, icon_key, display_order, is_active")
            .order("display_order")
            .order("name"),
        supabase
            .from("ingredient_stock_summary")
            .select("id, name, quantity_on_hand"),
    ]);
    if (menuResult.error) throwDatabaseError(menuResult.error);
    if (categoryResult.error) throwDatabaseError(categoryResult.error);
    if (stockResult.error) throwDatabaseError(stockResult.error);

    const stockById = buildStockMap(stockResult.data);
    response.json({
        menuItems: menuResult.data.map((row) => {
            const recipe = mapRecipe(row.menu_recipes);
            const servingsAvailable = servingsLeft(recipe, stockById);
            return {
                id: row.id,
                code: row.menu_code,
                name: row.name,
                category: row.menu_categories?.name || "",
                categoryIcon:
                    row.menu_categories?.icon_key || DEFAULT_MENU_ICON,
                price: Number(row.price),
                description: row.description,
                featured: row.is_featured,
                icon:
                    row.icon_key ||
                    row.menu_categories?.icon_key ||
                    DEFAULT_MENU_ICON,
                active: row.is_active,
                recipe,
                servingsAvailable,
                inStock: row.is_active && servingsAvailable > 0,
            };
        }),
        categories: categoryResult.data.map((category) => ({
            id: category.id,
            name: category.name,
            icon: category.icon_key || DEFAULT_MENU_ICON,
            displayOrder: category.display_order,
            active: category.is_active,
        })),
    });
});

router.post("/admin/menu-categories", async (request, response) => {
    const name = requiredString(request.body?.name, "Category name", {
        maxLength: 80,
    });
    const icon = oneOf(
        request.body?.icon,
        "Category icon",
        MENU_ICON_KEYS,
    );

    const { data: latestCategory, error: orderError } = await supabase
        .from("menu_categories")
        .select("display_order")
        .order("display_order", { ascending: false })
        .limit(1)
        .maybeSingle();
    if (orderError) throwDatabaseError(orderError);

    const { data, error } = await supabase
        .from("menu_categories")
        .insert({
            name,
            icon_key: icon,
            display_order: (latestCategory?.display_order || 0) + 1,
        })
        .select("id, name, icon_key, display_order, is_active")
        .single();
    if (error) throwDatabaseError(error);

    await writeAuditLog({
        actorProfileId: request.user.id,
        actionType: "menu.category_created",
        targetType: "menu_category",
        targetId: data.id,
        summary: `Menu category ${data.name} created.`,
        metadata: { icon },
    });
    response.status(201).json({
        category: {
            id: data.id,
            name: data.name,
            icon: data.icon_key,
            displayOrder: data.display_order,
            active: data.is_active,
        },
    });
});

router.post("/admin/menu-items", async (request, response) => {
    const name = requiredString(request.body?.name, "Item name", {
        maxLength: 120,
    });
    const categoryName = requiredString(request.body?.category, "Category", {
        maxLength: 80,
    });
    const active =
        request.body?.active === undefined ? true : request.body.active;
    if (typeof active !== "boolean") {
        throw new HttpError(
            400,
            "Menu availability must be active or inactive.",
            "INVALID_INPUT",
        );
    }
    const price = money(request.body?.price, "Price", { min: 0 });
    if (active && price <= 0) {
        throw new HttpError(
            400,
            "Active menu items need a price greater than zero.",
            "INVALID_INPUT",
        );
    }
    const description = optionalText(request.body?.description, 500);
    const icon =
        request.body?.icon === undefined
            ? undefined
            : oneOf(request.body.icon, "Menu item icon", MENU_ICON_KEYS);

    let { data: category, error: categoryError } = await supabase
        .from("menu_categories")
        .select("id")
        .eq("name", categoryName)
        .maybeSingle();
    if (categoryError) throwDatabaseError(categoryError);
    if (!category) {
        const { data, error } = await supabase
            .from("menu_categories")
            .insert({ name: categoryName, icon_key: icon || DEFAULT_MENU_ICON })
            .select("id")
            .single();
        if (error) throwDatabaseError(error);
        category = data;
    }

    const menuCode = `MENU-${randomUUID().slice(0, 8).toUpperCase()}`;
    const { data, error } = await supabase
        .from("menu_items")
        .insert({
            menu_code: menuCode,
            category_id: category.id,
            name,
            description,
            price,
            icon_key: icon,
            is_active: active,
        })
        .select("id, menu_code, name, description, price, is_active")
        .single();
    if (error) throwDatabaseError(error);
    await writeAuditLog({
        actorProfileId: request.user.id,
        actionType: "menu.item_created",
        targetType: "menu_item",
        targetId: data.id,
        summary: `Menu item ${data.name} created.`,
        metadata: { category: categoryName, price },
    });
    response.status(201).json({ menuItem: data });
});

router.patch("/admin/menu-items/:menuItemId", async (request, response) => {
    const menuItemId = uuid(request.params.menuItemId, "Menu item ID");
    const updates = {};
    if (request.body?.name !== undefined) {
        updates.name = requiredString(request.body.name, "Item name", {
            maxLength: 120,
        });
    }
    if (request.body?.description !== undefined) {
        updates.description = optionalText(request.body.description, 500);
    }
    if (request.body?.price !== undefined) {
        updates.price = money(request.body.price, "Price");
    }
    if (request.body?.active !== undefined) {
        if (typeof request.body.active !== "boolean") {
            throw new HttpError(400, "Menu availability must be active or inactive.", "INVALID_INPUT");
        }
        updates.is_active = request.body.active;
    }
    if (request.body?.icon !== undefined) {
        updates.icon_key = oneOf(
            request.body.icon,
            "Menu item icon",
            MENU_ICON_KEYS,
        );
    }
    if (!Object.keys(updates).length) {
        throw new HttpError(400, "Add at least one menu detail to update.", "INVALID_INPUT");
    }

    if (updates.is_active === true && updates.price === undefined) {
        const { data: currentItem, error: currentItemError } = await supabase
            .from("menu_items")
            .select("id, price")
            .eq("id", menuItemId)
            .maybeSingle();
        if (currentItemError) throwDatabaseError(currentItemError);
        if (!currentItem) {
            throw new HttpError(404, "Menu item was not found.", "NOT_FOUND");
        }
        if (Number(currentItem.price) <= 0) {
            throw new HttpError(
                400,
                "Set a price greater than zero before publishing this menu item.",
                "INVALID_INPUT",
            );
        }
    }

    const { data, error } = await supabase
        .from("menu_items")
        .update(updates)
        .eq("id", menuItemId)
        .select("id, name, price, is_active")
        .maybeSingle();
    if (error) throwDatabaseError(error);
    if (!data) throw new HttpError(404, "Menu item was not found.", "NOT_FOUND");
    await writeAuditLog({
        actorProfileId: request.user.id,
        actionType: "menu.item_updated",
        targetType: "menu_item",
        targetId: menuItemId,
        summary: `Menu item ${data.name} updated.`,
        metadata: updates,
    });
    response.json({ menuItem: data });
});

router.put("/admin/menu-items/:menuItemId/recipe", async (request, response) => {
    const menuItemId = uuid(request.params.menuItemId, "Menu item ID");
    const recipe = request.body?.recipe;
    if (!Array.isArray(recipe) || recipe.length > 100) {
        throw new HttpError(400, "Add a valid list of recipe ingredients.", "INVALID_INPUT");
    }
    const normalized = recipe.map((item) => ({
        ingredientId: uuid(item?.ingredientId, "Ingredient"),
        quantity: finiteNumber(item.quantity, "Recipe quantity", {
            min: 0.001,
        }),
    }));
    if (new Set(normalized.map((item) => item.ingredientId)).size !== normalized.length) {
        throw new HttpError(400, "Each ingredient can only be listed once in a recipe.", "INVALID_INPUT");
    }
    const { error } = await supabase.rpc("replace_menu_recipe", {
        p_menu_item_id: menuItemId,
        p_recipe: normalized,
        p_actor_id: request.user.id,
    });
    if (error) throwDatabaseError(error);
    response.status(204).end();
});

router.get("/admin/settings", async (_request, response) => {
    const { data, error } = await supabase
        .from("service_settings")
        .select(
            "id, channel, provider_name, is_enabled, account_name, sender_name, sender_email, sender_id, connection_status",
        )
        .order("channel");
    if (error) throwDatabaseError(error);
    response.json({ settings: data });
});

router.patch("/admin/settings/:channel", async (request, response) => {
    const channel = request.params.channel;
    if (!channels.includes(channel)) {
        throw new HttpError(400, "That setting is not supported.", "INVALID_INPUT");
    }
    const updates = { channel, updated_by: request.user.id };
    const stringFields = {
        providerName: "provider_name",
        accountName: "account_name",
        senderName: "sender_name",
        senderId: "sender_id",
    };
    for (const [field, column] of Object.entries(stringFields)) {
        if (request.body?.[field] !== undefined) {
            updates[column] =
                typeof request.body[field] === "string"
                    ? request.body[field].trim().slice(0, 120) || null
                    : null;
        }
    }
    if (request.body?.senderEmail !== undefined) {
        updates.sender_email = optionalEmail(
            request.body.senderEmail,
            "Sender email",
        );
    }
    if (request.body?.isEnabled !== undefined) {
        if (typeof request.body.isEnabled !== "boolean") {
            throw new HttpError(400, "Service availability must be on or off.", "INVALID_INPUT");
        }
        updates.is_enabled = request.body.isEnabled;
    }
    if (request.body?.connectionStatus !== undefined) {
        updates.connection_status = oneOf(
            request.body.connectionStatus,
            "Connection status",
            ["unknown", "connected", "disconnected", "failed"],
        );
    }

    const { data, error } = await supabase
        .from("service_settings")
        .upsert(updates, { onConflict: "channel" })
        .select()
        .single();
    if (error) throwDatabaseError(error);
    await writeAuditLog({
        actorProfileId: request.user.id,
        actionType: "settings.service_updated",
        targetType: "service_setting",
        targetId: data.id,
        summary: `${channel} service settings updated.`,
        metadata: updates,
    });
    response.json({ setting: data });
});

router.get("/employee/preferences", async (request, response) => {
    const { data, error } = await supabase
        .from("employee_preferences")
        .select("sound_alerts, default_dining_mode, auto_return_welcome")
        .eq("profile_id", request.user.id)
        .maybeSingle();
    if (error) throwDatabaseError(error);
    response.json({
        preferences: data || {
            sound_alerts: true,
            default_dining_mode: "dine_in",
            auto_return_welcome: false,
        },
    });
});

router.patch("/employee/preferences", async (request, response) => {
    const updates = { profile_id: request.user.id };
    for (const [field, column] of [
        ["soundAlerts", "sound_alerts"],
        ["autoReturnWelcome", "auto_return_welcome"],
    ]) {
        if (request.body?.[field] !== undefined) {
            if (typeof request.body[field] !== "boolean") {
                throw new HttpError(400, `${field} must be on or off.`, "INVALID_INPUT");
            }
            updates[column] = request.body[field];
        }
    }
    if (request.body?.defaultDiningMode !== undefined) {
        updates.default_dining_mode = request.body.defaultDiningMode;
        if (!["dine_in", "take_out"].includes(updates.default_dining_mode)) {
            throw new HttpError(400, "Default dining option is invalid.", "INVALID_INPUT");
        }
    }
    if (Object.keys(updates).length === 1) {
        throw new HttpError(400, "Add at least one preference to save.", "INVALID_INPUT");
    }
    const { data, error } = await supabase
        .from("employee_preferences")
        .upsert(updates, { onConflict: "profile_id" })
        .select("sound_alerts, default_dining_mode, auto_return_welcome")
        .single();
    if (error) throwDatabaseError(error);
    response.json({ preferences: data });
});

export default router;
