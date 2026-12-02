// Copies the face-api.js model files into public/models so Vite can serve them.
import { cpSync, existsSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const source = join(root, "node_modules", "@vladmandic", "face-api", "model");
const target = join(root, "public", "models");
const models = [
    "tiny_face_detector_model",
    "face_landmark_68_tiny_model",
    "face_recognition_model",
];

if (!existsSync(source)) {
    console.warn("face-api models not found; run `npm install` in frontend/.");
    process.exit(0);
}

mkdirSync(target, { recursive: true });
for (const model of models) {
    for (const suffix of ["-weights_manifest.json", ".bin"]) {
        const file = `${model}${suffix}`;
        cpSync(join(source, file), join(target, file));
    }
}
