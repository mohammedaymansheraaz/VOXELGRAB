# VoxelGrab — Master TODO (Token-Proof Handoff)

> **Read this file first if you are a continuation agent.**  
> Then read `docs/SPEC.md`, `docs/PLAN.md`, `docs/TOOL.md`, `docs/DECISIONS.md`.  
> Work top-to-bottom. Check boxes as you finish. Do not skip milestones.

---

## 0. Snapshot (update when you change status)

| Field | Value |
|-------|-------|
| Project | VoxelGrab v1 — browser webcam → silhouette → voxel carve → hand interaction |
| Workspace | `/home/ayman/Desktop/VoxelGrab` |
| Branch | `master` |
| Last known commit | `2ead438` — Scaffold Vite vanilla frontend |
| Remote | **Not configured** — do not push unless user asks |
| UI stack | **Vanilla JS + Vite** (NOT React) |
| Spec source of truth | `docs/SPEC.md` |
| Cursor session resumed from | `e577e2ee-879c-43ea-813a-81e0f4373980` |

### Doc status

| File | Status |
|------|--------|
| `docs/SPEC.md` | [x] Done — full original build spec (Sections 0–13) |
| `docs/TODO.md` | [x] This file |
| `docs/PLAN.md` | [x] Done — implementation guide with bootstrap, milestones, acceptance |
| `docs/TOOL.md` | [x] Done — module API reference + landmarks + worker protocol |
| `docs/DECISIONS.md` | [x] Done — seed entries + runtime fixes |
| `README.md` | [x] Done — install, run, usage, limits, debug

### Code status (high level)

| Area | Status |
|------|--------|
| Git init + Vite scaffold | [x] Done (`frontend/` counter demo only) |
| npm deps (three, mediapipe, uuid) | [x] Done |
| `vite.config.js` worker ES | [x] Done |
| Hand landmarker model | [x] Done — 7.5 MB in public/models |
| Root `.gitignore` | [x] Done |
| `src/lib/*` | [x] Done |
| `src/capture/*` | [x] Done |
| `src/reconstruct/*` | [x] Done |
| `src/scene/*` | [x] Done |
| `src/shelf/*` | [x] Done |
| `src/detach/*` | [x] Done |
| main.js real app | [x] Done — full wire-main orchestration |
| Definition of Done (SPEC §11) | [ ] Not yet manually verified with webcam |

---

## 1. How a continuation agent resumes

1. Open this file. Find the **first unchecked** `[ ]` item under sections 3+.
2. Read related sections in `docs/SPEC.md` and the matching module in `docs/TOOL.md`.
3. Implement that item only. Run its **Acceptance** check mentally/physically.
4. Mark `[x]` here and add a one-line note under **Progress log** (bottom).
5. Do **not** start milestone N+1 until milestone N acceptance is done.
6. Judgment calls → one line in `docs/DECISIONS.md`: `YYYY-MM-DD — [what] — [why]`.
7. **Never build v2** (SAM, SfM, backend, IndexedDB, STL, VLM) until §11 DoD is fully checked.
8. Do **not** substitute NeRF / Gaussian / smooth-mesh photogrammetry for voxel carving.
9. Do **not** edit `.cursor/plans/*.plan.md`.

### Agent operating rules (from SPEC §0)

- Use concrete defaults from this TODO / SPEC. Do not ask which option to pick.
- Prefer a reasonable assumption + DECISIONS.md over stopping.
- Test each stage in isolation before wiring to the next.
- Console logs: prefix `[VoxelGrab]`.

---

## 2. Concept (one paragraph)

Browser-only tool (webcam, no special hardware). User holds an everyday object, rotates it for ~12s. App extracts silhouettes via background subtraction, reconstructs a **64³ voxel grid** by multi-view carving (not a smooth mesh), renders blue-grid cubes in Three.js, then lets the user **pinch-grab/move**, **two-hand resize**, **shelf store/retrieve**, and **open-palm explode** into geometric fragments. All client-side for v1.

**Pipeline:** `[Capture] → [Segment] → [Voxel Carve] → [Render + Hands] → [Shelf] ⇄ [Detach]`

**UI layout:** Left ~40% webcam + capture overlay; right ~60% Three.js scene; shelf panel fixed on right edge (~15% screen width).

---

## 3. Constants (use these exact defaults)

Put all in `frontend/src/lib/constants.js` as named exports.

| Constant | Value | Used by |
|----------|-------|---------|
| `CAPTURE_DURATION_MS` | `12000` | CaptureStateMachine |
| `FRAME_INTERVAL_MS` | `150` | CaptureStateMachine |
| `BG_STABLE_MS` | `1000` | CaptureStateMachine |
| `BG_STABLE_FRAMES` | `10` | BackgroundSubtraction |
| `BG_VARIANCE_THRESHOLD` | `5` | BackgroundSubtraction |
| `LAB_THRESHOLD` | `25` | BackgroundSubtraction |
| `MORPH_KERNEL` | `3` | morphology.js |
| `MIN_BLOB_AREA_PX` | `5000` | CaptureStateMachine |
| `BLOB_STABLE_MS` | `500` | CaptureStateMachine |
| `OBJECT_DETECTED_DELAY_MS` | `500` | CaptureStateMachine |
| `VOXEL_RESOLUTION` | `64` | carve.worker.js |
| `BOUNDING_BOX_SIZE` | `[0.2, 0.2, 0.2]` | carve.worker / scene |
| `WORKING_DISTANCE_M` | `0.30` | camera.js / UI copy |
| `FOV_HORIZONTAL_DEG` | `65` | camera.js |
| `PINCH_RATIO` | `0.35` | HandController |
| `HAND_LOST_MS` | `200` | HandController |
| `SCALE_MIN` | `0.2` | HandController |
| `SCALE_MAX` | `3.0` | HandController |
| `FRACTURE_GROUPS` | `4` | ProceduralFracture / worker |
| `EXPLODE_DURATION_MS` | `500` | ProceduralFracture |
| `EXPLODE_DISTANCE` | `0.05` | ProceduralFracture |
| `INTERACTION_PLANE_Z` | `0` | HandController |
| `DEFAULT_SPAWN_POS` | `[0, 0, -0.5]` | SceneManager |
| `SHELF_SCREEN_WIDTH_RATIO` | `0.15` | shelfStore / ShelfPanel |
| `HAND_TRACKING_FPS` | `24` | HandLandmarkerService |
| `EDGE_TINT` | `'#1a4a8a'` | VoxelObject shader |

---

## 4. Data contracts

### 4.1 CapturedObject (shelf + scene)

```json
{
  "id": "uuid-v4",
  "name": "optional",
  "capturedAt": "ISO8601",
  "resolution": 64,
  "boundingBoxSize": [0.2, 0.2, 0.2],
  "voxels": [{ "x": 12, "y": 30, "z": 8, "color": "#8a5a3c" }],
  "fractureGroups": [{ "groupId": 0, "voxelIndices": [0, 1, 2] }],
  "thumbnail": "data:image/png;base64,..."
}
```

- `voxels` = **sparse** occupied cells only.
- `fractureGroups` precomputed at carve (Voronoi k=4). Empty stub OK until M7 if needed, but prefer computing in worker from M2.

### 4.2 Capture frame record (in-memory during CAPTURING)

```js
{
  timestamp: number,   // ms since capture start
  azimuth: number,     // (elapsed / CAPTURE_DURATION_MS) * 360
  width: number,
  height: number,
  mask: Uint8Array,    // 0 or 255, length = w*h
  // imageData: ImageData or RGB buffer — in-memory for color pass; NOT full raw in localStorage
  // For localStorage.debugFrames: store mask as base64 or RLE + downscaled RGB if needed
}
```

### 4.3 Worker protocol

```js
// main → worker
{ type: 'carve', frames, intrinsics, resolution, bboxSize, workingDistance, fractureK }

// worker → main
{ type: 'progress', pct: 0..100 }
{ type: 'complete', voxels: [...], fractureGroups: [...] }
{ type: 'error', message: string }
```

### 4.4 localStorage keys

| Key | Format | Purpose |
|-----|--------|---------|
| `debugFrames` | JSON (serialized frames) | Offline carve harness / M1→M2 |

---

## 5. Capture state machine (exact UI copy)

| State | UI text | Behavior |
|-------|---------|----------|
| `IDLE` | "Point the camera at a plain, empty surface" | Average BG frames; advance after ~1s stable |
| `AWAITING_OBJECT` | "Now place your object in frame — hold it 25–35 cm from the camera" | Diff vs ref; wait large stable blob |
| `OBJECT_DETECTED` | "Got it. Rotate it slowly — keep going" | ~500ms then auto CAPTURING |
| `CAPTURING` | (progress ring 0–100% by elapsed time) | Sample every 150ms ≈80 frames / 12s |
| `PROCESSING` | "Reconstructing…" | Voxel carver worker |
| `READY` | "Done — grab it" | Object in scene, grabbable |

**Azimuth assumption (v1):** `azimuth = (elapsed / CAPTURE_DURATION_MS) * 360` — constant angular velocity, no turntable sensor.

**Transitions:**
```
IDLE → AWAITING_OBJECT → OBJECT_DETECTED → CAPTURING → PROCESSING → READY
READY → IDLE (key R / reset)
```

---

## 6. Target file tree

```
voxelgrab/
├── README.md                          [ ]
├── .gitignore                         [ ]
├── docs/
│   ├── SPEC.md                        [x]
│   ├── TODO.md                        [x] (this file)
│   ├── PLAN.md                        [ ]
│   ├── TOOL.md                        [ ]
│   └── DECISIONS.md                   [ ]
└── frontend/
    ├── index.html                     [x scaffold — replace layout]
    ├── package.json                   [x vite only — add deps]
    ├── vite.config.js                 [ ]
    ├── public/models/hand_landmarker.task  [ ]
    └── src/
        ├── main.js                    [x demo — replace]
        ├── style.css                  [x demo — replace]
        ├── lib/
        │   ├── constants.js           [ ]
        │   ├── camera.js              [ ]
        │   ├── color.js               [ ]
        │   ├── morphology.js          [ ]
        │   └── connectedComponents.js [ ]
        ├── capture/
        │   ├── CameraFeed.js          [ ]
        │   ├── BackgroundSubtraction.js [ ]
        │   ├── CaptureStateMachine.js [ ]
        │   └── MaskOverlay.js         [ ]
        ├── reconstruct/
        │   ├── VoxelCarver.js         [ ]
        │   ├── carve.worker.js        [ ]
        │   └── carveHarness.html      [ ]
        ├── scene/
        │   ├── SceneManager.js        [ ]
        │   ├── VoxelObject.js         [ ]
        │   ├── HandLandmarkerService.js [ ]
        │   ├── HandController.js      [ ]
        │   └── ThumbnailRenderer.js   [ ]
        ├── shelf/
        │   ├── shelfStore.js          [ ]
        │   └── ShelfPanel.js          [ ]
        └── detach/
            └── ProceduralFracture.js  [ ]
```

**Never create in v1:** `PartAwareFracture.js`, `backend/`, SAM, SfM, IndexedDB persistence, STL/OBJ export, VLM naming.

---

## 7. Checklist — Documentation package

- [x] **D0** Create `docs/` directory
- [x] **D1** Write `docs/SPEC.md` (full original spec)
- [x] **D2** Write `docs/TODO.md` (this master checklist)
- [x] **D3** Write `docs/PLAN.md` — operating rules, architecture, bootstrap, milestones 1–7 with acceptance, Resume here, risks
- [x] **D4** Write `docs/TOOL.md` — every module: Purpose, Called by, Depends on, Exports, Inputs, Outputs, Notes, Pitfalls, Acceptance; plus landmarks, worker protocol, localStorage
- [x] **D5** Write `docs/DECISIONS.md` with seed entries:
  - Vanilla JS + Vite (not React)
  - Shader edge darkening Option A for blue grid
  - Shelf move-not-duplicate
  - Open-palm (not pinch) for explode
  - No remote / no push by default
  - Plus runtime fixes (wasm URL, hand-lost debounce, camera forward axis)

---

## 8. Checklist — Bootstrap (before any milestone)

- [x] **B1** `cd frontend && npm install three @mediapipe/tasks-vision uuid`
- [x] **B2** Create `frontend/vite.config.js`:
  ```js
  import { defineConfig } from 'vite'
  export default defineConfig({ worker: { format: 'es' } })
  ```
- [x] **B3** Download model to `frontend/public/models/hand_landmarker.task`:
  ```
  https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/latest/hand_landmarker.task
  ```
- [x] **B4** Root `.gitignore`: `node_modules/`, `dist/`, `.env`, `.DS_Store`
- [x] **B5** Remove Vite demo cruft: `counter.js`, unused hero/demo wiring from `main.js`
- [x] **B6** Confirm `package.json` scripts: `dev`, `build`, `preview`
- [x] **B7** Log bootstrap choices in DECISIONS.md if any

---

## 9. Checklist — Shared lib (`frontend/src/lib/`)

- [x] **L1** `constants.js` — export every constant from §3
- [x] **L2** `color.js`
  - `rgbToLab(r,g,b)` — CIE Lab
  - `labDistance(a,b)` — Euclidean
  - `imageDataToLabBuffer(imageData)` optional helper
- [x] **L3** `morphology.js` — `erode(mask,w,h,kernel)`, `dilate(...)` on `Uint8Array` 0/255
- [x] **L4** `connectedComponents.js` — `largestComponent(mask,w,h) → { mask, area }` (4-connected)
- [x] **L5** `camera.js`
  - `createIntrinsics(w, h, fovHDeg = FOV_HORIZONTAL_DEG)`
  - `orbitCameraMatrix(azimuthDeg, distance = WORKING_DISTANCE_M)` — Y-up; azimuth 0° = camera at `(0,0,+d)` looking at origin
  - `projectWorldToImage(worldPos, cameraMatrix, intrinsics)` → `{u,v}` or null
  - `unprojectRay` / plane raycast helpers for hands

**Acceptance L:** Unit-smoke in console: Lab distance >0 for different colors; project origin voxel near image center for azimuth 0. — `npm test` passes 19/19.

---

## 10. Checklist — Milestone 1: Camera + segmentation

**Goal:** Live webcam, guided state machine, clean silhouette overlay.

- [x] **M1.1** `CameraFeed.js`
  - `getUserMedia({ video: { width: 640, height: 480, facingMode: 'user' } })`
  - `async init()`, `getVideoElement()`, `getFrame(): ImageData`, `destroy()`
  - Offscreen canvas for frame grab
- [x] **M1.2** `BackgroundSubtraction.js`
  - Accumulate/average `BG_STABLE_FRAMES` for reference
  - Per-pixel Lab distance vs reference, threshold `LAB_THRESHOLD`
  - Erode then dilate (`MORPH_KERNEL`)
  - Keep largest connected component
  - `computeMask(frame) → { mask: Uint8Array, area: number }`
- [x] **M1.3** `CaptureStateMachine.js`
  - States enum + exact UI copy from §5
  - `tick(frame, maskInfo)`, `onStateChange`, `getCapturedFrames()`, `reset()`
  - CAPTURING: every `FRAME_INTERVAL_MS`, store frame record with azimuth
  - Progress 0–100 from elapsed / `CAPTURE_DURATION_MS`
- [x] **M1.4** `MaskOverlay.js`
  - Semi-transparent green mask over video
  - Circular progress ring during CAPTURING
  - Toggle visibility (key `D` wired from main)
- [x] **M1.5** Layout shell in `index.html` + `style.css`
  - Left video panel, right scene canvas placeholder, shelf strip
  - Prompt text element for state copy
- [x] **M1.6** Debug: on CAPTURING complete, write serializable frames to `localStorage.debugFrames`
- [x] **M1.7** Key `R` resets FSM

**Acceptance M1:** Real mug/block on plain background → green overlay tight silhouette, low speckle. Frames in localStorage.

**Do not start M2 until M1 acceptance is met (or offline synthetic masks are available for carve harness).**

---

## 11. Checklist — Milestone 2: Voxel carving

**Goal:** Recognizable sparse voxel model from multi-view silhouettes in a Web Worker.

- [x] **M2.1** `carve.worker.js`
  ```
  grid = Uint8Array(res^3).fill(1)
  for each frame f:
    for each voxel i where grid[i]==1:
      worldPos = indexToWorld(i, res, bbox)
      UV = project(worldPos, orbitCamera(workingDistance, f.azimuth), intrinsics)
      if OOB or mask[UV]==0: grid[i]=0
  // color pass on survivors (average RGB near silhouette if possible)
  // Voronoi fracture groups k=FRACTURE_GROUPS
  postMessage complete
  ```
  - Early-exit on carved voxels
  - Target wall-clock **&lt;5s**; if slow drop to 48³ and log DECISIONS
- [x] **M2.2** `VoxelCarver.js` — spawn worker, `carve(frames, onProgress): Promise<CapturedObject>` (id via uuid, timestamp, schema §4.1)
- [x] **M2.3** `carveHarness.html` — load `debugFrames`, run carve, log voxel count + bbox extents to console; also run synthetic cube test
- [x] **M2.4** Wire PROCESSING state to carver (can be stubbed until M3 for display)

**Acceptance M2:** Mug/block shape recognizable from multi-angle voxel extents; harness prints non-zero sparse voxels.

---

## 12. Checklist — Milestone 3: Three.js rendering

**Goal:** Blue-grid InstancedMesh, orbit in debug.

- [x] **M3.1** `SceneManager.js`
  - WebGLRenderer, PerspectiveCamera at `(0,0,1)` looking origin
  - Ambient + directional light
  - `addObject` / `removeObject` / `render` loop
  - OrbitControls **only** if `?debug=1`
- [x] **M3.2** `VoxelObject.js`
  - `InstancedMesh(BoxGeometry(1,1,1), material, count)`
  - Per-instance matrix from grid coords × (bbox/resolution)
  - Per-instance color from voxel RGB
  - **Grid look Option A:** ShaderMaterial with edge darkening; edge tint `#1a4a8a`
  - `setPosition`, `setScale`, `setRotation`, `getBoundingSphere`, `dispose`, `cloneForFragment(voxels)`
- [x] **M3.3** Spawn at `DEFAULT_SPAWN_POS` after carve
- [x] **M3.4** Hardcoded test voxels path for isolation debug

**Acceptance M3:** Cubes visible with blue edges; mouse orbit works with `?debug=1`.

---

## 13. Checklist — Milestone 4: Hand grab / move

**Goal:** One-hand pinch grabs and moves object at ~24–30fps.

- [x] **M4.1** `HandLandmarkerService.js`
  - `@mediapipe/tasks-vision` HandLandmarker
  - Model: `/models/hand_landmarker.task`
  - `runningMode: 'VIDEO'`, `numHands: 2`
  - Shared `HTMLVideoElement` with capture
  - Cap detect rate to `HAND_TRACKING_FPS` (24)
- [x] **M4.2** `HandController.js` (grab/move portion)
  - `handSize = dist(lm[0], lm[9])`
  - `isPinching = dist(lm[4], lm[8]) / handSize < PINCH_RATIO`
  - `handWorldPos = raycast landmark[9] to plane z = INTERACTION_PLANE_Z`
  - Grab if near object sphere radius `scale * 0.6`
  - Move while pinching; release on open or landmarks lost &gt; `HAND_LOST_MS` (debounce fixed after smoke test)
- [x] **M4.3** Disable orbit while interacting (non-debug or always during grab)

**MediaPipe landmarks used:**

| Index | Name | Use |
|-------|------|-----|
| 0 | WRIST | hand size, wrist vector |
| 4 | THUMB_TIP | pinch, open palm |
| 8 | INDEX_TIP | pinch |
| 9 | MIDDLE_MCP | palm center / raycast |
| 12,16,20 | other tips | open palm |

**Acceptance M4:** Pinch → move smooth → release clean; no stuck ghost grab.

---

## 14. Checklist — Milestone 5: Resize + rotate

- [x] **M5.1** Two-hand pinch on same object → `scale *= currSep / prevSep`, clamp `[SCALE_MIN, SCALE_MAX]`
- [x] **M5.2** Single-hand grab → wrist vector `(lm[9]-lm[0])` delta → `rotation.y`
- [x] **M5.3** Priority: **two-hand resize overrides rotate**

**Acceptance M5:** Enlarge/shrink and yaw rotate without gesture fighting.

---

## 15. Checklist — Milestone 6: Shelf

- [x] **M6.1** `shelfStore.js` — in-memory pub/sub: `subscribe`, `store`, `retrieve`, `getItems`, `isInShelfZone(screenX, screenY)` (right `SHELF_SCREEN_WIDTH_RATIO` of viewport)
- [x] **M6.2** `ThumbnailRenderer.js` — offscreen Three.js render → `data:image/png;base64`
- [x] **M6.3** `ShelfPanel.js` — DOM list of thumbnails; click → `onRetrieve`
- [x] **M6.4** On release in shelf zone: **move** object out of scene into store (not duplicate)
- [x] **M6.5** Retrieve → respawn at `DEFAULT_SPAWN_POS`, grabbable
- [x] **M6.6** Multiple objects coexist in scene and shelf

**Acceptance M6:** Capture two objects, store both, retrieve either, both grabbable.

---

## 16. Checklist — Milestone 7: Procedural fracture

- [x] **M7.1** `ProceduralFracture.js`
  - `computeFractureGroups(voxels, k=FRACTURE_GROUPS)` Voronoi seeds (also in worker preferred)
  - `detectOpenPalm(landmarks)` — tips extended vs wrist; **not** pinch
  - `explode(voxelObject, groups, sceneManager)` — 500ms ease-out cubic, distance `EXPLODE_DISTANCE` along fragment centroid − object centroid
  - Replace whole object with N independent `VoxelObject` fragments
- [x] **M7.2** Wire `HandController.onExplodeRequest`
- [x] **M7.3** UI/README note: geometric split, not semantic parts

**Acceptance M7:** Open palm on object → ~4 chunks separate → each pinch-grabbable.

---

## 17. Checklist — Wire main + polish

- [x] **W1** Replace `frontend/src/main.js` orchestration:
  1. Init CameraFeed + BG + FSM + MaskOverlay (left)
  2. Init SceneManager (right canvas)
  3. Init HandLandmarkerService + HandController
  4. Init shelfStore + ShelfPanel
  5. Each frame: FSM tick; when CAPTURING done → PROCESSING → VoxelCarver → VoxelObject → READY
  6. Hand update loop; shelf release detection; explode
- [x] **W2** Keys: `D` mask toggle, `R` reset capture
- [x] **W3** `?debug=1` → FPS, voxel count, orbit, optional landmark dots
- [x] **W4** Webcam permission error UI (HTTPS/localhost hint)
- [x] **W5** `README.md` — install, `npm run dev`, usage, v1 limits, geometric fracture note
- [x] **W6** `npm run build` succeeds with no errors
- [x] **W7** Update this TODO status tables to reflect completion

---

## 18. Definition of Done (v1) — SPEC §11

All must be true before any v2 work:

- [ ] Guided capture (rotate ~360° with pacing) → recognizable voxels in a few seconds
- [ ] Renders as blue-tinted **grid of cubes**, not smooth mesh
- [ ] One-hand pinch grab/move real-time
- [ ] Two-hand pinch resize
- [ ] Shelf store with thumbnail + retrieve
- [ ] Multiple objects in scene + shelf without interference
- [ ] Distinct open-palm gesture → explode into independent fragments
- [ ] Chrome + webcam only; no backend

---

## 19. v2 boundary — DO NOT BUILD

- [ ] ~~PartAwareFracture / SAM 3~~
- [ ] ~~SfM pose refinement~~
- [ ] ~~backend/ FastAPI~~
- [ ] ~~IndexedDB / cross-device shelf~~
- [ ] ~~STL/OBJ export~~
- [ ] ~~VLM auto-name~~

---

## 20. Risk register

| Risk | Symptom | Fix |
|------|---------|-----|
| Webcam denied | Black video | Error UI; require localhost or HTTPS |
| Noisy mask | Speckle | Tune `LAB_THRESHOLD`; larger morph kernel; log DECISIONS |
| Carve &gt;5s | Long PROCESSING | Drop resolution 64→48; log DECISIONS |
| Hand jank | Low FPS | Decouple hand detect to 24fps |
| Grab stuck | Follows ghost | Enforce `HAND_LOST_MS` release |
| Worker import fail | Carve never starts | `vite.config.js` `worker.format: 'es'` |
| Model 404 | No hands | Verify `public/models/hand_landmarker.task` |
| Uneven rotation | Distorted shape | Progress ring pacing; accept v1 limit |
| Reflective/thin objects | Bad carve | Out of scope; don't crash |

---

## 21. Debug tooling

| Tool | Purpose |
|------|---------|
| `?debug=1` | FPS, counts, OrbitControls, extra overlays |
| Key `D` | Toggle mask overlay |
| Key `R` | Reset capture FSM |
| `localStorage.debugFrames` | Replay carve offline |
| `carveHarness.html` | M2 isolation without full UI |
| Console `[VoxelGrab]` | Stage timings |

---

## 22. Suggested implementation order (tick as you go)

1. [x] SPEC.md  
2. [x] TODO.md (this file)  
3. [x] PLAN.md + TOOL.md + DECISIONS.md
4. [x] Bootstrap (B1–B7)
5. [x] Shared lib (L1–L5)
6. [x] Milestone 1
7. [x] Milestone 2
8. [x] Milestone 3
9. [x] Milestone 4
10. [x] Milestone 5
11. [x] Milestone 6
12. [x] Milestone 7
13. [x] Wire main + README + build
14. [ ] Check all Definition of Done boxes — **requires manual webcam testing**

---

## 23. Progress log

| Date | Agent | Note |
|------|-------|------|
| 2026-07-27 | Cursor | Vite scaffold commit `2ead438`; wrote `docs/SPEC.md`, `docs/PLAN.md`, `docs/TOOL.md`, `docs/DECISIONS.md`; implemented `src/lib/*`, `src/capture/*`, `src/reconstruct/*`, `src/scene/*`, `src/shelf/*`, `src/detach/*` modules |
| 2026-07-27 | Cursor | Vite scaffold commit `2ead438`; wrote `docs/SPEC.md`, `docs/PLAN.md`, `docs/TOOL.md`, `docs/DECISIONS.md`; implemented `src/lib/*`, `src/capture/*`, `src/reconstruct/*`, `src/scene/*`, `src/shelf/*`, `src/detach/*` modules |
| 2026-07-27 | OpenCode (continuation) | Wired `frontend/index.html`, `frontend/src/style.css`, `frontend/src/main.js`; created root `README.md`; added `frontend/scripts/smoke.mjs` (19/19 pass) and synthetic cube test in `carveHarness.html`; fixed reversed camera forward axis in `src/lib/camera.js` and `src/reconstruct/carve.worker.js`; fixed `HandController` hand-lost debounce; pinned MediaPipe wasm URL to 0.10.35; `npm run build` succeeds. Manual webcam DoD verification remains. |
| 2026-07-27 | OpenCode (P9 UX revision) | Camera-first full-screen mirrored layout, floating 3D stage, bottom subtitle, blue scan tint, 4-arc rotation guidance, auto+manual ROI body exclusion, grid-edge toggle, Library panel with delete buttons, mirror-correct hand raycast; smoke tests 25/25 pass; README/DECISIONS updated. |
| 2026-07-28 | OpenCode (P10/v1.5 upgrade) | Replaced background subtraction with YOLO11n-seg + ONNX Runtime Web detection; added HandSubtractor (convex hull + dilation from MediaPipe landmarks); rewrote CaptureStateMachine for detection-driven flow; updated main.js wiring; smoke tests 32/32 pass; build succeeds. |

---

## 24. Resume here (current tip)

v1.5 upgrade complete. Primary path is now YOLO11n-seg detection + hand subtraction + voxel carving (legacy BG-sub remains as fallback).

**Remaining v1.5 items requiring a browser/webcam:**

- Smoke test: verify YOLO model loads and runs inference on a real webcam frame.
- Smoke test: verify hand subtraction subtracts hand pixels from the object mask.
- Smoke test: verify the capture → carve → render → grab loop end-to-end.
- Tune constants (`YOLO_CONF_THRESHOLD`, `HAND_MASK_DILATE_KERNEL`, etc.) based on real-world capture quality.

**Acceptance checklist (from ADVTODO.md):**

1. [ ] App opens to clean camera-first layout with no split-screen clutter.
2. [ ] Moving the user's hand right moves right on screen, like a mirror.
3. [ ] Detector locks onto one real object and shows its class label and confidence.
4. [ ] Scan box only covers the chosen object region, not the full body.
5. [ ] Object mask stays object-only after hand subtraction.
6. [ ] Capture stage does not carve the user's body or face into the scan.
7. [ ] Reconstructed result appears as floating voxel object with blue grid aesthetic.
8. [ ] Hands can grab, move, resize, rotate, store, retrieve, and explode the voxel object.
9. [ ] Shelf/library continues to work with multiple stored objects.
10. [ ] Build stays browser-only for v1.5, with no backend required for main path.

**If you resume without a webcam:** run `npm test` and `npm run build` as sanity checks.
