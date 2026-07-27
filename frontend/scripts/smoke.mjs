/**
 * Node smoke test for VoxelGrab pure library functions.
 * Run with: npm test
 */

import { rgbToLab, labDistance, imageDataToLabBuffer } from '../src/lib/color.js'
import { open, erode, dilate } from '../src/lib/morphology.js'
import { largestComponent } from '../src/lib/connectedComponents.js'
import { createIntrinsics, orbitCameraMatrix, projectWorldToImage, raycastToPlane } from '../src/lib/camera.js'
import { BackgroundSubtraction } from '../src/capture/BackgroundSubtraction.js'
import {
  computeFractureGroups,
  detectOpenPalm,
  easeOutCubic,
} from '../src/detach/ProceduralFracture.js'
import { convexHull, fillPolygon, createHandMask, subtractHandsFromMask } from '../src/capture/HandSubtractor.js'

const tests = []

function assert(name, ok, detail) {
  tests.push({ name, ok, detail })
}

// ---- color.js ----
const red = rgbToLab(255, 0, 0)
const red2 = rgbToLab(255, 0, 3)
const blue = rgbToLab(0, 0, 255)
assert('rgbToLab returns 3-tuple', red.length === 3)
assert('Same-ish color has small Lab distance', labDistance(red, red2) < 5)
assert('Different colors have large Lab distance', labDistance(red, blue) > 40)

const imgData = {
  data: new Uint8ClampedArray(4 * 2 * 3),
  width: 2,
  height: 3,
}
const labBuf = imageDataToLabBuffer(imgData)
assert('imageDataToLabBuffer returns w*h*3 Float32Array', labBuf instanceof Float32Array && labBuf.length === 2 * 3 * 3)

// ---- morphology.js ----
const w = 10
const h = 10
const base = new Uint8Array(w * h)
for (let y = 2; y < 6; y++) {
  for (let x = 2; x < 6; x++) {
    base[y * w + x] = 255
  }
}
base[0] = 255
const opened = open(base, w, h, 3)
let openedArea = 0
let singlePixelSurvives = opened[0] === 255
for (const v of opened) if (v) openedArea++
assert('Open removes single isolated pixel', !singlePixelSurvives)
assert('Open preserves block of 4x4', openedArea >= 12)

// ---- connectedComponents.js ----
const mask = new Uint8Array(w * h)
for (let y = 1; y < 3; y++) for (let x = 1; x < 3; x++) mask[y * w + x] = 255
for (let y = 5; y < 8; y++) for (let x = 5; x < 9; x++) mask[y * w + x] = 255
const { mask: outMask, area } = largestComponent(mask, w, h)
assert('largestComponent keeps only biggest blob', area === 12)
let survivingBlobBPixels = 0
for (const v of outMask) if (v) survivingBlobBPixels++
assert('Surviving mask has exactly 12 pixels', survivingBlobBPixels === 12)

// ---- camera.js ----
const K = createIntrinsics(640, 480, 65)
assert('createIntrinsics gives positive fx', K.fx > 0)
assert('createIntrinsics centers around (320,240)', Math.abs(K.cx - 320) < 1 && Math.abs(K.cy - 240) < 1)

const cam = orbitCameraMatrix(0, 0.3)
assert('orbitCameraMatrix(0) is on +Z axis', Math.abs(cam.position[0]) < 1e-5 && Math.abs(cam.position[2] - 0.3) < 1e-5)

const uv = projectWorldToImage([0, 0, 0], cam.viewMatrix, K)
assert('Origin projects near center at azimuth 0', uv && Math.abs(uv.u - K.cx) < 1 && Math.abs(uv.v - K.cy) < 1)

const cameraLike = { position: { x: 0, y: 0, z: 1 }, fov: 50, aspect: 4 / 3 }
const center = raycastToPlane(1 - 0.5, 0.5, cameraLike)
assert('Mirrored hand raycast centers at z=0', center && Math.abs(center.x) < 1e-4 && Math.abs(center.y) < 1e-4)

const rightOfScreen = raycastToPlane(1 - 0.2, 0.5, cameraLike)
const leftOfScreen = raycastToPlane(1 - 0.8, 0.5, cameraLike)
assert('Mirrored raycast flips X direction', rightOfScreen.x > 0 && leftOfScreen.x < 0)

// ---- BackgroundSubtraction.js / ROI ----
const bg = new BackgroundSubtraction()
const width = 10
const height = 10
function makeFrame(matrix) {
  const data = new Uint8ClampedArray(width * height * 4)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4
      const on = matrix[y]?.[x] || false
      data[i] = on ? 200 : 50
      data[i + 1] = on ? 200 : 50
      data[i + 2] = on ? 200 : 50
      data[i + 3] = 255
    }
  }
  return { data, width, height }
}

const emptyFrame = makeFrame([])
bg.setReference(emptyFrame)
const twoBlobFrame = makeFrame([
  [0, 0, 0, 0, 0, 1, 1, 1, 0, 0],
  [0, 0, 0, 0, 0, 1, 1, 1, 0, 0],
  [0, 1, 1, 1, 0, 1, 1, 1, 0, 0],
  [0, 1, 1, 1, 0, 0, 0, 0, 0, 0],
  [0, 1, 1, 1, 0, 0, 0, 0, 0, 0],
  ...Array.from({ length: 6 }, () => Array(10).fill(0)),
])

const full = bg.computeMask(twoBlobFrame)
assert('Full-frame mask gets largest component with 9 pixels', full.area === 9)

bg.setROI({ x: 0, y: 0, w: 5, h: 10 })
const leftOnly = bg.computeMask(twoBlobFrame)
assert('ROI excludes right-side blob', leftOnly.area === 9)
assert('ROI mask only has left-side pixels', () => {
  let leftCount = 0
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (leftOnly.mask[y * width + x] && x >= 5) return false
      if (leftOnly.mask[y * width + x]) leftCount++
    }
  }
  return leftCount === 9
})

const bbox = BackgroundSubtraction.componentBBox(full.mask, width, height)
assert('componentBBox matches largest blob', bbox && bbox.w === 3 && bbox.h === 3)

bg.setROI(null)
const voxels = []
for (let x = 0; x < 10; x++) {
  for (let y = 0; y < 2; y++) {
    for (let z = 0; z < 2; z++) {
      voxels.push({ x, y, z })
    }
  }
}
const groups = computeFractureGroups(voxels, 4)
assert('computeFractureGroups returns 4 non-empty groups', groups.length === 4 && groups.every((g) => g.voxelIndices.length > 0))

assert('easeOutCubic(0) === 0', easeOutCubic(0) === 0)
assert('easeOutCubic(1) === 1', easeOutCubic(1) === 1)
assert('easeOutCubic accelerates then decelerates', easeOutCubic(0.5) > 0.5)

// ---- hand gesture tests ----
function makeOpenPalm() {
  const lm = Array.from({ length: 21 }, () => ({ x: 0, y: 0, z: 0 }))
  lm[0] = { x: 0, y: 0 }
  lm[9] = { x: 0, y: 0.2 }
  lm[3] = { x: 0.03, y: 0.12 }
  lm[4] = { x: 0.06, y: 0.18 }
  lm[6] = { x: 0.04, y: 0.28 }
  lm[8] = { x: 0.05, y: 0.38 }
  lm[10] = { x: 0, y: 0.3 }
  lm[12] = { x: 0, y: 0.4 }
  lm[14] = { x: -0.05, y: 0.29 }
  lm[16] = { x: -0.06, y: 0.39 }
  lm[18] = { x: -0.1, y: 0.26 }
  lm[20] = { x: -0.12, y: 0.36 }
  return lm
}

function makePinch() {
  const lm = makeOpenPalm()
  lm[4] = { x: 0.05, y: 0.32 }
  lm[8] = { x: 0.05, y: 0.32 }
  return lm
}

function makeFist() {
  const lm = Array.from({ length: 21 }, () => ({ x: 0, y: 0, z: 0 }))
  lm[0] = { x: 0, y: 0 }
  lm[9] = { x: 0, y: 0.2 }
  for (const idx of [4, 8, 12, 16, 20]) lm[idx] = { x: 0, y: 0.15 }
  return lm
}

assert('detectOpenPalm true on open hand', detectOpenPalm(makeOpenPalm()))
assert('detectOpenPalm false on pinch', !detectOpenPalm(makePinch()))
assert('detectOpenPalm false on fist', !detectOpenPalm(makeFist()))

// ---- HandSubtractor.js tests ----
const hw = 32
const hh = 32

// Empty landmarks returns empty mask
const emptyMask = createHandMask([], hw, hh)
assert('HandSubtractor empty landmarks returns zero mask', emptyMask.length === hw * hh && emptyMask.every(v => v === 0))

// Single landmark returns non-empty mask after dilate
const singleLm = [{ x: 0.5, y: 0.5 }]
const singleMask = createHandMask(singleLm, hw, hh)
assert('HandSubtractor single landmark produces non-zero mask', singleMask.some(v => v !== 0))

// Three landmarks produce a filled triangle
const triLm = [{ x: 0.1, y: 0.1 }, { x: 0.9, y: 0.1 }, { x: 0.5, y: 0.9 }]
const triMask = createHandMask(triLm, hw, hh)
let triPixels = 0
for (const v of triMask) if (v) triPixels++
assert('HandSubtractor triangle mask has filled area > 10', triPixels > 10)

// subtractHandsFromMask
const objMask = new Uint8Array(16)
objMask.fill(255)
const handMask = new Uint8Array(16)
handMask[0] = 255
handMask[1] = 255
handMask[15] = 255
const result = subtractHandsFromMask(objMask, 4, 4, [handMask])
assert('subtractHandsFromMask zeros out hand pixels', result[0] === 0 && result[1] === 0 && result[15] === 0)
assert('subtractHandsFromMask keeps non-hand pixels', result[2] === 255 && result[14] === 255)

// Multiple hand masks
const handMask2 = new Uint8Array(16)
handMask2[2] = 255
const result2 = subtractHandsFromMask(objMask, 4, 4, [handMask, handMask2])
assert('subtractHandsFromMask multiple hand masks', result2[0] === 0 && result2[2] === 0)
assert('subtractHandsFromMask keeps only non-hand pixel', result2[3] === 255)

// ---- report ----
let failed = 0
for (const t of tests) {
  if (t.ok) {
    console.log('\u2713 ' + t.name)
  } else {
    failed++
    console.error('\u2717 ' + t.name + (t.detail ? ' \u2014 ' + t.detail : ''))
  }
}
console.log('\n' + (tests.length - failed) + '/' + tests.length + ' passed')
if (failed > 0) process.exit(1)
