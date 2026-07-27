import { VIDEO_WIDTH, VIDEO_HEIGHT } from '../lib/constants.js'

export class CameraFeed {
  constructor() {
    this.video = document.createElement('video')
    this.video.setAttribute('playsinline', '')
    this.video.muted = true
    this.video.autoplay = true
    this.canvas = document.createElement('canvas')
    this.ctx = this.canvas.getContext('2d', { willReadFrequently: true })
    this.stream = null
    this.ready = false
  }

  async init() {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('getUserMedia not available — use localhost or HTTPS')
    }
    this.stream = await navigator.mediaDevices.getUserMedia({
      video: {
        width: { ideal: VIDEO_WIDTH },
        height: { ideal: VIDEO_HEIGHT },
        facingMode: 'user',
      },
      audio: false,
    })
    this.video.srcObject = this.stream
    await this.video.play()
    await new Promise((resolve) => {
      if (this.video.readyState >= 2) resolve()
      else this.video.onloadeddata = () => resolve()
    })
    this.canvas.width = this.video.videoWidth || VIDEO_WIDTH
    this.canvas.height = this.video.videoHeight || VIDEO_HEIGHT
    this.ready = true
    console.log(
      `[VoxelGrab] Camera ready ${this.canvas.width}x${this.canvas.height}`,
    )
  }

  getVideoElement() {
    return this.video
  }

  /**
   * @returns {ImageData | null}
   */
  getFrame() {
    if (!this.ready) return null
    const w = this.video.videoWidth || this.canvas.width
    const h = this.video.videoHeight || this.canvas.height
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w
      this.canvas.height = h
    }
    this.ctx.drawImage(this.video, 0, 0, w, h)
    return this.ctx.getImageData(0, 0, w, h)
  }

  destroy() {
    this.ready = false
    if (this.stream) {
      for (const t of this.stream.getTracks()) t.stop()
      this.stream = null
    }
    this.video.srcObject = null
  }
}
