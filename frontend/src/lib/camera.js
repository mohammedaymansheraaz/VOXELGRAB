import {
  FOV_HORIZONTAL_DEG,
  WORKING_DISTANCE_M,
  INTERACTION_PLANE_Z,
} from './constants.js'

/**
 * @param {number} width
 * @param {number} height
 * @param {number} [fovHDeg]
 */
export function createIntrinsics(width, height, fovHDeg = FOV_HORIZONTAL_DEG) {
  const fov = (fovHDeg * Math.PI) / 180
  const fx = width / 2 / Math.tan(fov / 2)
  const fy = fx
  return {
    fx,
    fy,
    cx: width / 2,
    cy: height / 2,
    width,
    height,
  }
}

/**
 * Camera on XZ circle, Y-up, looking at origin.
 * Azimuth 0° → position (0, 0, +distance).
 * Returns { position: [x,y,z], viewMatrix: Float32Array(16) } (world → camera, column-major).
 */
export function orbitCameraMatrix(azimuthDeg, distance = WORKING_DISTANCE_M) {
  const theta = (azimuthDeg * Math.PI) / 180
  const x = Math.sin(theta) * distance
  const y = 0
  const z = Math.cos(theta) * distance
  const position = [x, y, z]

  // lookAt origin from position, up = +Y
  const eye = position
  const center = [0, 0, 0]
  const up = [0, 1, 0]

  const zx = center[0] - eye[0]
  const zy = center[1] - eye[1]
  const zz = center[2] - eye[2]
  let zlen = Math.hypot(zx, zy, zz) || 1
  const z0 = zx / zlen
  const z1 = zy / zlen
  const z2 = zz / zlen

  // x axis = up × z
  let xx = up[1] * z2 - up[2] * z1
  let xy = up[2] * z0 - up[0] * z2
  let xz = up[0] * z1 - up[1] * z0
  let xlen = Math.hypot(xx, xy, xz) || 1
  xx /= xlen
  xy /= xlen
  xz /= xlen

  // y axis = z × x
  const yx = z1 * xz - z2 * xy
  const yy = z2 * xx - z0 * xz
  const yz = z0 * xy - z1 * xx

  // view = [R|t] column-major; t = -R * eye
  const tx = -(xx * eye[0] + xy * eye[1] + xz * eye[2])
  const ty = -(yx * eye[0] + yy * eye[1] + yz * eye[2])
  const tz = -(z0 * eye[0] + z1 * eye[1] + z2 * eye[2])

  const viewMatrix = new Float32Array([
    xx, yx, z0, 0,
    xy, yy, z1, 0,
    xz, yz, z2, 0,
    tx, ty, tz, 1,
  ])

  return { position, viewMatrix }
}

/**
 * Transform world point by view matrix (column-major 4x4).
 */
export function transformPoint(viewMatrix, wx, wy, wz) {
  const x =
    viewMatrix[0] * wx + viewMatrix[4] * wy + viewMatrix[8] * wz + viewMatrix[12]
  const y =
    viewMatrix[1] * wx + viewMatrix[5] * wy + viewMatrix[9] * wz + viewMatrix[13]
  const z =
    viewMatrix[2] * wx + viewMatrix[6] * wy + viewMatrix[10] * wz + viewMatrix[14]
  return [x, y, z]
}

/**
 * @returns {{ u: number, v: number } | null}
 */
export function projectWorldToImage(worldPos, viewMatrix, intrinsics) {
  const [cx, cy, cz] = transformPoint(
    viewMatrix,
    worldPos[0],
    worldPos[1],
    worldPos[2],
  )
  if (cz <= 1e-6) return null // behind camera
  const u = intrinsics.fx * (cx / cz) + intrinsics.cx
  const v = intrinsics.fy * (cy / cz) + intrinsics.cy
  return { u, v }
}

/**
 * Map normalized image coords (MediaPipe 0–1, origin top-left) to world on plane z=planeZ.
 * Uses a simple perspective camera at (0,0,camZ) looking toward -Z (Three.js style).
 *
 * @param {number} normX 0–1
 * @param {number} normY 0–1
 * @param {{ position: {x,y,z}, fov: number, aspect: number }} cameraLike
 * @param {number} [planeZ]
 */
export function raycastToPlane(
  normX,
  normY,
  cameraLike,
  planeZ = INTERACTION_PLANE_Z,
) {
  const cam = cameraLike.position
  const fov = (cameraLike.fov * Math.PI) / 180
  const aspect = cameraLike.aspect || 1
  // NDC: x -1..1, y -1..1 (flip Y from image top-left)
  const ndcX = normX * 2 - 1
  const ndcY = -(normY * 2 - 1)

  const tanHalf = Math.tan(fov / 2)
  // Ray in camera space (camera looks down -Z)
  const dirCamX = ndcX * tanHalf * aspect
  const dirCamY = ndcY * tanHalf
  const dirCamZ = -1

  // Assume camera at (cam.x, cam.y, cam.z) with identity rotation looking -Z
  const ox = cam.x
  const oy = cam.y
  const oz = cam.z
  const dx = dirCamX
  const dy = dirCamY
  const dz = dirCamZ

  if (Math.abs(dz) < 1e-8) {
    return { x: ox + dx, y: oy + dy, z: planeZ }
  }
  const t = (planeZ - oz) / dz
  return {
    x: ox + dx * t,
    y: oy + dy * t,
    z: planeZ,
  }
}

/**
 * Voxel flat index → world center (grid centered at origin).
 */
export function indexToWorld(index, resolution, bboxSize) {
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
