/**
 * Voxel space-carving worker.
 * Messages: { type:'carve', ... } → progress | complete | error
 */

function createIntrinsics(width, height, fovHDeg = 65) {
  const fov = (fovHDeg * Math.PI) / 180
  const fx = width / 2 / Math.tan(fov / 2)
  return { fx, fy: fx, cx: width / 2, cy: height / 2, width, height }
}

function orbitView(azimuthDeg, distance) {
  const theta = (azimuthDeg * Math.PI) / 180
  const eye = [Math.sin(theta) * distance, 0, Math.cos(theta) * distance]
  const up = [0, 1, 0]
  const zx = -eye[0]
  const zy = -eye[1]
  const zz = -eye[2]
  const zlen = Math.hypot(zx, zy, zz) || 1
  const z0 = zx / zlen
  const z1 = zy / zlen
  const z2 = zz / zlen
  let xx = up[1] * z2 - up[2] * z1
  let xy = up[2] * z0 - up[0] * z2
  let xz = up[0] * z1 - up[1] * z0
  const xlen = Math.hypot(xx, xy, xz) || 1
  xx /= xlen
  xy /= xlen
  xz /= xlen
  const yx = z1 * xz - z2 * xy
  const yy = z2 * xx - z0 * xz
  const yz = z0 * xy - z1 * xx
  const tx = -(xx * eye[0] + xy * eye[1] + xz * eye[2])
  const ty = -(yx * eye[0] + yy * eye[1] + yz * eye[2])
  const tz = -(z0 * eye[0] + z1 * eye[1] + z2 * eye[2])
  return new Float32Array([
    xx, yx, z0, 0,
    xy, yy, z1, 0,
    xz, yz, z2, 0,
    tx, ty, tz, 1,
  ])
}

function indexToWorld(index, resolution, bboxSize) {
  const x = index % resolution
  const y = Math.floor(index / resolution) % resolution
  const z = Math.floor(index / (resolution * resolution))
  const sx = bboxSize[0] / resolution
  const sy = bboxSize[1] / resolution
  const sz = bboxSize[2] / resolution
  return [
    (x + 0.5) * sx - bboxSize[0] / 2,
    (y + 0.5) * sy - bboxSize[1] / 2,
    (z + 0.5) * sz - bboxSize[2] / 2,
  ]
}

function project(world, view, K) {
  const wx = world[0]
  const wy = world[1]
  const wz = world[2]
  const cx = view[0] * wx + view[4] * wy + view[8] * wz + view[12]
  const cy = view[1] * wx + view[5] * wy + view[9] * wz + view[13]
  const cz = view[2] * wx + view[6] * wy + view[10] * wz + view[14]
  if (cz <= 1e-6) return null
  return {
    u: K.fx * (cx / cz) + K.cx,
    v: K.fy * (cy / cz) + K.cy,
  }
}

function rgbToHex(r, g, b) {
  const h = (n) => n.toString(16).padStart(2, '0')
  return `#${h(r)}${h(g)}${h(b)}`
}

function computeFractureGroups(voxels, k) {
  if (voxels.length === 0) return []
  const seeds = []
  for (let i = 0; i < k; i++) {
    const v = voxels[Math.floor((i * voxels.length) / k) % voxels.length]
    seeds.push({ x: v.x, y: v.y, z: v.z })
  }
  // jitter with simple LCG for variety
  let seed = voxels.length * 2654435761
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0
    return seed / 0xffffffff
  }
  for (const s of seeds) {
    s.x += (rand() - 0.5) * 4
    s.y += (rand() - 0.5) * 4
    s.z += (rand() - 0.5) * 4
  }

  const groups = Array.from({ length: k }, (_, groupId) => ({
    groupId,
    voxelIndices: [],
  }))
  for (let i = 0; i < voxels.length; i++) {
    const v = voxels[i]
    let best = 0
    let bestD = Infinity
    for (let s = 0; s < k; s++) {
      const dx = v.x - seeds[s].x
      const dy = v.y - seeds[s].y
      const dz = v.z - seeds[s].z
      const d = dx * dx + dy * dy + dz * dz
      if (d < bestD) {
        bestD = d
        best = s
      }
    }
    groups[best].voxelIndices.push(i)
  }
  return groups.filter((g) => g.voxelIndices.length > 0)
}

self.onmessage = (ev) => {
  const msg = ev.data
  if (!msg || msg.type !== 'carve') return

  try {
    const {
      frames,
      resolution = 64,
      bboxSize = [0.2, 0.2, 0.2],
      workingDistance = 0.3,
      fractureK = 4,
      fovHDeg = 65,
    } = msg

    if (!frames?.length) {
      self.postMessage({ type: 'error', message: 'No frames to carve' })
      return
    }

    const w0 = frames[0].width
    const h0 = frames[0].height
    const K = msg.intrinsics || createIntrinsics(w0, h0, fovHDeg)
    const n = resolution ** 3
    const grid = new Uint8Array(n).fill(1)

    const t0 = performance.now()
    for (let fi = 0; fi < frames.length; fi++) {
      const f = frames[fi]
      const view = orbitView(f.azimuth, workingDistance)
      const mask = f.mask instanceof Uint8Array ? f.mask : new Uint8Array(f.mask)
      const mw = f.width
      const mh = f.height

      for (let i = 0; i < n; i++) {
        if (grid[i] === 0) continue
        const world = indexToWorld(i, resolution, bboxSize)
        const uv = project(world, view, K)
        if (!uv) {
          grid[i] = 0
          continue
        }
        const ui = Math.floor(uv.u)
        const vi = Math.floor(uv.v)
        if (ui < 0 || vi < 0 || ui >= mw || vi >= mh) {
          grid[i] = 0
          continue
        }
        if (mask[vi * mw + ui] === 0) {
          grid[i] = 0
        }
      }

      if (fi % 4 === 0 || fi === frames.length - 1) {
        self.postMessage({
          type: 'progress',
          pct: Math.round(((fi + 1) / frames.length) * 85),
        })
      }
    }

    // Color pass
    const colorSum = new Float32Array(n * 3)
    const colorCount = new Uint16Array(n)
    for (let fi = 0; fi < frames.length; fi++) {
      const f = frames[fi]
      if (!f.rgb) continue
      const rgb = f.rgb instanceof Uint8Array ? f.rgb : new Uint8Array(f.rgb)
      const view = orbitView(f.azimuth, workingDistance)
      const mw = f.width
      const mh = f.height
      for (let i = 0; i < n; i++) {
        if (grid[i] === 0) continue
        const world = indexToWorld(i, resolution, bboxSize)
        const uv = project(world, view, K)
        if (!uv) continue
        const ui = Math.floor(uv.u)
        const vi = Math.floor(uv.v)
        if (ui < 0 || vi < 0 || ui >= mw || vi >= mh) continue
        const pi = (vi * mw + ui) * 3
        colorSum[i * 3] += rgb[pi]
        colorSum[i * 3 + 1] += rgb[pi + 1]
        colorSum[i * 3 + 2] += rgb[pi + 2]
        colorCount[i]++
      }
    }

    const voxels = []
    for (let i = 0; i < n; i++) {
      if (grid[i] === 0) continue
      const x = i % resolution
      const y = Math.floor(i / resolution) % resolution
      const z = Math.floor(i / (resolution * resolution))
      let r = 120
      let g = 140
      let b = 180
      if (colorCount[i] > 0) {
        r = Math.round(colorSum[i * 3] / colorCount[i])
        g = Math.round(colorSum[i * 3 + 1] / colorCount[i])
        b = Math.round(colorSum[i * 3 + 2] / colorCount[i])
      }
      voxels.push({ x, y, z, color: rgbToHex(r, g, b) })
    }

    self.postMessage({ type: 'progress', pct: 95 })
    const fractureGroups = computeFractureGroups(voxels, fractureK)
    const ms = performance.now() - t0
    console.log(
      `[VoxelGrab] Carve done: ${voxels.length} voxels in ${ms.toFixed(0)}ms`,
    )

    self.postMessage({
      type: 'complete',
      voxels,
      fractureGroups,
      elapsedMs: ms,
    })
  } catch (err) {
    self.postMessage({
      type: 'error',
      message: err?.message || String(err),
    })
  }
}
