# VoxelGrab — Build Specification

Working title: VoxelGrab. Rename freely — nothing in the code should hardcode this name in a way that matters.

## 0. Instructions for the building agent

You are an autonomous coding agent. This document is your complete task brief — read it fully before writing any code. Operating rules:

- Work through the milestones in Section 8 in order. Do not start milestone N+1 until milestone N's acceptance check passes.
- Where this spec gives you a concrete default (library, threshold, resolution, gesture mapping), use it. Don't stop to ask which option to pick.
- Where you have to make a judgment call this spec doesn't cover, make the call, keep moving, and write one line explaining what you chose and why to `docs/DECISIONS.md`. Create that file if it doesn't exist.
- Do not ask the user clarifying questions unless you are fully blocked (e.g. a required credential is missing). Prefer a reasonable assumption plus a decision-log entry over stopping.
- Build v1 (Section 2) completely and get it fully working before touching anything in the v2/stretch section. v2 is explicitly out of scope until v1's Definition of Done (Section 11) is met.
- Test each stage in isolation before wiring it to the next one — this pipeline has several stages that are individually easy to get subtly wrong (silhouette masks, voxel carving, hand-to-3D-space mapping). Section 8 tells you what "working" looks like at each checkpoint.

## 1. Concept

A browser-based tool, webcam only, no special hardware. The user holds an everyday object in front of the camera and rotates it. The app captures that rotation, reconstructs the object as a 3D voxel model (a grid of cubes — a "blue grid" wireframe look, not a smooth mesh), and drops it into an AR-style interaction space in front of the user. From there, the user manipulates the reconstructed object with bare-hand gestures tracked through the webcam:

- Grab and move it — pinch to grab, move your hand, the object follows.
- Resize it — two-hand pinch, spread apart to enlarge, bring together to shrink.
- Store it — drag it into a sidebar "shelf," pull it back out later.
- Take it apart — touch it to trigger an explode/detach animation that breaks it into separable pieces.

The voxel/grid aesthetic isn't a stylistic simplification layered on top of a "real" 3D scan — it's the direct, natural output of the reconstruction algorithm used (voxel carving, see 5.3). This matters for the agent building it: don't substitute a smooth-mesh photogrammetry pipeline (e.g. full NeRF/Gaussian splatting) for the reconstruction step. It's the wrong tool here — slower, harder to get working in a week, and it throws away the exact look this project is going for.

## 2. Scope

### v1 — build this first, build it completely

- Object capture via guided rotation (Section 5.1)
- Silhouette extraction via background subtraction (Section 5.2)
- Voxel carving reconstruction (Section 5.3)
- Three.js rendering of the voxel model (Section 5.4)
- Hand-tracked grab / move / resize (Section 5.5)
- Shelf sidebar — store and retrieve captured objects (Section 5.6)
- Detach/explode via procedural fracture — geometric split, not semantic parts (Section 5.7, v1 approach)

### v2 — do not start until v1 is fully working end to end

- Semantic part-aware detach (a pen's cap detaches as "cap," not an arbitrary chunk) using multi-view segmentation
- Structure-from-motion pose refinement instead of the constant-angular-velocity assumption, for better reconstruction accuracy on imperfect rotations
- Persistent cross-session/cross-device storage of shelf objects (small backend + database)
- Optional: auto-generate a name/short description for each captured object using a vision-language model call
- Optional: export a captured voxel model to STL/OBJ

### Explicitly out of scope, don't attempt

- Transparent, reflective, or very thin/wiry objects (glass, mirrors, wire frames) — silhouette-based reconstruction fundamentally doesn't work well on these. Not a v1 or v2 goal.
- Multi-object simultaneous capture (one object in frame per capture session)
- Mobile/touch-device support — this is a desktop-webcam project

## 3. Pipeline overview

`[Capture] → [Segment] → [Voxel Carve] → [Render + Hand Interaction] → [Shelf] ⇄ [Detach]`

Five stages, all client-side in the browser for v1. No backend is required for v1 — MediaPipe hand tracking, the carving computation, and Three.js rendering all run in-browser. A backend only enters the picture in v2, and only for the semantic-segmentation stretch goal (Section 12).

## 4. Tech stack

| Layer | Choice | Why |
|-------|--------|-----|
| Bundler/dev server | Vite | Fast iteration, minimal config |
| UI framework | React (or vanilla JS + Three.js if the agent prefers — React is only needed for the shelf panel state, not the 3D scene) | Simple state management for shelf inventory |
| Hand tracking | @mediapipe/tasks-vision — HandLandmarker | Current MediaPipe API (the older @mediapipe/hands package is deprecated); runs in-browser via WASM, ~21 landmarks per hand |
| 3D rendering | three (Three.js), InstancedMesh for voxels | Instancing is essential — a single voxel object can be thousands of cubes; individual meshes per cube will tank frame rate |
| Silhouette extraction | Plain Canvas 2D pixel-diff background subtraction (no ML model) for v1 | Fast, real-time, zero model-loading overhead, good enough given a controlled capture setup |
| Voxel carving compute | Plain JS in a Web Worker (Section 5.3) | Keeps the ~5-second reconstruction pass off the main thread so the UI doesn't freeze |
| v2 segmentation | SAM 3 (via hosted API or self-hosted), FastAPI backend | Only needed for v2 part-aware detach — too heavy to run client-side in real time |

## 5. Stage-by-stage specification

### 5.1 Capture

UI state machine — use this exact copy (or close to it), it matters for the flow to feel guided rather than confusing:

- **IDLE:** "Point the camera at a plain, empty surface" — app is capturing a clean background reference (see 5.2). Auto-advances after ~1 second of a stable frame.
- **AWAITING_OBJECT:** "Now place your object in frame" — app is running frame-diff against the background reference, waiting for a sufficiently large stable foreground blob.
- **OBJECT_DETECTED:** "Got it. Rotate it slowly — keep going" — begin capture. Show a circular progress ring (0–100%) tied to elapsed time, not to any rotation sensor (there isn't one).
- **CAPTURING** (12-second window, default): sample a frame every ~150ms (≈80 frames total). Update the progress ring each frame.
- **PROCESSING:** "Reconstructing…" — hand off to the voxel carver (5.3), show an indeterminate spinner. This should take a few seconds, not longer — see performance targets (Section 10).
- **READY:** "Done — grab it" — the voxel object appears in the interaction scene, grabbable immediately.

**Rotation assumption (v1):** the user is not on a mechanical turntable — they're rotating the object by hand. There's no ground-truth angle sensor. v1 assumes constant angular velocity: frame i's azimuth angle = (elapsed_time_i / total_capture_duration) × 360°. This is an approximation, not a measurement — it will be somewhat wrong if the user rotates unevenly, and that's an accepted v1 limitation (see Section 9). The on-screen progress ring exists specifically to help the user pace themselves evenly, which reduces the error in practice.

**Camera model:** approximate pinhole camera intrinsics from a typical webcam field of view (~60–70° horizontal). Instruct the user (in the UI copy) to hold the object roughly 25–35cm from the camera — this fixes the assumed working distance well enough for v1 without a calibration step.

### 5.2 Segmentation (silhouette extraction)

Do not reach for a neural segmentation model for v1 — it's unnecessary complexity and latency for a controlled capture setup. Use background subtraction:

1. During IDLE, capture and average a handful of frames of the empty background as a reference image.
2. For every captured frame during CAPTURING, compute per-pixel color distance (e.g. Euclidean distance in RGB, or better, in a perceptual space like Lab) between that frame and the reference.
3. Threshold the distance map to a binary mask (tune the threshold empirically — start around a distance that separates clearly-different colors but ignores webcam sensor noise).
4. Clean the mask with morphological erosion then dilation (removes speckle noise, fills small holes) using a small kernel (3×3 or 5×5).
5. Keep only the largest connected component — this is the object silhouette.

This entire step is cheap enough to run per-frame in real time on the main thread; no worker needed here.

**v2 fallback** (only if background subtraction proves too fragile on messy/moving backgrounds): a lightweight TensorFlow.js segmentation model, or a backend call to SAM for cleaner masks. Don't build this preemptively — only if v1's simple approach demonstrably fails in testing.

### 5.3 Voxel carving (reconstruction)

This is the core algorithm and the reason the output looks like a grid of cubes rather than a smooth scan.

**Concept:** define a 3D grid of voxels (a cube of cubes) around the assumed object location. For each captured frame, you know (a) the silhouette mask from 5.2 and (b) the assumed camera azimuth angle from 5.1. Project every voxel's center point into that frame's 2D image space using the pinhole camera model. If the projected point falls outside the silhouette mask, that voxel cannot be part of the object — carve it away. A voxel survives only if it projects inside the silhouette in every single frame. After processing all ~80 frames, what remains is the object's shape.

Reference pseudocode (adapt, don't copy verbatim):

```
resolution = 64  // 64x64x64 grid — see Section 10 for why
grid = new Uint8Array(resolution ** 3).fill(1)  // 1 = occupied, start assuming everything is object

for each frame f in capturedFrames:
  for each voxel v in grid where grid[v] === 1:
    worldPos = voxelIndexToWorldPosition(v, resolution, boundingBoxSize)
    imagePos = projectToCamera(worldPos, f.assumedAzimuth, cameraIntrinsics)
    if not insideMask(imagePos, f.silhouetteMask):
      grid[v] = 0  // carve it away

occupiedVoxels = extractOccupied(grid)  // sparse list, most of the grid will be empty
```

Run this in a Web Worker — at 64³ (~262k voxels) × ~80 frames, that's on the order of tens of millions of point-in-mask tests. This is fast (well under the target processing time) on the main thread too, but keeping it off the main thread avoids any UI jank during the "Reconstructing…" state regardless.

**Color:** for each surviving voxel, sample an approximate color by averaging the pixel color at its projected location across the frames where it was visible (near the silhouette boundary, not deep inside it, to avoid sampling occluded/wrong colors). Store one color per voxel.

### 5.4 Rendering & scene setup

- Use a single `THREE.InstancedMesh` with a `BoxGeometry` for all voxels of a given object — set each instance's transform matrix to its grid position and its instance color to the sampled voxel color. This is essential for performance; do not create one Mesh per voxel.
- For the "grid" look: add thin dark edges to each cube (`THREE.EdgesGeometry` + `LineSegments`, or a wireframe overlay pass) so individual voxels read clearly rather than blurring into a solid blob. A subtle blue tint on the edges reinforces the intended aesthetic.
- Scene has one interaction zone in front of the virtual camera where grabbed/placed objects live, and a separate fixed-position shelf region (Section 5.6).

### 5.5 Hand-tracked interaction

Use HandLandmarker from @mediapipe/tasks-vision, running against the live webcam feed, targeting 24–30fps.

**Pinch/grab detection:** compute the distance between the thumb tip (landmark 4) and index fingertip (landmark 8). Below an empirically-tuned threshold (relative to hand size, not an absolute pixel distance, so it works at different distances from camera) = pinching.

**Mapping 2D hand position to 3D world space:** the hand landmarks come out in normalized 2D image coordinates. Raycast from the virtual camera through that 2D point into the 3D scene, intersecting a fixed depth plane positioned at the interaction zone's default distance. This gives you a usable 3D position without needing real depth sensing.

Reference pseudocode:

```
onEachFrame(handLandmarks):
  pinchDistance = distance(landmarks[4], landmarks[8])
  isPinching = pinchDistance < pinchThreshold(handSize)
  handWorldPos = raycastToPlane(landmarks[9], camera, interactionPlane)  // 9 = middle finger MCP, stable palm-center proxy

  if isPinching and not currentlyGrabbing:
    target = findObjectNear(handWorldPos)
    if target: attachToHand(target, handWorldPos)

  if isPinching and currentlyGrabbing:
    updateGrabbedObjectPosition(handWorldPos)

  if not isPinching and currentlyGrabbing:
    releaseObject()
```

**Resize:** when both hands are pinching and both are attached to the same object, map the change in distance between the two pinch points frame-to-frame to a uniform scale multiplier on the object.

**Rotate:** map wrist orientation (vector from landmark 0 to landmark 9) to the grabbed object's yaw while it's held.

**Occlusion handling:** if hand landmarks are lost (hand leaves frame, or is occluded) for more than ~200ms while grabbing, release the object at its last known position rather than leaving it stuck to a stale hand position.

### 5.6 Shelf (inventory sidebar)

A fixed UI region (can be a literal HTML/CSS overlay panel, simplest to build) listing thumbnails of previously captured objects.

- **Storing** an object: when a grabbed object is moved into the shelf's screen-space region and released, remove it from the interaction scene and add a thumbnail (render the voxel object to an offscreen canvas once, at capture time, for the thumbnail image) to the shelf list. Keep the object's data (Section 6 schema) in memory/state.
- **Retrieving** an object: clicking/dragging a shelf thumbnail respawns that object's voxel instance in the interaction zone, immediately grabbable.

v1 storage is in-memory (React state or equivalent) — it doesn't need to survive a page reload. Cross-session persistence (IndexedDB or a backend) is a v2 item, not required for v1's Definition of Done.

### 5.7 Detach / explode

**v1 approach — procedural fracture, not semantic parts:**

When an object is captured, precompute a fracture plan: cluster its occupied voxels into 3–6 spatial groups (simplest approach: pick 3–6 random seed points within the voxel bounding box and assign every voxel to its nearest seed — a basic Voronoi-style split. K-means with a small fixed k also works and is barely more code).

Store this grouping alongside the voxel data.

**Trigger:** an open-palm push or a dedicated pinch-and-pull gesture directed at the object (pick whichever is easier to distinguish reliably from the grab gesture — don't reuse the grab pinch for this, it needs to be a clearly different gesture so the two don't get confused).

**On trigger:** animate each fragment group translating outward along the vector from the object's overall centroid to that fragment's own centroid, with a simple ease-out tween (no physics engine needed — a tweened translation over ~500ms reads perfectly well).

After the explode animation completes, each fragment becomes independently grabbable (same interaction logic as 5.5, just applied per-fragment instead of per-whole-object).

Be upfront in the UI/README that this is a geometric split, not "the cap detaches from the pen specifically" — that distinction is the v2 goal below.

**v2 approach — semantic part-aware detach** (do not build until v1 is complete):

Instead of random spatial clustering, use SAM 3 run across the captured multi-view frames to get 2D part-level masks per frame (e.g., a pen's cap and body will typically segment as distinct regions if they're visually distinguishable — different color, texture, or a visible seam). Cross-reference part masks across views (consistent part ID tracking across frames — the simplest approach is matching by mask overlap/IoU between adjacent frames, tracking each part through the rotation) and extend the voxel carving step (5.3) to carve N separate part-volumes instead of one whole-object volume, using each part's own mask sequence. This requires a backend call (SAM 3 is too heavy to run client-side in real time) — see Section 12.

## 6. Data contracts

Captured object schema (this is what gets stored per shelf item and passed between stages):

```json
{
  "id": "uuid-v4",
  "name": "optional string, user-provided or auto-labeled in v2",
  "capturedAt": "ISO 8601 timestamp",
  "resolution": 64,
  "boundingBoxSize": [0.2, 0.2, 0.2],
  "voxels": [
    { "x": 12, "y": 30, "z": 8, "color": "#8a5a3c" }
  ],
  "fractureGroups": [
    { "groupId": 0, "voxelIndices": [0, 1, 2] },
    { "groupId": 1, "voxelIndices": [3, 4] }
  ],
  "thumbnail": "data:image/png;base64,..."
}
```

`voxels` is a sparse list — only occupied cells, not the full grid. `fractureGroups` is precomputed at capture time per Section 5.7 v1. In v2, this same field structure holds semantic parts instead of arbitrary geometric groups — the rest of the pipeline downstream (rendering, shelf, detach animation) doesn't need to know or care which kind of grouping produced it.

## 7. Repo structure

```
voxelgrab/
├── README.md
├── docs/
│   ├── SPEC.md              <- this document, source of truth
│   └── DECISIONS.md         <- agent logs assumptions/choices here while building
├── frontend/
│   ├── index.html
│   ├── package.json
│   ├── vite.config.js
│   └── src/
│       ├── main.js
│       ├── capture/
│       │   ├── CameraFeed.js
│       │   ├── BackgroundSubtraction.js
│       │   └── RotationGuideUI.js
│       ├── reconstruct/
│       │   ├── VoxelCarver.js
│       │   └── carve.worker.js
│       ├── scene/
│       │   ├── SceneManager.js
│       │   ├── VoxelObject.js
│       │   └── HandController.js
│       ├── shelf/
│       │   ├── ShelfPanel.js
│       │   └── shelfStore.js
│       └── detach/
│           ├── ProceduralFracture.js
│           └── PartAwareFracture.js   (v2 — do not create until v2 phase)
└── backend/                            (v2 only — do not scaffold during v1)
    ├── main.py
    ├── requirements.txt
    └── segmentation/
        └── sam_service.py
```

## 8. Build milestones

Work through these in order. Each has a concrete, checkable "done" condition — don't move on until you can verify it.

| # | Milestone | Done when |
|---|-----------|-----------|
| 1 | Camera capture + rotation guide UI + background-subtraction silhouette extraction | Rendering the extracted silhouette mask as an overlay on the live feed shows a clean, accurate outline of a real test object against a plain background |
| 2 | Voxel carving algorithm, tested offline against logged frames from Milestone 1 | A simple, recognizable test object (e.g. a mug, a block) produces a voxel grid that's visually identifiable as that object's rough shape from multiple virtual viewing angles |
| 3 | Three.js rendering of a static voxel grid (no interaction yet) | The reconstructed object renders correctly with the grid/edge aesthetic, orbitable with a basic mouse camera control for testing |
| 4 | MediaPipe hand tracking wired in; pinch-grab-move on the static object | You can pinch, grab, and move the rendered object smoothly with one hand in real time |
| 5 | Two-hand resize + wrist-based rotate | Both work without interfering with single-hand grab-move |
| 6 | Shelf UI — store, thumbnail, retrieve, multiple objects live in scene simultaneously | Can capture two different objects, store both, retrieve either, and have both present and independently grabbable at once |
| 7 | Detach/explode — procedural fracture triggered by a distinct gesture | Touch-triggering an object causes it to visibly separate into 3–6 independently grabbable fragments |
| 8 (v2) | Semantic part-aware detach via SAM 3 | Only start after Milestone 7 is solid and Section 11's Definition of Done is fully met |

## 9. Edge cases & failure handling

- **Poor lighting / low contrast between object and background:** background subtraction degrades. Mitigate with UI copy suggesting a plain, well-lit surface; consider auto-contrast preprocessing on the reference frame if this proves common in testing.
- **Reflective, transparent, or very thin/wiry objects:** silhouette-based reconstruction doesn't handle these well. Out of scope — don't try to solve this, just don't let it crash; a bad reconstruction on an unsuitable object is an acceptable failure mode, not a bug to chase.
- **Non-uniform rotation speed:** the constant-angular-velocity assumption (5.1) will distort the reconstruction if the user speeds up or slows down mid-rotation. The progress-ring pacing cue mitigates this somewhat; full correction is a v2 item (structure-from-motion pose refinement).
- **Hand tracking lost mid-grab:** release the object cleanly at its last known position (see 5.5) rather than leaving it attached to stale coordinates or throwing an error.
- **Object too close/far from the assumed working distance:** silhouettes will be under- or over-sized relative to the assumed camera intrinsics, distorting the reconstruction scale. UI copy should state the expected distance clearly during the AWAITING_OBJECT state.

## 10. Performance targets

- **Capture:** sample ~80 frames over a 12-second rotation window (~150ms interval) — no need to process every camera frame.
- **Voxel grid resolution:** start at 64³. This is a deliberate balance — enough detail to look like the object, small enough that carving ~262k voxels against ~80 silhouette masks finishes in a few seconds in a Web Worker. Drop to 48³ if reconstruction time is running long on typical hardware; only go higher than 64³ once the pipeline is otherwise solid.
- **Reconstruction (PROCESSING state):** target under 5 seconds wall-clock.
- **Hand tracking + rendering loop:** target 24–30fps sustained during interaction. If this is a bottleneck, the first thing to check is whether HandLandmarker is running on the WASM SIMD backend (much faster than the plain WASM fallback) before considering resolution downgrades elsewhere.

## 11. Definition of done (v1)

All of the following must be true before v2 work starts:

- [ ] User can complete a guided capture (rotate an object 360° with on-screen pacing) and see it reconstructed as a recognizable voxel object within a few seconds.
- [ ] The reconstructed object visibly renders as a blue-tinted grid of cubes, not a smooth mesh.
- [ ] One-hand pinch reliably grabs and moves the object in real time, tracking the hand smoothly.
- [ ] Two-hand pinch reliably resizes the object.
- [ ] An object can be stored to the shelf (with a visible thumbnail) and retrieved back into the interaction scene.
- [ ] Multiple captured objects can coexist in the scene and shelf simultaneously without interfering with each other.
- [ ] A distinct touch gesture triggers an explode animation, separating the object into multiple independently grabbable fragments.
- [ ] The whole thing runs in a standard up-to-date Chrome browser using only a webcam — no additional hardware, no backend server required.

## 12. v2 roadmap (reference only — do not build yet)

- Semantic part-aware detach: SAM 3 over multi-view captured frames, cross-view part tracking, extended voxel carving per part (Section 5.7 v2). Requires a small FastAPI backend to host the SAM 3 call, since it's too heavy for real-time client-side inference.
- Structure-from-motion pose estimation to replace the constant-angular-velocity assumption, improving reconstruction accuracy for imperfect hand-rotated captures.
- Persistent storage: move shelf state from in-memory to IndexedDB (single-device persistence) or a small backend + database (cross-device sync).
- Optional flourish: on capture completion, send a rendered thumbnail to a vision-language model and auto-generate a short object name/description for the shelf label.
- Optional flourish: export a captured voxel model to STL/OBJ.

## 13. Decision logging

Any time you make a judgment call this spec doesn't explicitly cover — a threshold value, a library version, a gesture-distinguishing heuristic, anything — add one line to `docs/DECISIONS.md`:

```
YYYY-MM-DD — [what you decided] — [why]
```

Keep moving. Don't block on ambiguity that a reasonable default resolves.
