# VoxelGrab

Browser-only tool that turns an everyday object into a voxel model using only a webcam.

**Pipeline:** object detection (YOLO11n-seg) → hand exclusion → voxel carving → blue-grid 3D model → hand-tracked grab / move / resize / library / explode.

> This is a v1.5 implementation. It uses ONNX Runtime Web with YOLO11n-seg for object detection and segmentation, MediaPipe for hand tracking only, and voxel carving — not NeRF, Gaussian splatting, or smooth-mesh photogrammetry — because the grid-of-cubes look is the core aesthetic.

---

## Requirements

- A modern desktop browser (Chrome/Firefox/Edge).
- A working webcam.
- The page must run on **localhost** or **HTTPS** (browsers require this for `getUserMedia`).

---

## Install & run

```bash
cd frontend
npm install        # only needed once
npm run dev
```

Open the displayed local URL, e.g. `http://localhost:5173`.

---

## How to use

1. **Start** — Click the Start camera button. The app loads models and fills the screen with the mirrored webcam feed.
2. **Detection** — Point the camera at your object. The YOLO detector finds the largest non-person object and locks onto it.
3. **Adjust scan box** — A dashed blue box appears around the detected object. Move and resize it with arrow keys / `+`/`-` so it tightly surrounds the object (not your hand or body). Press **Enter** to start scanning.
4. **Rotate** — A 4-quadrant ring appears. Rotate the object slowly and steadily for one full turn; the subtitle tells you which side is being scanned. Hands are automatically excluded from the scan mask.
5. **Grab it** — Once reconstruction finishes, the blue-grid voxel object appears in the floating stage on the right.
   - **Pinch** (thumb + index) with one hand to grab and move it.
   - **Pinch with both hands** and spread them to enlarge / shrink.
   - **Twist your wrist** while holding with one hand to yaw-rotate the object.
6. **Library** — Drag a grabbed object to the right edge panel and release to store it. Click a library thumbnail to bring it back; click the × to remove it.
7. **Explode** — Hold an open palm toward an object to split it into 4 geometric fragments (not semantic parts; each fragment is then grabbable).

---

## Controls

### Gestures ( hands must be visible to the webcam )

| Gesture | Action |
|---|---|
| One-hand pinch | Grab / move |
| Two-hand pinch | Resize (spread = enlarge, pinch = shrink) |
| Twist wrist while pinching one-handed | Rotate yaw |
| Open palm | Explode into fragments |
| Drag to right edge | Store in Library |

### Keyboard / UI buttons

| Key / button | Action |
|---|---|
| **R** / Reset | Reset capture flow |
| **D** / Mask | Toggle the blue scan mask overlay |
| **G** / Grid | Toggle visible grid edges on voxel objects |
| **?** / Help | Show help modal |
| **Enter** while box is visible | Confirm the scan box and start capturing |
| **Arrow keys** while box is visible | Nudge scan box |
| **+ / −** while box is visible | Grow / shrink scan box |

Add `?debug=1` to the URL to enable:

- An FPS / object-count counter in the top-left.
- Orbit controls for the 3D scene (mouse drag / scroll).

After a capture, the captured frames are saved as `localStorage.debugFrames`. Open `frontend/src/reconstruct/carveHarness.html` to re-run the carve offline.

---

## How it works (v1.5)

### Object detection (YOLO11n-seg)

The app runs a COCO-pretrained YOLO11n-seg model (~11 MB) through ONNX Runtime Web in the browser. The model outputs detection boxes and segmentation masks for up to 80 object classes. The detector:

- Automatically picks the largest non-person instance
- Shows the class label and confidence score
- Reconstructs per-pixel masks from prototype masks and detection coefficients
- Runs at a throttled cadence (~5 fps) to leave room for hand tracking

### Hand subtraction

MediaPipe HandLandmarker detects 21 hand landmarks per hand. The app computes the convex hull of the landmarks, fills it as a binary mask, and dilates it to cover fingers. During capture, hand pixels are subtracted from the object mask.

### Voxel carving

Multi-view silhouettes from ~80 frames (one rotation) are fed to a Web Worker that carves a 64³ voxel grid. The surviving voxels are colored from the source frames and rendered as a blue-edged InstancedMesh in Three.js.

---

## v1.5 limitations

- **Objects:** works best on solid, opaque, matte objects with clear contrast against the background. Transparent, reflective, metallic, or very thin/wiry objects produce poor reconstructions.
- **Rotation accuracy:** v1 assumes roughly constant rotation speed. Speeding up or slowing down mid-rotation will distort the result.
- **Geometric fracture:** "Explode" splits the captured shape into spatial chunks using a Voronoi-style partition. It does **not** know semantic parts.
- **Single-session Library:** library items live in browser memory. They disappear on page reload.
- **Body in frame:** keep the scan box tight around the object. Body pixels outside the box are excluded, but anything inside the box will be carved.

---

## Project structure

```
frontend/src/
├── lib/              constants, camera math, Lab color, morphology, connected components, COCO labels
├── capture/          webcam feed, object detection (YOLO), hand subtraction, state machine, mask overlay
├── reconstruct/      voxel carving worker + orchestrator + offline harness
├── scene/            Three.js scene, voxel InstancedMesh, hands tracking, thumbnails
├── shelf/            in-memory inventory + sidebar panel (called Library in the UI)
└── detach/           procedural fracture / explode
```

See `docs/SPEC.md` for the full build specification and `docs/TODO.md` for the implementation checklist.

---

## Roadmap (not implemented)

Future v2 items: semantic part-aware detach via SAM, structure-from-motion pose refinement, persistent IndexedDB/backend library, STL/OBJ export, VLM auto-naming.
