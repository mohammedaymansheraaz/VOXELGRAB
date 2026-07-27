import { HAND_MASK_DILATE_KERNEL } from '../lib/constants.js'

function cross(ax, ay, bx, by) {
  return ax * by - ay * bx
}

export function convexHull(points) {
  const pts = points.map((p) => ({ x: p.x, y: p.y }))
  pts.sort((a, b) => a.x - b.x || a.y - b.y)
  if (pts.length <= 1) return pts

  const lower = []
  for (const p of pts) {
    while (lower.length >= 2 && cross(
      lower[lower.length - 1].x - lower[lower.length - 2].x,
      lower[lower.length - 1].y - lower[lower.length - 2].y,
      p.x - lower[lower.length - 2].x,
      p.y - lower[lower.length - 2].y,
    ) <= 0) {
      lower.pop()
    }
    lower.push(p)
  }

  const upper = []
  for (let i = pts.length - 1; i >= 0; i--) {
    const p = pts[i]
    while (upper.length >= 2 && cross(
      upper[upper.length - 1].x - upper[upper.length - 2].x,
      upper[upper.length - 1].y - upper[upper.length - 2].y,
      p.x - upper[upper.length - 2].x,
      p.y - upper[upper.length - 2].y,
    ) <= 0) {
      upper.pop()
    }
    upper.push(p)
  }

  lower.pop()
  upper.pop()
  return lower.concat(upper)
}

export function fillPolygon(mask, w, h, polygon, val) {
  if (polygon.length < 3) return

  const yMin = Math.max(0, Math.floor(Math.min(...polygon.map((p) => p.y))))
  const yMax = Math.min(h - 1, Math.ceil(Math.max(...polygon.map((p) => p.y))))

  for (let y = yMin; y <= yMax; y++) {
    const intersections = []
    for (let i = 0; i < polygon.length; i++) {
      const j = (i + 1) % polygon.length
      const x1 = polygon[i].x
      const y1 = polygon[i].y
      const x2 = polygon[j].x
      const y2 = polygon[j].y
      if ((y1 <= y && y2 > y) || (y2 <= y && y1 > y)) {
        const t = (y - y1) / (y2 - y1)
        intersections.push(x1 + t * (x2 - x1))
      }
    }

    intersections.sort((a, b) => a - b)
    for (let k = 0; k + 1 < intersections.length; k += 2) {
      const x0 = Math.max(0, Math.floor(intersections[k]))
      const x1 = Math.min(w - 1, Math.ceil(intersections[k + 1]))
      for (let x = x0; x <= x1; x++) {
        mask[y * w + x] = val
      }
    }
  }
}

function dilateMask(mask, w, h, kernel) {
  const half = Math.floor(kernel / 2)
  const out = new Uint8Array(mask)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (mask[y * w + x] === 0) continue
      for (let dy = -half; dy <= half; dy++) {
        for (let dx = -half; dx <= half; dx++) {
          const nx = x + dx
          const ny = y + dy
          if (nx >= 0 && nx < w && ny >= 0 && ny < h) {
            out[ny * w + nx] = 255
          }
        }
      }
    }
  }
  return out
}

function drawPoints(mask, w, h, points, radius) {
  const r2 = radius * radius
  for (const p of points) {
    const cx = Math.round(p.x)
    const cy = Math.round(p.y)
    for (let dy = -radius; dy <= radius; dy++) {
      for (let dx = -radius; dx <= radius; dx++) {
        if (dx * dx + dy * dy <= r2) {
          const x = cx + dx
          const y = cy + dy
          if (x >= 0 && x < w && y >= 0 && y < h) {
            mask[y * w + x] = 255
          }
        }
      }
    }
  }
}

export function createHandMask(landmarks, width, height) {
  if (!landmarks || landmarks.length === 0) {
    return new Uint8Array(width * height)
  }

  const points = landmarks.map((lm) => ({
    x: lm.x * width,
    y: lm.y * height,
  }))

  const mask = new Uint8Array(width * height)
  if (points.length >= 3) {
    const hull = convexHull(points)
    fillPolygon(mask, width, height, hull, 255)
  }
  drawPoints(mask, width, height, points, Math.max(2, Math.round(width * 0.02)))

  const dilated = dilateMask(mask, width, height, HAND_MASK_DILATE_KERNEL)
  return dilated
}

export function subtractHandsFromMask(objectMask, objectW, objectH, handMasks) {
  const out = new Uint8Array(objectMask)
  for (let i = 0; i < out.length; i++) {
    if (out[i] === 0) continue
    for (const hm of handMasks) {
      if (hm[i] !== 0) {
        out[i] = 0
        break
      }
    }
  }
  return out
}
