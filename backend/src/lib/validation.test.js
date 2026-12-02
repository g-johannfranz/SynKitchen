import test from "node:test";
import assert from "node:assert/strict";
import {
    finiteNumber,
    isoDate,
    loginPassword,
    money,
    uuid,
} from "./validation.js";

const invalid = (status, code) => (error) =>
    error.status === status && error.code === code;

test("isoDate accepts real calendar dates", () => {
    assert.equal(isoDate("2024-02-29", "Selling date"), "2024-02-29");
});

test("isoDate rejects malformed and impossible dates", () => {
    for (const value of ["2024-2-09", "2024-02-30", "0000-01-01"]) {
        assert.throws(
            () => isoDate(value, "Selling date"),
            invalid(400, "INVALID_DATE"),
        );
    }
});

test("isoDate allows an omitted optional date", () => {
    assert.equal(isoDate(null, "Expiration date", { optional: true }), null);
});

test("finiteNumber rejects blank, null and out-of-range values", () => {
    for (const value of ["", "   ", null, undefined, "abc", -1, 1e12]) {
        assert.throws(
            () => finiteNumber(value, "Quantity"),
            invalid(400, "INVALID_NUMBER"),
        );
    }
    assert.equal(finiteNumber("2.5", "Quantity"), 2.5);
});

test("money allows at most two decimal places", () => {
    assert.equal(money("99.5", "Price"), 99.5);
    assert.equal(money(0.1 + 0.2, "Price", { min: 0 }), 0.3);
    assert.throws(() => money(10.005, "Price"), invalid(400, "INVALID_NUMBER"));
    assert.throws(() => money(0, "Price"), invalid(400, "INVALID_NUMBER"));
});

test("uuid accepts UUIDs and rejects anything else", () => {
    const id = "3f2b8a52-1c3d-4e5f-8a9b-0c1d2e3f4a5b";
    assert.equal(uuid(id, "Order ID"), id);
    for (const value of ["nope", "", null, 42]) {
        assert.throws(() => uuid(value, "Order ID"), invalid(400, "INVALID_INPUT"));
    }
});

test("loginPassword does not enforce the password policy on sign-in", () => {
    assert.equal(loginPassword("short"), "short");
    assert.throws(() => loginPassword(""), invalid(401, "INVALID_CREDENTIALS"));
});
