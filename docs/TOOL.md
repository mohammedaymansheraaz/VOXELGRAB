# VoxelGrab — Module / Tool Reference

Every file is a “tool.” Use this as the API contract while implementing. Paths are under `frontend/src/` unless noted.

---

## Shared lib

### constants.js (`lib/constants.js`)

**Purpose:** Single source of tunable thresholds.  
**Called by:** Nearly all modules.  
**Depends on:** None.  
**Exports:** Named numeric/string constants from `docs/TODO.md` §3 (`CAPTURE_DURATION_MS`, `LAB_THRESHOLD`, `VOXEL_RESOLUTION`, `PINCH_RATIO`, … `EDGE_TINT`).  
**Pitfalls:** Do not hardcode magic numbers elsewhere; import from here.  
**Acceptance:** Imports resolve; values match TODO table.

### camera.js (`lib/camera.js`)

**Purpose:** Pinhole intrinsics, orbit extrinsics, projection, hand ray helpers.  
**Called by:** carve.worker, HandController, Background (indirect).  
**Depends on:** `constants.js`.  
**Exports:**
- `createIntrinsics(width, height, fovHDeg = FOV_HORIZONTAL_DEG) → { fx, fy, cx, cy, width, height }`
- `orbitCameraMatrix(azimuthDeg, distance = WORKING_DISTANCE_M) → Float32Array|number[16]` (column-major world-from-camera or camera lookAt matrix — document chosen convention in DECISIONS; prefer camera position on XZ circle, look at origin, Y-up)
- `projectWorldToImage(worldPos[3], viewMatrix, intrinsics) → { u, v } | null`
- `raycastToPlane(normX, normY, camera, planeZ = INTERACTION_PLANE_Z) → { x, y, z }` for hand mapping (norm coords from MediaPipe 0–1)

**Implementation notes:**  
- `fx = (width/2) / tan(fovH/2 in radians)`; `fy ≈ fx` (square pixels).  
- Azimuth 0° → camera at `(0, 0, +distance)`.  

**Pitfalls:** Mixing row/column major; forgetting Y-up; u/v as float then floor for mask index.  
**Acceptance:** Project origin ≈ image center at azimuth 0.

### color.js (`lib/color.js`)

**Purpose:** Perceptual color distance for BG subtraction.  
**Exports:** `rgbToLab(r,g,b) → [L,a,b]`, `labDistance(lab1, lab2) → number`, optional `imageDataToLabBuffer(imageData)`.  
**Notes:** Standard sRGB → XYZ → Lab.  
**Pitfalls:** Comparing in RGB Euclidean is noisier — prefer Lab.  
**Acceptance:** Same color distance ≈0; red vs blue large.

### morphology.js (`lib/morphology.js`)

**Purpose:** Clean binary masks.  
**Exports:** `erode(mask, w, h, kernelSize)`, `dilate(mask, w, h, kernelSize)` → new `Uint8Array`.  
**Notes:** Binary 0/255; default kernel 3. Pipeline: erode then dilate (open).  
**Pitfalls:** In-place mutation of input; always allocate output.  
**Acceptance:** Single-pixel speckles removed after open.

### connectedComponents.js (`lib/connectedComponents.js`)

**Purpose:** Keep largest silhouette blob.  
**Exports:** `largestComponent(mask, w, h) → { mask: Uint8Array, area: number }`.  
**Notes:** 4-connected flood fill.  
**Pitfalls:** Stack overflow on huge blobs — use explicit queue BFS.  
**Acceptance:** Two blobs → only larger remains; area correct.

---

## Capture

### CameraFeed.js (`capture/CameraFeed.js`)

**Purpose:** Webcam stream + frame grab.  
**Called by:** main, HandLandmarkerService (shared video).  
**Exports class:**
- `async init()`
- `getVideoElement(): HTMLVideoElement`
- `getFrame(): ImageData` (draw video to canvas)
- `destroy()`

**Inputs:** `getUserMedia({ video: { width: 640, height: 480, facingMode: 'user' } })`.  
**Pitfalls:** Calling getFrame before video ready; forgetting `playsInline`.  
**Acceptance:** Live video element visible; ImageData non-black with permission.

### BackgroundSubtraction.js (`capture/BackgroundSubtraction.js`)

**Purpose:** Silhouette extraction.  
**Exports class:**
- `accumulateForReference(imageData)` / `setReference(imageData)`
- `getReference()`
- `isReferenceReady(): boolean`
- `computeMask(frame): { mask: Uint8Array, area: number }`

**Pipeline:** Lab distance → threshold → erode → dilate → largest component.  
**Pitfalls:** Reference includes the object; user must keep scene empty in IDLE.  
**Acceptance:** Object on plain BG → contiguous mask; empty scene → tiny/zero area.

### CaptureStateMachine.js (`capture/CaptureStateMachine.js`)

**Purpose:** Guided capture flow + frame buffer.  
**Exports:**
- `States` enum: IDLE, AWAITING_OBJECT, OBJECT_DETECTED, CAPTURING, PROCESSING, READY
- class: `tick(nowMs, frame, maskInfo)`, `onStateChange(cb)`, `getState()`, `getProgress()`, `getCapturedFrames()`, `setProcessing()`, `setReady()`, `reset()`, `getPromptText()`

**Frame push during CAPTURING every FRAME_INTERVAL_MS with azimuth.  
**Pitfalls:** Advancing on single noisy frame — require stability timers.  
**Acceptance:** Full state sequence with correct UI strings.

### MaskOverlay.js (`capture/MaskOverlay.js`)

**Purpose:** Visual feedback on capture panel.  
**Exports class:** `draw(video, mask, visible)`, `drawProgressRing(ctx|el, pct)`, `setVisible(bool)`.  
**Acceptance:** Green overlay aligns with object; ring fills 0–100 over 12s.

---

## Reconstruct

### VoxelCarver.js (`reconstruct/VoxelCarver.js`)

**Purpose:** Main-thread orchestrator for worker carve.  
**Exports class:** `carve(frames, onProgress?: (pct)=>void): Promise<CapturedObject>`.  
**Notes:** Spawns `new Worker(new URL('./carve.worker.js', import.meta.url), { type: 'module' })`; assigns `id` (uuid), `capturedAt`, empty thumbnail until ThumbnailRenderer.  
**Pitfalls:** Transferring huge ImageData — prefer RGB Uint8Array + mask per frame.  
**Acceptance:** Promise resolves with sparse voxels.

### carve.worker.js (`reconstruct/carve.worker.js`)

**Purpose:** Off-main-thread carving.  
**Messages:** See TODO §4.3.  
**Algorithm:** Space carving + color average + Voronoi fracture groups.  
**Pitfalls:** Blocking without progress posts; wrong mask indexing `y*w+x`.  
**Acceptance:** &lt;5s typical; progress events; non-empty voxels for solid object.

### carveHarness.html (`reconstruct/carveHarness.html`)

**Purpose:** Offline M2 test page.  
**How to open:** Vite multi-page or open via dev server path. Load `localStorage.debugFrames`, run worker, `console.log` counts.  
**Acceptance:** Runnable without full app UI.

---

## Scene

### SceneManager.js (`scene/SceneManager.js`)

**Purpose:** Three.js scene lifecycle.  
**Exports class:** `init(canvas)`, `addObject(voxelObject)`, `removeObject(id)`, `getObjects()`, `render()`, `getCamera()`, `getRenderer()`, `setOrbitEnabled(bool)`, `resize()`, `dispose()`.  
**Notes:** Camera at `(0,0,1)`; lights ambient+directional; animation loop.  
**Acceptance:** Clear color + objects render.

### VoxelObject.js (`scene/VoxelObject.js`)

**Purpose:** Instanced cube rendering for one CapturedObject or fragment.  
**Exports class:** constructor(`capturedObject` or voxel list + meta), `mesh`, `id`, `data`, `setPosition`, `setScale`, `setRotation`, `getPosition`, `getBoundingSphere`, `cloneForFragment(voxelSubset, groupId)`, `dispose()`.  
**Material:** ShaderMaterial edge darkening; `EDGE_TINT`.  
**Pitfalls:** One Mesh per voxel (forbidden); forgetting `instanceMatrix.needsUpdate`.  
**Acceptance:** Thousands of cubes at interactive FPS.

### HandLandmarkerService.js (`scene/HandLandmarkerService.js`)

**Purpose:** MediaPipe Hands wrapper.  
**Exports class:** `async init(videoEl)`, `detectForVideo(timestampMs)`, `getHands(): Array<{landmarks, handedness}>`, `destroy()`.  
**Config:** `runningMode: 'VIDEO'`, `numHands: 2`, model `/models/hand_landmarker.task`.  
**Pitfalls:** Model 404; running every rAF at full res — throttle to 24fps.  
**Acceptance:** Landmarks array length 21 when hand visible.

### HandController.js (`scene/HandController.js`)

**Purpose:** Grab, move, resize, rotate, explode request, shelf release hint.  
**Exports class:** `update(hands, dt, objects, camera)`, `getGrabbedObject()`, `onExplodeRequest`, `onRelease` (for shelf check), set callbacks.  
**Logic:** Pinch ratio; raycast plane; two-hand scale priority; wrist yaw; open-palm → explode callback; HAND_LOST_MS.  
**Pitfalls:** Gesture fighting; using absolute pixel pinch threshold.  
**Acceptance:** M4–M5–M7 gesture acceptance tests.

### ThumbnailRenderer.js (`scene/ThumbnailRenderer.js`)

**Purpose:** Shelf preview image.  
**Exports:** `renderThumbnail(capturedObjectOrVoxels): string` data-URL PNG.  
**Notes:** Offscreen renderer or render target; dispose carefully.  
**Acceptance:** Non-empty PNG data URL.

---

## Shelf

### shelfStore.js (`shelf/shelfStore.js`)

**Purpose:** In-memory inventory pub/sub (session only).  
**Exports:** `subscribe(fn)`, `store(item: CapturedObject)`, `retrieve(id): CapturedObject|null`, `getItems()`, `isInShelfZone(screenX, screenY, viewportW, viewportH): bool`.  
**Zone:** `screenX >= width * (1 - SHELF_SCREEN_WIDTH_RATIO)`.  
**Semantics:** **Move** not duplicate.  
**Acceptance:** Store/retrieve round-trip; subscribers fire.

### ShelfPanel.js (`shelf/ShelfPanel.js`)

**Purpose:** DOM sidebar UI.  
**Exports class:** `mount(container)`, `render(items)`, `onRetrieve` callback.  
**Acceptance:** Thumbnails clickable; list updates on store.

---

## Detach

### ProceduralFracture.js (`detach/ProceduralFracture.js`)

**Purpose:** Geometric (non-semantic) split + explode animation.  
**Exports:**
- `computeFractureGroups(voxels, k = FRACTURE_GROUPS) → [{ groupId, voxelIndices }]`
- `detectOpenPalm(landmarks): boolean`
- `easeOutCubic(t): number`
- `explode(voxelObject, sceneManager, opts): Promise<VoxelObject[]>`

**Open palm:** fingertips 4,8,12,16,20 sufficiently far from wrist vs curled.  
**Explode:** 500ms, distance 0.05m along fragment centroid − object centroid.  
**Pitfalls:** Reusing pinch for explode.  
**Acceptance:** 4 fragments, independently grabbable.

---

## Entry

### main.js (`main.js`)

**Purpose:** Wire all stages.  
**Sequence:**
1. Build DOM layout / query elements  
2. `CameraFeed.init`  
3. BG + FSM + MaskOverlay  
4. SceneManager on right canvas  
5. HandLandmarker + HandController  
6. shelfStore + ShelfPanel  
7. rAF loop: getFrame → mask → fsm.tick → overlay; hands; scene.render  
8. On CAPTURING complete → PROCESSING → VoxelCarver.carve → thumbnail → addObject → READY  
9. On release in shelf zone → store  
10. On open palm → explode  

**Debug:** `?debug=1`, keys `D`, `R`.  
**Acceptance:** Full Definition of Done path.

---

## MediaPipe landmark index reference

| Index | Name | Used for |
|-------|------|----------|
| 0 | WRIST | Hand size, wrist vector, open palm base |
| 4 | THUMB_TIP | Pinch, open palm |
| 8 | INDEX_TIP | Pinch, open palm |
| 9 | MIDDLE_MCP | Palm center proxy, raycast |
| 12 | MIDDLE_TIP | Open palm |
| 16 | RING_TIP | Open palm |
| 20 | PINKY_TIP | Open palm |

---

## Worker message protocol

```text
main → worker:
  { type: 'carve', frames: [{ width, height, mask: Uint8Array|number[], rgb?: Uint8Array, azimuth }], 
    intrinsics, resolution, bboxSize, workingDistance, fractureK }

worker → main:
  { type: 'progress', pct: number }
  { type: 'complete', voxels: [{x,y,z,color}], fractureGroups: [{groupId, voxelIndices}] }
  { type: 'error', message: string }
```

---

## localStorage keys

| Key | Format | Purpose |
|-----|--------|---------|
| `debugFrames` | JSON-serialized capture frames | M1→M2 offline carve |

---

## CapturedObject schema

See `docs/TODO.md` §4.1 / SPEC §6 — implement exactly.
