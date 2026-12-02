export function buildStockMap(stockRows) {
    return new Map(
        stockRows.map((row) => [row.id, Number(row.quantity_on_hand)]),
    );
}

export function mapRecipe(menuRecipes, { withNames = false } = {}) {
    return (menuRecipes || []).map((entry) => ({
        ingredientId: entry.ingredient_id,
        ...(withNames ? { name: entry.ingredients?.name || "Ingredient" } : {}),
        qty: Number(entry.quantity_per_item),
    }));
}

// A menu item without a recipe cannot be deducted from stock, so it is never available.
export function servingsLeft(recipe, stockById) {
    if (recipe.length === 0) return 0;
    return Math.min(
        ...recipe.map((entry) =>
            Math.floor((stockById.get(entry.ingredientId) || 0) / entry.qty),
        ),
    );
}
