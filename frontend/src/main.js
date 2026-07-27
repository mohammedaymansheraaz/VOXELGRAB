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
console.log('[VoxelGrab] App boot — debug=' + debug)

/** @type {CaptureStateMachine['getState']} */
const dom = {
  app: document.getElementById('app'),
  shell: document.getElementById('shell'),
  capturePanel: document.getElementById('capturePanel'),
  videoWrap: document.querySelector('#capturePanel .video-wrap'),
  webcamPlaceholder: document.getElementById('webcam'),
  maskCanvas: document.getElementById('maskOverlay'),
  sceneCanvas: document.getElementById('sceneCanvas'),
  promptBar: document.getElementById('promptBar'),
  hintText: document.getElementById('captureHintText'),
  shelfPanel: document.getElementById('shelfPanel'),
  fps: document.getElementById('fps'),
  errorBox: document.getElementById('errorBox'),
  errorText: document.getElementById('errorText'),
}

const scene = new SceneManager()
scene.init(dom.sceneCanvas, { debug })

const cameraFeed = new CameraFeed()
const bgSub = new BackgroundSubtraction()
const fsm = new CaptureStateMachine()
const overlay = new MaskOverlay(dom.maskCanvas)
const carver = new VoxelCarver()
const handsService = new HandLandmarkerService()
const handCtrl = new HandController()
const shelfPanel = new ShelfPanel()
shelfPanel.mount(dom.shelfPanel)

let processingThisCapture = false

fsm.onStateChange = (next, prev) => {
  console.log(`[VoxelGrab] FSM ${prev} → ${next}`)
  dom.promptBar.textContent = fsm.getPromptText()
  updateHint(next)
}

function updateHint(state) {
  const map = {
    [States.IDLE]: 'Keep the background still for ~1 second',
    [States.AWAITING_OBJECT]: 'Place object 25–35 cm from the camera',
    [States.OBJECT_DETECTED]: 'Get ready to rotate',
    [States.CAPTURING]: 'Rotate slowly and steadily for the full 12 seconds',
    [States.PROCESSING]: 'This takes a few seconds',
    [States.READY]: 'Pinch to grab, two-hand pinch to resize',
  }
  dom.hintText.textContent = map[state] ?? ''
}

// Retrieve from shelf → respawn in scene
shelfPanel.onRetrieve = (id) => {
  const item = shelfStore.retrieve(id)
  if (!item) return
  // Use a fresh scene id so multiple copies don't collide,
  // but keep the original captured id in data for re-shelving.
  const fresh = { ...item, id: uuidv4() }
  const vo = new VoxelObject(fresh)
  scene.addObject(vo, DEFAULT_SPAWN_POS)
  console.log(
    `[VoxelGrab] Retrieved from shelf ${item.id.slice(0, 8)} → scene ${vo.id.slice(0, 8)}`,
  )
}

shelfStore.subscribe((items) => shelfPanel.render(items))
shelfPanel.render(shelfStore.getItems())

// Release an object in the shelf zone → store it
handCtrl.onRelease = (obj, screenX, screenY, w, h) => {
  if (!shelfStore.isInShelfZone(screenX, screenY, w, h)) return
  const thumbnail =
    obj.data.thumbnail || renderThumbnail(obj.data)
  const item = { ...obj.data, thumbnail }
  shelfStore.store(item)
  scene.removeObject(obj.id)
  console.log(`[VoxelGrab] Moved object to shelf ${item.id.slice(0, 8)}`)
}

handCtrl.onExplodeRequest = (obj) => {
  // Make sure the controller doesn't keep a stale reference to a destroyed object.
  if (handCtrl.getGrabbedObject() === obj) {
    handCtrl.clearGrab()
  }
  explode(obj, scene).then((fragments) => {
    console.log(
      `[VoxelGrab] Exploded ${obj.id.slice(0, 8)} into ${fragments.length} fragments`,
    )
  })
}

function showError(message) {
  dom.errorText.textContent = message
  dom.errorBox.hidden = false
}

function hideError() {
  dom.errorBox.hidden = true
}

async function boot() {
  try {
    await cameraFeed.init()
    hideError()
  } catch (err) {
    console.error('[VoxelGrab] Camera init failed', err)
    showError(err?.message || 'Could not access the webcam')
    return
  }

  // Replace the placeholder video element with the real one
  const video = cameraFeed.getVideoElement()
  video.id = 'webcam'
  if (dom.webcamPlaceholder && dom.webcamPlaceholder.parentElement) {
    dom.webcamPlaceholder.replaceWith(video)
  } else {
    dom.videoWrap.insertBefore(video, dom.maskCanvas)
  }
  video.style.width = '100%'
  video.style.height = '100%'
  video.style.objectFit = 'cover'
  video.style.position = 'absolute'
  video.style.inset = '0'
  video.style.zIndex = '1'

  try {
    await handsService.init(video)
  } catch (err) {
    console.error('[VoxelGrab] Hand model init failed', err)
    showError(err?.message || 'Hand tracking model failed to load')
    return
  }

  dom.promptBar.textContent = fsm.getPromptText()
  updateHint(States.IDLE)
  requestAnimationFrame(loop)
}

// Keyboard shortcuts
window.addEventListener('keydown', (e) => {
  if (e.key === 'd' || e.key === 'D') {
    const visible = overlay.toggle()
    console.log(`[VoxelGrab] Mask overlay ${visible ? 'on' : 'off'}`)
  }
  if (e.key === 'r' || e.key === 'R') {
    fsm.reset()
    processingThisCapture = false
    bgSub.resetReference()
    console.log('[VoxelGrab] Capture reset')
  }
})

// FPS counter for debug mode
let lastFrameTime = performance.now()
let frameCount = 0
let lastFpsUpdate = performance.now()
function updateFps() {
  frameCount++
  const now = performance.now()
  if (now - lastFpsUpdate > 500) {
    const fps = Math.round((frameCount * 1000) / (now - lastFpsUpdate))
    const objects = scene.getObjects().length
    dom.fps.textContent = `FPS ${fps}  objects ${objects}`
    dom.fps.hidden = false
    frameCount = 0
    lastFpsUpdate = now
  }
}

async function runCarve() {
  const frames = fsm.getCapturedFrames()
  if (!frames.length) {
    console.warn('[VoxelGrab] No frames captured, aborting carve')
    fsm.reset()
    processingThisCapture = false
    return
  }

  // Snapshot for offline harness
  try {
    localStorage.setItem(
      'debugFrames',
      JSON.stringify(CaptureStateMachine.serializeFrames(frames)),
    )
  } catch (e) {
    console.warn('[VoxelGrab] Could not save debugFrames', e)
  }

  try {
    const obj = await carver.carve(frames, (pct) => {
      // optional: update a progress indicator if desired
    })
    obj.thumbnail = renderThumbnail(obj)
    const vo = new VoxelObject(obj)
    scene.addObject(vo, DEFAULT_SPAWN_POS)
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

function loop(now) {
  const dt = (now - lastFrameTime) / 1000
  lastFrameTime = now

  // --- Capture & segmentation ---
  const frame = cameraFeed.getFrame()
  let maskInfo = null
  if (frame) {
    const state = fsm.getState()
    if (state !== States.IDLE && bgSub.isReferenceReady()) {
      maskInfo = bgSub.computeMask(frame)
    }
    fsm.tick(now, frame, maskInfo, bgSub)
    overlay.draw(
      cameraFeed.getVideoElement(),
      maskInfo?.mask ?? null,
      maskInfo?.width ?? frame.width,
      maskInfo?.height ?? frame.height,
    )
    if (state === States.CAPTURING) {
      overlay.drawProgressRing(fsm.getProgress())
    }
  }

  // --- Carve trigger ---
  if (fsm.getState() === States.PROCESSING && !processingThisCapture) {
    processingThisCapture = true
    runCarve()
  }

  // --- Hand interaction ---
  const hands = handsService.detectForVideo(now)
  if (hands.length) {
    handCtrl.update(hands, now, scene.getObjects(), scene.getCamera(), dom.sceneCanvas)
  } else {
    // Keep the lost-hand timeout operating even when no hands are seen
    handCtrl.update([], now, scene.getObjects(), scene.getCamera(), dom.sceneCanvas)
  }

  // --- Render ---
  scene.render()

  if (debug) {
    updateFps()
  }

  requestAnimationFrame(loop)
}

// Handle window resize for scene
window.addEventListener('resize', () => {
  scene.resize()
})

boot()
