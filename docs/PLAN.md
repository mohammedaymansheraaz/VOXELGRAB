# VoxelGrab — Implementation Plan

Master implementation guide for v1. Companion files: `SPEC.md` (requirements), `TOOL.md` (module APIs), `TODO.md` (checklist), `DECISIONS.md` (log).

---

## A. Agent operating rules

1. Work milestones **in strict order** (1→7, then wire-main). Do not start N+1 until N’s acceptance test passes.
2. Where the spec gives a default (library, threshold, gesture), **use it** — do not ask the user.
3. Judgment calls → one line in `docs/DECISIONS.md`: `YYYY-MM-DD — [decision] — [why]`.
4. **v2 is out of scope** until Definition of Done (Section H) is fully met.
5. Test each stage in isolation before wiring to the next.
6. Use **vanilla JS + Vite** (not React).
7. Do not substitute NeRF / Gaussian / smooth-mesh pipelines for voxel carving.
8. Do not edit `.cursor/plans/*.plan.md`.
9. Console prefix: `[VoxelGrab]`.

---

## B. Concept

Browser webcam tool: user rotates an object → silhouette-based **voxel carving** → blue-grid 3D model → hand-tracked grab / move / resize / shelf / explode. The voxel look is the algorithm’s natural output, not a post-style on a mesh scan.

---

## C. Architecture

```mermaid
flowchart TB
  subgraph capture [CaptureLayer]
    Webcam[CameraFeed]
    BGSub[BackgroundSubtraction]
    FSM[CaptureStateMachine]
  end
  subgraph reconstruct [Reconstruction]
    Carver[VoxelCarver]
    Worker[carve.worker.js]
  end
  subgraph render [InteractionScene]
    Scene[SceneManager]
    Voxel[VoxelObject]
    Hands[HandController]
  end
  subgraph ui [UILayer]
    Shelf[ShelfPanel]
    Fracture[ProceduralFracture]
  end
  Webcam --> BGSub
  FSM --> Webcam
  BGSub -->|"~80 frames + masks"| Carver
  Carver --> Worker
  Worker --> Voxel
  Voxel --> Scene
  Hands --> Scene
  Voxel --> Shelf
  Fracture --> Voxel
```

**UI layout:** Left ~40% webcam + capture overlay; right ~60% Three.js scene; shelf fixed on right edge (~15% width).

---

## D. Target repo structure

```
voxelgrab/
├── README.md
├── .gitignore
├── docs/          SPEC, PLAN, TOOL, TODO, DECISIONS
└── frontend/
    ├── index.html, package.json, vite.config.js
    ├── public/models/hand_landmarker.task
    └── src/
        ├── main.js, style.css
        ├── lib/          constants, camera, color, morphology, connectedComponents
        ├── capture/      CameraFeed, BackgroundSubtraction, CaptureStateMachine, MaskOverlay
        ├── reconstruct/  VoxelCarver, carve.worker, carveHarness.html
        ├── scene/        SceneManager, VoxelObject, HandLandmarkerService, HandController, ThumbnailRenderer
        ├── shelf/        shelfStore, ShelfPanel
        └── detach/       ProceduralFracture
```

---

## E. Bootstrap (before Milestone 1)

1. `cd frontend && npm install three @mediapipe/tasks-vision uuid`
2. `vite.config.js` with `worker: { format: 'es' }`
3. Download HandLandmarker float16 model → `public/models/hand_landmarker.task`
4. Root `.gitignore`: `node_modules/`, `dist/`, `.env`
5. Remove Vite demo (`counter.js`, demo main content)
6. Log decisions in DECISIONS.md

---

## F. Shared constants

See `docs/TODO.md` §3 — all live in `lib/constants.js`. Critical defaults:

| Name | Value |
|------|-------|
| Capture | 12s, 150ms interval (~80 frames) |
| Segmentation | Lab threshold 25, morph 3, min blob 5000px |
| Carve | 64³, bbox 0.2m, working distance 0.30m, FOV 65° |
| Hands | pinch ratio 0.35, lost 200ms, scale 0.2–3.0, 24fps |
| Fracture | k=4, 500ms, 0.05m |
| Scene | plane z=0, spawn `[0,0,-0.5]`, shelf 15% |

---

## G. Milestones

### Milestone 1 — Camera + segmentation

**Goal:** Guided capture UI + clean silhouette overlay.

**Files:** `CameraFeed.js`, `BackgroundSubtraction.js`, `CaptureStateMachine.js`, `MaskOverlay.js`

**States & copy:** IDLE → AWAITING_OBJECT → OBJECT_DETECTED → CAPTURING → PROCESSING → READY (exact strings in TODO §5).

**Algorithm:** Average empty BG → Lab distance mask → erode/dilate → largest component. CAPTURING stores frames with `azimuth = (t/duration)*360`.

**Acceptance:** Mug on plain wall → green mask overlay (key `D`); frames in `localStorage.debugFrames`.

**Debug:** `D` toggle mask, `R` reset.

### Milestone 2 — Voxel carving

**Goal:** Sparse voxels from multi-view silhouettes in a worker.

**Files:** `carve.worker.js`, `VoxelCarver.js`, `carveHarness.html`

**Algorithm:** Start full 64³ occupied; for each frame project each live voxel; carve if outside mask; color survivors; Voronoi k=4 groups.

**Camera orbit:** XZ circle, Y-up, azimuth 0° at `(0,0,+WORKING_DISTANCE_M)` looking at origin.

**Acceptance:** Harness loads debug frames; recognizable shape; &lt;5s (else 48³ + DECISIONS).

### Milestone 3 — Three.js rendering

**Goal:** Blue-grid InstancedMesh.

**Files:** `SceneManager.js`, `VoxelObject.js`

**Look:** Shader edge darkening, edge tint `#1a4a8a`. Camera `(0,0,1)`. OrbitControls only with `?debug=1`.

**Acceptance:** Test voxels as blue-edged cubes; orbit in debug.

### Milestone 4 — Hand grab/move

**Files:** `HandLandmarkerService.js`, `HandController.js`

**Pinch:** `dist(4,8)/dist(0,9) < 0.35`. World pos: raycast lm9 → plane z=0. Grab radius `scale*0.6`. Lost &gt;200ms → release.

**Acceptance:** Smooth pinch-move-release at 24–30fps.

### Milestone 5 — Resize + rotate

- Two-hand pinch → uniform scale by separation ratio, clamp [0.2, 3]
- Single-hand → wrist yaw from `(9)-(0)`
- Two-hand **overrides** rotate

**Acceptance:** Both work without fighting.

### Milestone 6 — Shelf

**Files:** `shelfStore.js`, `ShelfPanel.js`, `ThumbnailRenderer.js`

Screen-space right 15%. Release in zone → **move** to shelf with thumbnail. Click → respawn at default position. Schema = SPEC §6.

**Acceptance:** Two objects store/retrieve; both grabbable.

### Milestone 7 — Procedural fracture

**File:** `ProceduralFracture.js`

Voronoi k=4 at carve. Trigger: **open palm** (not pinch). Explode 500ms ease-out, 0.05m. Fragments become independent VoxelObjects.

**Acceptance:** Open palm → 4 grabbable chunks.

### Wire-main

`main.js` order: capture stack → on complete carve → scene object → hands always → shelf/explode. Debug: `?debug=1`, `D`, `R`.

---

## H. Definition of Done (v1)

From SPEC §11 — all eight items in `docs/TODO.md` §18 must pass. No v2 until then.

### v2 boundary (do not build)

`PartAwareFracture`, `backend/`, SAM 3, SfM, IndexedDB, STL/OBJ, VLM naming.

---

## I. Resume here

1. Read `TODO.md`, this PLAN, `TOOL.md`, `SPEC.md`.
2. Complete bootstrap (Section E).
3. Implement lib → M1 → … → M7 → wire → README.
4. Tick boxes in `TODO.md`; append progress log.
5. Do not push unless user requests (no remote).

---

## Risk register

| Risk | Fix |
|------|-----|
| Webcam denied | Error UI; localhost/HTTPS |
| Noisy mask | Tune LAB_THRESHOLD / morph |
| Carve slow | 48³ + log |
| Hand jank | 24fps detect loop |
| Grab stuck | HAND_LOST_MS |
| Worker fail | vite worker.format es |
| Model 404 | public/models path |
