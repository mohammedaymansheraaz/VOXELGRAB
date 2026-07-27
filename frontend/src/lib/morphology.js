/**
 * Binary morphology on Uint8Array masks (0 or 255).
 * Always returns a new buffer.
 */

/**
 * @param {Uint8Array} mask
 * @param {number} w
 * @param {number} h
 * @param {number} kernelSize odd integer, e.g. 3
 */
export function erode(mask, w, h, kernelSize = 3) {
  const r = Math.floor(kernelSize / 2)
  const out = new Uint8Array(w * h)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let minV = 255
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          const nx = x + dx
          const ny = y + dy
          if (nx < 0 || ny < 0 || nx >= w || ny >= h) {
            minV = 0
            continue
          }
          const v = mask[ny * w + nx]
          if (v < minV) minV = v
        }
      }
      out[y * w + x] = minV
    }
  }
  return out
}

/**
 * @param {Uint8Array} mask
 * @param {number} w
 * @param {number} h
 * @param {number} kernelSize
 */
export function dilate(mask, w, h, kernelSize = 3) {
  const r = Math.floor(kernelSize / 2)
  const out = new Uint8Array(w * h)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let maxV = 0
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          const nx = x + dx
          const ny = y + dy
          if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue
          const v = mask[ny * w + nx]
          if (v > maxV) maxV = v
        }
      }
      out[y * w + x] = maxV
    }
  }
  return out
}

/** Morphological opening: erode then dilate */
export function open(mask, w, h, kernelSize = 3) {
  return dilate(erode(mask, w, h, kernelSize), w, h, kernelSize)
}
