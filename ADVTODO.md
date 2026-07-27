# VoxelGrab Advanced TODO

This file is the post-P8 handoff plan. It replaces any fuzzy interpretation of the work left to do.

## Goal

Build the most reliable v1.5 browser workflow possible for VoxelGrab:

1. Open a full-screen mirrored camera immediately after the Start button.
2. Detect one object first, before any scan starts.
3. Separate the detected object from hands and the human body.
4. Build a floating blue-grid voxel object from only the isolated object.
5. Let the user manipulate that object with hands.
6. Keep the shelf/library and explode features working.

## Success definition

The work is successful only if all of these are true:

1. The app opens to a clean camera-first layout with no split-screen clutter.
2. Moving the user’s hand right moves right on screen, like a mirror.
3. The detector locks onto one real object and shows its class label and confidence.
4. The scan box only covers the chosen object region, not the full body.
5. The object mask stays object-only after hand subtraction.
6. The capture stage does not carve the user’s body or face into the scan.
7. The reconstructed result appears as a floating voxel object with the blue grid aesthetic.
8. Hands can grab, move, resize, rotate, store, retrieve, and explode the voxel object.
9. The shelf/library continues to work with multiple stored objects.
10. The build stays browser-only for v1.5, with no backend required for the main path.

## Stack rules

- Use `onnxruntime-web` for object detection.
- Use `YOLO11n-seg` as the object detector / segmenter.
- Keep `MediaPipe HandLandmarker` only for hand tracking.
- Use a hand-mask subtraction stage built from hand landmarks.
- Keep the old background subtraction path only as an explicit fallback/debug path.
- Do not use `MediaPipe` as the main object mask engine.
- Do not replace voxel carving with a mesh/NeRF/photogrammetry pipeline.

## Required assets

The browser pipeline requires these runtime assets:

- `frontend/public/models/best.onnx`
- `frontend/public/ort/` wasm bundle files for `onnxruntime-web`
- `frontend/public/models/hand_landmarker.task`

If `best.onnx` is missing, the object-detection path is incomplete and must be fixed before claiming success.

## Runtime contract

The app must follow this flow:

1. `Start` opens the webcam and loads the runtime models.
2. `WAITING_OBJECT` runs YOLO inference at a throttled cadence.
3. The highest-score non-person object becomes the locked target.
4. The locked target shows a blue bbox, label, and adjustable scan region.
5. During capture, the mask is:
   - locked object mask
   - intersected with the locked ROI
   - minus hand silhouette pixels
6. The capture worker receives only those cleaned masks.
7. The worker reconstructs the voxel object.
8. The app renders the result in the floating stage.
9. Hand gestures control the object.

## Non-negotiable behavior

- Mirror the webcam preview and all screen-space guidance.
- Keep the camera full-screen.
- Put instructions in a subtitle band over the video.
- Show object detection first, not background stability.
- Show the selected object’s label and confidence when locked.
- Provide visible scan-box controls, not hidden-only keyboard controls.
- Keep the live body out of the scan region by default.
- Keep the body-hand exclusion separate from the object detector.
- Keep the scan box and mask overlay blue, not green.
- Keep the shelf panel compact on the right edge.

## Execution order

### 1. Add the detector and hand-subtraction modules

Create these modules:

- `frontend/src/capture/ObjectDetector.js`
- `frontend/src/capture/HandSubtractor.js`

`ObjectDetector.js` must:

- load `YOLO11n-seg` through `onnxruntime-web`
- throttle inference
- return candidate instances sorted by score
- ignore `person` unless no better object exists
- expose bbox, score, label, mask, and lock state
- support a model path from `/models/best.onnx`

`HandSubtractor.js` must:

- convert MediaPipe landmarks to a binary hand mask
- fill a polygon or convex hull around the hand landmarks
- dilate the mask so fingers are not missed
- work in plain JS, not only in the browser DOM
- be testable from Node smoke tests

### 2. Rewrite the capture state machine

Update `frontend/src/capture/CaptureStateMachine.js` so the primary path is object-first:

- remove the requirement for a stable empty background reference
- add object lock state and object confidence tracking
- keep a short pause for manual ROI adjustment before capture
- keep the timed capture window and progress ring
- keep the worker handoff for voxel carving
- keep a legacy fallback mode only behind a clear toggle

State behavior:

- `IDLE` = app ready, camera available, no lock yet
- `WAITING_OBJECT` = run detector and wait for a usable object
- `OBJECT_LOCKED` = show locked bbox/ROI, label, confidence, and scan instructions
- `CAPTURING` = sample frames and apply object mask minus hand mask
- `PROCESSING` = voxel carving worker is running
- `READY` = object is reconstructed and grabbable

### 3. Update the overlay and HUD

Update `frontend/src/capture/MaskOverlay.js` and the top-level UI so that:

- the mask tint is blue
- the selected object bbox is visible
- the ROI can be adjusted with drag handles
- the subtitle text explains the current action
- the model loading state is visible
- the UI does not depend on a split pane layout

### 4. Integrate the detector into `main.js`

Update `frontend/src/main.js` so it:

- loads the object detector and hand tracker at startup
- keeps the webcam mirrored
- runs object detection on a throttle, not every animation frame
- locks the best non-person instance
- allows manual ROI correction with pointer drag and keyboard nudge
- uses the locked object mask plus hand subtraction during capture
- triggers carving only after the object is fully captured
- preserves shelf/store/retrieve/explode behavior

### 5. Keep hand tracking for manipulation

Keep `MediaPipe HandLandmarker` only for:

- pinch to grab
- two-hand resize
- wrist yaw rotation
- open-palm explode
- release on hand-loss timeout

Do not let the hand tracker become the object segmentation engine.

### 6. Keep legacy background subtraction only as fallback

The old background subtraction path may remain only for:

- debug fallback
- recovery if the detector asset is missing
- comparison during development

It must not be the default success path.

### 7. Update UI files

Refresh:

- `frontend/index.html`
- `frontend/src/style.css`

The desired final layout is:

- full-screen mirrored webcam background
- subtitle band at bottom center
- state badge top-left
- shelf/library on the right edge
- floating 3D stage above the camera
- visible start overlay on first load
- visible model-loading feedback

### 8. Update docs and handoff files

Update:

- `README.md`
- `docs/TODO.md`
- `docs/DECISIONS.md`

The docs must say:

- the main path is YOLO object detection + hand subtraction + voxel carving
- MediaPipe is hands only
- the old background path is fallback only
- the app is still browser-only

### 9. Add tests

Add or update smoke coverage for:

- hand mask creation from landmarks
- object detector API surface and lock contract
- ROI masking behavior
- the carve harness synthetic cube test
- mirror consistency between hand mapping and camera preview

### 10. Final verification

Before calling the task done:

- `npm test` passes
- `npm run build` passes
- the app opens cleanly in Chrome
- the object lock works on a real object
- the hand mask no longer swallows the body
- the reconstructed result is a voxel object, not a smooth mesh
- the shelf/library still works

## Acceptance checklist

The implementation is acceptable only when:

- object detection happens before scanning
- the selected object can be adjusted manually
- the body and hands are excluded from the scan
- the floating object is usable after reconstruction
- the camera remains full-screen and mirrored
- the instructions are readable as subtitles on top of the feed
- the code path is understandable to the next agent without extra guesswork

## What not to do

- Do not bring back the old background-stability-first flow as the primary path.
- Do not silently scan the whole frame.
- Do not carve body pixels into the voxel object.
- Do not make the UI split-panel again.
- Do not add a backend for the main v1.5 path.
- Do not swap voxel carving for mesh reconstruction.

## Handoff note

If anything is ambiguous, prefer the choice that makes the object lock more explicit and the scan region smaller. The app should fail by refusing a bad scan, not by accepting a bad one.
