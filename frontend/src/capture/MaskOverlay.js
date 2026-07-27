export class MaskOverlay {
  /**
   * @param {HTMLCanvasElement} canvas
   */
  constructor(canvas) {
    this.canvas = canvas
    this.ctx = canvas.getContext('2d')
    this.visible = true
  }

  setVisible(v) {
    this.visible = v
  }

  toggle() {
    this.visible = !this.visible
    return this.visible
  }

  /**
   * @param {HTMLVideoElement} video
   * @param {Uint8Array | null} mask
   * @param {number} maskW
   * @param {number} maskH
   */
  draw(video, mask, maskW, maskH) {
    const canvas = this.canvas
    const w = video.videoWidth || canvas.clientWidth || 640
    const h = video.videoHeight || canvas.clientHeight || 480
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w
      canvas.height = h
    }
    const ctx = this.ctx
    ctx.clearRect(0, 0, w, h)
    ctx.drawImage(video, 0, 0, w, h)

    if (this.visible && mask && maskW && maskH) {
      const img = ctx.getImageData(0, 0, w, h)
      const d = img.data
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const mx = Math.floor((x / w) * maskW)
          const my = Math.floor((y / h) * maskH)
          if (mask[my * maskW + mx]) {
            const i = (y * w + x) * 4
            d[i] = Math.min(255, d[i] * 0.4 + 0 * 0.6)
            d[i + 1] = Math.min(255, d[i + 1] * 0.4 + 220 * 0.6)
            d[i + 2] = Math.min(255, d[i + 2] * 0.4 + 80 * 0.6)
          }
        }
      }
      ctx.putImageData(img, 0, 0)
    }
  }

  /**
   * Draw circular progress ring (0–1) centered on canvas.
   * @param {number} pct 0–1
   */
  drawProgressRing(pct) {
    const ctx = this.ctx
    const w = this.canvas.width
    const h = this.canvas.height
    const cx = w / 2
    const cy = h / 2
    const radius = Math.min(w, h) * 0.28
    ctx.save()
    ctx.lineWidth = Math.max(4, Math.min(w, h) * 0.015)
    ctx.strokeStyle = 'rgba(255,255,255,0.25)'
    ctx.beginPath()
    ctx.arc(cx, cy, radius, 0, Math.PI * 2)
    ctx.stroke()
    ctx.strokeStyle = '#4da3ff'
    ctx.beginPath()
    ctx.arc(cx, cy, radius, -Math.PI / 2, -Math.PI / 2 + pct * Math.PI * 2)
    ctx.stroke()
    ctx.restore()
  }
}
