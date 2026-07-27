/**
 * 4-connected largest component on binary mask (0 / 255).
 * @param {Uint8Array} mask
 * @param {number} w
 * @param {number} h
 * @returns {{ mask: Uint8Array, area: number }}
 */
export function largestComponent(mask, w, h) {
  const n = w * h
  const visited = new Uint8Array(n)
  let bestArea = 0
  let bestLabel = -1
  const labels = new Int32Array(n).fill(-1)
  let label = 0

  const qx = new Int32Array(n)
  const qy = new Int32Array(n)

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x
      if (mask[i] === 0 || visited[i]) continue

      let area = 0
      let qh = 0
      let qt = 0
      qx[qt] = x
      qy[qt] = y
      qt++
      visited[i] = 1
      labels[i] = label

      while (qh < qt) {
        const cx = qx[qh]
        const cy = qy[qh]
        qh++
        area++
        const neighbors = [
          [cx + 1, cy],
          [cx - 1, cy],
          [cx, cy + 1],
          [cx, cy - 1],
        ]
        for (const [nx, ny] of neighbors) {
          if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue
          const ni = ny * w + nx
          if (visited[ni] || mask[ni] === 0) continue
          visited[ni] = 1
          labels[ni] = label
          qx[qt] = nx
          qy[qt] = ny
          qt++
        }
      }

      if (area > bestArea) {
        bestArea = area
        bestLabel = label
      }
      label++
    }
  }

  const out = new Uint8Array(n)
  if (bestLabel < 0) return { mask: out, area: 0 }

  for (let i = 0; i < n; i++) {
    if (labels[i] === bestLabel) out[i] = 255
  }
  return { mask: out, area: bestArea }
}
