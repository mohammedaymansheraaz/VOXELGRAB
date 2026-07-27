import {
  FRACTURE_GROUPS,
  EXPLODE_DURATION_MS,
  EXPLODE_DISTANCE,
} from '../lib/constants.js'

/**
 * Voronoi-style assignment of voxels to k seeds.
 * @param {Array<{x:number,y:number,z:number}>} voxels
 * @param {number} [k]
 */
export function computeFractureGroups(voxels, k = FRACTURE_GROUPS) {
  if (!voxels.length) return []
  const seeds = []
  for (let i = 0; i < k; i++) {
    const v = voxels[Math.floor((i * voxels.length) / k) % voxels.length]
    seeds.push({ x: v.x + i * 0.1, y: v.y, z: v.z })
  }
  const groups = Array.from({ length: k }, (_, groupId) => ({
    groupId,
    voxelIndices: [],
  }))
  for (let i = 0; i < voxels.length; i++) {
    const v = voxels[i]
    let best = 0
    let bestD = Infinity
    for (let s = 0; s < seeds.length; s++) {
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

/**
 * Open palm: fingertips extended relative to wrist.
 * @param {Array<{x:number,y:number,z?:number}>} landmarks
 */
export function detectOpenPalm(landmarks) {
  if (!landmarks || landmarks.length < 21) return false
  const wrist = landmarks[0]
  const tips = [4, 8, 12, 16, 20]
  const mids = [3, 6, 10, 14, 18]
  let extended = 0
  for (let i = 0; i < tips.length; i++) {
    const tip = landmarks[tips[i]]
    const mid = landmarks[mids[i]]
    const dTip = Math.hypot(tip.x - wrist.x, tip.y - wrist.y)
    const dMid = Math.hypot(mid.x - wrist.x, mid.y - wrist.y)
    if (dTip > dMid * 1.15) extended++
  }
  // also require not pinching: thumb-index far
  const pinch = Math.hypot(
    landmarks[4].x - landmarks[8].x,
    landmarks[4].y - landmarks[8].y,
  )
  const handSize = Math.hypot(landmarks[0].x - landmarks[9].x, landmarks[0].y - landmarks[9].y) || 1e-6
  return extended >= 4 && pinch / handSize > 0.5
}

export function easeOutCubic(t) {
  return 1 - (1 - t) ** 3
}

/**
 * Animate explode and replace object with fragments in the scene.
 * @param {import('../scene/VoxelObject.js').VoxelObject} voxelObject
 * @param {import('../scene/SceneManager.js').SceneManager} sceneManager
 * @returns {Promise<import('../scene/VoxelObject.js').VoxelObject[]>}
 */
export async function explode(voxelObject, sceneManager) {
  const voxels = voxelObject.voxels
  let groups = voxelObject.fractureGroups
  if (!groups?.length) {
    groups = computeFractureGroups(voxels, FRACTURE_GROUPS)
  }

  // Object centroid in grid space
  let cx = 0
  let cy = 0
  let cz = 0
  for (const v of voxels) {
    cx += v.x
    cy += v.y
    cz += v.z
  }
  cx /= voxels.length || 1
  cy /= voxels.length || 1
  cz /= voxels.length || 1

  const basePos = voxelObject.getPosition()
  const fragments = []

  for (const g of groups) {
    const subset = g.voxelIndices.map((i) => voxels[i]).filter(Boolean)
    if (!subset.length) continue
    let fx = 0
    let fy = 0
    let fz = 0
    for (const v of subset) {
      fx += v.x
      fy += v.y
      fz += v.z
    }
    fx /= subset.length
    fy /= subset.length
    fz /= subset.length
    let dx = fx - cx
    let dy = fy - cy
    let dz = fz - cz
    const len = Math.hypot(dx, dy, dz) || 1
    dx = (dx / len) * EXPLODE_DISTANCE
    dy = (dy / len) * EXPLODE_DISTANCE
    dz = (dz / len) * EXPLODE_DISTANCE

    const frag = voxelObject.cloneForFragment(subset, g.groupId)
    sceneManager.addObject(frag, [basePos.x, basePos.y, basePos.z])
    fragments.push({ frag, dx, dy, dz, start: basePos.clone() })
  }

  sceneManager.removeObject(voxelObject.id)
  voxelObject.dispose()

  const t0 = performance.now()
  await new Promise((resolve) => {
    const step = (now) => {
      const t = Math.min(1, (now - t0) / EXPLODE_DURATION_MS)
      const e = easeOutCubic(t)
      for (const f of fragments) {
        f.frag.setPosition(
          f.start.x + f.dx * e,
          f.start.y + f.dy * e,
          f.start.z + f.dz * e,
        )
      }
      if (t < 1) requestAnimationFrame(step)
      else resolve()
    }
    requestAnimationFrame(step)
  })

  console.log(`[VoxelGrab] Exploded into ${fragments.length} fragments`)
  return fragments.map((f) => f.frag)
}
