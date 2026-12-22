import * as THREE from 'three'
import { damp, lerp, rng } from '../game/math.ts'
import type { Track } from '../game/track.ts'
import { newFrame } from '../game/track.ts'
import { GLOW, Kit, kitMaterial } from './kit.ts'
import { LAYER, material } from './shared.ts'

/** 软粒子池：水雾、火花、雾团共用一个实例网格 */
class Particles {
  readonly mesh: THREE.InstancedMesh
  private readonly n: number
  private head = 0
  private readonly pos: THREE.InstancedBufferAttribute
  private readonly vel: THREE.InstancedBufferAttribute
  private readonly col: THREE.InstancedBufferAttribute
  private readonly time = { value: 0 }

  constructor(n: number, kind: 'mist' | 'spark') {
    this.n = n
    const g = new THREE.InstancedBufferGeometry()
    const q = new THREE.PlaneGeometry(1, 1)
    g.index = q.index
    g.setAttribute('position', q.attributes.position)
    g.setAttribute('uv', q.attributes.uv)
    const attr = (name: string) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(name, a); return a }
    // aP: 位置, 出生时刻  aV: 速度, 寿命  aC: 颜色, 尺寸
    this.pos = attr('aP'); this.vel = attr('aV'); this.col = attr('aC')
    for (let i = 0; i < n; i++) this.pos.setW(i, -999)
    const spark = kind === 'spark'
    const m = material({
      additive: spark, transparent: true, depthWrite: false, uniforms: { uNow: this.time },
      vertex: /* glsl */ `
        attribute vec4 aP, aV, aC; uniform float uNow; varying vec2 vUv; varying vec4 vC; varying vec3 vW; varying float vZ;
        void main() {
          float age = uNow - aP.w, k = age / max(aV.w, .001); vUv = uv; vC = vec4(aC.rgb, 1.0 - k);
          if (k < 0.0 || k > 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
          ${spark ? `vec3 v = aV.xyz + vec3(0.0, -14.0 * age, 0.0); vec3 p = aP.xyz + aV.xyz * age + vec3(0.0, -7.0 * age * age, 0.0);
          vec3 eye = normalize(cameraPosition - p), dir = normalize(v), side = normalize(cross(dir, eye));
          p += side * position.x * aC.w + dir * position.y * (aC.w * 2.0 + length(v) * .028);`
          : `vec3 p = aP.xyz + aV.xyz * (1.0 - exp(-age * 2.4)) / 2.4; float sz = aC.w * (.4 + 1.9 * k);
          vec3 eye = normalize(cameraPosition - p), side = normalize(cross(vec3(0, 1, 0), eye)), up = cross(eye, side);
          float a = aP.w * 37.0 + age; vec2 q = mat2(cos(a), -sin(a), sin(a), cos(a)) * position.xy; p += (side * q.x + up * q.y) * sz;`}
          vW = p; vec4 mv = viewMatrix * vec4(p, 1.0); vZ = -mv.z; gl_Position = projectionMatrix * mv;
        }`,
      fragment: spark
        ? /* glsl */ `varying vec2 vUv; varying vec4 vC; varying vec3 vW; varying float vZ;
          void main() { vec2 q = abs(vUv - .5) * 2.0; float a = smoothstep(1.0, .0, q.x) * smoothstep(1.0, .3, q.y); gl_FragColor = vec4(mix(vC.rgb, vec3(1.0), .4 * vC.a) * a * vC.a * 9.0, 1.0); }`
        : /* glsl */ `varying vec2 vUv; varying vec4 vC; varying vec3 vW; varying float vZ;
          void main() {
            vec2 q = vUv - .5; float r = length(q) * 2.0; if (r > 1.0) discard;
            float n = texture2D(uNoise, vUv * .33 + vC.a * .21).r; float a = smoothstep(1.0, .15, r) * smoothstep(.26, .7, n) * vC.a * smoothstep(1.0, .86, vC.a);
            a *= sat((textureLod(uScene, gl_FragCoord.xy / uRes, 0.0).a - vZ) * .9 + .15) * smoothstep(.6, 3.0, vZ);
            vec3 c = localLight(vW, vec3(0)) * .5 + uFogLow * .7 + vC.rgb + uFlash * .3;
            gl_FragColor = vec4(mix(c, fogColor(vW), fogAlpha(vW)), a * .3);
          }`,
    })
    this.mesh = new THREE.InstancedMesh(g as unknown as THREE.BufferGeometry, m, n)
    this.mesh.frustumCulled = false
    this.mesh.layers.set(LAYER.fx)
    this.mesh.renderOrder = spark ? 12 : 10
  }

  emit(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, r: number, g: number, b: number, size: number) {
    const i = this.head
    this.head = (i + 1) % this.n
    this.pos.setXYZW(i, x, y, z, this.time.value)
    this.vel.setXYZW(i, vx, vy, vz, life)
    this.col.setXYZW(i, r, g, b, size)
    for (const a of [this.pos, this.vel, this.col]) { a.addUpdateRange(i * 4, 4); a.needsUpdate = true }
  }

  update(dt: number) { this.time.value += dt }
  dispose() { this.mesh.geometry.dispose(); (this.mesh.material as THREE.Material).dispose(); this.mesh.dispose() }
}

/** 雨丝：在相机周围的盒子里循环，按相对速度拉长 */
class Rain {
  readonly mesh: THREE.InstancedMesh
  private readonly u = { uVel: { value: new THREE.Vector3() }, uShelter: { value: 0 }, uOff: { value: new THREE.Vector3() } }
  constructor(n: number) {
    const g = new THREE.InstancedBufferGeometry()
    const q = new THREE.PlaneGeometry(1, 1)
    g.index = q.index; g.setAttribute('position', q.attributes.position); g.setAttribute('uv', q.attributes.uv)
    const seed = new Float32Array(n * 3)
    for (let i = 0; i < seed.length; i++) seed[i] = Math.random()
    g.setAttribute('aS', new THREE.InstancedBufferAttribute(seed, 3))
    const m = material({
      additive: true, uniforms: this.u,
      vertex: /* glsl */ `
        attribute vec3 aS; uniform vec3 uVel, uOff; varying vec2 vUv; varying float vA; varying vec3 vC;
        const vec3 BOX = vec3(44.0, 22.0, 44.0);
        void main() {
          vUv = uv;
          vec3 fall = vec3(1.4, -21.0 - aS.x * 5.0, .7);
          vec3 p = mod(aS * BOX + vec3(1.4, 0.0, .7) * uTime + vec3(0.0, fall.y * uTime, 0.0) - uOff, BOX) - BOX * .5 + cameraPosition;
          vec3 rel = fall - uVel; float sp = length(rel); vec3 dir = rel / sp;
          vec3 eye = normalize(cameraPosition - p), side = normalize(cross(dir, eye));
          float d = length(cameraPosition - p);
          p += side * position.x * (.007 + d * .0007) + dir * position.y * min(sp * .017, 1.5);
          vA = smoothstep(.8, 3.0, d) * smoothstep(22.0, 12.0, d) * 22.0 / (22.0 + sp * .35);
          vC = localLight(p, vec3(0)) * .7 + uFogLow * .5 + .012 + uFlash * .4;
          gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
        }`,
      fragment: `varying vec2 vUv; varying float vA; varying vec3 vC; uniform float uShelter; void main() { float a = smoothstep(.5, .1, abs(vUv.x - .5)) * smoothstep(0.0, .35, vUv.y) * smoothstep(1.0, .8, vUv.y); gl_FragColor = vec4(vC * a * vA * (1.0 - uShelter) * uRain * .85, 1.0); }`,
    })
    this.mesh = new THREE.InstancedMesh(g as unknown as THREE.BufferGeometry, m, n)
    this.mesh.frustumCulled = false
    this.mesh.layers.set(LAYER.fx)
    this.mesh.renderOrder = 14
  }
  update(camera: THREE.Vector3, vel: THREE.Vector3, shelter: number, dt: number) {
    this.u.uVel.value.lerp(vel, 1 - Math.exp(-8 * dt))
    // 只保留相机位移对盒子周期的余数，长时间运行也不丢精度
    this.u.uOff.value.set(camera.x % 44, camera.y % 22, camera.z % 44)
    this.u.uShelter.value += (shelter - this.u.uShelter.value) * (1 - Math.exp(-6 * dt))
    this.mesh.visible = this.u.uShelter.value < 0.98
  }
  dispose() { this.mesh.geometry.dispose(); (this.mesh.material as THREE.Material).dispose(); this.mesh.dispose() }
}

const TRAIL = 48
/** 光带。ground 为假时是尾灯拖出的光轨，始终正对镜头；为真时是漂移轮胎烙在路面上的光痕 */
export class Trail {
  readonly mesh: THREE.Mesh
  private readonly attrs: Record<'position' | 'aDir' | 'aD', THREE.BufferAttribute>
  private readonly pts: { p: THREE.Vector3; a: number; c: THREE.Color }[] = []
  private readonly fade: number
  constructor(ground = false) {
    this.fade = ground ? 1.15 : 3.4
    const g = new THREE.BufferGeometry()
    const mk = (n: number) => new THREE.BufferAttribute(new Float32Array(TRAIL * 2 * n), n).setUsage(THREE.DynamicDrawUsage)
    this.attrs = { position: mk(3), aDir: mk(3), aD: mk(4) }
    for (const [k, v] of Object.entries(this.attrs)) g.setAttribute(k, v)
    const idx: number[] = []
    for (let i = 0; i < TRAIL - 1; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2)
    g.setIndex(idx)
    this.mesh = new THREE.Mesh(g, material({
      additive: true, side: THREE.DoubleSide,
      vertex: /* glsl */ `attribute vec4 aD; attribute vec3 aDir; varying vec4 vD; varying float vE; varying vec3 vP;
        void main() {
          vD = aD; vE = mod(float(gl_VertexID), 2.0) * 2.0 - 1.0; float k = float(gl_VertexID / 2) / ${(TRAIL - 1).toFixed(1)};
          vec3 eye = normalize(cameraPosition - position), side = cross(aDir, ${ground ? 'vec3(0.0, 1.0, 0.0)' : 'eye'}); side /= max(length(side), .05);
          vP = position + side * vE * ${ground ? '.15' : '(.05 * (1.0 - k) + .01)'};
          gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.0);
        }`,
      fragment: ground
        ? `varying vec4 vD; varying float vE; varying vec3 vP; void main() { float e = max(1.0 - vE * vE, 0.0); float n = texture2D(uNoise, vP.xz * .5).a; gl_FragColor = vec4(mix(vD.rgb, vec3(1.0), e * e * .22 * vD.a) * sqrt(e) * vD.a * (.35 + n) * 1.5, 1.0); }`
        : `varying vec4 vD; varying float vE; varying vec3 vP; void main() { float e = max(1.0 - vE * vE, 0.0); gl_FragColor = vec4(mix(vD.rgb, vec3(1.0), e * e * .4) * e * vD.a * 2.5, 1.0); }`,
    }))
    this.mesh.frustumCulled = false
    this.mesh.layers.set(LAYER.fx)
    this.mesh.renderOrder = ground ? 5 : 11
  }
  push(p: THREE.Vector3, amount: number, c: THREE.Color, dt: number) {
    for (const q of this.pts) q.a *= Math.exp(-dt * this.fade)
    this.pts.unshift({ p: p.clone(), a: amount, c: c.clone() })
    if (this.pts.length > TRAIL) this.pts.length = TRAIL
    const { position, aDir, aD } = this.attrs, d = new THREE.Vector3(), last = this.pts.length - 1
    this.mesh.visible = this.pts.some((q) => q.a > 0.004)
    if (!this.mesh.visible) return
    for (let i = 0; i < TRAIL; i++) {
      const q = this.pts[Math.min(i, last)]
      d.subVectors(this.pts[Math.min(Math.max(i, 1) - 1, last)].p, this.pts[Math.min(i + 1, last)].p)
      if (d.lengthSq() > 1e-8) d.normalize()
      for (let o = i * 2; o < i * 2 + 2; o++) {
        position.setXYZ(o, q.p.x, q.p.y, q.p.z); aDir.setXYZ(o, d.x, d.y, d.z)
        aD.setXYZW(o, q.c.r, q.c.g, q.c.b, q.a * (1 - i / (TRAIL - 1)))
      }
    }
    for (const a of [position, aDir, aD]) a.needsUpdate = true
  }
  dispose() { this.mesh.geometry.dispose(); (this.mesh.material as THREE.Material).dispose() }
}

/** 贴着赛道上空飞的悬浮车流，沿路线分层双向行驶 */
class Skyway {
  readonly mesh: THREE.InstancedMesh
  private readonly cars: { s: number; t: number; h: number; v: number; y: number }[] = []
  private readonly track: Track
  private readonly roof: Float32Array
  private readonly f = newFrame()
  private readonly m = new THREE.Matrix4()
  private readonly q = new THREE.Quaternion()
  private readonly e = new THREE.Euler()
  private readonly one = new THREE.Vector3(1, 1, 1)
  private readonly p = new THREE.Vector3()

  constructor(track: Track, n: number) {
    this.track = track
    this.roof = track.roof(26)
    const r = rng(track.def.seed + 31), k = new Kit()
    const paint = { color: '#ffffff', rough: 0.16, metal: 0.55, tint: true }, dark = { color: '#101218', rough: 0.2 }
    k.add(new THREE.SphereGeometry(1, 20, 12), paint, 0, 0, 0, 0, 0, 0, [1.05, 0.42, 2.5]).add(new THREE.SphereGeometry(1, 16, 10), dark, 0, 0.3, 0.2, 0, 0, 0, [0.78, 0.44, 1.3])
    for (const s of [-1, 1]) {
      k.add(new THREE.CapsuleGeometry(0.27, 1.5, 4, 10), dark, s * 1.12, -0.12, -0.9, Math.PI / 2).add(new THREE.CapsuleGeometry(0.2, 0.7, 4, 10), dark, s * 1.05, -0.14, 1.35, Math.PI / 2)
      k.add(new THREE.CircleGeometry(0.21, 14), { color: '#000', glow: '#7fd8ff', power: 9 }, s * 1.12, -0.12, -1.94, 0, Math.PI)
      k.box(0.5, 0.07, 0.05, { color: '#000', glow: '#f4f8ff', power: 14 }, s * 0.55, 0.02, 2.2).box(0.6, 0.06, 0.05, { color: '#000', glow: '#ff1410', power: 10 }, s * 0.5, 0.1, -2.3)
      k.box(0.05, 0.04, 2.6, { color: '#000', glow: '#ffffff', power: 4, tint: true }, s * 0.86, -0.3, -0.1)
    }
    k.box(1.2, 0.03, 2.2, { color: '#000', glow: '#ffffff', power: 2.4, mode: GLOW.beat, tint: true }, 0, -0.42, 0)
    const g = k.build()
    const a = new Float32Array(n * 4), b = new Float32Array(n * 4), neon = track.def.theme.neon.map((c) => new THREE.Color(c))
    for (let i = 0; i < n; i++) {
      const dir = i % 2 ? 1 : -1, c = neon[i % 3]
      this.cars.push({ s: r() * track.length, t: dir * (3 + r() * 7), h: 16.5 + (i % 3) * 3.4 + r(), v: dir * (15 + r() * 14), y: -1 })
      a.set([c.r, c.g, c.b, 0], i * 4); b.set([r(), 0, 0, 0], i * 4)
    }
    g.setAttribute('aA', new THREE.InstancedBufferAttribute(a, 4)); g.setAttribute('aB', new THREE.InstancedBufferAttribute(b, 4))
    this.mesh = new THREE.InstancedMesh(g, kitMaterial(), n)
    this.mesh.frustumCulled = false
    this.mesh.layers.set(LAYER.solid)
    this.update(0, 0)
  }
  update(dt: number, time: number) {
    const { f, track } = this
    this.cars.forEach((c, i) => {
      c.s = track.wrap(c.s + c.v * dt)
      track.frame(c.s, f)
      const want = track.at(this.roof, c.s) + c.h + Math.sin(time * 0.8 + i) * 0.35
      c.y = c.y < 0 ? want : lerp(c.y, want, damp(1.5, dt))
      const h = Math.hypot(f.rx, f.rz), d = Math.sign(c.v)
      this.e.set(-(want - c.y) * 0.04, Math.atan2(f.tx * d, f.tz * d), f.curv * c.v * 1.4, 'YXZ')
      this.p.set(f.x + (f.rx / h) * c.t, c.y, f.z + (f.rz / h) * c.t)
      this.mesh.setMatrixAt(i, this.m.compose(this.p, this.q.setFromEuler(this.e), this.one))
    })
    this.mesh.instanceMatrix.needsUpdate = true
  }
  dispose() { this.mesh.geometry.dispose(); (this.mesh.material as THREE.Material).dispose(); this.mesh.dispose() }
}

const HOLO_FRAG = /* glsl */ `
varying vec3 vW, vN; varying vec2 vUv; varying float vH;
void main() {
  vec3 V = normalize(cameraPosition - vW), n = normalize(vN);
  float rim = pow(1.0 - abs(dot(n, V)), 2.2);
  float scan = .62 + .38 * sin(vH * 5.0 - uTime * 7.0), fine = .75 + .25 * sin(vH * 46.0);
  vec2 g = abs(fract(vUv * vec2(46.0, 18.0)) - .5); vec2 fw = fwidth(vUv * vec2(46.0, 18.0));
  float wire = max(smoothstep(.5 - fw.x * 1.4, .5, g.x), smoothstep(.5 - fw.y * 1.4, .5, g.y)) * sat(1.0 - max(fw.x, fw.y));
  float glitch = step(.985, hash11(floor(uTime * 9.0) + floor(vH * .7)));
  vec3 c = mix(uNeonB, uNeonA, sat(vUv.x * 1.15 + .15 * sin(uTime * .6)));
  vec3 col = c * (rim * 1.25 + wire * .5 + .05) * scan * fine * (1.0 + glitch * 2.0) * (.8 + uBeat * .55);
  gl_FragColor = vec4(col * (1.0 - fogAlpha(vW) * .75), 1.0);
}`

/** 全息巨兽：参数曲面 + 顶点动画，绕城市巡游 */
function creatureGeometry(kind: number) {
  const g = new THREE.PlaneGeometry(1, 1, 90, 40)
  const p = g.attributes.position, uv = g.attributes.uv
  for (let i = 0; i < p.count; i++) {
    const u = uv.getX(i), v = uv.getY(i), a = v * Math.PI * 2
    let x = 0, y = 0, z = 0
    if (kind === 0) {
      // 鲸：前粗后细的纺锤体，尾部压扁成尾鳍
      const r = 4.6 * Math.pow(Math.sin(Math.PI * Math.min(1, u * 0.86 + 0.07)), 0.72) * (1 - 0.55 * u)
      const fluke = Math.max(0, (u - 0.86) / 0.14)
      x = Math.cos(a) * (r + fluke * 6.5 * Math.sin(Math.min(1, fluke) * Math.PI * 0.62)); y = Math.sin(a) * r * (Math.sin(a) < 0 ? 0.92 : 0.8) * (1 - fluke * 0.75)
      const fin = Math.exp(-(((u - 0.34) / 0.05) ** 2)) * Math.pow(Math.abs(Math.cos(a)), 26)
      x += Math.sign(x) * fin * 8; y -= fin * 3.4; z = (0.5 - u) * 38 - fin * 4
    } else if (kind === 1) {
      // 蝠鲼：宽翼薄体加细尾
      const w = Math.cos(a), wing = Math.sin(Math.PI * Math.min(1, u * 1.35)) ** 0.8
      x = w * 17 * wing * (1 - u * 0.25); y = Math.sin(a) * 1.9 * wing * (1 - Math.abs(w) * 0.8) ; z = (0.42 - u) * 20 - Math.abs(w) ** 1.6 * 7 * wing
      if (u > 0.74) { const t = (u - 0.74) / 0.26; x *= 1 - t; z -= t * 20; y *= 1 - t * 0.8 }
    } else {
      // 水母：伞盖向下收口再拉出触手
      const cap = Math.min(1, u / 0.5), t = Math.max(0, (u - 0.5) / 0.5)
      const r = 9 * Math.sin(cap * Math.PI * 0.56) * (1 - t * 0.72) * (1 + t * 0.55 * Math.cos(a * 8))
      x = Math.cos(a) * r; z = Math.sin(a) * r; y = 7 * Math.cos(cap * Math.PI * 0.5) - t * 26
    }
    p.setXYZ(i, x, y, z)
  }
  g.computeVertexNormals()
  return g
}

export class Fx {
  readonly group = new THREE.Group()
  readonly mist: Particles
  readonly sparks: Particles
  readonly rain: Rain
  private readonly creature: THREE.Mesh
  private readonly skyway: Skyway
  private readonly beams: THREE.Mesh[] = []
  private readonly path: { c: THREE.Vector3; rx: number; rz: number }
  private readonly kind: number
  private readonly trash: { dispose(): void }[] = []

  constructor(track: Track, rainCount: number) {
    this.mist = new Particles(900, 'mist')
    this.sparks = new Particles(500, 'spark')
    this.rain = new Rain(rainCount)
    this.group.add(this.mist.mesh, this.sparks.mesh, this.rain.mesh)
    this.trash.push(this.mist, this.sparks, this.rain)

    const box = new THREE.Box3()
    for (let i = 0; i < track.n; i += 12) box.expandByPoint(new THREE.Vector3(track.px[i], track.py[i], track.pz[i]))
    const c = box.getCenter(new THREE.Vector3()), e = box.getSize(new THREE.Vector3())
    this.kind = track.def.theme.creature
    this.path = { c: new THREE.Vector3(c.x, box.max.y + 46, c.z), rx: e.x * 0.36, rz: e.z * 0.36 }
    const swim = [`0.0, sin(position.z * .13 + uTime * 1.5) * (.4 + uv.x) * 1.4, 0.0`, `0.0, sin(uTime * 1.7 - abs(position.x) * .16) * pow(abs(position.x) / 17.0, 1.5) * 6.5, 0.0`, `position.x * .13 * sin(uTime * 2.1 - uv.x * 5.0), 0.0, position.z * .13 * sin(uTime * 2.1 - uv.x * 5.0)`][this.kind]
    const cg = creatureGeometry(this.kind)
    const cm = material({ additive: true, side: THREE.DoubleSide, fragment: HOLO_FRAG,
      vertex: `varying vec3 vW, vN; varying vec2 vUv; varying float vH; void main() { vUv = uv; vec3 p = position + vec3(${swim}); vec4 w = modelMatrix * vec4(p, 1.0); vW = w.xyz; vH = w.y; vN = mat3(modelMatrix) * normal; gl_Position = projectionMatrix * viewMatrix * w; }` })
    this.creature = new THREE.Mesh(cg, cm)
    this.creature.scale.setScalar(this.kind === 2 ? 2 : 1.75)
    this.creature.frustumCulled = false
    this.creature.layers.set(LAYER.fx)
    this.group.add(this.creature)
    this.trash.push(cg, cm)

    this.skyway = new Skyway(track, rainCount > 4000 ? 44 : 18)
    this.group.add(this.skyway.mesh)
    this.trash.push(this.skyway)
    this.searchlights(track, box)
    this.lampCones(track)
    this.traffic(track, box)
    this.gates(track)
  }

  /** 远处楼顶扫过云底的探照灯 */
  private searchlights(track: Track, box: THREE.Box3) {
    const r = rng(track.def.seed + 13), c = box.getCenter(new THREE.Vector3()), e = box.getSize(new THREE.Vector3())
    const g = new THREE.CylinderGeometry(26, 1.6, 620, 24, 1, true).translate(0, 310, 0)
    const m = material({
      additive: true, side: THREE.DoubleSide,
      vertex: `varying vec3 vW, vN; varying vec2 vUv; void main() { vUv = uv; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vN = mat3(modelMatrix) * normal; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragment: `varying vec3 vW, vN; varying vec2 vUv; void main() { float r = abs(dot(normalize(vN), normalize(cameraPosition - vW))); float n = texture2D(uNoise, vW.xy * .004 + uTime * .01).r; gl_FragColor = vec4(mix(uNeonB, vec3(1.0), .55) * pow(r, 2.6) * pow(1.0 - vUv.y, 1.7) * (.4 + n) * .34, 1.0); }`,
    })
    this.trash.push(g, m)
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2 + r() * 0.5, o = new THREE.Mesh(g, m)
      o.position.set(c.x + Math.cos(a) * (e.x * 0.5 + 260 + r() * 260), 70 + r() * 60, c.z + Math.sin(a) * (e.z * 0.5 + 260 + r() * 260))
      o.layers.set(LAYER.fx); o.renderOrder = 4
      this.group.add(o); this.beams.push(o)
    }
  }

  /** 路灯下的光锥与灯晕 */
  private lampCones(track: Track) {
    const f = newFrame()
    const cone = new THREE.CylinderGeometry(0.5, 4.6, 8.1, 20, 1, true).translate(0, -4.05, 0)
    const cm = material({
      additive: true, side: THREE.DoubleSide, uniforms: { uTint: { value: new THREE.Color(0.72, 0.88, 1).lerp(new THREE.Color(track.def.theme.neon[2]), 0.25) } },
      vertex: `varying vec3 vW, vN; varying float vY; void main() { vY = -position.y / 8.1; vec4 w = instanceMatrix * vec4(position, 1.0); vW = w.xyz; vN = mat3(instanceMatrix) * normal; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragment: `varying vec3 vW, vN; varying float vY; uniform vec3 uTint; void main() { vec3 V = normalize(cameraPosition - vW); float r = abs(dot(normalize(vN), V)); float n = texture2D(uNoise, vec2(vW.x + vW.z, vW.y * .5 - uTime * 3.0) * .03).r; float d = length(cameraPosition - vW); float z = textureLod(uScene, gl_FragCoord.xy / uRes, 0.0).a; gl_FragColor = vec4(uTint * r * r * (1.0 - vY) * (.6 + n) * .16 * smoothstep(2.0, 9.0, d) * sat((z - d) * .5) * (1.0 - fogAlpha(vW)), 1.0); }`,
    })
    const n = Math.round(track.length / 34)
    const mesh = new THREE.InstancedMesh(cone, cm, n)
    const m = new THREE.Matrix4()
    let k = 0
    for (let i = 0; i < n; i++) {
      const s = (i / n) * track.length
      if (track.inTunnel(s)) continue
      track.frame(s, f)
      // 与 City.roadside 的灯位一致：奇数在左
      const e = (f.half + 0.75 - 2.6) * (i % 2 ? -1 : 1), rh = Math.hypot(f.rx, f.rz)
      m.makeTranslation(f.x + (f.rx / rh) * e, f.y + 8.3, f.z + (f.rz / rh) * e)
      mesh.setMatrixAt(k++, m)
    }
    mesh.count = k
    mesh.frustumCulled = false
    mesh.layers.set(LAYER.fx)
    mesh.renderOrder = 8
    this.group.add(mesh)
    this.trash.push(cone, cm, mesh)
  }

  /** 高空飞行车流：若干航道上循环移动的灯点对 */
  private traffic(track: Track, box: THREE.Box3) {
    const r = rng(track.def.seed + 9)
    const N = 260
    const g = new THREE.InstancedBufferGeometry()
    const q = new THREE.BoxGeometry(1.7, 0.7, 4.4)
    g.index = q.index; g.setAttribute('position', q.attributes.position); g.setAttribute('normal', q.attributes.normal)
    const a = new Float32Array(N * 4), b = new Float32Array(N * 4)
    const c = box.getCenter(new THREE.Vector3())
    for (let i = 0; i < N; i++) {
      const lane = Math.floor(r() * 9), ang = lane * 0.72 + 0.3, off = (lane - 4) * 74 + (r() - 0.5) * 5
      const y = box.max.y + 32 + (lane % 4) * 15 + (r() - 0.5) * 3, dir = lane % 2 ? 1 : -1
      a.set([c.x + Math.cos(ang) * off, y, c.z - Math.sin(ang) * off, ang], i * 4)
      b.set([r() * 1400, (26 + (lane % 3) * 9) * dir, r(), 0], i * 4)
    }
    g.setAttribute('aA', new THREE.InstancedBufferAttribute(a, 4))
    g.setAttribute('aB', new THREE.InstancedBufferAttribute(b, 4))
    const m = material({
      vertex: `attribute vec4 aA, aB; varying vec3 vW, vP; varying float vS; void main() { vP = position; vS = aB.z; float t = mod(aB.x + uTime * aB.y, 1400.0) - 700.0; vec2 d = vec2(sin(aA.w), cos(aA.w)) , s = vec2(d.y, -d.x); float sg = sign(aB.y); vec3 w = vec3(aA.x + d.x * (t + position.z * sg) + s.x * position.x, aA.y + position.y, aA.z + d.y * (t + position.z * sg) + s.y * position.x); vW = w; gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0); }`,
      fragment: `varying vec3 vW, vP; varying float vS; void main() { vec3 c = vec3(.012); c += step(2.15, vP.z) * step(.35, abs(vP.x)) * vec3(1.0, .95, .85) * 9.0; c += step(vP.z, -2.15) * vec3(1.0, .05, .04) * 6.0; c += step(vP.y, -.3) * mix(uNeonA, uNeonB, step(.5, vS)) * 1.6; float f = fogAlpha(vW); gl_FragColor = vec4(c * (1.0 - f * .8) + fogColor(vW) * f, 1.0); }`,
      side: THREE.DoubleSide,
    })
    const mesh = new THREE.InstancedMesh(g as unknown as THREE.BufferGeometry, m, N)
    mesh.frustumCulled = false
    mesh.layers.set(LAYER.solid)
    this.group.add(mesh)
    this.trash.push(q, g, m, mesh)
  }

  /** 风暴门：两侧线圈柱 + 带电时的电弧幕 */
  private gates(track: Track) {
    const f = newFrame()
    const post = new THREE.TorusGeometry(0.7, 0.09, 8, 28)
    const arcM = material({
      additive: true, side: THREE.DoubleSide, uniforms: this.gateUniform,
      vertex: `varying vec2 vUv; varying vec3 vW; void main() { vUv = uv; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragment: `varying vec2 vUv; varying vec3 vW; uniform float uOn;
        float bolt(vec2 p, float s) { float y = .5 + (texture2D(uNoise, vec2(p.x * .7 + s, floor(uTime * 18.0) * .137 + s)).r - .5) * 1.5 * (1.0 - pow(abs(p.x * 2.0 - 1.0), 3.0)) + (texture2D(uNoise, vec2(p.x * 3.0, floor(uTime * 24.0) * .21 + s)).a - .5) * .28; return .006 / (abs(p.y - y) + .004); }
        void main() { float b = bolt(vUv, 0.0) + bolt(vUv, .37) + bolt(vUv, .71); float edge = smoothstep(0.0, .03, vUv.x) * smoothstep(1.0, .97, vUv.x);
          vec3 c = mix(uNeonB, vec3(1.0), sat(b * .28)) * b * uOn * edge * .75; float idle = smoothstep(.02, .0, abs(vUv.y - .97)) + smoothstep(.02, .0, abs(vUv.y - .03)) * .6; c += uNeonB * idle * (.5 + uOn * 1.6);
          gl_FragColor = vec4(c * (1.0 - fogAlpha(vW)), 1.0); }`,
    })
    const coilM = material({
      uniforms: this.gateUniform, vertex: `varying vec3 vW, vN; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vN = mat3(modelMatrix) * normal; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragment: `varying vec3 vW, vN; uniform float uOn; void main() { vec3 V = normalize(cameraPosition - vW), n = normalize(vN); vec3 c = vec3(.25, .13, .06) * ambient(vW, n) * 2.0 + probe(reflect(-V, n), .25) * vec3(.9, .6, .4); c += mix(uNeonB, vec3(1.0), .3) * uOn * 2.6; gl_FragColor = vec4(applyFog(c, vW), 1.0); }`,
    })
    this.trash.push(post, arcM, coilM)
    for (const u of track.def.gates) {
      track.frame(u * track.length, f)
      const yaw = Math.atan2(f.tx, f.tz), rh = Math.hypot(f.rx, f.rz), e = f.half + 0.7
      const plane = new THREE.PlaneGeometry(e * 2, 6.2)
      const arc = new THREE.Mesh(plane, arcM)
      arc.position.set(f.x, f.y + 3.4, f.z); arc.rotation.y = yaw
      arc.layers.set(LAYER.fx); arc.renderOrder = 9
      this.group.add(arc); this.trash.push(plane)
      for (const s of [-1, 1]) {
        for (let k = 0; k < 9; k++) {
          const ring = new THREE.Mesh(post, coilM)
          ring.position.set(f.x + (f.rx / rh) * e * s, f.y + 0.7 + k * 0.68, f.z + (f.rz / rh) * e * s)
          ring.rotation.x = Math.PI / 2
          ring.scale.setScalar(1 - k * 0.055)
          ring.layers.set(LAYER.solid)
          this.group.add(ring)
        }
      }
    }
  }

  readonly gateUniform = { uOn: { value: 0 } }

  update(dt: number, time: number, camera: THREE.Vector3, vel: THREE.Vector3, sheltered: boolean) {
    this.mist.update(dt); this.sparks.update(dt)
    this.skyway.update(dt, time)
    this.beams.forEach((b, i) => b.rotation.set(0.42 * Math.sin(time * (0.11 + i * 0.013) + i), 0, 0.42 * Math.cos(time * (0.09 + i * 0.017) + i * 2)))
    this.rain.update(camera, vel, sheltered ? 1 : 0, dt)
    const w = this.kind === 2 ? 0.018 : 0.045, a = time * w
    const { c, rx, rz } = this.path
    this.creature.position.set(c.x + Math.cos(a) * rx, c.y + Math.sin(time * 0.3) * 5, c.z + Math.sin(a) * rz)
    this.creature.rotation.y = this.kind === 2 ? time * 0.1 : Math.atan2(-Math.sin(a) * rx, Math.cos(a) * rz)
  }

  dispose() { for (const t of this.trash) t.dispose() }
}
