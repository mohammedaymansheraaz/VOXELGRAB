# VoxelGrab

Browser-only tool that turns an everyday object into a voxel model using only a webcam.

**Pipeline:** guided rotation → silhouette extraction → voxel carving → blue-grid 3D model → hand-tracked grab / move / resize / shelf / explode.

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

1. **Empty frame** — Point the camera at a plain, empty surface.
2. **Place object** — When the prompt changes, put a solid, non-reflective object in frame about 25–35 cm from the camera.
3. **Rotate** — When the ring appears, rotate the object slowly and steadily for 12 seconds.
4. **Grab it** — Once reconstruction finishes, the blue voxel object appears on the right.
   - **Pinch** (thumb + index) with one hand to grab and move it.
   - **Pinch with both hands** and spread them to enlarge / shrink.
   - **Twist your wrist** while holding with one hand to rotate the object around its vertical axis.
5. **Shelf** — Drag a grabbed object to the right edge panel and release to store it. Click a shelf thumbnail to bring it back.
6. **Explode** — Hold an open palm toward an object to split it into 4 geometric fragments (not semantic parts; each fragment is then grabbable).

---

## Debug helpers

Add `?debug=1` to the URL to enable:

- An FPS / object-count counter in the top-left.
- Orbit controls for the scene (mouse drag / scroll).

Keyboard shortcuts in any mode:

- **D** — Toggle silhouette mask overlay.
- **R** — Reset the capture flow (background reference, state machine).

After a capture, the captured frames are saved as `localStorage.debugFrames`. You can open `frontend/src/reconstruct/carveHarness.html` to re-run the carve offline.

---

## v1 limitations

- **Objects:** works best on solid, opaque, matte objects with clear contrast against the background. Transparent, reflective, metallic, or very thin/wiry objects produce poor reconstructions — that is expected, not a bug.
- **Background:** a plain, well-lit, steady background gives the cleanest silhouettes.
- **Rotation accuracy:** v1 assumes roughly constant rotation speed. Speeding up or slowing down mid-rotation will distort the result; the progress ring is there to help you pace it.
- **Geometric fracture:** "Explode" splits the captured shape into spatial chunks using a Voronoi-style partition. It does **not** know semantic parts (e.g., pen cap vs. body). Semantic detachment would require the v2 SAM/segmentation backend.
- **Single-session shelf:** shelf items live in browser memory. They disappear on page reload.

---

## Project structure (v1)

```
frontend/src/
├── lib/            constants, camera math, Lab color, morphology, connected components
├── capture/        webcam feed, background subtraction, state machine, mask overlay
├── reconstruct/    voxel carving worker + orchestrator + offline harness
├── scene/          Three.js scene, voxel InstancedMesh, hands tracking, thumbnails
├── shelf/          in-memory inventory + sidebar panel
└── detach/         procedural fracture / explode
```

See `docs/SPEC.md` for the full build specification and `docs/TODO.md` for the implementation checklist.

---

## Roadmap (not implemented)

Future v2 items: semantic part-aware detach via SAM, structure-from-motion pose refinement, persistent IndexedDB/backend shelf, STL/OBJ export, VLM auto-naming.
