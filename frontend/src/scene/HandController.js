import {
  PINCH_RATIO,
  HAND_LOST_MS,
  SCALE_MIN,
  SCALE_MAX,
  INTERACTION_PLANE_Z,
} from '../lib/constants.js'
import { raycastToPlane } from '../lib/camera.js'
import { detectOpenPalm } from '../detach/ProceduralFracture.js'

function dist(a, b) {
  const dx = a.x - b.x
  const dy = a.y - b.y
  const dz = (a.z ?? 0) - (b.z ?? 0)
  return Math.hypot(dx, dy, dz)
}

function handWorldFromLandmarks(landmarks, camera) {
  const palm = landmarks[9]
  // Mirror horizontally so the world point follows the mirrored webcam view.
  return raycastToPlane(1 - palm.x, palm.y, camera, INTERACTION_PLANE_Z)
}

function isPinching(landmarks) {
  const handSize = dist(landmarks[0], landmarks[9]) || 1e-6
  return dist(landmarks[4], landmarks[8]) / handSize < PINCH_RATIO
}

export class HandController {
  constructor() {
    this.grabbed = null
    this.grabOffset = { x: 0, y: 0, z: 0 }
    this.lastHandSeenAt = 0
    this.prevTwoHandSep = null
    this.prevWristAngle = null
    this.onExplodeRequest = null
    this.onRelease = null // (object, screenX, screenY) => void
    this._explodeCooldownUntil = 0
  }

  getGrabbedObject() {
    return this.grabbed
  }

  clearGrab() {
    this.grabbed = null
    this.prevWristAngle = null
    this.prevTwoHandSep = null
  }

  /**
   * @param {Array} hands
   * @param {number} nowMs
   * @param {import('./VoxelObject.js').VoxelObject[]} objects
   * @param {import('three').PerspectiveCamera} camera
   * @param {HTMLCanvasElement} canvas for screen projection on release
   */
  update(hands, nowMs, objects, camera, canvas) {
    const pinchingHands = []
    for (const h of hands) {
      if (!h.landmarks || h.landmarks.length < 21) continue
      if (isPinching(h.landmarks)) {
        pinchingHands.push(h)
      }
    }

    if (hands.length > 0) this.lastHandSeenAt = nowMs

    // Open palm explode (no pinch)
    if (
      nowMs > this._explodeCooldownUntil &&
      hands.length > 0 &&
      pinchingHands.length === 0
    ) {
      for (const h of hands) {
        if (detectOpenPalm(h.landmarks)) {
          const world = handWorldFromLandmarks(h.landmarks, camera)
          const target = this._findNear(world, objects)
          if (target && typeof this.onExplodeRequest === 'function') {
            this._explodeCooldownUntil = nowMs + 1000
            this.onExplodeRequest(target)
            break
          }
        }
      }
    }

    // Two-hand resize
    if (pinchingHands.length >= 2 && this.grabbed) {
      const p0 = handWorldFromLandmarks(pinchingHands[0].landmarks, camera)
      const p1 = handWorldFromLandmarks(pinchingHands[1].landmarks, camera)
      const sep = Math.hypot(p0.x - p1.x, p0.y - p1.y, p0.z - p1.z)
      if (this.prevTwoHandSep != null && sep > 1e-5) {
        const factor = sep / this.prevTwoHandSep
        const next = Math.min(
          SCALE_MAX,
          Math.max(SCALE_MIN, this.grabbed.getScale() * factor),
        )
        this.grabbed.setScale(next)
      }
      this.prevTwoHandSep = sep
      this.prevWristAngle = null
      // still move to midpoint
      const mid = {
        x: (p0.x + p1.x) / 2,
        y: (p0.y + p1.y) / 2,
        z: (p0.z + p1.z) / 2,
      }
      this.grabbed.setPosition(
        mid.x + this.grabOffset.x,
        mid.y + this.grabOffset.y,
        mid.z + this.grabOffset.z,
      )
      return
    }
    this.prevTwoHandSep = null

    // Single-hand grab / move / rotate
    if (pinchingHands.length === 1) {
      const h = pinchingHands[0]
      const world = handWorldFromLandmarks(h.landmarks, camera)

      if (!this.grabbed) {
        const target = this._findNear(world, objects)
        if (target) {
          this.grabbed = target
          const pos = target.getPosition()
          this.grabOffset = {
            x: pos.x - world.x,
            y: pos.y - world.y,
            z: pos.z - world.z,
          }
          const lm = h.landmarks
          this.prevWristAngle = Math.atan2(
            lm[9].y - lm[0].y,
            lm[9].x - lm[0].x,
          )
        }
      } else {
        this.grabbed.setPosition(
          world.x + this.grabOffset.x,
          world.y + this.grabOffset.y,
          world.z + this.grabOffset.z,
        )
        // wrist yaw
        const lm = h.landmarks
        const angle = Math.atan2(lm[9].y - lm[0].y, lm[9].x - lm[0].x)
        if (this.prevWristAngle != null) {
          const delta = angle - this.prevWristAngle
          this.grabbed.setRotation(this.grabbed.root.rotation.y + delta * 1.5)
        }
        this.prevWristAngle = angle
      }
      return
    }

    // No pinch → release
    if (this.grabbed) {
      const opened = pinchingHands.length === 0 && hands.length > 0
      const lostAll =
        pinchingHands.length === 0 &&
        hands.length === 0 &&
        nowMs - this.lastHandSeenAt > HAND_LOST_MS
      if (opened || lostAll) {
        this._release(camera, canvas)
      }
    }
  }

  _findNear(world, objects) {
    let best = null
    let bestD = Infinity
    for (const obj of objects) {
      const sphere = obj.getBoundingSphere()
      const radius = Math.max(sphere.radius, 0.05) * 0.6 + obj.getScale() * 0.05
      const d = Math.hypot(
        world.x - sphere.center.x,
        world.y - sphere.center.y,
        world.z - sphere.center.z,
      )
      if (d < radius && d < bestD) {
        bestD = d
        best = obj
      }
    }
    return best
  }

  _release(camera, canvas) {
    const obj = this.grabbed
    this.grabbed = null
    this.prevWristAngle = null
    this.prevTwoHandSep = null
    if (!obj || typeof this.onRelease !== 'function') return

    // Project object to screen for shelf zone test
    const pos = obj.getPosition()
    const v = pos.clone().project(camera)
    const w = canvas.clientWidth
    const h = canvas.clientHeight
    const screenX = (v.x * 0.5 + 0.5) * w
    const screenY = (-v.y * 0.5 + 0.5) * h
    this.onRelease(obj, screenX, screenY, w, h)
  }
}
