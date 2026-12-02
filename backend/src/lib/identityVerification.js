import { HttpError } from "./httpError.js";

const OCR_API_URL = "https://api.ocr.space/parse/image";
const FACE_PLUS_PLUS_API_URL = "https://api-us.faceplusplus.com/facepp/v3/compare";
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

function requiredSetting(name) {
    const value = process.env[name]?.trim();
    if (!value || value.startsWith("replace_with_")) {
        throw new HttpError(
            503,
            `Identity verification is not configured. Set ${name} on the server.`,
            "IDENTITY_PROVIDER_NOT_CONFIGURED",
        );
    }
    return value;
}

export function parseImageDataUrl(value, label) {
    if (typeof value !== "string") {
        throw new HttpError(400, `${label} is required.`, "INVALID_IDENTITY_IMAGE");
    }
    const match = /^data:(image\/(?:jpeg|png));base64,([A-Za-z0-9+/]+={0,2})$/.exec(value);
    if (!match) {
        throw new HttpError(
            400,
            `${label} must be a JPG or PNG image.`,
            "INVALID_IDENTITY_IMAGE",
        );
    }
    const padding = match[2].endsWith("==") ? 2 : match[2].endsWith("=") ? 1 : 0;
    const bytes = Math.floor((match[2].length * 3) / 4) - padding;
    if (bytes <= 0 || bytes > MAX_IMAGE_BYTES) {
        throw new HttpError(
            413,
            `${label} must be smaller than 5 MB.`,
            "IDENTITY_IMAGE_TOO_LARGE",
        );
    }
    return { mimeType: match[1], base64: match[2], dataUrl: value };
}

function normalizeText(value) {
    return value
        .normalize("NFKD")
        .replace(/[\u0300-\u036f]/g, "")
        .toUpperCase()
        .replace(/[^A-Z0-9]+/g, " ")
        .trim();
}

function nameMatchesId(fullName, extractedText) {
    const idText = ` ${normalizeText(extractedText)} `;
    const requiredTokens = normalizeText(fullName)
        .split(" ")
        .filter((token) => token.length >= 3);
    return (
        requiredTokens.length > 0 &&
        requiredTokens.every((token) => idText.includes(` ${token} `))
    );
}

async function postProvider(url, form, providerName) {
    let response;
    try {
        response = await fetch(url, {
            method: "POST",
            body: form,
            signal: AbortSignal.timeout(30_000),
        });
    } catch (error) {
        if (error?.name === "TimeoutError") {
            throw new HttpError(
                504,
                `${providerName} took too long to respond. Please try again.`,
                "IDENTITY_PROVIDER_TIMEOUT",
            );
        }
        throw new HttpError(
            502,
            `${providerName} is currently unavailable. Please try again.`,
            "IDENTITY_PROVIDER_UNAVAILABLE",
        );
    }

    const payload = await response.json().catch(() => null);
    if (!response.ok || !payload) {
        throw new HttpError(
            502,
            `${providerName} could not complete the identity check.`,
            "IDENTITY_PROVIDER_FAILED",
        );
    }
    return payload;
}

async function extractIdText(idImage) {
    const form = new FormData();
    form.set("apikey", requiredSetting("OCR_SPACE_API_KEY"));
    form.set("base64Image", idImage.dataUrl);
    form.set("language", process.env.OCR_SPACE_LANGUAGE || "eng");
    form.set("OCREngine", "2");
    form.set("detectOrientation", "true");
    form.set("scale", "true");
    const payload = await postProvider(
        process.env.OCR_SPACE_API_URL?.trim() || OCR_API_URL,
        form,
        "OCR.space",
    );
    if (
        payload.IsErroredOnProcessing ||
        !Array.isArray(payload.ParsedResults) ||
        !payload.ParsedResults.length
    ) {
        throw new HttpError(
            422,
            "The ID text could not be read. Upload a clearer, well-lit image.",
            "IDENTITY_ID_UNREADABLE",
        );
    }
    return payload.ParsedResults.map((result) => result.ParsedText || "")
        .join(" ")
        .trim();
}

async function compareFaces(idImage, liveImage) {
    const form = new FormData();
    form.set("api_key", requiredSetting("FACE_PLUS_PLUS_API_KEY"));
    form.set("api_secret", requiredSetting("FACE_PLUS_PLUS_API_SECRET"));
    form.set("image_base64_1", idImage.base64);
    form.set("image_base64_2", liveImage.base64);
    const payload = await postProvider(
        process.env.FACE_PLUS_PLUS_API_URL?.trim() || FACE_PLUS_PLUS_API_URL,
        form,
        "Face++",
    );
    if (payload.error_message || !Number.isFinite(payload.confidence)) {
        throw new HttpError(
            422,
            "A face could not be found in both images. Use a clearer ID photo and try again.",
            "IDENTITY_FACE_NOT_DETECTED",
        );
    }
    return {
        confidence: payload.confidence,
        threshold: Number(payload.thresholds?.["1e-3"]) || 70,
    };
}

export async function verifyIdentityEnrollment({
    fullName,
    identityImage: identityImageValue,
    liveImage: liveImageValue,
}) {
    const identityImage = parseImageDataUrl(identityImageValue, "Government ID image");
    const liveImage = parseImageDataUrl(liveImageValue, "Live face image");
    const [extractedText, comparison] = await Promise.all([
        extractIdText(identityImage),
        compareFaces(identityImage, liveImage),
    ]);

    if (!nameMatchesId(fullName, extractedText)) {
        throw new HttpError(
            422,
            "The name on the ID does not match this account.",
            "IDENTITY_NAME_MISMATCH",
        );
    }
    if (comparison.confidence < comparison.threshold) {
        throw new HttpError(
            422,
            "The live face did not match the photo on the ID.",
            "IDENTITY_FACE_MISMATCH",
        );
    }
    return {
        provider: "ocr.space+face++",
        confidence: comparison.confidence,
        threshold: comparison.threshold,
    };
}
