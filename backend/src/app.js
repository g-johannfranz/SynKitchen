import cors from "cors";
import express from "express";
import helmet from "helmet";
import adminRoutes from "./routes/admin.js";
import authRoutes from "./routes/auth.js";
import faceRoutes from "./routes/face.js";
import inventoryRoutes from "./routes/inventory.js";
import menuRoutes from "./routes/menu.js";
import orderRoutes from "./routes/orders.js";
import webhookRoutes from "./routes/webhooks.js";
import { supabase } from "./lib/supabase.js";

export function createApp() {
    const app = express();
    const frontendOrigins = (
        process.env.FRONTEND_ORIGIN || "http://localhost:5173"
    )
        .split(",")
        .map((origin) => origin.trim())
        .filter(Boolean);

    app.disable("x-powered-by");
    // Needed for correct client IPs (rate limits, audit device info) behind a proxy.
    if (process.env.TRUST_PROXY) {
        app.set(
            "trust proxy",
            /^\d+$/.test(process.env.TRUST_PROXY)
                ? Number(process.env.TRUST_PROXY)
                : process.env.TRUST_PROXY,
        );
    }
    app.use(helmet());
    app.use(cors({ origin: frontendOrigins }));
    app.use("/api/webhooks", webhookRoutes);
    app.use(express.json({ limit: "8mb" }));

    app.get("/api/health", (_request, response) => {
        response.json({ status: "ok" });
    });

    app.get("/api/health/database", async (_request, response) => {
        const { error } = await supabase
            .from("profiles")
            .select("id", { head: true, count: "exact" });

        if (error) {
            console.error("Supabase health check failed:", error.message);
            response.status(503).json({ status: "unavailable" });
            return;
        }

        response.json({ status: "ok" });
    });

    app.use("/api/auth", authRoutes);
    app.use("/api/face", faceRoutes);
    app.use("/api/menu", menuRoutes);
    app.use("/api", orderRoutes);
    app.use("/api/inventory", inventoryRoutes);
    app.use("/api", adminRoutes);

    app.use((_request, response) => {
        response.status(404).json({ error: "Not found" });
    });

    app.use((error, _request, response, _next) => {
        const status = Number.isInteger(error.status) ? error.status : 500;
        if (status >= 500) {
            console.error("Unhandled API error:", error);
        }
        response.status(status).json({
            error:
                status >= 500
                    ? "The request could not be completed."
                    : error.message,
            code: error.code || "REQUEST_FAILED",
        });
    });

    return app;
}
