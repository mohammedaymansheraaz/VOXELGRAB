import {
  CAPTURE_DURATION_MS,
  FRAME_INTERVAL_MS,
  MIN_BLOB_AREA_PX,
  BLOB_STABLE_MS,
  OBJECT_CONFIRM_DELAY_MS,
} from '../lib/constants.js'
import { createHandMask, subtractHandsFromMask } from './HandSubtractor.js'

export const States = {
  IDLE: 'IDLE',
  WAITING_OBJECT: 'WAITING_OBJECT',
  OBJECT_LOCKED: 'OBJECT_LOCKED',
  CAPTURING: 'CAPTURING',
  PROCESSING: 'PROCESSING',
  READY: 'READY',
}

const PROMPTS = {
  [States.IDLE]: 'Point the camera at your object',
  [States.WAITING_OBJECT]: 'Hold your object steady in frame',
  [States.OBJECT_LOCKED]: 'Object locked — adjust scan box or wait for auto-scan',
  [States.CAPTURING]: '',
  [States.PROCESSING]: 'Reconstructing…',
  [States.READY]: 'Done — grab it',
}

export class CaptureStateMachine {
  constructor() {
    this.state = States.IDLE
    this.onStateChange = null
    this.lockedSince = null
    this.captureStartedAt = null
    this.lastSampleAt = 0
    this.frames = []
    this.progress = 0
    this.roi = null
    this.lockedDetection = null
    this._handLandmarks = []
  }

  getState() { return this.state }
  getProgress() { return this.progress }
  getPromptText() { return PROMPTS[this.state] ?? '' }
  getCapturedFrames() { return this.frames }
  getLockedDetection() { return this.lockedDetection }
  getHandLandmarks() { return this._handLandmarks }

  setHandLandmarks(landmarks) {
    this._handLandmarks = landmarks ? [...landmarks] : []
  }

  setROI(rect) {
    this.roi = rect ? { ...rect } : null
  }

  getROI() { return this.roi ? { ...this.roi } : null }

  confirmObject() {
    if (this.state !== States.OBJECT_LOCKED) return
    this.lockedSince = null
    this._startCapturing(performance.now())
  }

  _startCapturing(nowMs) {
    this.captureStartedAt = nowMs
    this.lastSampleAt = 0
    this.frames = []
    this.progress = 0
    this._setState(States.CAPTURING)
  }

  _setState(next) {
    if (next === this.state) return
    const prev = this.state
    this.state = next
    console.log(`[VoxelGrab] State ${prev} → ${next}`)
    if (typeof this.onStateChange === 'function') {
      this.onStateChange(next, prev)
    }
  }

  tick(nowMs, detectionsWithMasks, imgW, imgH) {
    switch (this.state) {
      case States.IDLE: {
        if (detectionsWithMasks && detectionsWithMasks.length > 0) {
          this._setState(States.WAITING_OBJECT)
        }
        break
      }
      case States.WAITING_OBJECT: {
        if (!detectionsWithMasks || detectionsWithMasks.length === 0) {
          break
        }
        const best = detectionsWithMasks.reduce((a, b) =>
          (b.box?.w || 0) * (b.box?.h || 0) > (a.box?.w || 0) * (a.box?.h || 0) ? b : a,
        )
        const area = (best.box?.w || 0) * (best.box?.h || 0)
        if (area < MIN_BLOB_AREA_PX) break

        if (this.lockedSince == null) this.lockedSince = nowMs
        if (nowMs - this.lockedSince >= BLOB_STABLE_MS) {
          this.lockedDetection = { ...best }
          this.lockedSince = null
          if (best.box) this.roi = { ...best.box }
          this._setState(States.OBJECT_LOCKED)
        }
        break
      }
      case States.OBJECT_LOCKED: {
        if (this.lockedSince == null) this.lockedSince = nowMs
        if (nowMs - this.lockedSince >= OBJECT_CONFIRM_DELAY_MS) {
          this.lockedSince = null
          this._startCapturing(nowMs)
        }
        break
      }
      case States.CAPTURING: {
        const elapsed = nowMs - this.captureStartedAt
        this.progress = Math.min(1, elapsed / CAPTURE_DURATION_MS)

        if (this.lastSampleAt === 0 || nowMs - this.lastSampleAt >= FRAME_INTERVAL_MS) {
          this.lastSampleAt = nowMs
          this._captureFrame(detectionsWithMasks, imgW, imgH, elapsed)
        }

        if (elapsed >= CAPTURE_DURATION_MS) {
          this.progress = 1
          this._setState(States.PROCESSING)
        }
        break
      }
      case States.PROCESSING:
      case States.READY:
      default:
        break
    }
  }

  _captureFrame(detectionsWithMasks, imgW, imgH, elapsed) {
    let mask = null
    if (this.lockedDetection) {
      if (detectionsWithMasks && detectionsWithMasks.length > 0) {
        const match = detectionsWithMasks.find(
          (d) => d.classId === this.lockedDetection.classId,
        )
        if (match && match.mask) {
          mask = this._applyROI(match.mask, imgW, imgH)
          mask = this._subtractHands(mask, imgW, imgH)
        }
      }
      if (!mask && this.lockedDetection.mask) {
        mask = this._applyROI(this.lockedDetection.mask, imgW, imgH)
        mask = this._subtractHands(mask, imgW, imgH)
      }
    }

    if (!mask) {
      mask = new Uint8Array(imgW * imgH)
    }
    // Also subtract hands from the final mask
    mask = this._subtractHands(mask, imgW, imgH)

    this.frames.push({
      timestamp: elapsed,
      azimuth: (elapsed / CAPTURE_DURATION_MS) * 360,
      width: imgW,
      height: imgH,
      mask,
      roi: this.roi ? { ...this.roi } : null,
    })
  }

  _applyROI(mask, imgW, imgH) {
    if (!this.roi) return new Uint8Array(mask)
    const out = new Uint8Array(mask)
    const { x, y, w, h } = this.roi
    const x1 = Math.min(imgW, Math.round(x + w))
    const y1 = Math.min(imgH, Math.round(y + h))
    const x0 = Math.max(0, Math.round(x))
    const y0 = Math.max(0, Math.round(y))
    for (let py = 0; py < imgH; py++) {
      for (let px = 0; px < imgW; px++) {
        if (px < x0 || px >= x1 || py < y0 || py >= y1) {
          out[py * imgW + px] = 0
        }
      }
    }
    return out
  }

  _subtractHands(mask, imgW, imgH) {
    const landmarks = this._handLandmarks
    if (!landmarks || landmarks.length === 0) return mask
    const handMask = createHandMask(landmarks, imgW, imgH)
    return subtractHandsFromMask(mask, imgW, imgH, [handMask])
  }

  setReady() {
    this._setState(States.READY)
  }

  ensureProcessing() {
    if (this.state !== States.PROCESSING) this._setState(States.PROCESSING)
  }

  reset() {
    this.lockedSince = null
    this.captureStartedAt = null
    this.lastSampleAt = 0
    this.frames = []
    this.progress = 0
    this.roi = null
    this.lockedDetection = null
    this._handLandmarks = []
    this._setState(States.IDLE)
  }

  static serializeFrames(frames) {
    return frames.map((f) => ({
      timestamp: f.timestamp,
      azimuth: f.azimuth,
      width: f.width,
      height: f.height,
      maskB64: uint8ToBase64(f.mask),
      roi: f.roi,
    }))
  }

  static deserializeFrames(serialized) {
    return serialized.map((f) => ({
      timestamp: f.timestamp,
      azimuth: f.azimuth,
      width: f.width,
      height: f.height,
      mask: base64ToUint8(f.maskB64),
      roi: f.roi,
    }))
  }
}

function uint8ToBase64(u8) {
  let s = ''
  const chunk = 0x8000
  for (let i = 0; i < u8.length; i += chunk) {
    s += String.fromCharCode(...u8.subarray(i, i + chunk))
  }
  return btoa(s)
}

function base64ToUint8(b64) {
  const s = atob(b64)
  const u8 = new Uint8Array(s.length)
  for (let i = 0; i < s.length; i++) u8[i] = s.charCodeAt(i)
  return u8
}
