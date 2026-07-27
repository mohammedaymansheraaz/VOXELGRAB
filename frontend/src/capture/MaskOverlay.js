const SCAN_BLUE = [77, 163, 255] // #4da3ff matching edge tint
const SCAN_ALPHA = 0.55

export class MaskOverlay {
  /**
   * @param {HTMLCanvasElement} canvas
   */
  constructor(canvas) {
    this.canvas = canvas
    this.ctx = canvas.getContext('2d')
    this.visible = true
    this.showROI = true
  }

  setVisible(v) {
    this.visible = v
  }

  toggle() {
    this.visible = !this.visible
    return this.visible
  }

  setROIVisible(v) {
    this.showROI = v
  }

  resizeToVideo(video) {
    const w = video.videoWidth || video.clientWidth || 640
    const h = video.videoHeight || video.clientHeight || 480
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w
      this.canvas.height = h
    }
    return { w, h }
  }

  /**
   * @param {HTMLVideoElement} video
   * @param {Uint8Array | null} mask
   * @param {number} maskW
   * @param {number} maskH
   * @param {{x:number,y:number,w:number,h:number} | null} roi
   * @param {string | null} classLabel
   */
  draw(video, mask, maskW, maskH, roi, classLabel) {
    const { ctx } = this
    const { w, h } = this.resizeToVideo(video)
    ctx.clearRect(0, 0, w, h)

    if (this.showROI && roi) {
      this._drawROI(roi, w / maskW, h / maskH)
    }

    if (this.visible && mask && maskW && maskH) {
      const img = ctx.getImageData(0, 0, w, h)
      const d = img.data
      const sx = w / maskW
      const sy = h / maskH
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const mx = Math.floor(x / sx)
          const my = Math.floor(y / sy)
          if (mask[my * maskW + mx]) {
            const i = (y * w + x) * 4
            d[i] = Math.min(255, d[i] * 0.5 + SCAN_BLUE[0] * 0.5)
            d[i + 1] = Math.min(255, d[i + 1] * 0.5 + SCAN_BLUE[1] * 0.5)
            d[i + 2] = Math.min(255, d[i + 2] * 0.5 + SCAN_BLUE[2] * 0.5)
            d[i + 3] = 255
          }
        }
      }
      ctx.putImageData(img, 0, 0)
      this._drawSilhouetteEdge(mask, maskW, maskH, w, h)
    }

    if (classLabel) {
      this._drawClassLabel(classLabel, w, h)
    }
  }

  _drawClassLabel(label, w, h) {
    const { ctx } = this
    ctx.font = '20px Arial, sans-serif'
    ctx.fillStyle = 'rgba(77, 163, 255, 0.8)'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(label, w / 2, h - 30)
  }

  _drawROI(roi, sx, sy) {
    const { ctx } = this
    const x = roi.x * sx
    const y = roi.y * sy
    const w = roi.w * sx
    const h = roi.h * sy
    ctx.save()
    ctx.lineWidth = 2
    ctx.strokeStyle = 'rgba(77, 163, 255, 0.85)'
    ctx.setLineDash([8, 6])
    ctx.strokeRect(x, y, w, h)

    // corner marks
    ctx.setLineDash([])
    ctx.strokeStyle = 'rgba(77, 163, 255, 0.95)'
    const corner = 16
    ctx.beginPath()
    ctx.moveTo(x, y + corner)
    ctx.lineTo(x, y)
    ctx.lineTo(x + corner, y)
    ctx.moveTo(x + w, y + corner)
    ctx.lineTo(x + w, y)
    ctx.lineTo(x + w - corner, y)
    ctx.moveTo(x, y + h - corner)
    ctx.lineTo(x, y + h)
    ctx.lineTo(x + corner, y + h)
    ctx.moveTo(x + w, y + h - corner)
    ctx.lineTo(x + w, y + h)
    ctx.lineTo(x + w - corner, y + h)
    ctx.stroke()
    ctx.restore()
  }

  _drawSilhouetteEdge(mask, maskW, maskH, w, h) {
    const { ctx } = this
    const sx = w / maskW
    const sy = h / maskH
    ctx.save()
    ctx.strokeStyle = 'rgba(77, 163, 255, 0.9)'
    ctx.lineWidth = Math.max(1, Math.min(w, h) * 0.002)
    ctx.beginPath()
    for (let y = 1; y < maskH - 1; y++) {
      for (let x = 1; x < maskW - 1; x++) {
        const i = y * maskW + x
        if (!mask[i]) continue
        const px = (x + 0.5) * sx
        const py = (y + 0.5) * sy
        if (!mask[i - 1] || !mask[i + 1] || !mask[i - maskW] || !mask[i + maskW]) {
          ctx.moveTo(px - 1, py)
          ctx.lineTo(px + 1, py)
        }
      }
    }
    ctx.stroke()
    ctx.restore()
  }

  /**
   * Draw a progress ring split into 4 quadrants. Each value 0–1.
   * @param {[number, number, number, number]} quadrants
   */
  drawQuadrantArcs(quadrants = [0, 0, 0, 0]) {
    const { ctx } = this
    const w = this.canvas.width
    const h = this.canvas.height
    const cx = w / 2
    const cy = h / 2
    const radius = Math.min(w, h) * 0.28
    const lw = Math.max(5, Math.min(w, h) * 0.018)
    const gap = 0.14 // radians gap between arcs

    ctx.save()
    ctx.lineWidth = lw
    ctx.lineCap = 'round'

    const base = [
      [-Math.PI / 2, 0],
      [0, Math.PI / 2],
      [Math.PI / 2, Math.PI],
      [Math.PI, Math.PI * 1.5],
    ]

    // full background arcs
    ctx.strokeStyle = 'rgba(255,255,255,0.18)'
    for (const [start, end] of base) {
      ctx.beginPath()
      ctx.arc(cx, cy, radius, start + gap / 2, end - gap / 2)
      ctx.stroke()
    }

    // filled progress arcs
    ctx.strokeStyle = '#4da3ff'
    for (let q = 0; q < 4; q++) {
      const [start, end] = base[q]
      const pct = Math.max(0, Math.min(1, quadrants[q]))
      if (pct <= 0) continue
      const span = end - start - gap
      ctx.beginPath()
      ctx.arc(cx, cy, radius, start + gap / 2, start + gap / 2 + span * pct)
      ctx.stroke()
    }
    ctx.restore()
  }
}
