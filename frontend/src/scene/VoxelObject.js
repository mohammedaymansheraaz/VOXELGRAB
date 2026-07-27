import * as THREE from 'three'
import { EDGE_TINT, BOUNDING_BOX_SIZE } from '../lib/constants.js'

function parseColor(hex) {
  const c = new THREE.Color(hex || '#8899aa')
  return c
}

const edgeColor = new THREE.Color(EDGE_TINT)

const voxelShader = {
  vertexShader: /* glsl */ `
    attribute vec3 instanceColorAttr;
    varying vec3 vColor;
    varying vec3 vLocalPos;
    void main() {
      vColor = instanceColorAttr;
      vLocalPos = position;
      vec4 mv = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
      gl_Position = projectionMatrix * mv;
    }
  `,
  fragmentShader: /* glsl */ `
    varying vec3 vColor;
    varying vec3 vLocalPos;
    uniform vec3 uEdgeColor;
    uniform float uGridStrength;
    void main() {
      vec3 ap = abs(vLocalPos);
      float edge = max(max(ap.x, ap.y), ap.z);
      // box is unit cube centered 0, extent 0.5
      float edgeFactor = smoothstep(0.42, 0.5, edge);
      vec3 col = mix(vColor, uEdgeColor, edgeFactor * 0.85 * uGridStrength);
      gl_FragColor = vec4(col, 1.0);
    }
  `,
}

export class VoxelObject {
  /**
   * @param {object} capturedObject CapturedObject schema (or fragment-like)
   */
  constructor(capturedObject) {
    this.id = capturedObject.id
    this.data = capturedObject
    this.resolution = capturedObject.resolution || 64
    this.boundingBoxSize = capturedObject.boundingBoxSize || [...BOUNDING_BOX_SIZE]
    this.voxels = capturedObject.voxels || []
    this.fractureGroups = capturedObject.fractureGroups || []

    const count = Math.max(1, this.voxels.length)
    const geo = new THREE.BoxGeometry(1, 1, 1)
    const mat = new THREE.ShaderMaterial({
      vertexShader: voxelShader.vertexShader,
      fragmentShader: voxelShader.fragmentShader,
      uniforms: {
        uEdgeColor: { value: edgeColor.clone() },
        uGridStrength: { value: 1.0 },
      },
    })

    this.mesh = new THREE.InstancedMesh(geo, mat, count)
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    this.mesh.castShadow = false
    this.mesh.receiveShadow = false
    this.mesh.frustumCulled = false

    // per-instance colors via attribute
    const colors = new Float32Array(count * 3)
    const dummy = new THREE.Object3D()
    const sx = this.boundingBoxSize[0] / this.resolution
    const sy = this.boundingBoxSize[1] / this.resolution
    const sz = this.boundingBoxSize[2] / this.resolution

    if (this.voxels.length === 0) {
      dummy.position.set(0, 0, 0)
      dummy.scale.set(sx, sy, sz)
      dummy.updateMatrix()
      this.mesh.setMatrixAt(0, dummy.matrix)
      colors[0] = 0.5
      colors[1] = 0.5
      colors[2] = 0.6
    } else {
      for (let i = 0; i < this.voxels.length; i++) {
        const v = this.voxels[i]
        const wx = (v.x + 0.5) * sx - this.boundingBoxSize[0] / 2
        const wy = (v.y + 0.5) * sy - this.boundingBoxSize[1] / 2
        const wz = (v.z + 0.5) * sz - this.boundingBoxSize[2] / 2
        dummy.position.set(wx, wy, wz)
        dummy.scale.set(sx * 0.95, sy * 0.95, sz * 0.95)
        dummy.updateMatrix()
        this.mesh.setMatrixAt(i, dummy.matrix)
        const c = parseColor(v.color)
        colors[i * 3] = c.r
        colors[i * 3 + 1] = c.g
        colors[i * 3 + 2] = c.b
      }
    }

    geo.setAttribute(
      'instanceColorAttr',
      new THREE.InstancedBufferAttribute(colors, 3),
    )
    this.mesh.instanceMatrix.needsUpdate = true

    this.root = new THREE.Group()
    this.root.add(this.mesh)
    this.root.userData.voxelObject = this

    this._sphere = new THREE.Sphere()
    this._box = new THREE.Box3()
  }

  setPosition(x, y, z) {
    this.root.position.set(x, y, z)
  }

  getPosition() {
    return this.root.position.clone()
  }

  setScale(s) {
    this.root.scale.setScalar(s)
  }

  getScale() {
    return this.root.scale.x
  }

  setRotation(yRad) {
    this.root.rotation.y = yRad
  }

  getBoundingSphere() {
    this._box.setFromObject(this.root)
    this._box.getBoundingSphere(this._sphere)
    return this._sphere
  }

  /**
   * Create a fragment VoxelObject from a subset of voxels.
   */
  cloneForFragment(voxelSubset, groupId) {
    const frag = {
      id: `${this.id}-g${groupId}`,
      name: this.data.name || '',
      capturedAt: this.data.capturedAt,
      resolution: this.resolution,
      boundingBoxSize: [...this.boundingBoxSize],
      voxels: voxelSubset,
      fractureGroups: [],
      thumbnail: '',
    }
    const obj = new VoxelObject(frag)
    obj.root.position.copy(this.root.position)
    obj.root.scale.copy(this.root.scale)
    obj.root.rotation.copy(this.root.rotation)
    return obj
  }

  setGridEdgesVisible(on) {
    this.mesh.material.uniforms.uGridStrength.value = on ? 1.0 : 0.0
  }

  dispose() {
    this.mesh.geometry.dispose()
    this.mesh.material.dispose()
  }
}
