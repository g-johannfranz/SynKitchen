import assert from "node:assert/strict";
import test from "node:test";
import {
    parseImageDataUrl,
    verifyIdentityEnrollment,
} from "./identityVerification.js";

const IMAGE = "data:image/jpeg;base64,/9j/4AAQ";

test("identity image validation accepts JPG and rejects unsupported data", () => {
    assert.equal(parseImageDataUrl(IMAGE, "ID").mimeType, "image/jpeg");
    assert.throws(
        () => parseImageDataUrl("data:text/plain;base64,SGVsbG8=", "ID"),
        (error) => error.code === "INVALID_IDENTITY_IMAGE",
    );
});

test("identity enrollment requires matching OCR name and Face++ face", async () => {
    const realFetch = globalThis.fetch;
    process.env.OCR_SPACE_API_KEY = "ocr-test";
    process.env.FACE_PLUS_PLUS_API_KEY = "face-test";
    process.env.FACE_PLUS_PLUS_API_SECRET = "face-secret";
    const seen = [];
    globalThis.fetch = async (url, options) => {
        seen.push({ url, form: options.body });
        if (url.includes("ocr.space")) {
            return Response.json({
                IsErroredOnProcessing: false,
                ParsedResults: [{ ParsedText: "JUAN DELA CRUZ NATIONAL ID" }],
            });
        }
        return Response.json({
            confidence: 88.4,
            thresholds: { "1e-3": 70 },
        });
    };

    try {
        const result = await verifyIdentityEnrollment({
            fullName: "Juan Dela Cruz",
            identityImage: IMAGE,
            liveImage: IMAGE,
        });
        assert.equal(result.confidence, 88.4);
        assert.equal(seen.length, 2);
        const ocrForm = seen.find((call) => call.url.includes("ocr.space")).form;
        const faceForm = seen.find((call) => call.url.includes("faceplusplus")).form;
        assert.equal(ocrForm.get("apikey"), "ocr-test");
        assert.equal(faceForm.get("api_key"), "face-test");
        assert.equal(ocrForm.get("base64Image"), IMAGE);
    } finally {
        globalThis.fetch = realFetch;
        delete process.env.OCR_SPACE_API_KEY;
        delete process.env.FACE_PLUS_PLUS_API_KEY;
        delete process.env.FACE_PLUS_PLUS_API_SECRET;
    }
});

test("identity enrollment rejects an ID with the wrong name", async () => {
    const realFetch = globalThis.fetch;
    process.env.OCR_SPACE_API_KEY = "ocr-test";
    process.env.FACE_PLUS_PLUS_API_KEY = "face-test";
    process.env.FACE_PLUS_PLUS_API_SECRET = "face-secret";
    globalThis.fetch = async (url) => {
        if (url.includes("ocr.space")) {
            return Response.json({
                IsErroredOnProcessing: false,
                ParsedResults: [{ ParsedText: "MARIA SANTOS" }],
            });
        }
        return Response.json({
            confidence: 95,
            thresholds: { "1e-3": 70 },
        });
    };

    try {
        await assert.rejects(
            () =>
                verifyIdentityEnrollment({
                    fullName: "Juan Dela Cruz",
                    identityImage: IMAGE,
                    liveImage: IMAGE,
                }),
            (error) => error.code === "IDENTITY_NAME_MISMATCH",
        );
    } finally {
        globalThis.fetch = realFetch;
        delete process.env.OCR_SPACE_API_KEY;
        delete process.env.FACE_PLUS_PLUS_API_KEY;
        delete process.env.FACE_PLUS_PLUS_API_SECRET;
    }
});
