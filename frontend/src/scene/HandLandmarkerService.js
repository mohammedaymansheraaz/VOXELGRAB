import { FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision'
import { HAND_TRACKING_FPS } from '../lib/constants.js'

export class HandLandmarkerService {
  constructor() {
    this.landmarker = null
    this.video = null
    this.hands = []
    this._lastDetect = 0
    this._interval = 1000 / HAND_TRACKING_FPS
  }

  /**
   * @param {HTMLVideoElement} videoEl
   */
  async init(videoEl) {
    this.video = videoEl
    const vision = await FilesetResolver.forVisionTasks(
      'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.35/wasm',
    )
    this.landmarker = await HandLandmarker.createFromOptions(vision, {
      baseOptions: {
        modelAssetPath: '/models/hand_landmarker.task',
        delegate: 'GPU',
      },
      runningMode: 'VIDEO',
      numHands: 2,
    })
    console.log('[VoxelGrab] HandLandmarker ready')
  }

  /**
   * Throttled detection. Returns latest hands array.
   * @param {number} timeMs
   */
  detectForVideo(timeMs) {
    if (!this.landmarker || !this.video || this.video.readyState < 2) {
      return this.hands
    }
    if (timeMs - this._lastDetect < this._interval) {
      return this.hands
    }
    this._lastDetect = timeMs
    try {
      const result = this.landmarker.detectForVideo(this.video, timeMs)
      const hands = []
      const landmarks = result.landmarks || []
      const handedness = result.handednesses || result.handedness || []
      for (let i = 0; i < landmarks.length; i++) {
        hands.push({
          landmarks: landmarks[i],
          handedness: handedness[i]?.[0]?.categoryName || 'Unknown',
        })
      }
      this.hands = hands
    } catch (err) {
      console.warn('[VoxelGrab] Hand detect error', err)
    }
    return this.hands
  }

  getHands() {
    return this.hands
  }

  destroy() {
    this.landmarker?.close?.()
    this.landmarker = null
    this.hands = []
  }
}
