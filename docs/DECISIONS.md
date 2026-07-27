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
