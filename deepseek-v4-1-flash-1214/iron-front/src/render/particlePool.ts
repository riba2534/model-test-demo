import * as THREE from 'three'
import { clamp, lerp } from '../config.ts'

export type PoolBlend = 'alpha' | 'additive'

export interface EmitOptions {
  x: number
  y: number
  z: number
  vx?: number
  vy?: number
  vz?: number
  gravity?: number
  drag?: number
  size0: number
  size1: number
  r0: number
  g0: number
  b0: number
  r1?: number
  g1?: number
  b1?: number
  alpha: number
  life: number
}

const VERTEX = /* glsl */ `
  attribute float aSize;
  attribute vec3 aColor;
  attribute float aAlpha;
  uniform float uPixelScale;
  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    vColor = aColor;
    vAlpha = aAlpha;
    if (aAlpha <= 0.001) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      gl_PointSize = 0.0;
      return;
    }
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
    float dist = max(-mv.z, 0.15);
    gl_PointSize = clamp(aSize * uPixelScale / dist, 1.0, 900.0);
  }
`

const FRAG_ALPHA = /* glsl */ `
  precision highp float;
  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    vec2 p = gl_PointCoord - 0.5;
    float d = length(p) * 2.0;
    if (d > 1.0) discard;
    float edge = 1.0 - d;
    float a = edge * edge * (3.0 - 2.0 * edge);
    if (a * vAlpha < 0.003) discard;
    gl_FragColor = vec4(vColor, vAlpha * a);
  }
`

const FRAG_ADDITIVE = /* glsl */ `
  precision highp float;
  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    vec2 p = gl_PointCoord - 0.5;
    float d = length(p) * 2.0;
    if (d > 1.0) discard;
    float edge = 1.0 - d;
    float core = edge * edge * (0.55 + 0.45 * edge);
    if (core * vAlpha < 0.002) discard;
    gl_FragColor = vec4(vColor, vAlpha * core);
  }
`

/**
 * Fixed-size GPU point-sprite pool. All particles live in parallel typed arrays; every frame the
 * alive ones are written into dynamic buffer attributes. Dead slots are clipped in the vertex shader.
 */
export class ParticlePool {
  readonly points: THREE.Points
  private readonly geometry: THREE.BufferGeometry
  private readonly material: THREE.ShaderMaterial
  private readonly max: number
  private capacity: number
  private head = 0
  private hadAlive = false

  private readonly px: Float32Array
  private readonly py: Float32Array
  private readonly pz: Float32Array
  private readonly vx: Float32Array
  private readonly vy: Float32Array
  private readonly vz: Float32Array
  private readonly gravity: Float32Array
  private readonly drag: Float32Array
  private readonly life: Float32Array
  private readonly maxLife: Float32Array
  private readonly size0: Float32Array
  private readonly size1: Float32Array
  private readonly r0: Float32Array
  private readonly g0: Float32Array
  private readonly b0: Float32Array
  private readonly r1: Float32Array
  private readonly g1: Float32Array
  private readonly b1: Float32Array
  private readonly alpha0: Float32Array

  private readonly posBuf: Float32Array
  private readonly colBuf: Float32Array
  private readonly sizeBuf: Float32Array
  private readonly alphaBuf: Float32Array
  private readonly posAttr: THREE.BufferAttribute
  private readonly colAttr: THREE.BufferAttribute
  private readonly sizeAttr: THREE.BufferAttribute
  private readonly alphaAttr: THREE.BufferAttribute

  constructor(max: number, capacity: number, blend: PoolBlend, renderOrder: number) {
    this.max = max
    this.capacity = clamp(capacity, 1, max)

    const f = () => new Float32Array(max)
    this.px = f()
    this.py = f()
    this.pz = f()
    this.vx = f()
    this.vy = f()
    this.vz = f()
    this.gravity = f()
    this.drag = f()
    this.life = f()
    this.maxLife = f()
    this.size0 = f()
    this.size1 = f()
    this.r0 = f()
    this.g0 = f()
    this.b0 = f()
    this.r1 = f()
    this.g1 = f()
    this.b1 = f()
    this.alpha0 = f()

    this.posBuf = new Float32Array(max * 3)
    this.colBuf = new Float32Array(max * 3)
    this.sizeBuf = new Float32Array(max)
    this.alphaBuf = new Float32Array(max)

    this.geometry = new THREE.BufferGeometry()
    this.posAttr = new THREE.BufferAttribute(this.posBuf, 3).setUsage(THREE.DynamicDrawUsage)
    this.colAttr = new THREE.BufferAttribute(this.colBuf, 3).setUsage(THREE.DynamicDrawUsage)
    this.sizeAttr = new THREE.BufferAttribute(this.sizeBuf, 1).setUsage(THREE.DynamicDrawUsage)
    this.alphaAttr = new THREE.BufferAttribute(this.alphaBuf, 1).setUsage(THREE.DynamicDrawUsage)
    this.geometry.setAttribute('position', this.posAttr)
    this.geometry.setAttribute('aColor', this.colAttr)
    this.geometry.setAttribute('aSize', this.sizeAttr)
    this.geometry.setAttribute('aAlpha', this.alphaAttr)
    this.geometry.setDrawRange(0, this.capacity)

    this.material = new THREE.ShaderMaterial({
      uniforms: { uPixelScale: { value: 600 } },
      vertexShader: VERTEX,
      fragmentShader: blend === 'additive' ? FRAG_ADDITIVE : FRAG_ALPHA,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: blend === 'additive' ? THREE.AdditiveBlending : THREE.NormalBlending,
    })

    this.points = new THREE.Points(this.geometry, this.material)
    this.points.frustumCulled = false
    this.points.renderOrder = renderOrder
  }

  emit(o: EmitOptions): void {
    if (this.capacity <= 0) return
    const i = this.head
    this.head = i + 1 >= this.capacity ? 0 : i + 1
    const life = Math.max(0.01, o.life)
    this.px[i] = o.x
    this.py[i] = o.y
    this.pz[i] = o.z
    this.vx[i] = o.vx ?? 0
    this.vy[i] = o.vy ?? 0
    this.vz[i] = o.vz ?? 0
    this.gravity[i] = o.gravity ?? 0
    this.drag[i] = o.drag ?? 0
    this.life[i] = life
    this.maxLife[i] = life
    this.size0[i] = o.size0
    this.size1[i] = o.size1
    this.r0[i] = o.r0
    this.g0[i] = o.g0
    this.b0[i] = o.b0
    this.r1[i] = o.r1 ?? o.r0
    this.g1[i] = o.g1 ?? o.g0
    this.b1[i] = o.b1 ?? o.b0
    this.alpha0[i] = o.alpha
  }

  setCapacity(cap: number): void {
    const next = clamp(Math.floor(cap), 1, this.max)
    if (next === this.capacity) return
    if (next < this.capacity) {
      for (let i = next; i < this.capacity; i++) {
        this.life[i] = 0
        this.alphaBuf[i] = 0
        this.sizeBuf[i] = 0
      }
      if (this.head >= next) this.head = 0
      this.alphaAttr.needsUpdate = true
      this.sizeAttr.needsUpdate = true
    }
    this.capacity = next
    this.geometry.setDrawRange(0, next)
  }

  setPixelScale(scale: number): void {
    this.material.uniforms.uPixelScale.value = scale
  }

  update(dt: number): void {
    const step = clamp(dt, 0, 0.05)
    let changed = false
    for (let i = 0; i < this.capacity; i++) {
      const l0 = this.life[i]
      if (l0 <= 0) continue
      const l = l0 - step
      if (l <= 0) {
        this.life[i] = 0
        this.alphaBuf[i] = 0
        this.sizeBuf[i] = 0
        changed = true
        continue
      }
      this.life[i] = l
      const t = 1 - l / this.maxLife[i]
      const df = Math.exp(-this.drag[i] * step)
      this.vx[i] *= df
      this.vz[i] *= df
      this.vy[i] = this.vy[i] * df + this.gravity[i] * step
      const x = (this.px[i] += this.vx[i] * step)
      const y = (this.py[i] += this.vy[i] * step)
      const z = (this.pz[i] += this.vz[i] * step)
      const i3 = i * 3
      this.posBuf[i3] = x
      this.posBuf[i3 + 1] = y
      this.posBuf[i3 + 2] = z
      this.colBuf[i3] = lerp(this.r0[i], this.r1[i], t)
      this.colBuf[i3 + 1] = lerp(this.g0[i], this.g1[i], t)
      this.colBuf[i3 + 2] = lerp(this.b0[i], this.b1[i], t)
      this.sizeBuf[i] = lerp(this.size0[i], this.size1[i], Math.sqrt(t))
      this.alphaBuf[i] = this.alpha0[i] * (1 - t)
      changed = true
    }
    if (changed || this.hadAlive) {
      this.posAttr.needsUpdate = true
      this.colAttr.needsUpdate = true
      this.sizeAttr.needsUpdate = true
      this.alphaAttr.needsUpdate = true
    }
    this.hadAlive = changed
  }

  dispose(): void {
    this.geometry.dispose()
    this.material.dispose()
  }
}
