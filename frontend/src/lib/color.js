/** sRGB → CIE Lab helpers for background subtraction */

function srgbToLinear(c) {
  const x = c / 255
  return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4
}

/**
 * @param {number} r 0–255
 * @param {number} g 0–255
 * @param {number} b 0–255
 * @returns {[number, number, number]} Lab
 */
export function rgbToLab(r, g, b) {
  const R = srgbToLinear(r)
  const G = srgbToLinear(g)
  const B = srgbToLinear(b)

  let x = R * 0.4124564 + G * 0.3575761 + B * 0.1804375
  let y = R * 0.2126729 + G * 0.7151522 + B * 0.072175
  let z = R * 0.0193339 + G * 0.119192 + B * 0.9503041

  // D65 white
  x /= 0.95047
  y /= 1.0
  z /= 1.08883

  const f = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116)
  const fx = f(x)
  const fy = f(y)
  const fz = f(z)

  const L = 116 * fy - 16
  const a = 500 * (fx - fy)
  const bb = 200 * (fy - fz)
  return [L, a, bb]
}

/**
 * @param {[number, number, number]} lab1
 * @param {[number, number, number]} lab2
 */
export function labDistance(lab1, lab2) {
  const dL = lab1[0] - lab2[0]
  const da = lab1[1] - lab2[1]
  const db = lab1[2] - lab2[2]
  return Math.sqrt(dL * dL + da * da + db * db)
}

/**
 * @param {ImageData} imageData
 * @returns {Float32Array} length = w*h*3 (L,a,b interleaved)
 */
export function imageDataToLabBuffer(imageData) {
  const { data, width, height } = imageData
  const out = new Float32Array(width * height * 3)
  for (let i = 0, p = 0; i < data.length; i += 4, p += 3) {
    const lab = rgbToLab(data[i], data[i + 1], data[i + 2])
    out[p] = lab[0]
    out[p + 1] = lab[1]
    out[p + 2] = lab[2]
  }
  return out
}
