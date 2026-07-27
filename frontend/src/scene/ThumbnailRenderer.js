import * as THREE from 'three'
import { VoxelObject } from './VoxelObject.js'

/**
 * Render a small PNG data-URL of a CapturedObject.
 * @param {object} capturedObject
 * @returns {string}
 */
export function renderThumbnail(capturedObject) {
  const size = 128
  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    alpha: true,
    preserveDrawingBuffer: true,
  })
  renderer.setSize(size, size, false)
  renderer.setClearColor(0x101820, 1)

  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(35, 1, 0.01, 10)
  camera.position.set(0.25, 0.2, 0.45)
  camera.lookAt(0, 0, 0)

  scene.add(new THREE.AmbientLight(0xffffff, 0.7))
  const dir = new THREE.DirectionalLight(0xffffff, 0.8)
  dir.position.set(1, 1, 1)
  scene.add(dir)

  const vo = new VoxelObject({
    ...capturedObject,
    id: capturedObject.id + '-thumb',
  })
  vo.setPosition(0, 0, 0)
  scene.add(vo.root)

  renderer.render(scene, camera)
  const url = renderer.domElement.toDataURL('image/png')

  vo.dispose()
  renderer.dispose()
  return url
}
