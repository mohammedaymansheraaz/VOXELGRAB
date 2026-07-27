import './style.css'

import { CameraFeed } from './capture/CameraFeed.js'
import { BackgroundSubtraction } from './capture/BackgroundSubtraction.js'
import { CaptureStateMachine, States } from './capture/CaptureStateMachine.js'
import { MaskOverlay } from './capture/MaskOverlay.js'
import { VoxelCarver } from './reconstruct/VoxelCarver.js'
import { SceneManager } from './scene/SceneManager.js'
import { VoxelObject } from './scene/VoxelObject.js'
import { HandLandmarkerService } from './scene/HandLandmarkerService.js'
import { HandController } from './scene/HandController.js'
import { renderThumbnail } from './scene/ThumbnailRenderer.js'
import * as shelfStore from './shelf/shelfStore.js'
import { ShelfPanel } from './shelf/ShelfPanel.js'
import { explode } from './detach/ProceduralFracture.js'
import { DEFAULT_SPAWN_POS } from './lib/constants.js'
import { v4 as uuidv4 } from 'uuid'

const debug = new URLSearchParams(location.search).has('debug')

const dom = {
  app: document.getElementById('app'),
  welcomeOverlay: document.getElementById('welcomeOverlay'),
  startBtn: document.getElementById('startBtn'),
  webcam: document.getElementById('webcam'),
  maskCanvas: document.getElementById('maskOverlay'),
  stagePanel: document.getElementById('stagePanel'),
  sceneCanvas: document.getElementById('sceneCanvas'),
  libraryPanel: document.getElementById('libraryPanel'),
  stateBadge: document.getElementById('stateBadge'),
  stateDot: document.getElementById('stateDot'),
  stateLabel: document.getElementById('stateLabel'),
  subtitle: document.getElementById('subtitle'),
  caption: document.getElementById('caption'),
  tip: document.getElementById('tip'),
  fps: document.getElementById('fps'),
  errorBox: document.getElementById('errorBox'),
  errorText: document.getElementById('errorText'),
  toolBar: document.getElementById('toolBar'),
  btnReset: document.getElementById('btnReset'),
  btnMask: document.getElementById('btnMask'),
  btnGrid: document.getElementById('btnGrid'),
  btnHelp: document.getElementById('btnHelp'),
  helpModal: document.getElementById('helpModal'),
  btnCloseHelp: document.getElementById('btnCloseHelp'),
}

const cameraFeed = new CameraFeed()
const bgSub = new BackgroundSubtraction()
const fsm = new CaptureStateMachine()
const overlay = new MaskOverlay(dom.maskCanvas)
const carver = new VoxelCarver()
const handsService = new HandLandmarkerService()
const handCtrl = new HandController()
const shelfPanel = new ShelfPanel()
shelfPanel.mount(dom.libraryPanel)

let scene = null
let processingThisCapture = false
let gridEdgesOn = true
let started = false

/* ── Welcome screen ── */
dom.startBtn.addEventListener('click', () => {
  dom.startBtn.disabled = true
  dom.startBtn.textContent = 'Opening camera…'
  startCamera()
})

/* ── Camera + hand init ── */
async function startCamera() {
  try {
    await cameraFeed.init()
  } catch (err) {
    console.error('[VoxelGrab] Camera init failed', err)
    showError(err?.message || 'Could not access the webcam')
    dom.startBtn.disabled = false
    dom.startBtn.textContent = 'Try again'
    return
  }

  // Replace placeholder with real feed, keep it hidden until layout switches
  const video = cameraFeed.getVideoElement()
  video.id = 'webcam'
  video.className = dom.webcam.className
  dom.webcam.replaceWith(video)
  dom.webcam = video
  dom.webcam.hidden = false

  try {
    await handsService.init(video)
  } catch (err) {
    console.error('[VoxelGrab] HandLandmarker init failed', err)
    showError(err?.message || 'Hand tracking model failed to load')
    return
  }

  // Switch from welcome to camera HUD
  dom.welcomeOverlay.hidden = true
  dom.webcam.hidden = false
  dom.maskCanvas.hidden = false
  dom.stagePanel.hidden = false
  dom.libraryPanel.hidden = false
  dom.stateBadge.hidden = false
  dom.subtitle.hidden = false
  dom.toolBar.hidden = false
  if (debug) dom.fps.hidden = false

  // Scene inside the floating stage panel
  scene = new SceneManager()
  scene.init(dom.sceneCanvas, { debug })
  scene.resize()
  onLibraryItemsChanged(shelfStore.getItems())

  started = true
  requestAnimationFrame(loop)
}

function showError(message) {
  dom.errorText.textContent = message
  dom.errorBox.hidden = false
}

function hideError() {
  dom.errorBox.hidden = true
}

/* ── UI helpers ── */
const STATE_META = {
  [States.IDLE]: { label: 'Idle', cls: 'idle' },
  [States.AWAITING_OBJECT]: { label: 'Ready for object', cls: 'awaiting' },
  [States.OBJECT_DETECTED]: { label: 'Object found', cls: 'detected' },
  [States.CAPTURING]: { label: 'Scanning', cls: 'capturing' },
  [States.PROCESSING]: { label: 'Reconstructing', cls: 'processing' },
  [States.READY]: { label: 'Ready', cls: 'ready' },
}

const CAPTIONS = {
  [States.IDLE]: 'Point the camera at a plain, empty surface',
  [States.AWAITING_OBJECT]: 'Place your object in the frame',
  [States.OBJECT_DETECTED]: 'Object found — adjust the scanning box',
  [States.CAPTURING]: '', // dynamic per quadrant
  [States.PROCESSING]: 'Reconstructing…',
  [States.READY]: 'Done — grab it',
}

const TIPS = {
  [States.IDLE]: 'Keep the background still for about a second',
  [States.AWAITING_OBJECT]: 'Hold it 25–35 cm from the camera',
  [States.OBJECT_DETECTED]: 'Arrow keys · move box   +/− · resize   Enter · start scanning',
  [States.CAPTURING]: 'Rotate slowly and steadily until the ring is full',
  [States.PROCESSING]: 'This takes a few seconds',
  [States.READY]: 'Pinch to grab, two-hand pinch to resize, open palm to explode',
}

function updateUI(state) {
  const meta = STATE_META[state] || { label: '—', cls: 'idle' }
  dom.stateLabel.textContent = meta.label
  dom.stateDot.className = 'state-dot ' + meta.cls

  dom.caption.textContent = CAPTIONS[state] || ''
  dom.tip.textContent = TIPS[state] || ''

  // Button states
  dom.btnGrid.classList.toggle('tool-active', gridEdgesOn)
}

function quadrantCaption(progress) {
  if (progress < 0.25) {
    return `Scanning · front ${Math.round(progress * 400)}%`
  } else if (progress < 0.5) {
    return `Scanning · right side ${Math.round((progress - 0.25) * 400)}%`
  } else if (progress < 0.75) {
    return `Scanning · back ${Math.round((progress - 0.5) * 400)}%`
  } else {
    return `Scanning · left side ${Math.round((progress - 0.75) * 400)}%`
  }
}

function quadrantFractions(progress) {
  const p = progress * 4
  return [
    Math.max(0, Math.min(1, p)),
    Math.max(0, Math.min(1, p - 1)),
    Math.max(0, Math.min(1, p - 2)),
    Math.max(0, Math.min(1, p - 3)),
  ]
}

function applyGridState() {
  if (!scene) return
  for (const obj of scene.getObjects()) {
    if (typeof obj.setGridEdgesVisible === 'function') {
      obj.setGridEdgesVisible(gridEdgesOn)
    }
  }
}

function addVoxelObject(capturedObject) {
  if (!scene) return
  const vo = new VoxelObject(capturedObject)
  vo.setGridEdgesVisible(gridEdgesOn)
  scene.addObject(vo, DEFAULT_SPAWN_POS)
}

/* ── FSM callbacks ── */
fsm.onStateChange = (next, prev) => {
  console.log(`[VoxelGrab] FSM ${prev} → ${next}`)
  updateUI(next)

  if (next === States.OBJECT_DETECTED) {
    // Auto-crop computed at tick time; if no ROI snaphotted, nudge hint stays
    const roi = fsm.getROI()
    if (roi) {
      bgSub.setROI(roi)
      overlay.setROIVisible(true)
    }
  }
  if (next === States.CAPTURING) {
    overlay.setROIVisible(false)
  }
  if (next === States.READY) {
    overlay.setROIVisible(false)
  }
  if (prev === States.OBJECT_DETECTED && next === States.IDLE) {
    fsm.setROI(null)
    bgSub.setROI(null)
    overlay.setROIVisible(false)
  }
}

/* ── ROI handling ── */
function snapROI(maskInfo) {
  const { mask, width, height } = maskInfo
  const bbox = BackgroundSubtraction.componentBBox(mask, width, height)
  if (!bbox) return null
  // Pad by 12% to leave some margin around the object
  const padX = Math.round(bbox.w * 0.12)
  const padY = Math.round(bbox.h * 0.12)
  const x = Math.max(0, bbox.x - padX)
  const y = Math.max(0, bbox.y - padY)
  const w = Math.min(width - x, bbox.w + padX * 2)
  const h = Math.min(height - y, bbox.h + padY * 2)
  return { x, y, w, h }
}

function clampROI(rect, w, h) {
  const x = Math.max(0, Math.min(w - 8, rect.x))
  const y = Math.max(0, Math.min(h - 8, rect.y))
  const maxW = w - x
  const maxH = h - y
  return {
    x,
    y,
    w: Math.max(8, Math.min(maxW, rect.w)),
    h: Math.max(8, Math.min(maxH, rect.h)),
  }
}

function nudgeROI(dx, dy, dw = 0, dh = 0) {
  const roi = fsm.getROI()
  if (!roi || fsm.getState() !== States.OBJECT_DETECTED) return
  const video = cameraFeed.getVideoElement()
  const w = video.videoWidth || 640
  const h = video.videoHeight || 480
  const speed = 6 // pixels per key press in video-space
  const sizeStep = 8
  const next = clampROI(
    {
      x: roi.x + dx * speed,
      y: roi.y + dy * speed,
      w: roi.w + dw * sizeStep,
      h: roi.h + dh * sizeStep,
    },
    w,
    h,
  )
  fsm.setROI(next)
  bgSub.setROI(next)
}

/* ── Library ── */
function onLibraryItemsChanged(items) {
  if (!scene) return
  const activeIds = new Set(scene.getObjects().map((o) => o.data.id))
  shelfPanel.render(items, activeIds)
}

shelfStore.subscribe(onLibraryItemsChanged)

shelfPanel.onRetrieve = (id) => {
  const item = shelfStore.retrieve(id)
  if (!item) return
  const fresh = { ...item, id: uuidv4() }
  addVoxelObject(fresh)
  console.log(`[VoxelGrab] Retrieved from library ${item.id.slice(0, 8)}`)
}

shelfPanel.onDelete = (id) => {
  shelfStore.remove(id)
  console.log(`[VoxelGrab] Removed from library ${id.slice(0, 8)}`)
}

handCtrl.onRelease = (obj, screenX, _screenY, w, h) => {
  if (!shelfStore.isInShelfZone(screenX, 0, w, h)) return
  const thumbnail = obj.data.thumbnail || renderThumbnail(obj.data)
  const item = { ...obj.data, thumbnail }
  shelfStore.store(item)
  scene.removeObject(obj.id)
  console.log(`[VoxelGrab] Moved object to library ${item.id.slice(0, 8)}`)
}

handCtrl.onExplodeRequest = (obj) => {
  if (handCtrl.getGrabbedObject() === obj) {
    handCtrl.clearGrab()
  }
  explode(obj, scene).then((fragments) => {
    console.log(`[VoxelGrab] Exploded ${obj.id.slice(0, 8)} into ${fragments.length} fragments`)
  })
}

/* ── Tool bar ── */
dom.btnReset.addEventListener('click', () => {
  fsm.reset()
  processingThisCapture = false
  bgSub.resetReference()
  overlay.setROIVisible(false)
  console.log('[VoxelGrab] Capture reset')
})

dom.btnMask.addEventListener('click', () => {
  const on = overlay.toggle()
  console.log(`[VoxelGrab] Mask overlay ${on ? 'on' : 'off'}`)
})

dom.btnGrid.addEventListener('click', () => {
  gridEdgesOn = !gridEdgesOn
  applyGridState()
  updateUI(fsm.getState())
})

dom.btnHelp.addEventListener('click', () => {
  dom.helpModal.hidden = false
})
dom.btnCloseHelp.addEventListener('click', () => {
  dom.helpModal.hidden = true
})
dom.helpModal.addEventListener('click', (e) => {
  if (e.target === dom.helpModal) dom.helpModal.hidden = true
})

/* ── Keyboard shortcuts ── */
window.addEventListener('keydown', (e) => {
  if (!started) return

  if (e.key === 'r' || e.key === 'R') {
    fsm.reset()
    processingThisCapture = false
    bgSub.resetReference()
    overlay.setROIVisible(false)
  }
  if (e.key === 'd' || e.key === 'D') {
    overlay.toggle()
  }
  if (e.key === 'g' || e.key === 'G') {
    gridEdgesOn = !gridEdgesOn
    applyGridState()
    updateUI(fsm.getState())
  }
  if (e.key === 'Escape') {
    dom.helpModal.hidden = true
    return
  }
  if (e.key === '?' || e.key === 'Help') {
    dom.helpModal.hidden = !dom.helpModal.hidden
  }

  // ROI adjustment only in OBJECT_DETECTED
  if (fsm.getState() !== States.OBJECT_DETECTED) return

  if (e.key === 'Enter') {
    e.preventDefault()
    fsm.confirmObject()
    return
  }
  if (e.key === 'ArrowLeft') nudgeROI(1, 0)
  if (e.key === 'ArrowRight') nudgeROI(-1, 0)
  if (e.key === 'ArrowUp') nudgeROI(0, -1)
  if (e.key === 'ArrowDown') nudgeROI(0, 1)
  if (e.key === '+' || e.key === '=') nudgeROI(0, 0, 1, 1)
  if (e.key === '-' || e.key === '_') nudgeROI(0, 0, -1, -1)
})

/* ── Reconstruction ── */
async function runCarve() {
  const frames = fsm.getCapturedFrames()
  if (!frames.length) {
    console.warn('[VoxelGrab] No frames captured, aborting carve')
    fsm.reset()
    processingThisCapture = false
    return
  }

  try {
    localStorage.setItem(
      'debugFrames',
      JSON.stringify(CaptureStateMachine.serializeFrames(frames)),
    )
  } catch (e) {
    console.warn('[VoxelGrab] Could not save debugFrames', e)
  }

  try {
    const obj = await carver.carve(frames)
    obj.thumbnail = renderThumbnail(obj)
    addVoxelObject(obj)
    fsm.setReady()
    console.log(`[VoxelGrab] Object ready ${obj.id.slice(0, 8)} (${obj.voxels.length} voxels)`)
  } catch (err) {
    console.error('[VoxelGrab] Carve failed', err)
    showError('Reconstruction failed: ' + (err?.message || 'unknown error'))
    fsm.reset()
  } finally {
    processingThisCapture = false
  }
}

/* ── FPS counter ── */
let lastFrameTime = performance.now()
let frameCount = 0
let lastFpsUpdate = performance.now()
function updateFps() {
  frameCount++
  const now = performance.now()
  if (now - lastFpsUpdate > 500) {
    const fps = Math.round((frameCount * 1000) / (now - lastFpsUpdate))
    const objects = scene ? scene.getObjects().length : 0
    dom.fps.textContent = `FPS ${fps} · objects ${objects}`
    dom.fps.hidden = false
    frameCount = 0
    lastFpsUpdate = now
  }
}

/* ── Main loop ── */
function loop(now) {
  if (!started) return

  const dt = (now - lastFrameTime) / 1000
  lastFrameTime = now

  const frame = cameraFeed.getFrame()
  let maskInfo = null
  if (frame) {
    const state = fsm.getState()
    if (state !== States.IDLE && bgSub.isReferenceReady()) {
      maskInfo = bgSub.computeMask(frame)
    }
    fsm.tick(now, frame, maskInfo, bgSub)

    // Auto-snap ROI when we first enter OBJECT_DETECTED and ROI isn't set yet
    if (
      fsm.getState() === States.OBJECT_DETECTED &&
      !fsm.getROI() &&
      maskInfo?.area
    ) {
      const roi = snapROI(maskInfo)
      if (roi) {
        fsm.setROI(roi)
        bgSub.setROI(roi)
        overlay.setROIVisible(true)
      }
    }

    overlay.draw(
      cameraFeed.getVideoElement(),
      maskInfo?.mask ?? null,
      maskInfo?.width ?? frame.width,
      maskInfo?.height ?? frame.height,
      fsm.getROI(),
    )

    if (fsm.getState() === States.CAPTURING) {
      const progress = fsm.getProgress()
      overlay.drawQuadrantArcs(quadrantFractions(progress))
      dom.caption.textContent = quadrantCaption(progress)
    }
  }

  if (fsm.getState() === States.PROCESSING && !processingThisCapture) {
    processingThisCapture = true
    runCarve()
  }

  // Hand interaction + scene render
  const hands = handsService.detectForVideo(now)
  if (hands.length) {
    handCtrl.update(hands, now, scene.getObjects(), scene.getCamera(), dom.sceneCanvas)
  } else {
    handCtrl.update([], now, scene.getObjects(), scene.getCamera(), dom.sceneCanvas)
  }

  scene.render()

  if (debug) updateFps()

  requestAnimationFrame(loop)
}

/* ── Resize ── */
window.addEventListener('resize', () => {
  if (scene) scene.resize()
})

/* ── Initial UI state ── */
updateUI(States.IDLE)
