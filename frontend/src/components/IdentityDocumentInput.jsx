import { useState } from "react";
import styles from "./IdentityDocumentInput.module.css";

const MAX_FILE_BYTES = 5 * 1024 * 1024;
const MAX_DIMENSION = 1600;
const MAX_DATA_URL_LENGTH = 1_250_000;

function loadImage(file) {
    return new Promise((resolve, reject) => {
        const image = new Image();
        const url = URL.createObjectURL(file);
        image.onload = () => {
            URL.revokeObjectURL(url);
            resolve(image);
        };
        image.onerror = () => {
            URL.revokeObjectURL(url);
            reject(new Error("The ID image could not be read."));
        };
        image.src = url;
    });
}

async function prepareImage(file) {
    const image = await loadImage(file);
    const scale = Math.min(1, MAX_DIMENSION / Math.max(image.width, image.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(image.width * scale));
    canvas.height = Math.max(1, Math.round(image.height * scale));
    const context = canvas.getContext("2d");
    context.fillStyle = "#fff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);

    let quality = 0.86;
    let dataUrl = canvas.toDataURL("image/jpeg", quality);
    while (dataUrl.length > MAX_DATA_URL_LENGTH && quality > 0.55) {
        quality -= 0.08;
        dataUrl = canvas.toDataURL("image/jpeg", quality);
    }
    if (dataUrl.length > MAX_DATA_URL_LENGTH) {
        throw new Error("The ID image is too detailed. Crop it to show the ID only.");
    }
    return dataUrl;
}

export default function IdentityDocumentInput({ onChange }) {
    const [fileName, setFileName] = useState("");
    const [error, setError] = useState("");

    const selectFile = async (event) => {
        const file = event.target.files?.[0];
        setError("");
        if (!file) {
            setFileName("");
            onChange("");
            return;
        }
        if (!["image/jpeg", "image/png"].includes(file.type)) {
            const message = "Choose a JPG or PNG image of the ID.";
            setError(message);
            event.target.value = "";
            onChange("");
            return;
        }
        if (file.size > MAX_FILE_BYTES) {
            const message = "The ID image must be smaller than 5 MB.";
            setError(message);
            event.target.value = "";
            onChange("");
            return;
        }
        try {
            const image = await prepareImage(file);
            setFileName(file.name);
            onChange(image);
        } catch (readError) {
            setError(readError.message);
            setFileName("");
            onChange("");
        }
    };

    return (
        <label className={styles.input}>
            <span>Government ID photo</span>
            <small>
                The ID name must match this account. The image is used only for
                this check and is not saved.
            </small>
            <input
                type="file"
                accept="image/jpeg,image/png"
                onChange={selectFile}
                required
            />
            {fileName && <strong>{fileName}</strong>}
            {error && <em role="alert">{error}</em>}
        </label>
    );
}
