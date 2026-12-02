// Browser-side face capture helpers built on face-api.js. The matching itself is
// done by the API; the browser only produces a 128-number face descriptor.
const MODEL_URL = "/models";
const DETECTOR_OPTIONS = { inputSize: 320, scoreThreshold: 0.5 };

let faceApiPromise = null;

export function loadFaceApi() {
    if (!faceApiPromise) {
        faceApiPromise = (async () => {
            const faceapi = await import("@vladmandic/face-api");
            await Promise.all([
                faceapi.nets.tinyFaceDetector.loadFromUri(MODEL_URL),
                faceapi.nets.faceLandmark68TinyNet.loadFromUri(MODEL_URL),
                faceapi.nets.faceRecognitionNet.loadFromUri(MODEL_URL),
            ]);
            return faceapi;
        })().catch((error) => {
            faceApiPromise = null;
            throw error;
        });
    }
    return faceApiPromise;
}

// Where the nose sits between the jaw edges: ~0.5 facing the camera, lower or
// higher when the head is turned. Used as a simple "move your head" liveness check.
function headTurnOffset(landmarks) {
    const points = landmarks.positions;
    const left = points[0].x;
    const right = points[16].x;
    const nose = points[30].x;
    return right === left ? 0 : (nose - left) / (right - left) - 0.5;
}

export async function detectHeadPose(video) {
    const faceapi = await loadFaceApi();
    const detection = await faceapi
        .detectSingleFace(video, new faceapi.TinyFaceDetectorOptions(DETECTOR_OPTIONS))
        .withFaceLandmarks(true);
    if (!detection) return null;
    return { turnOffset: headTurnOffset(detection.landmarks) };
}

export async function captureDescriptor(video) {
    const faceapi = await loadFaceApi();
    const detection = await faceapi
        .detectSingleFace(video, new faceapi.TinyFaceDetectorOptions(DETECTOR_OPTIONS))
        .withFaceLandmarks(true)
        .withFaceDescriptor();
    return detection ? Array.from(detection.descriptor) : null;
}
