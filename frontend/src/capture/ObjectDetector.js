import * as onnx from 'onnxruntime-web'
import {
  YOLO_MODEL_PATH,
  YOLO_INPUT_SIZE,
  YOLO_CONF_THRESHOLD,
  YOLO_IOU_THRESHOLD,
  YOLO_TOP_K,
  YOLO_DETECT_INTERVAL_MS,
  YOLO_NUM_CLASSES,
  YOLO_NUM_MASK_COEFFS,
  YOLO_MASK_RESOLUTION,
  YOLO_PERSON_CLASS_ID,
} from '../lib/constants.js'
import { COCO_LABELS } from '../lib/coco_labels.js'

function sigmoid(x) {
  return 1 / (1 + Math.exp(-x))
}

function argmax(arr, offset, len) {
  let bestIdx = 0
  let bestVal = -Infinity
  for (let i = 0; i < len; i++) {
    const v = sigmoid(arr[offset + i])
    if (v > bestVal) {
      bestVal = v
      bestIdx = i
    }
  }
  return { classId: bestIdx, score: bestVal }
}

function iou(a, b) {
  const ax = a.cx - a.w / 2
  const ay = a.cy - a.h / 2
  const bx = b.cx - b.w / 2
  const by = b.cy - b.h / 2
  const left = Math.max(ax, bx)
  const right = Math.min(ax + a.w, bx + b.w)
  const top = Math.max(ay, by)
  const bottom = Math.min(ay + a.h, by + b.h)
  if (right <= left || bottom <= top) return 0
  const inter = (right - left) * (bottom - top)
  const areaA = a.w * a.h
  const areaB = b.w * b.h
  return inter / (areaA + areaB - inter)
}

function nms(detections, iouThreshold) {
  const sorted = detections
    .map((d, i) => ({ d, i }))
    .sort((a, b) => b.d.score - a.d.score)
  const keep = []
  const suppressed = new Array(sorted.length).fill(false)
  for (let i = 0; i < sorted.length; i++) {
    if (suppressed[i]) continue
    keep.push(sorted[i].d)
    for (let j = i + 1; j < sorted.length; j++) {
      if (suppressed[j]) continue
      if (iou(sorted[i].d, sorted[j].d) > iouThreshold) {
        suppressed[j] = true
      }
    }
  }
  return keep
}

function reconstructMask(protoData, coeffs, imgW, imgH, cx, cy, w, h) {
  const MR = YOLO_MASK_RESOLUTION
  const logits = new Float32Array(MR * MR)
  for (let c = 0; c < YOLO_NUM_MASK_COEFFS; c++) {
    const coeff = coeffs[c]
    if (Math.abs(coeff) < 1e-6) continue
    const off = c * MR * MR
    for (let i = 0; i < MR * MR; i++) {
      logits[i] += protoData[off + i] * coeff
    }
  }
  const prob = new Float32Array(MR * MR)
  for (let i = 0; i < MR * MR; i++) {
    prob[i] = sigmoid(logits[i])
  }

  const mask = new Uint8Array(imgW * imgH)
  const sx = MR / imgW
  const sy = MR / imgH
  const x0 = Math.max(0, Math.round((cx - w / 2) * imgW))
  const y0 = Math.max(0, Math.round((cy - h / 2) * imgH))
  const x1 = Math.min(imgW - 1, Math.round((cx + w / 2) * imgW))
  const y1 = Math.min(imgH - 1, Math.round((cy + h / 2) * imgH))
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const mx = Math.min(MR - 1, Math.floor(x * sx))
      const my = Math.min(MR - 1, Math.floor(y * sy))
      mask[y * imgW + x] = prob[my * MR + mx] > 0.5 ? 255 : 0
    }
  }
  return mask
}

export class ObjectDetector {
  constructor() {
    this.session = null
    this.inputName = null
    this.outputNames = []
    this.lastDetect = 0
    this.lockedObject = null
    this._modelLoading = false
    this._modelReady = false
    this._loadError = null
    this._lastProtoData = null
  }

  get modelReady() { return this._modelReady }
  get loadError() { return this._loadError }
  get modelLoading() { return this._modelLoading }

  async init(modelPath) {
    this._modelLoading = true
    try {
      const path = modelPath || YOLO_MODEL_PATH
      this.session = await onnx.InferenceSession.create(path, {
        executionProviders: ['wasm'],
      })
      this.inputName = this.session.inputNames[0]
      this.outputNames = this.session.outputNames
      this._modelReady = true
      console.log('[VoxelGrab] ObjectDetector ready')
    } catch (err) {
      this._loadError = err.message || String(err)
      console.error('[VoxelGrab] ObjectDetector init failed', err)
    } finally {
      this._modelLoading = false
    }
  }

  _preprocess(frame) {
    const inputSize = YOLO_INPUT_SIZE
    const canvas = document.createElement('canvas')
    canvas.width = inputSize
    canvas.height = inputSize
    const ctx = canvas.getContext('2d')
    ctx.drawImage(frame, 0, 0, inputSize, inputSize)
    const imageData = ctx.getImageData(0, 0, inputSize, inputSize)
    const pixels = imageData.data
    const N = inputSize * inputSize
    const data = new Float32Array(3 * N)
    for (let i = 0; i < N; i++) {
      const si = i * 4
      data[i] = pixels[si] / 255
      data[N + i] = pixels[si + 1] / 255
      data[2 * N + i] = pixels[si + 2] / 255
    }
    return new onnx.Tensor('float32', data, [1, 3, inputSize, inputSize])
  }

  _parseDetections(outputData, numDet) {
    const stride = YOLO_NUM_CLASSES + YOLO_NUM_MASK_COEFFS + 4
    const raw = []
    for (let i = 0; i < numDet; i++) {
      const off = i * stride
      const cx = outputData[off]
      const cy = outputData[off + 1]
      const w = outputData[off + 2]
      const h = outputData[off + 3]
      const { classId, score } = argmax(outputData, off + 4, YOLO_NUM_CLASSES)
      if (score < YOLO_CONF_THRESHOLD) continue
      const coeffOff = off + 4 + YOLO_NUM_CLASSES
      const coeffs = outputData.subarray(coeffOff, coeffOff + YOLO_NUM_MASK_COEFFS)
      raw.push({ cx, cy, w, h, classId, score, coeffs: Array.from(coeffs) })
    }
    return nms(raw, YOLO_IOU_THRESHOLD).slice(0, YOLO_TOP_K)
  }

  async detect(frame) {
    if (!this.session || !this._modelReady) return []
    const now = performance.now()
    if (now - this.lastDetect < YOLO_DETECT_INTERVAL_MS) return []
    this.lastDetect = now

    const tensor = this._preprocess(frame)
    const feeds = {}
    feeds[this.inputName] = tensor
    const results = await this.session.run(feeds)

    const dets = this._parseDetections(
      results[this.outputNames[0]].data,
      results[this.outputNames[0]].dims[2],
    )
    this._lastProtoData = results[this.outputNames[1]].data

    return dets.map((d) => ({
      ...d,
      label: COCO_LABELS[d.classId] || `class_${d.classId}`,
    }))
  }

  getMasksForDetections(dets, imgW, imgH) {
    if (!this._lastProtoData) return dets
    const scaleX = imgW / YOLO_INPUT_SIZE
    const scaleY = imgH / YOLO_INPUT_SIZE
    return dets.map((d) => ({
      ...d,
      bbox: {
        x: (d.cx - d.w / 2) * scaleX,
        y: (d.cy - d.h / 2) * scaleY,
        w: d.w * scaleX,
        h: d.h * scaleY,
      },
      mask: reconstructMask(
        this._lastProtoData, d.coeffs,
        imgW, imgH,
        d.cx, d.cy, d.w, d.h,
      ),
    }))
  }

  pickBestObject(detections) {
    if (!detections || !detections.length) return null
    const nonPerson = detections.filter((d) => d.classId !== YOLO_PERSON_CLASS_ID)
    if (nonPerson.length > 0) {
      nonPerson.sort((a, b) => b.score - a.score)
      return nonPerson[0]
    }
    detections.sort((a, b) => b.score - a.score)
    return detections[0]
  }

  lockObject(detection) {
    this.lockedObject = detection ? { ...detection } : null
  }

  getLockedObject() {
    return this.lockedObject
  }

  clearLock() {
    this.lockedObject = null
  }
}
