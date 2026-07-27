import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { DEFAULT_SPAWN_POS } from '../lib/constants.js'

export class SceneManager {
  /**
   * @param {HTMLCanvasElement} canvas
   * @param {{ debug?: boolean }} [opts]
   */
  init(canvas, opts = {}) {
    this.canvas = canvas
    this.debug = !!opts.debug
    this.objects = new Map()

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: true,
    })
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    this.renderer.setClearColor(0x0b1220, 1)

    this.scene = new THREE.Scene()
    this.scene.fog = new THREE.Fog(0x0b1220, 2.5, 8)

    const aspect = canvas.clientWidth / Math.max(1, canvas.clientHeight)
    this.camera = new THREE.PerspectiveCamera(50, aspect, 0.05, 20)
    this.camera.position.set(0, 0.15, 1)
    this.camera.lookAt(0, 0, 0)

    const ambient = new THREE.AmbientLight(0xffffff, 0.55)
    const dir = new THREE.DirectionalLight(0xffffff, 0.85)
    dir.position.set(0.5, 1, 0.8)
    this.scene.add(ambient, dir)

    // subtle ground grid for orientation
    const grid = new THREE.GridHelper(2, 20, 0x1a4a8a, 0x152238)
    grid.position.y = -0.15
    this.scene.add(grid)

    this.controls = new OrbitControls(this.camera, canvas)
    this.controls.enableDamping = true
    this.controls.enabled = this.debug
    this.controls.target.set(0, 0, -0.2)

    this._onResize = () => this.resize()
    window.addEventListener('resize', this._onResize)
    this.resize()

    console.log(`[VoxelGrab] SceneManager init debug=${this.debug}`)
  }

  setOrbitEnabled(enabled) {
    if (this.controls) this.controls.enabled = enabled && this.debug
  }

  resize() {
    if (!this.canvas) return
    const parent = this.canvas.parentElement
    const w = parent?.clientWidth || this.canvas.clientWidth || 640
    const h = parent?.clientHeight || this.canvas.clientHeight || 480
    this.renderer.setSize(w, h, false)
    this.camera.aspect = w / Math.max(1, h)
    this.camera.updateProjectionMatrix()
  }

  /**
   * @param {import('./VoxelObject.js').VoxelObject} voxelObject
   * @param {number[]} [pos]
   */
  addObject(voxelObject, pos = DEFAULT_SPAWN_POS) {
    voxelObject.setPosition(pos[0], pos[1], pos[2])
    this.objects.set(voxelObject.id, voxelObject)
    this.scene.add(voxelObject.root)
  }

  removeObject(id) {
    const obj = this.objects.get(id)
    if (!obj) return null
    this.scene.remove(obj.root)
    this.objects.delete(id)
    return obj
  }

  getObjects() {
    return [...this.objects.values()]
  }

  getObject(id) {
    return this.objects.get(id)
  }

  getCamera() {
    return this.camera
  }

  getRenderer() {
    return this.renderer
  }

  render() {
    if (this.controls?.enabled) this.controls.update()
    this.renderer.render(this.scene, this.camera)
  }

  dispose() {
    window.removeEventListener('resize', this._onResize)
    for (const obj of this.objects.values()) {
      this.scene.remove(obj.root)
      obj.dispose()
    }
    this.objects.clear()
    this.renderer.dispose()
  }
}
