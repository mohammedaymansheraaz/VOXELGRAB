import { rgbToLab, labDistance } from '../lib/color.js'
import { open } from '../lib/morphology.js'
import { largestComponent } from '../lib/connectedComponents.js'
import {
  BG_STABLE_FRAMES,
  LAB_THRESHOLD,
  MORPH_KERNEL,
} from '../lib/constants.js'

export class BackgroundSubtraction {
  constructor() {
    this.refSum = null
    this.refCount = 0
    this.referenceLab = null
    this.refWidth = 0
    this.refHeight = 0
  }

  /**
   * Accumulate frames toward an averaged reference.
   * @param {ImageData} frame
   */
  accumulateForReference(frame) {
    const { data, width, height } = frame
    const n = width * height * 4
    if (!this.refSum || this.refWidth !== width || this.refHeight !== height) {
      this.refSum = new Float64Array(n)
      this.refCount = 0
      this.refWidth = width
      this.refHeight = height
      this.referenceLab = null
    }
    for (let i = 0; i < n; i++) this.refSum[i] += data[i]
    this.refCount++
    if (this.refCount >= BG_STABLE_FRAMES) {
      this._finalizeReference()
    }
  }

  _finalizeReference() {
    const nPix = this.refWidth * this.refHeight
    this.referenceLab = new Float32Array(nPix * 3)
    for (let p = 0; p < nPix; p++) {
      const i = p * 4
      const r = this.refSum[i] / this.refCount
      const g = this.refSum[i + 1] / this.refCount
      const b = this.refSum[i + 2] / this.refCount
      const lab = rgbToLab(r, g, b)
      const o = p * 3
      this.referenceLab[o] = lab[0]
      this.referenceLab[o + 1] = lab[1]
      this.referenceLab[o + 2] = lab[2]
    }
  }

  /**
   * @param {ImageData} imageData
   */
  setReference(imageData) {
    this.refWidth = imageData.width
    this.refHeight = imageData.height
    this.refSum = null
    this.refCount = BG_STABLE_FRAMES
    const nPix = this.refWidth * this.refHeight
    this.referenceLab = new Float32Array(nPix * 3)
    const { data } = imageData
    for (let p = 0; p < nPix; p++) {
      const i = p * 4
      const lab = rgbToLab(data[i], data[i + 1], data[i + 2])
      const o = p * 3
      this.referenceLab[o] = lab[0]
      this.referenceLab[o + 1] = lab[1]
      this.referenceLab[o + 2] = lab[2]
    }
  }

  getReference() {
    return this.referenceLab
  }

  isReferenceReady() {
    return this.referenceLab != null
  }

  resetReference() {
    this.refSum = null
    this.refCount = 0
    this.referenceLab = null
  }

  /**
   * Mean absolute RGB variance vs running average (for IDLE stability).
   * @param {ImageData} frame
   */
  frameVarianceHint(frame) {
    if (!this.refSum || this.refCount === 0) return 999
    const { data, width, height } = frame
    if (width !== this.refWidth || height !== this.refHeight) return 999
    let acc = 0
    const nPix = width * height
    const step = Math.max(1, Math.floor(nPix / 2000))
    let samples = 0
    for (let p = 0; p < nPix; p += step) {
      const i = p * 4
      const r = this.refSum[i] / this.refCount
      const g = this.refSum[i + 1] / this.refCount
      const b = this.refSum[i + 2] / this.refCount
      acc +=
        Math.abs(data[i] - r) +
        Math.abs(data[i + 1] - g) +
        Math.abs(data[i + 2] - b)
      samples++
    }
    return acc / (samples * 3)
  }

  /**
   * @param {ImageData} frame
   * @returns {{ mask: Uint8Array, area: number, width: number, height: number }}
   */
  computeMask(frame) {
    const { data, width, height } = frame
    const n = width * height
    const raw = new Uint8Array(n)

    if (!this.referenceLab || width !== this.refWidth || height !== this.refHeight) {
      return { mask: raw, area: 0, width, height }
    }

    for (let p = 0; p < n; p++) {
      const i = p * 4
      const lab = rgbToLab(data[i], data[i + 1], data[i + 2])
      const o = p * 3
      const ref = [
        this.referenceLab[o],
        this.referenceLab[o + 1],
        this.referenceLab[o + 2],
      ]
      raw[p] = labDistance(lab, ref) > LAB_THRESHOLD ? 255 : 0
    }

    const cleaned = open(raw, width, height, MORPH_KERNEL)
    const { mask, area } = largestComponent(cleaned, width, height)
    return { mask, area, width, height }
  }
}
