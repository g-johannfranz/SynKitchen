import { HttpError } from "./httpError.js";

export function throwDatabaseError(error) {
    if (!error) return;
    const message = String(error.message || "Database request failed.");

    if (message.includes("INSUFFICIENT_STOCK:")) {
        throw new HttpError(
            409,
            "There is not enough stock to complete this order or adjustment.",
            "INSUFFICIENT_STOCK",
        );
    }
    if (error.code === "23505") {
        throw new HttpError(409, "That record already exists.", "DUPLICATE_RECORD");
    }
    if (error.code === "23503") {
        throw new HttpError(
            409,
            "This record is linked to existing history and cannot be deleted.",
            "RECORD_HAS_HISTORY",
        );
    }
    if (error.code === "P0002") {
        throw new HttpError(404, "The requested record was not found.", "NOT_FOUND");
    }
    if (error.code === "22023") {
        throw new HttpError(400, message, "INVALID_INPUT");
    }

    console.error("Database request failed:", message);
    throw new HttpError(500, "The database request could not be completed.", "DATABASE_ERROR");
}
