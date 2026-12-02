import { HttpError } from "./httpError.js";

// Fixed-window, in-memory limiter. Enough for a single-node counter deployment;
// use a shared store if the API is ever scaled to several instances.
export function rateLimit({ windowMs, max, key, message }) {
    const hits = new Map();

    const sweep = setInterval(() => {
        const now = Date.now();
        for (const [bucket, entry] of hits) {
            if (entry.resetAt <= now) hits.delete(bucket);
        }
    }, windowMs);
    sweep.unref();

    return (request, _response, next) => {
        const bucket = key(request);
        const now = Date.now();
        let entry = hits.get(bucket);
        if (!entry || entry.resetAt <= now) {
            entry = { count: 0, resetAt: now + windowMs };
            hits.set(bucket, entry);
        }
        entry.count += 1;
        if (entry.count > max) {
            next(
                new HttpError(
                    429,
                    message || "Too many requests. Please wait and try again.",
                    "RATE_LIMITED",
                ),
            );
            return;
        }
        next();
    };
}
