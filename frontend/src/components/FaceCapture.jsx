import { useEffect, useRef, useState } from "react";
import {
    captureDescriptor,
    detectHeadPose,
    loadFaceApi,
} from "../lib/faceRecognition";
import styles from "./FaceCapture.module.css";

const FRONTAL_LIMIT = 0.06;
const TURN_MINIMUM = 0.12;

const isFrontal = (pose) => Math.abs(pose.turnOffset) < FRONTAL_LIMIT;
const isTurned = (pose) => Math.abs(pose.turnOffset) >= TURN_MINIMUM;
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function cameraErrorMessage(error) {
    if (error?.name === "NotAllowedError") {
        return "Camera access was blocked. Allow the camera for this site and reload.";
    }
    if (error?.name === "NotFoundError") {
        return "No camera was found on this device.";
    }
    return error?.message || "The camera or face recognition could not start.";
}

// Shows the camera, runs a short "turn your head" check, then hands a face
// descriptor to onCapture. onCapture should throw to show an error and allow a retry.
export default function FaceCapture({
    actionLabel = "Start face scan",
    disabled = false,
    disabledMessage = "",
    onCapture,
}) {
    const videoRef = useRef(null);
    const scanRef = useRef(0);
    const [status, setStatus] = useState("starting");
    const [message, setMessage] = useState("Starting camera...");
    const [error, setError] = useState("");

    useEffect(() => {
        let stream = null;
        let cancelled = false;

        const start = async () => {
            try {
                if (!navigator.mediaDevices?.getUserMedia) {
                    throw new Error("Camera access needs a secure (https) page.");
                }
                stream = await navigator.mediaDevices.getUserMedia({
                    video: { facingMode: "user", width: 640, height: 480 },
                    audio: false,
                });
                if (cancelled) {
                    stream.getTracks().forEach((track) => track.stop());
                    return;
                }
                videoRef.current.srcObject = stream;
                await videoRef.current.play();
                setMessage("Loading face recognition...");
                await loadFaceApi();
                if (cancelled) return;
                setStatus("ready");
                setMessage("Center your face in the oval, then start the scan.");
            } catch (startError) {
                if (cancelled) return;
                setStatus("failed");
                setError(cameraErrorMessage(startError));
            }
        };
        start();

        return () => {
            cancelled = true;
            scanRef.current += 1;
            stream?.getTracks().forEach((track) => track.stop());
        };
    }, []);

    const waitForPose = async (matches, timeoutMs, token, failure) => {
        const deadline = Date.now() + timeoutMs;
        while (Date.now() < deadline) {
            if (scanRef.current !== token) return;
            const pose = await detectHeadPose(videoRef.current);
            if (pose && matches(pose)) return;
            await wait(150);
        }
        throw new Error(failure);
    };

    const startScan = async () => {
        if (disabled) {
            setError(disabledMessage);
            return;
        }
        scanRef.current += 1;
        const token = scanRef.current;
        setError("");
        setStatus("scanning");
        try {
            setMessage("Look straight at the camera...");
            await waitForPose(isFrontal, 15000, token, "We could not see your face clearly. Move closer to the light and try again.");
            setMessage("Slowly turn your head to one side.");
            await waitForPose(isTurned, 10000, token, "Head movement was not detected. Please try again.");
            setMessage("Now look straight at the camera again.");
            await waitForPose(isFrontal, 10000, token, "We could not see your face clearly. Please try again.");
            if (scanRef.current !== token) return;

            const descriptor = await captureDescriptor(videoRef.current);
            if (!descriptor) throw new Error("No face was detected. Please try again.");

            const canvas = document.createElement("canvas");
            canvas.width = videoRef.current.videoWidth;
            canvas.height = videoRef.current.videoHeight;
            canvas
                .getContext("2d")
                .drawImage(videoRef.current, 0, 0, canvas.width, canvas.height);
            const liveImage = canvas.toDataURL("image/jpeg", 0.82);

            setStatus("submitting");
            setMessage("Checking your face...");
            await onCapture({ descriptor, liveImage });
        } catch (scanError) {
            if (scanRef.current !== token) return;
            setStatus("ready");
            setMessage("Press the button to try again.");
            setError(scanError.message);
        }
    };

    const busy = status === "scanning" || status === "submitting";

    return (
        <div>
            <div className={`${styles.frame} ${busy ? styles.scanning : ""}`}>
                <video
                    ref={videoRef}
                    className={styles.video}
                    muted
                    playsInline
                    aria-label="Camera preview"
                />
                <div className={styles.guide} aria-hidden="true"></div>
            </div>
            <p className={styles.message} aria-live="polite">
                {status === "failed" ? "" : message}
            </p>
            {error && (
                <div className="alert alert-danger py-2 px-3 small" role="alert">
                    {error}
                </div>
            )}
            {status !== "failed" && (
                <button
                    type="button"
                    className="btn btn-dark w-100"
                    onClick={startScan}
                    disabled={disabled || status === "starting" || busy}
                >
                    {busy ? (
                        <>
                            <span className="spinner-border spinner-border-sm me-2" aria-hidden="true"></span>
                            Scanning...
                        </>
                    ) : (
                        <>
                            <i className="fa-solid fa-camera me-2"></i>
                            {disabled && disabledMessage ? disabledMessage : actionLabel}
                        </>
                    )}
                </button>
            )}
        </div>
    );
}
