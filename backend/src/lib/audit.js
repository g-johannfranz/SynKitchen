import { supabase } from "./supabase.js";

export function classifyAuditSeverity(actionType, metadata = {}) {
    const action = String(actionType || "");
    const orderStatus = String(metadata?.status || "");

    if (
        /(?:deleted|archived|password_reset|face\.reset)$/.test(action) ||
        (action === "order.status_changed" && orderStatus === "cancelled")
    ) {
        return "critical";
    }

    if (
        /(?:updated|adjusted|created|enrolled|restored|confirmed|failed|locked)$/.test(
            action,
        ) ||
        action === "order.status_changed"
    ) {
        return "warning";
    }

    return "info";
}

export async function writeAuditLog({
    actorProfileId = null,
    actionType,
    targetType = null,
    targetId = null,
    summary,
    metadata = {},
}) {
    const { error } = await supabase.from("admin_action_logs").insert({
        actor_profile_id: actorProfileId,
        action_type: actionType,
        target_type: targetType,
        target_id: targetId,
        summary,
        metadata,
        severity: classifyAuditSeverity(actionType, metadata),
    });

    if (error) {
        console.error("Audit log write failed:", error.message);
        throw new Error("The action could not be recorded in the audit log.");
    }
}
