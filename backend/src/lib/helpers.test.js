import test from "node:test";
import assert from "node:assert/strict";
import {
    descriptorDistance,
    parseDescriptor,
    summarizeFaceStatus,
} from "./face.js";
import { buildStockMap, mapRecipe, servingsLeft } from "./menuAvailability.js";
import { rateLimit } from "./rateLimit.js";

const descriptor = (value) => Array.from({ length: 128 }, () => value);

test("parseDescriptor requires 128 finite numbers", () => {
    assert.equal(parseDescriptor(descriptor(0.1)).length, 128);
    for (const value of [null, [], descriptor(0), [...descriptor(0.1), 1], descriptor(Infinity)]) {
        assert.throws(
            () => parseDescriptor(value),
            (error) => error.code === "INVALID_FACE_DESCRIPTOR",
        );
    }
});

test("descriptorDistance is zero for identical faces", () => {
    assert.equal(descriptorDistance(descriptor(0.2), descriptor(0.2)), 0);
    assert.ok(descriptorDistance(descriptor(0.2), descriptor(0.3)) > 1);
});

test("summarizeFaceStatus requires verification for enrolled staff and admins", () => {
    process.env.FACE_ID_ENABLED = "true";
    const future = new Date(Date.now() + 60_000).toISOString();
    const past = new Date(Date.now() - 60_000).toISOString();

    const enrolledEmployee = summarizeFaceStatus({
        role: "employee",
        templateRow: { profile_id: "x" },
        sessionRows: [],
    });
    assert.deepEqual(enrolledEmployee, {
        enrolled: true,
        required: true,
        verified: false,
        enrollmentRequired: false,
    });

    const freshAdmin = summarizeFaceStatus({ role: "admin", templateRow: null, sessionRows: [] });
    assert.equal(freshAdmin.required, true);
    assert.equal(freshAdmin.enrollmentRequired, true);

    const plainEmployee = summarizeFaceStatus({ role: "employee", templateRow: null, sessionRows: [] });
    assert.equal(plainEmployee.required, false);

    const verified = summarizeFaceStatus({
        role: "employee",
        templateRow: { profile_id: "x" },
        sessionRows: [{ expires_at: future }],
    });
    assert.equal(verified.verified, true);

    const expired = summarizeFaceStatus({
        role: "employee",
        templateRow: { profile_id: "x" },
        sessionRows: [{ expires_at: past }],
    });
    assert.equal(expired.verified, false);
    delete process.env.FACE_ID_ENABLED;
});

test("face verification can be disabled globally", () => {
    process.env.FACE_ID_ENABLED = "false";
    const status = summarizeFaceStatus({
        role: "admin",
        templateRow: { profile_id: "x" },
        sessionRows: [],
    });
    assert.deepEqual(status, {
        enrolled: true,
        required: false,
        verified: false,
        enrollmentRequired: false,
    });
    delete process.env.FACE_ID_ENABLED;
});

test("servingsLeft is limited by the scarcest ingredient", () => {
    const stock = buildStockMap([
        { id: "bun", quantity_on_hand: "5" },
        { id: "patty", quantity_on_hand: "1" },
    ]);
    const recipe = mapRecipe([
        { ingredient_id: "bun", quantity_per_item: "2" },
        { ingredient_id: "patty", quantity_per_item: "1" },
    ]);
    assert.equal(servingsLeft(recipe, stock), 1);
    assert.equal(servingsLeft([], stock), 0);
    assert.equal(
        servingsLeft([{ ingredientId: "missing", qty: 1 }], stock),
        0,
    );
});

test("rateLimit rejects requests over the limit", () => {
    const limiter = rateLimit({ windowMs: 60_000, max: 2, key: () => "same" });
    const outcomes = [];
    for (let index = 0; index < 3; index += 1) {
        limiter({}, {}, (error) => outcomes.push(error?.code || "ok"));
    }
    assert.deepEqual(outcomes, ["ok", "ok", "RATE_LIMITED"]);
});
