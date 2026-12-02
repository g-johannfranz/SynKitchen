import { randomUUID } from "node:crypto";
import { Router } from "express";
import { writeAuditLog } from "../lib/audit.js";
import { throwDatabaseError } from "../lib/databaseError.js";
import { HttpError } from "../lib/httpError.js";
import {
    finiteNumber,
    isoDate,
    oneOf,
    requiredString,
    uuid,
} from "../lib/validation.js";
import { authenticate, requireRole } from "../middleware/auth.js";
import { supabase } from "../lib/supabase.js";

const router = Router();
const INGREDIENT_COLUMNS = "id, sku, name, category, unit, low_stock_threshold";

router.use(authenticate, requireRole("employee", "admin"));

function stockExpiration(request, { required = false } = {}) {
    const expirationDate = isoDate(
        request.body?.expirationDate,
        "Expiration date",
        {
            optional: true,
        },
    );
    const nonPerishable = request.body?.nonPerishable;
    if (nonPerishable !== undefined && typeof nonPerishable !== "boolean") {
        throw new HttpError(
            400,
            "Non-perishable must be true or false.",
            "INVALID_INPUT",
        );
    }
    if (nonPerishable && expirationDate) {
        throw new HttpError(
            400,
            "A non-perishable stock batch cannot have an expiration date.",
            "INVALID_EXPIRATION",
        );
    }
    if (required && !nonPerishable && !expirationDate) {
        throw new HttpError(
            400,
            "Expiration date is required unless the stock is non-perishable.",
            "EXPIRATION_REQUIRED",
        );
    }
    return expirationDate;
}

function optionalExpiration(request) {
    return isoDate(request.body?.expirationDate, "Expiration date", {
        optional: true,
    });
}

async function adjustStock(request, { ingredientId, delta, reason, expirationDate }) {
    const { error } = await supabase.rpc("adjust_inventory_stock", {
        p_ingredient_id: ingredientId,
        p_delta: delta,
        p_reason: reason,
        p_expiration_date: expirationDate,
        p_actor_id: request.user.id,
    });
    if (error) throwDatabaseError(error);
}

function mapIngredient(ingredient, { includeEmptyBatches = false } = {}) {
    const activeBatches = (ingredient.inventory_batches || []).filter(
        (batch) => Number(batch.quantity_on_hand) > 0,
    );
    const batches = includeEmptyBatches
        ? ingredient.inventory_batches || []
        : activeBatches;
    const quantity = activeBatches.reduce(
        (total, batch) => total + Number(batch.quantity_on_hand),
        0,
    );
    const nextBatch = [...activeBatches].sort((first, second) => {
        if (!first.expiration_date) return 1;
        if (!second.expiration_date) return -1;
        return first.expiration_date.localeCompare(second.expiration_date);
    })[0];
    return {
        id: ingredient.id,
        sku: ingredient.sku,
        name: ingredient.name,
        category: ingredient.category,
        unit: ingredient.unit,
        quantity,
        lowStockThreshold: Number(ingredient.low_stock_threshold),
        expirationDate: nextBatch?.expiration_date || "",
        batchNumber: nextBatch?.batch_code || "",
        batches: batches
            .map((batch) => ({
                id: batch.id,
                batchCode: batch.batch_code,
                expirationDate: batch.expiration_date || "",
                quantity: Number(batch.quantity_on_hand),
                receivedAt: batch.received_at,
                active: Number(batch.quantity_on_hand) > 0,
            }))
            .sort((first, second) => {
                if (!first.expirationDate) return 1;
                if (!second.expirationDate) return -1;
                return first.expirationDate.localeCompare(second.expirationDate);
            }),
        active: ingredient.is_active,
    };
}

async function listIngredients(request, response, { active }) {
    const { data, error } = await supabase
        .from("ingredients")
        .select(
            "id, sku, name, category, unit, low_stock_threshold, is_active, inventory_batches(id, batch_code, expiration_date, quantity_on_hand, received_at)",
        )
        .eq("is_active", active)
        .order("name");
    if (error) throwDatabaseError(error);
    response.json({
        ingredients: data.map((ingredient) =>
            mapIngredient(ingredient, {
                includeEmptyBatches: request.user.role === "admin",
            }),
        ),
    });
}

router.get("/ingredients", async (request, response) => {
    await listIngredients(request, response, { active: true });
});

router.get(
    "/ingredients/archived",
    requireRole("admin"),
    async (request, response) => {
        await listIngredients(request, response, { active: false });
    },
);

router.get("/movements", async (_request, response) => {
    const { data, error } = await supabase
        .from("inventory_movements")
        .select(
            "id, movement_type, quantity_delta, reason, created_at, ingredients(name, unit), profiles(full_name)",
        )
        .order("created_at", { ascending: false })
        .limit(100);
    if (error) throwDatabaseError(error);
    response.json({ movements: data });
});

router.post("/ingredients", async (request, response) => {
    const sku = requiredString(request.body?.sku, "Item code", {
        maxLength: 40,
    }).toUpperCase();
    const name = requiredString(request.body?.name, "Item name", {
        maxLength: 120,
    });
    const category = requiredString(request.body?.category, "Category", {
        maxLength: 80,
    });
    const unit = requiredString(request.body?.unit, "Unit", { maxLength: 24 });
    const lowStockThreshold = finiteNumber(
        request.body?.lowStockThreshold ?? 0,
        "Low-stock threshold",
    );
    const initialQuantity = finiteNumber(
        request.body?.initialQuantity ?? 0,
        "Opening stock",
    );
    const expirationDate = stockExpiration(request, {
        required: initialQuantity > 0,
    });

    const { data: existingItems, error: existingError } = await supabase
        .from("ingredients")
        .select("id, sku, name, is_active");
    if (existingError) throwDatabaseError(existingError);
    const duplicate = (existingItems || []).find(
        (ingredient) =>
            (ingredient.sku.toUpperCase() === sku ||
                ingredient.name.trim().toLowerCase() === name.toLowerCase()),
    );
    if (duplicate) {
        throw new HttpError(
            409,
            duplicate.is_active
                ? `${duplicate.name} already exists. Add stock to the existing product instead.`
                : `${duplicate.name} is archived. Restore it from the Archived tab instead.`,
            duplicate.is_active
                ? "INGREDIENT_EXISTS"
                : "INGREDIENT_ARCHIVED",
        );
    }

    const { data, error } = await supabase
        .from("ingredients")
        .insert({
            sku,
            name,
            category,
            unit,
            low_stock_threshold: lowStockThreshold,
        })
        .select(INGREDIENT_COLUMNS)
        .single();
    if (error) throwDatabaseError(error);

    if (initialQuantity > 0) {
        try {
            await adjustStock(request, {
                ingredientId: data.id,
                delta: initialQuantity,
                reason: "Opening stock",
                expirationDate,
            });
        } catch (stockError) {
            const { error: rollbackError } = await supabase
                .from("ingredients")
                .delete()
                .eq("id", data.id);
            if (rollbackError) {
                console.error(
                    "Inventory item creation rollback failed:",
                    rollbackError.message,
                );
            }
            throw stockError;
        }
    }

    await writeAuditLog({
        actorProfileId: request.user.id,
        actionType: "inventory.ingredient_created",
        targetType: "ingredient",
        targetId: data.id,
        summary: `Inventory item ${data.name} created.`,
        metadata: { sku: data.sku, category: data.category, unit: data.unit },
    });
    response.status(201).json({ ingredient: data });
});

router.patch("/ingredients/:ingredientId", async (request, response) => {
    const ingredientId = uuid(request.params.ingredientId, "Item ID");

    const updates = {};
    if (request.body?.name !== undefined) {
        updates.name = requiredString(request.body.name, "Item name", {
            maxLength: 120,
        });
    }
    if (request.body?.category !== undefined) {
        updates.category = requiredString(request.body.category, "Category", {
            maxLength: 80,
        });
    }
    if (request.body?.unit !== undefined) {
        updates.unit = requiredString(request.body.unit, "Unit", {
            maxLength: 24,
        });
    }
    if (request.body?.lowStockThreshold !== undefined) {
        updates.low_stock_threshold = finiteNumber(
            request.body.lowStockThreshold,
            "Low-stock threshold",
        );
    }
    if (request.body?.expirationDate !== undefined) {
        throw new HttpError(
            409,
            "Expiration dates belong to stock batches. Add a stock batch instead of changing a product date.",
            "BATCH_EXPIRATION_REQUIRED",
        );
    }
    if (!Object.keys(updates).length) {
        throw new HttpError(400, "Add at least one item detail to update.", "INVALID_INPUT");
    }

    const query = Object.keys(updates).length
        ? supabase.from("ingredients").update(updates)
        : supabase.from("ingredients").select(INGREDIENT_COLUMNS);
    const { data, error } = await query
        .eq("id", ingredientId)
        .eq("is_active", true)
        .select(INGREDIENT_COLUMNS)
        .maybeSingle();
    if (error) throwDatabaseError(error);
    if (!data) {
        throw new HttpError(404, "Inventory item was not found.", "NOT_FOUND");
    }

    await writeAuditLog({
        actorProfileId: request.user.id,
        actionType: "inventory.ingredient_updated",
        targetType: "ingredient",
        targetId: ingredientId,
        summary: `Inventory item ${data.name} updated.`,
        metadata: updates,
    });
    response.json({ ingredient: data });
});

router.delete("/ingredients/:ingredientId", async (request, response) => {
    const ingredientId = uuid(request.params.ingredientId, "Item ID");
    const { data, error } = await supabase
        .from("ingredients")
        .update({ is_active: false })
        .eq("id", ingredientId)
        .eq("is_active", true)
        .select("id, name")
        .maybeSingle();
    if (error) throwDatabaseError(error);
    if (!data) {
        throw new HttpError(404, "Inventory item was not found.", "NOT_FOUND");
    }
    await writeAuditLog({
        actorProfileId: request.user.id,
        actionType: "inventory.ingredient_archived",
        targetType: "ingredient",
        targetId: ingredientId,
        summary: `Inventory item ${data.name} archived.`,
    });
    response.status(204).end();
});

router.patch(
    "/ingredients/:ingredientId/restore",
    requireRole("admin"),
    async (request, response) => {
        const ingredientId = uuid(request.params.ingredientId, "Item ID");
        const { data, error } = await supabase
            .from("ingredients")
            .update({ is_active: true })
            .eq("id", ingredientId)
            .eq("is_active", false)
            .select("id, name")
            .maybeSingle();
        if (error) throwDatabaseError(error);
        if (!data) {
            throw new HttpError(
                404,
                "Archived inventory item was not found.",
                "NOT_FOUND",
            );
        }
        await writeAuditLog({
            actorProfileId: request.user.id,
            actionType: "inventory.ingredient_restored",
            targetType: "ingredient",
            targetId: ingredientId,
            summary: `Inventory item ${data.name} restored.`,
        });
        response.status(204).end();
    },
);

router.delete(
    "/ingredients/:ingredientId/permanent",
    requireRole("admin"),
    async (request, response) => {
        const ingredientId = uuid(request.params.ingredientId, "Item ID");
        const dependencyChecks = await Promise.all([
            supabase
                .from("inventory_batches")
                .select("id", { head: true, count: "exact" })
                .eq("ingredient_id", ingredientId),
            supabase
                .from("inventory_movements")
                .select("id", { head: true, count: "exact" })
                .eq("ingredient_id", ingredientId),
            supabase
                .from("menu_recipes")
                .select("menu_item_id", { head: true, count: "exact" })
                .eq("ingredient_id", ingredientId),
            supabase
                .from("menu_modifier_ingredients")
                .select("modifier_id", { head: true, count: "exact" })
                .eq("ingredient_id", ingredientId),
        ]);
        const dependencyError = dependencyChecks.find((result) => result.error)
            ?.error;
        if (dependencyError) throwDatabaseError(dependencyError);
        if (dependencyChecks.some((result) => result.count > 0)) {
            throw new HttpError(
                409,
                "This product has stock, recipe, or movement history and cannot be permanently deleted. Keep it archived instead.",
                "INGREDIENT_HAS_HISTORY",
            );
        }

        const { data, error } = await supabase
            .from("ingredients")
            .delete()
            .eq("id", ingredientId)
            .eq("is_active", false)
            .select("id, name")
            .maybeSingle();
        if (error) throwDatabaseError(error);
        if (!data) {
            throw new HttpError(
                404,
                "Archived inventory item was not found.",
                "NOT_FOUND",
            );
        }
        await writeAuditLog({
            actorProfileId: request.user.id,
            actionType: "inventory.ingredient_deleted",
            targetType: "ingredient",
            targetId: ingredientId,
            summary: `Inventory item ${data.name} permanently deleted.`,
        });
        response.status(204).end();
    },
);

router.post("/ingredients/:ingredientId/adjustments", async (request, response) => {
    const ingredientId = uuid(request.params.ingredientId, "Item ID");
    const quantity = finiteNumber(request.body?.quantity, "Quantity", {
        min: 0.001,
    });
    const direction = oneOf(request.body?.direction, "Adjustment", [
        "add",
        "remove",
    ]);
    const reason = requiredString(request.body?.reason, "Reason", {
        maxLength: 300,
    });

    await adjustStock(request, {
        ingredientId,
        delta: direction === "add" ? quantity : -quantity,
        reason,
        expirationDate:
            direction === "add"
                ? stockExpiration(request, { required: true })
                : optionalExpiration(request),
    });
    response.status(204).end();
});

router.patch(
    "/batches/:batchId",
    requireRole("admin"),
    async (request, response) => {
        const batchId = uuid(request.params.batchId, "Batch ID");
        const quantity = finiteNumber(request.body?.quantity, "Quantity", {
            min: 0,
        });
        const reason = request.body?.reason
            ? requiredString(request.body.reason, "Reason", { maxLength: 300 })
            : "Batch quantity corrected by admin";

        const { error } = await supabase.rpc("set_inventory_batch_quantity", {
            p_batch_id: batchId,
            p_quantity: quantity,
            p_reason: reason,
            p_actor_id: request.user.id,
        });
        if (error) throwDatabaseError(error);
        response.status(204).end();
    },
);

// Barcode / QR scan entry: finds the item by code (creating it on first scan) and adds a stock batch.
router.post("/receive", async (request, response) => {
    const name = requiredString(request.body?.productName, "Item name", {
        maxLength: 120,
    });
    const sku = request.body?.code
        ? requiredString(request.body.code, "Item code", { maxLength: 40 }).toUpperCase()
        : `MANUAL-${randomUUID().slice(0, 8).toUpperCase()}`;
    const quantity = finiteNumber(request.body?.quantity, "Quantity", {
        min: 0.001,
    });
    const expirationDate = stockExpiration(request, { required: true });

    let { data: ingredient, error: findError } = await supabase
        .from("ingredients")
        .select("id, name, is_active")
        .eq("sku", sku)
        .maybeSingle();
    if (findError) throwDatabaseError(findError);

    if (!ingredient) {
        const { data, error } = await supabase
            .from("ingredients")
            .insert({
                sku,
                name,
                category: "Supplies",
                unit: "pcs",
                low_stock_threshold: 10,
            })
            .select("id, name")
            .single();
        if (error) throwDatabaseError(error);
        ingredient = data;
        await writeAuditLog({
            actorProfileId: request.user.id,
            actionType: "inventory.ingredient_created",
            targetType: "ingredient",
            targetId: ingredient.id,
            summary: `Inventory item ${ingredient.name} created.`,
            metadata: { sku, source: "scan_entry" },
        });
    } else if (!ingredient.is_active) {
        // A delivery scan for an archived item brings it back into the active list.
        const { error } = await supabase
            .from("ingredients")
            .update({ is_active: true })
            .eq("id", ingredient.id);
        if (error) throwDatabaseError(error);
        await writeAuditLog({
            actorProfileId: request.user.id,
            actionType: "inventory.ingredient_restored",
            targetType: "ingredient",
            targetId: ingredient.id,
            summary: `Inventory item ${ingredient.name} restored by a stock scan.`,
            metadata: { sku },
        });
    }

    await adjustStock(request, {
        ingredientId: ingredient.id,
        delta: quantity,
        reason: "Stock received",
        expirationDate,
    });
    response.status(204).end();
});

export default router;
