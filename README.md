# VoxelGrab

Browser-only tool that turns an everyday object into a voxel model using only a webcam.

**Pipeline:** guided rotation → silhouette extraction → voxel carving → blue-grid 3D model → hand-tracked grab / move / resize / library / explode.

> This is a v1 implementation. It intentionally uses silhouette-based background subtraction and voxel carving — not NeRF, Gaussian splatting, or smooth-mesh photogrammetry — because the grid-of-cubes look is the core aesthetic.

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

1. **Start** — Click the Start camera button. The app fills the screen with the mirrored webcam feed.
2. **Empty frame** — Point the camera at a plain, empty surface and wait for the "Ready for object" prompt.
3. **Place object** — Put a solid, non-reflective object in frame about 25–35 cm from the camera.
4. **Adjust scan box** — When the object is detected, a dashed blue box appears. Move and resize it with arrow keys / `+`/`-` so it tightly surrounds the object (not your hand or body). Press **Enter** to start scanning.
5. **Rotate** — A 4-quadrant ring appears. Rotate the object slowly and steadily for one full turn; the subtitle tells you which side is being scanned.
6. **Grab it** — Once reconstruction finishes, the blue-grid voxel object appears in the floating stage on the right.
   - **Pinch** (thumb + index) with one hand to grab and move it.
   - **Pinch with both hands** and spread them to enlarge / shrink.
   - **Twist your wrist** while holding with one hand to yaw-rotate the object.
7. **Library** — Drag a grabbed object to the right edge panel and release to store it. Click a library thumbnail to bring it back; click the × to remove it.
8. **Explode** — Hold an open palm toward an object to split it into 4 geometric fragments (not semantic parts; each fragment is then grabbable).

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
| **R** / Reset | Reset capture flow (background reference + state) |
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

## v1 limitations

- **Objects:** works best on solid, opaque, matte objects with clear contrast against the background. Transparent, reflective, metallic, or very thin/wiry objects produce poor reconstructions — that is expected, not a bug.
- **Background:** a plain, well-lit, steady background gives the cleanest silhouettes.
- **Body / hand in frame:** the blue scan box must be tight around the object. If your hand or body is included in the box, they will be carved into the result.
- **Rotation accuracy:** v1 assumes roughly constant rotation speed. Speeding up or slowing down mid-rotation will distort the result; the 4-quadrant ring and subtitle are there to help you pace it.
- **Geometric fracture:** "Explode" splits the captured shape into spatial chunks using a Voronoi-style partition. It does **not** know semantic parts (e.g., pen cap vs. body). Semantic detachment would require the v2 SAM/segmentation backend.
- **Single-session Library:** library items live in browser memory. They disappear on page reload.

---

## Why no YOLO / SAM / VLM for v1?

The biggest accuracy win for v1 did not need a heavy model:

- **Body isolation** is handled by a small auto-crop scan box around the largest foreground blob, adjustable by you before capture.
- **Hand exclusion** is handled by the same box: keep your hand outside the blue rectangle while rotating.
- **Object class/name** is not needed; we only need its silhouette.

Adding YOLO/SAM/Gemma would add 10–300 MB of model downloads, slower startup, more browser compatibility issues, and no better outcome for the basic scan flow. They make sense for v2 (semantic part-aware detachment), not v1.

---

## Project structure (v1)

```
frontend/src/
├── lib/            constants, camera math, Lab color, morphology, connected components
├── capture/        webcam feed, background subtraction, state machine, mask overlay
├── reconstruct/    voxel carving worker + orchestrator + offline harness
├── scene/          Three.js scene, voxel InstancedMesh, hands tracking, thumbnails
├── shelf/          in-memory inventory + sidebar panel (called Library in the UI)
└── detach/         procedural fracture / explode
```

See `docs/SPEC.md` for the full build specification and `docs/TODO.md` for the implementation checklist.

---

## Roadmap (not implemented)

Future v2 items: semantic part-aware detach via SAM, structure-from-motion pose refinement, persistent IndexedDB/backend library, STL/OBJ export, VLM auto-naming.
