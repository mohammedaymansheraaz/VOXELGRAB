import { v4 as uuidv4 } from 'uuid'
import {
  VOXEL_RESOLUTION,
  BOUNDING_BOX_SIZE,
  WORKING_DISTANCE_M,
  FRACTURE_GROUPS,
  FOV_HORIZONTAL_DEG,
} from '../lib/constants.js'
import { createIntrinsics } from '../lib/camera.js'

export class VoxelCarver {
  /**
   * @param {Array} frames capture frames with mask + rgb + azimuth
   * @param {(pct: number) => void} [onProgress]
   * @returns {Promise<object>} CapturedObject without thumbnail
   */
  carve(frames, onProgress) {
    return new Promise((resolve, reject) => {
      if (!frames?.length) {
        reject(new Error('No frames to carve'))
        return
      }

      const worker = new Worker(new URL('./carve.worker.js', import.meta.url), {
        type: 'module',
      })

      const w = frames[0].width
      const h = frames[0].height
      const intrinsics = createIntrinsics(w, h, FOV_HORIZONTAL_DEG)

      worker.onmessage = (ev) => {
        const msg = ev.data
        if (msg.type === 'progress') {
          onProgress?.(msg.pct)
        } else if (msg.type === 'complete') {
          worker.terminate()
          const obj = {
            id: uuidv4(),
            name: '',
            capturedAt: new Date().toISOString(),
            resolution: VOXEL_RESOLUTION,
            boundingBoxSize: [...BOUNDING_BOX_SIZE],
            voxels: msg.voxels,
            fractureGroups: msg.fractureGroups,
            thumbnail: '',
          }
          console.log(
            `[VoxelGrab] CapturedObject ${obj.id} voxels=${obj.voxels.length} (${msg.elapsedMs?.toFixed?.(0)}ms)`,
          )
          resolve(obj)
        } else if (msg.type === 'error') {
          worker.terminate()
          reject(new Error(msg.message))
        }
      }

      worker.onerror = (err) => {
        worker.terminate()
        reject(err)
      }

      // Clone transferable-friendly plain data
      const payloadFrames = frames.map((f) => ({
        timestamp: f.timestamp,
        azimuth: f.azimuth,
        width: f.width,
        height: f.height,
        mask: f.mask,
        rgb: f.rgb,
      }))

      worker.postMessage({
        type: 'carve',
        frames: payloadFrames,
        intrinsics,
        resolution: VOXEL_RESOLUTION,
        bboxSize: [...BOUNDING_BOX_SIZE],
        workingDistance: WORKING_DISTANCE_M,
        fractureK: FRACTURE_GROUPS,
        fovHDeg: FOV_HORIZONTAL_DEG,
      })
    })
  }
}
