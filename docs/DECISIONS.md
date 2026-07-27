# VoxelGrab — Decision Log

Format: `YYYY-MM-DD — [what you decided] — [why]`

---

2026-07-27 — Use vanilla JS + Vite (not React) — Shelf state is small; avoids React/Three.js lifecycle conflicts; matches enhanced build plan preference.

2026-07-27 — Voxel grid look via ShaderMaterial edge darkening (Option A), not second EdgesGeometry pass — Single draw call, better performance for thousands of instances; edge tint `#1a4a8a`.

2026-07-27 — Shelf store is move-not-duplicate — Spec implies remove from scene when shelved; click thumbnail respawns; simpler mental model for v1.

2026-07-27 — Explode trigger is open-palm (not pinch) — Pinch is reserved for grab; distinct gesture prevents grab/explode conflict.

2026-07-27 — Git remote not configured; do not push by default — Prior push failed; only push when user explicitly requests.

2026-07-27 — Camera matrix convention: position on XZ circle at azimuth θ, Y-up, lookAt origin; project with standard pinhole — Matches PLAN orbit model (azimuth 0° = (0,0,+WORKING_DISTANCE_M)).

2026-07-27 — Capture frame RGB stored as Uint8Array (not full ImageData clones in worker messages where possible) — Reduces structured-clone cost for ~80 frames.

2026-07-27 — MediaPipe Tasks Vision wasm fileset URL pinned to installed package version 0.10.35 — Keeps the WASM blob in sync with the npm dependency; the previous 0.10.14 CDN path could drift or 404.

2026-07-27 — HandController release now waits `HAND_LOST_MS` when all hands disappear before releasing a grabbed object — Prevents instant release on transient tracking dropout.

2026-07-27 — UX revision: camera-first full-screen mirrored feed, floating 3D stage, bottom-subtitle UI — User feedback said split-panel UI was unusable and mirror effect was missing.

2026-07-27 — Object/body isolation via auto-crop ROI from largest connected component, with arrow-key manual adjustment before capture — Cleaner scans than naive whole-frame background subtraction.

2026-07-27 — Live scan overlay switched from green to blue (`#4da3ff`) and reconstructed object grid edges made toggleable (G) — Matches requested blue-grid identity.

2026-07-27 — 4-arc ring replaces full progress ring during CAPTURING plus per-quadrant subtitle (front / side / back / side) — Gives users directional feedback during rotation.

2026-07-27 — Hand landmark X inverted in `HandController` raycast (`1 - lm.x`) to align object movement with the mirrored webcam feed — Previously moved in the wrong direction when camera was mirrored via CSS.

2026-07-27 — Shelf panel renamed to "Library" with per-item delete button — User requested ability to remove items from the sidebar.

2026-07-28 — Upgrade v1 → v1.5: replace background subtraction with YOLO11n-seg object detection via ONNX Runtime Web — More robust object isolation than Lab-thresholded background subtraction; avoids body-carving issue; adds class label display.

2026-07-28 — Hand pixel subtraction uses convex hull + dilation of MediaPipe landmarks — Pure-JS implementation testable from Node smoke tests; dilation kernel of 7 ensures fingers are covered; hull fill provides palm coverage.

2026-07-28 — No measured rotation (ORB/SfM) for v1.5 — Time-based azimuth is kept from v1; ORB/SfM would add significant complexity and model weight for marginal improvement in scan quality on a browser-only budget.

2026-07-28 — No TensorFlow.js dependency — ONNX Runtime Web alone handles YOLO inference; preprocessing uses direct Float32Array construction, avoiding extra TF bundle (~500 KB).

2026-07-28 — ObjectDetector is a class (not a module) — Needs per-instance state (session, lock, throttle timing); class pattern is cleaner than module-level mutable state.
