import {
  CAPTURE_DURATION_MS,
  FRAME_INTERVAL_MS,
  BG_STABLE_MS,
  BG_VARIANCE_THRESHOLD,
  MIN_BLOB_AREA_PX,
  BLOB_STABLE_MS,
} from '../lib/constants.js'

export const States = {
  IDLE: 'IDLE',
  AWAITING_OBJECT: 'AWAITING_OBJECT',
  OBJECT_DETECTED: 'OBJECT_DETECTED',
  CAPTURING: 'CAPTURING',
  PROCESSING: 'PROCESSING',
  READY: 'READY',
}

const OBJECT_CONFIRM_DELAY_MS = 3500

const PROMPTS = {
  [States.IDLE]: 'Point the camera at a plain, empty surface',
  [States.AWAITING_OBJECT]:
    'Now place your object in frame — hold it 25–35 cm from the camera',
  [States.OBJECT_DETECTED]: 'Got it. Rotate it slowly — keep going',
  [States.CAPTURING]: '',
  [States.PROCESSING]: 'Reconstructing…',
  [States.READY]: 'Done — grab it',
}

export class CaptureStateMachine {
  constructor() {
    this.state = States.IDLE
    this.onStateChange = null
    this.stableSince = null
    this.blobStableSince = null
    this.objectDetectedAt = null
    this.captureStartedAt = null
    this.lastSampleAt = 0
    this.frames = []
    this.progress = 0
    this.roi = null
  }

  getState() {
    return this.state
  }

  getProgress() {
    return this.progress
  }

  getPromptText() {
    return PROMPTS[this.state] ?? ''
  }

  getCapturedFrames() {
    return this.frames
  }

  setROI(rect) {
    this.roi = rect ? { ...rect } : null
  }

  getROI() {
    return this.roi
  }

  /** Immediate confirm during OBJECT_DETECTED (e.g. Enter / Start scanning button). */
  confirmObject() {
    if (this.state !== States.OBJECT_DETECTED) return
    this.objectDetectedAt = null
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

  /**
   * @param {number} nowMs performance.now()
   * @param {ImageData | null} frame
   * @param {{ mask: Uint8Array, area: number, width: number, height: number } | null} maskInfo
   * @param {import('./BackgroundSubtraction.js').BackgroundSubtraction} bg
   */
  tick(nowMs, frame, maskInfo, bg) {
    if (!frame) return

    switch (this.state) {
      case States.IDLE: {
        bg.accumulateForReference(frame)
        const variance = bg.frameVarianceHint(frame)
        if (variance < BG_VARIANCE_THRESHOLD && bg.refCount >= 3) {
          if (this.stableSince == null) this.stableSince = nowMs
          if (
            nowMs - this.stableSince >= BG_STABLE_MS &&
            bg.isReferenceReady()
          ) {
            this.stableSince = null
            this._setState(States.AWAITING_OBJECT)
          }
        } else {
          this.stableSince = null
        }
        break
      }
      case States.AWAITING_OBJECT: {
        if (!maskInfo) break
        if (maskInfo.area >= MIN_BLOB_AREA_PX) {
          if (this.blobStableSince == null) this.blobStableSince = nowMs
          if (nowMs - this.blobStableSince >= BLOB_STABLE_MS) {
            this.blobStableSince = null
            this.objectDetectedAt = nowMs
            this._setState(States.OBJECT_DETECTED)
          }
        } else {
          this.blobStableSince = null
        }
        break
      }
      case States.OBJECT_DETECTED: {
        if (
          this.objectDetectedAt != null &&
          nowMs - this.objectDetectedAt >= OBJECT_CONFIRM_DELAY_MS
        ) {
          this.objectDetectedAt = null
          this._startCapturing(nowMs)
        }
        break
      }
      case States.CAPTURING: {
        const elapsed = nowMs - this.captureStartedAt
        this.progress = Math.min(1, elapsed / CAPTURE_DURATION_MS)
        if (
          this.lastSampleAt === 0 ||
          nowMs - this.lastSampleAt >= FRAME_INTERVAL_MS
        ) {
          this.lastSampleAt = nowMs
          if (maskInfo) {
            const { data, width, height } = frame
            const rgb = new Uint8Array(width * height * 3)
            for (let p = 0, q = 0; p < data.length; p += 4, q += 3) {
              rgb[q] = data[p]
              rgb[q + 1] = data[p + 1]
              rgb[q + 2] = data[p + 2]
            }
            this.frames.push({
              timestamp: elapsed,
              azimuth: (elapsed / CAPTURE_DURATION_MS) * 360,
              width,
              height,
              mask: new Uint8Array(maskInfo.mask),
              rgb,
              roi: this.roi ? { ...this.roi } : null,
            })
          }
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

  setReady() {
    this._setState(States.READY)
  }

  /** Stay in PROCESSING until carver finishes (already entered from CAPTURING). */
  ensureProcessing() {
    if (this.state !== States.PROCESSING) this._setState(States.PROCESSING)
  }

  reset() {
    this.stableSince = null
    this.blobStableSince = null
    this.objectDetectedAt = null
    this.captureStartedAt = null
    this.lastSampleAt = 0
    this.frames = []
    this.progress = 0
    this.roi = null
    this._setState(States.IDLE)
  }

  /** Serialize last capture for localStorage (mask as base64). */
  static serializeFrames(frames) {
    return frames.map((f) => ({
      timestamp: f.timestamp,
      azimuth: f.azimuth,
      width: f.width,
      height: f.height,
      maskB64: uint8ToBase64(f.mask),
      // Downscale-ish: store every 4th pixel of rgb for debug only optional
      rgbB64: f.rgb ? uint8ToBase64(f.rgb) : null,
    }))
  }

  static deserializeFrames(serialized) {
    return serialized.map((f) => ({
      timestamp: f.timestamp,
      azimuth: f.azimuth,
      width: f.width,
      height: f.height,
      mask: base64ToUint8(f.maskB64),
      rgb: f.rgbB64 ? base64ToUint8(f.rgbB64) : null,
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
