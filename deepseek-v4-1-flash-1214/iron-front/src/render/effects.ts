import * as THREE from 'three'
import { WATER_LEVEL, clamp, lerp } from '../config.ts'
import type { Quality } from '../config.ts'
import type { EffectsSystem } from '../contracts.ts'
import type {
  ArmorEvent,
  BattleEvent,
  ProjectileHitEvent,
  ProjectileState,
  ShotEvent,
  TankDestroyedEvent,
  TankState,
} from '../types.ts'
import { groundHeightAt, groundKindAt } from '../world/heightfield.ts'
import type { GroundKind } from '../world/heightfield.ts'
import { ParticlePool } from './particlePool.ts'
import { effectivePixelRatio } from './pixelRatio.ts'

interface FxQuality {
  rate: number
  smokeCap: number
  glowCap: number
  motes: number
  tracks: number
  tracers: number
}

const QUALITY: Record<Quality, FxQuality> = {
  0: { rate: 0.45, smokeCap: 900, glowCap: 500, motes: 110, tracks: 160, tracers: 32 },
  1: { rate: 0.7, smokeCap: 1800, glowCap: 950, motes: 250, tracks: 320, tracers: 64 },
  2: { rate: 1.0, smokeCap: 3200, glowCap: 1600, motes: 450, tracks: 500, tracers: 96 },
  3: { rate: 1.2, smokeCap: 4600, glowCap: 2300, motes: 650, tracks: 512, tracers: 128 },
}

const MAX_SMOKE = 4600
const MAX_GLOW = 2300
const MAX_MOTES = 650
const MAX_TRACKS = 512
const MAX_RINGS = 24
const MAX_TRACERS = 128
const BIRD_COUNT = 6

type RGB = readonly [number, number, number]

const DUST_COLORS: Record<GroundKind, RGB> = {
  water: [0.42, 0.5, 0.56],
  bridge: [0.2, 0.19, 0.185],
  cobble: [0.23, 0.22, 0.21],
  dirt: [0.24, 0.185, 0.12],
  field: [0.27, 0.215, 0.12],
  sand: [0.36, 0.31, 0.21],
  grass: [0.16, 0.145, 0.095],
}

function makeTracerTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = 64
  c.height = 16
  const g = c.getContext('2d')!
  const h = g.createLinearGradient(0, 0, 64, 0)
  h.addColorStop(0, 'rgba(255,255,255,0)')
  h.addColorStop(0.5, 'rgba(255,255,255,0.25)')
  h.addColorStop(0.84, 'rgba(255,255,255,0.95)')
  h.addColorStop(1, 'rgba(255,255,255,1)')
  g.fillStyle = h
  g.fillRect(0, 0, 64, 16)
  g.globalCompositeOperation = 'destination-in'
  const v = g.createLinearGradient(0, 0, 0, 16)
  v.addColorStop(0, 'rgba(0,0,0,0)')
  v.addColorStop(0.5, 'rgba(0,0,0,1)')
  v.addColorStop(1, 'rgba(0,0,0,0)')
  g.fillStyle = v
  g.fillRect(0, 0, 64, 16)
  const tex = new THREE.CanvasTexture(c)
  tex.minFilter = THREE.LinearFilter
  tex.magFilter = THREE.LinearFilter
  tex.generateMipmaps = false
  return tex
}

function makeRingTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = 64
  c.height = 64
  const g = c.getContext('2d')!
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32)
  grad.addColorStop(0, 'rgba(255,255,255,0)')
  grad.addColorStop(0.58, 'rgba(255,255,255,0)')
  grad.addColorStop(0.76, 'rgba(255,255,255,0.85)')
  grad.addColorStop(0.88, 'rgba(255,255,255,0.28)')
  grad.addColorStop(1, 'rgba(255,255,255,0)')
  g.fillStyle = grad
  g.fillRect(0, 0, 64, 64)
  const tex = new THREE.CanvasTexture(c)
  tex.minFilter = THREE.LinearFilter
  tex.magFilter = THREE.LinearFilter
  tex.generateMipmaps = false
  return tex
}

function makeBirdTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = 32
  c.height = 32
  const g = c.getContext('2d')!
  g.clearRect(0, 0, 32, 32)
  g.strokeStyle = 'rgba(255,255,255,1)'
  g.lineCap = 'round'
  g.lineWidth = 2.6
  g.beginPath()
  g.moveTo(3, 11)
  g.quadraticCurveTo(11, 14, 16, 19)
  g.quadraticCurveTo(21, 14, 29, 11)
  g.stroke()
  g.lineWidth = 1.8
  g.beginPath()
  g.moveTo(16, 18)
  g.lineTo(16, 23)
  g.stroke()
  const tex = new THREE.CanvasTexture(c)
  tex.minFilter = THREE.LinearFilter
  tex.magFilter = THREE.LinearFilter
  tex.generateMipmaps = false
  return tex
}

const TRACK_VERT = /* glsl */ `
  attribute vec2 aUv;
  attribute float aBirth;
  varying vec2 vUv;
  varying float vBirth;
  void main() {
    vUv = aUv;
    vBirth = aBirth;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`

const TRACK_FRAG = /* glsl */ `
  precision highp float;
  uniform float uTime;
  uniform float uFadeStart;
  uniform float uFadeEnd;
  uniform vec3 uColor;
  uniform float uOpacity;
  varying vec2 vUv;
  varying float vBirth;
  void main() {
    if (vBirth < -100000.0) discard;
    float age = uTime - vBirth;
    float fade = 1.0 - smoothstep(uFadeStart, uFadeEnd, age);
    if (fade <= 0.002) discard;
    float stripDist = abs(abs(vUv.x - 0.5) - 0.34);
    float strip = 1.0 - smoothstep(0.05, 0.085, stripDist);
    float tread = 0.88 + 0.12 * step(0.0, sin(vUv.y * 26.0 + vUv.x * 5.0));
    float a = strip * tread * fade * uOpacity;
    if (a < 0.004) discard;
    gl_FragColor = vec4(uColor, a);
  }
`

const MOTES_VERT = /* glsl */ `
  uniform float uTime;
  uniform vec3 uCamPos;
  uniform float uPixelScale;
  uniform float uBoxW;
  uniform float uBoxH;
  attribute vec3 aBase;
  attribute float aSize;
  attribute float aPhase;
  attribute float aSpeed;
  varying float vAlpha;
  void main() {
    vec3 box = vec3(uBoxW, uBoxH, uBoxW);
    vec3 drift = vec3(0.28, 0.05, 0.18) * (uTime * (0.5 + 0.7 * aSpeed));
    vec3 p = fract(aBase + drift / box) * box - vec3(0.5 * uBoxW, 0.0, 0.5 * uBoxW);
    p += uCamPos + vec3(0.0, 0.8, 0.0);
    vec4 mv = viewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    float dist = max(length(mv.xyz), 0.4);
    float nearFade = smoothstep(0.8, 3.0, dist);
    float farFade = 1.0 - smoothstep(uBoxW * 0.32, uBoxW * 0.48, dist);
    float tw = 0.45 + 0.55 * sin(uTime * (0.7 + aSpeed * 1.4) + aPhase);
    vAlpha = nearFade * farFade * (0.35 + 0.65 * tw) * 0.5;
    gl_PointSize = clamp(aSize * uPixelScale / dist, 1.0, 4.0);
  }
`

const MOTES_FRAG = /* glsl */ `
  precision highp float;
  varying float vAlpha;
  void main() {
    vec2 p = gl_PointCoord - 0.5;
    float d = length(p) * 2.0;
    if (d > 1.0) discard;
    float a = (1.0 - d) * (1.0 - d);
    gl_FragColor = vec4(1.0, 0.9, 0.68, vAlpha * a);
  }
`

interface TankFxState {
  dustAcc: number
  exhaustAcc: number
  damageAcc: number
  wasDead: boolean
  lastSpeed: number
  lastX: number
  lastZ: number
  trackValid: boolean
  trackX: number
  trackZ: number
  trackYaw: number
  wreckAge: number
  flameAcc: number
  smokeAcc: number
}

interface RingState {
  active: boolean
  age: number
  life: number
  x: number
  y: number
  z: number
  s0: number
  s1: number
  r: number
  g: number
  b: number
}

export function createEffects(scene: THREE.Scene, initialQuality: Quality): EffectsSystem {
  let quality: Quality = initialQuality
  let cfg = QUALITY[quality]
  let rateScale = cfg.rate

  const group = new THREE.Group()
  group.name = 'iron-front-fx'
  scene.add(group)

  /* ---------------- seeded RNG ---------------- */
  let seed = 0x5f3759df
  const rnd = (): number => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
  const rr = (a: number, b: number): number => a + (b - a) * rnd()

  /* ---------------- particle pools ---------------- */
  const smoke = new ParticlePool(MAX_SMOKE, cfg.smokeCap, 'alpha', 10)
  const glow = new ParticlePool(MAX_GLOW, cfg.glowCap, 'additive', 12)
  group.add(smoke.points)
  group.add(glow.points)

  function emitSmoke(
    x: number, y: number, z: number,
    vx: number, vy: number, vz: number,
    s0: number, s1: number, life: number,
    r: number, g: number, b: number, alpha: number,
    gravity = 0, drag = 1,
    r1 = r, g1 = g, b1 = b,
  ): void {
    smoke.emit({ x, y, z, vx, vy, vz, size0: s0, size1: s1, life, r0: r, g0: g, b0: b, r1, g1, b1, alpha, gravity, drag })
  }

  function emitGlow(
    x: number, y: number, z: number,
    vx: number, vy: number, vz: number,
    s0: number, s1: number, life: number,
    r: number, g: number, b: number, alpha: number,
    gravity = 0, drag = 1,
    r1 = r, g1 = g, b1 = b,
  ): void {
    glow.emit({ x, y, z, vx, vy, vz, size0: s0, size1: s1, life, r0: r, g0: g, b0: b, r1, g1, b1, alpha, gravity, drag })
  }

  const vel = { x: 0, y: 0, z: 0 }
  function coneVelocity(ax: number, ay: number, az: number, cosMin: number, smin: number, smax: number): void {
    let len = Math.hypot(ax, ay, az)
    if (len < 1e-5) {
      ax = 0
      ay = 1
      az = 0
      len = 1
    }
    ax /= len
    ay /= len
    az /= len
    let ux: number
    let uy: number
    let uz: number
    if (Math.abs(ay) < 0.9) {
      ux = az
      uy = 0
      uz = -ax
    } else {
      ux = 0
      uy = -az
      uz = ay
    }
    const ul = Math.hypot(ux, uy, uz) || 1
    ux /= ul
    uy /= ul
    uz /= ul
    const bx = ay * uz - az * uy
    const by = az * ux - ax * uz
    const bz = ax * uy - ay * ux
    const c = cosMin + (1 - cosMin) * rnd()
    const s = Math.sqrt(Math.max(0, 1 - c * c))
    const phi = rnd() * Math.PI * 2
    const cp = Math.cos(phi) * s
    const sp = Math.sin(phi) * s
    const spd = smin + (smax - smin) * rnd()
    vel.x = (ax * c + ux * cp + bx * sp) * spd
    vel.y = (ay * c + uy * cp + by * sp) * spd
    vel.z = (az * c + uz * cp + bz * sp) * spd
  }

  /* ---------------- dynamic flash light ---------------- */
  const flashLight = new THREE.PointLight(0xffc27a, 0, 55, 2)
  flashLight.castShadow = false
  group.add(flashLight)
  let flashIntensity = 0
  let flashDecay = 10
  function setFlash(x: number, y: number, z: number, intensity: number, r: number, g: number, b: number, decay: number): void {
    flashLight.position.set(x, y, z)
    flashLight.color.setRGB(r, g, b)
    flashLight.intensity = intensity
    flashIntensity = intensity
    flashDecay = decay
  }

  /* ---------------- tracers ---------------- */
  const tracerTex = makeTracerTexture()
  const tracerGeo = new THREE.PlaneGeometry(1, 1)
  const tracerMat = new THREE.MeshBasicMaterial({
    map: tracerTex,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    depthTest: true,
    side: THREE.DoubleSide,
  })
  const tracerMesh = new THREE.InstancedMesh(tracerGeo, tracerMat, MAX_TRACERS)
  tracerMesh.frustumCulled = false
  tracerMesh.renderOrder = 14
  tracerMesh.count = 0
  const initWhite = new THREE.Color(1, 1, 1)
  for (let i = 0; i < MAX_TRACERS; i++) tracerMesh.setColorAt(i, initWhite)
  tracerMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  if (tracerMesh.instanceColor) tracerMesh.instanceColor.setUsage(THREE.DynamicDrawUsage)
  group.add(tracerMesh)

  const trailLast = new Map<number, number>()
  const seenProjectiles = new Set<number>()
  const playerOwnerIds = new Set<number>()
  let trailEmitBudget = 0
  let timeNow = 0
  let lastUpdateTime = 0
  const lastCamPos = new THREE.Vector3(0, 5, 0)

  const tvHead = new THREE.Vector3()
  const tvFwd = new THREE.Vector3()
  const tvToCam = new THREE.Vector3()
  const tvSide = new THREE.Vector3()
  const tvZ = new THREE.Vector3()
  const tvX = new THREE.Vector3()
  const tvY = new THREE.Vector3()
  const tvCenter = new THREE.Vector3()
  const tvMat = new THREE.Matrix4()
  const tvColor = new THREE.Color()

  /* ---------------- track marks ---------------- */
  const trackGeo = new THREE.BufferGeometry()
  const trackPos = new Float32Array(MAX_TRACKS * 4 * 3)
  const trackUv = new Float32Array(MAX_TRACKS * 4 * 2)
  const trackBirth = new Float32Array(MAX_TRACKS * 4).fill(-1e6)
  const trackIdx = new Uint16Array(MAX_TRACKS * 6)
  for (let s = 0; s < MAX_TRACKS; s++) {
    const v = s * 4
    const i = s * 6
    trackIdx[i] = v
    trackIdx[i + 1] = v + 1
    trackIdx[i + 2] = v + 3
    trackIdx[i + 3] = v
    trackIdx[i + 4] = v + 3
    trackIdx[i + 5] = v + 2
    const u = s * 8
    trackUv[u] = 0
    trackUv[u + 1] = 0
    trackUv[u + 2] = 1
    trackUv[u + 3] = 0
    trackUv[u + 4] = 0
    trackUv[u + 5] = 1
    trackUv[u + 6] = 1
    trackUv[u + 7] = 1
  }
  const trackPosAttr = new THREE.BufferAttribute(trackPos, 3).setUsage(THREE.DynamicDrawUsage)
  const trackBirthAttr = new THREE.BufferAttribute(trackBirth, 1).setUsage(THREE.DynamicDrawUsage)
  trackGeo.setAttribute('position', trackPosAttr)
  trackGeo.setAttribute('aUv', new THREE.BufferAttribute(trackUv, 2))
  trackGeo.setAttribute('aBirth', trackBirthAttr)
  trackGeo.setIndex(new THREE.BufferAttribute(trackIdx, 1))
  let trackCap = Math.min(cfg.tracks, MAX_TRACKS)
  trackGeo.setDrawRange(0, trackCap * 6)
  const trackMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uFadeStart: { value: 22 },
      uFadeEnd: { value: 65 },
      uColor: { value: new THREE.Color(0.055, 0.045, 0.032) },
      uOpacity: { value: 0.52 },
    },
    vertexShader: TRACK_VERT,
    fragmentShader: TRACK_FRAG,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    side: THREE.DoubleSide,
  })
  const trackMesh = new THREE.Mesh(trackGeo, trackMat)
  trackMesh.frustumCulled = false
  trackMesh.renderOrder = 5
  group.add(trackMesh)
  let trackHead = 0

  function addTrackQuad(
    px: number, pz: number, pyaw: number,
    cx: number, cz: number, cyaw: number,
    halfW: number, time: number,
  ): void {
    if (trackCap <= 0) return
    const slot = trackHead
    trackHead = slot + 1 >= trackCap ? 0 : slot + 1
    const prx = -Math.cos(pyaw) * halfW
    const prz = Math.sin(pyaw) * halfW
    const crx = -Math.cos(cyaw) * halfW
    const crz = Math.sin(cyaw) * halfW
    const xs = [px - prx, px + prx, cx - crx, cx + crx]
    const zs = [pz - prz, pz + prz, cz - crz, cz + crz]
    const base = slot * 12
    const bBase = slot * 4
    for (let k = 0; k < 4; k++) {
      const x = xs[k]
      const z = zs[k]
      trackPos[base + k * 3] = x
      trackPos[base + k * 3 + 1] = groundHeightAt(x, z) + 0.065
      trackPos[base + k * 3 + 2] = z
      trackBirth[bBase + k] = time
    }
    trackPosAttr.needsUpdate = true
    trackBirthAttr.needsUpdate = true
  }

  /* ---------------- expanding rings ---------------- */
  const ringTex = makeRingTexture()
  const ringGeo = new THREE.PlaneGeometry(1, 1)
  ringGeo.rotateX(-Math.PI / 2)
  const ringMat = new THREE.MeshBasicMaterial({
    map: ringTex,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    depthTest: true,
    side: THREE.DoubleSide,
  })
  const ringMesh = new THREE.InstancedMesh(ringGeo, ringMat, MAX_RINGS)
  ringMesh.frustumCulled = false
  ringMesh.renderOrder = 6
  const ringBlack = new THREE.Color(0, 0, 0)
  for (let i = 0; i < MAX_RINGS; i++) {
    ringMesh.setColorAt(i, ringBlack)
    ringMesh.setMatrixAt(i, new THREE.Matrix4().makeScale(0, 0, 0))
  }
  ringMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  if (ringMesh.instanceColor) ringMesh.instanceColor.setUsage(THREE.DynamicDrawUsage)
  group.add(ringMesh)
  const rings: RingState[] = []
  for (let i = 0; i < MAX_RINGS; i++) {
    rings.push({ active: false, age: 0, life: 1, x: 0, y: 0, z: 0, s0: 1, s1: 1, r: 1, g: 1, b: 1 })
  }
  let ringHead = 0
  const ringMat4 = new THREE.Matrix4()
  const ringQuat = new THREE.Quaternion()
  const ringPosV = new THREE.Vector3()
  const ringScaleV = new THREE.Vector3()
  const ringCol = new THREE.Color()

  function spawnRing(
    x: number, y: number, z: number,
    s0: number, s1: number, life: number,
    r: number, g: number, b: number,
  ): void {
    const slot = ringHead
    ringHead = ringHead + 1 >= MAX_RINGS ? 0 : ringHead + 1
    const st = rings[slot]
    st.active = true
    st.age = 0
    st.life = life
    st.x = x
    st.y = y
    st.z = z
    st.s0 = s0
    st.s1 = s1
    st.r = r
    st.g = g
    st.b = b
  }

  /* ---------------- ambient dust motes ---------------- */
  const motesGeo = new THREE.BufferGeometry()
  {
    const base = new Float32Array(MAX_MOTES * 3)
    const sizes = new Float32Array(MAX_MOTES)
    const phases = new Float32Array(MAX_MOTES)
    const speeds = new Float32Array(MAX_MOTES)
    for (let i = 0; i < MAX_MOTES; i++) {
      base[i * 3] = rnd()
      base[i * 3 + 1] = rnd()
      base[i * 3 + 2] = rnd()
      sizes[i] = rr(0.03, 0.075)
      phases[i] = rr(0, Math.PI * 2)
      speeds[i] = rnd()
    }
    motesGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(MAX_MOTES * 3), 3))
    motesGeo.setAttribute('aBase', new THREE.BufferAttribute(base, 3))
    motesGeo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1))
    motesGeo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1))
    motesGeo.setAttribute('aSpeed', new THREE.BufferAttribute(speeds, 1))
    motesGeo.setDrawRange(0, cfg.motes)
  }
  const motesMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uCamPos: { value: new THREE.Vector3() },
      uPixelScale: { value: 600 },
      uBoxW: { value: 34 },
      uBoxH: { value: 11 },
    },
    vertexShader: MOTES_VERT,
    fragmentShader: MOTES_FRAG,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.AdditiveBlending,
  })
  const motes = new THREE.Points(motesGeo, motesMat)
  motes.frustumCulled = false
  motes.renderOrder = 15
  group.add(motes)

  /* ---------------- occasional birds ---------------- */
  const birdTex = makeBirdTexture()
  const birdGeo = new THREE.BufferGeometry()
  const birdPositions = new Float32Array(BIRD_COUNT * 3)
  for (let i = 0; i < BIRD_COUNT; i++) {
    birdPositions[i * 3 + 1] = -1000
  }
  birdGeo.setAttribute('position', new THREE.BufferAttribute(birdPositions, 3).setUsage(THREE.DynamicDrawUsage))
  const birdMat = new THREE.PointsMaterial({
    map: birdTex,
    color: 0x1d1a15,
    size: 1.8,
    sizeAttenuation: true,
    transparent: true,
    opacity: 0.8,
    depthWrite: false,
    alphaTest: 0.02,
  })
  const birdPoints = new THREE.Points(birdGeo, birdMat)
  birdPoints.frustumCulled = false
  birdPoints.visible = false
  birdPoints.renderOrder = 16
  group.add(birdPoints)
  const birdAttr = birdGeo.getAttribute('position') as THREE.BufferAttribute
  let birdActive = false
  let birdTimer = rr(10, 22)
  let birdAge = 0
  let birdDur = 12
  let birdSpeed = 16
  const birdPos = new THREE.Vector3()
  let birdDirX = 1
  let birdDirZ = 0
  let birdSideX = 0
  let birdSideZ = 1

  function updateBirds(dt: number, time: number): void {
    const step = clamp(dt, 0, 0.1)
    if (!birdActive) {
      birdTimer -= step
      if (birdTimer <= 0) {
        birdActive = true
        birdPoints.visible = true
        birdAge = 0
        birdDur = rr(11, 17)
        birdSpeed = rr(13, 20)
        const ang = rr(0, Math.PI * 2)
        birdDirX = Math.cos(ang)
        birdDirZ = Math.sin(ang)
        birdSideX = -birdDirZ
        birdSideZ = birdDirX
        const alt = lastCamPos.y + rr(20, 32)
        const startDist = rr(90, 130)
        const latOff = rr(-35, 35)
        birdPos.set(
          lastCamPos.x - birdDirX * startDist + birdSideX * latOff,
          alt,
          lastCamPos.z - birdDirZ * startDist + birdSideZ * latOff,
        )
      }
      return
    }
    birdAge += step
    if (birdAge > birdDur) {
      birdActive = false
      birdPoints.visible = false
      birdTimer = rr(16, 36)
      return
    }
    birdPos.x += birdDirX * birdSpeed * step
    birdPos.z += birdDirZ * birdSpeed * step
    for (let i = 0; i < BIRD_COUNT; i++) {
      const row = i === 0 ? 0 : Math.ceil(i / 2)
      const lat = i === 0 ? 0 : (i % 2 === 1 ? -1 : 1) * (1.1 + row * 1.9)
      const back = row * 2.5
      const flap = Math.sin(time * 5.0 + i * 1.3) * 0.3
      birdPositions[i * 3] = birdPos.x - birdDirX * back + birdSideX * lat
      birdPositions[i * 3 + 1] = birdPos.y + flap
      birdPositions[i * 3 + 2] = birdPos.z - birdDirZ * back + birdSideZ * lat
    }
    birdAttr.needsUpdate = true
  }

  /* ---------------- per-tank state ---------------- */
  const tankStates = new Map<number, TankFxState>()

  function getTankState(id: number): TankFxState {
    let st = tankStates.get(id)
    if (!st) {
      st = {
        dustAcc: 0,
        exhaustAcc: 0,
        damageAcc: 0,
        wasDead: false,
        lastSpeed: 0,
        lastX: 0,
        lastZ: 0,
        trackValid: false,
        trackX: 0,
        trackZ: 0,
        trackYaw: 0,
        wreckAge: 0,
        flameAcc: 0,
        smokeAcc: 0,
      }
      tankStates.set(id, st)
    }
    return st
  }

  /* ---------------- event spawners ---------------- */
  function spawnShot(ev: ShotEvent): void {
    const cs = clamp(ev.caliber / 100, 0.7, 1.3)
    const boost = ev.isPlayer ? 1.45 : 1.0
    const dx = ev.dx
    const dy = ev.dy
    const dz = ev.dz
    const mx = ev.x + dx * 0.3
    const my = ev.y + dy * 0.3
    const mz = ev.z + dz * 0.3
    const he = ev.shell === 'HE'

    emitGlow(mx, my, mz, dx * 5, dy * 5, dz * 5, 1.0 * cs * (ev.isPlayer ? 1.3 : 1), 2.5 * cs * boost, 0.07,
      3.4 * boost, 2.2 * boost, 0.85 * boost, 1.0, 0, 2.0)

    const jetN = Math.max(1, Math.round(4 * rateScale))
    for (let i = 0; i < jetN; i++) {
      coneVelocity(dx, dy, dz, 0.72, 6, 18)
      emitGlow(mx, my, mz, vel.x, vel.y, vel.z, rr(0.3, 0.6) * cs, rr(0.7, 1.1) * cs, rr(0.05, 0.11),
        he ? 3.0 * boost : 2.7 * boost, he ? 1.15 * boost : 1.75 * boost, 0.55 * boost, 0.9, 0, 2.0)
    }

    const smokeN = Math.max(1, Math.round((5 + (ev.isPlayer ? 1 : 0)) * rateScale))
    for (let i = 0; i < smokeN; i++) {
      const along = rr(0.4, 1.5)
      const ox = mx + dx * along + rr(-0.25, 0.25)
      const oy = my + dy * along + rr(-0.2, 0.25)
      const oz = mz + dz * along + rr(-0.25, 0.25)
      const spd = rr(1.6, 4.6)
      const tone = rr(0.17, 0.24) * (ev.isPlayer ? 1.15 : 1)
      emitSmoke(ox, oy, oz,
        dx * spd + rr(-0.35, 0.35), dy * spd + rr(0.2, 0.9), dz * spd + rr(-0.35, 0.35),
        rr(0.42, 0.62) * cs, rr(1.9, 3.0) * cs, rr(1.1, 2.1),
        tone, tone * 0.96, tone * 0.9, rr(0.28, 0.42) * (ev.isPlayer ? 1.2 : 1), 0.28, 1.1)
    }

    if (ev.isPlayer) {
      for (let i = 0; i < 3; i++) {
        coneVelocity(dx, dy, dz, 0.88, 4, 12)
        emitGlow(mx, my, mz, vel.x, vel.y, vel.z, 0.1, 0.03, rr(0.1, 0.22), 3.0, 2.0, 0.8, 0.9, 0, 1.0)
      }
    }

    setFlash(mx, my, mz, (ev.isPlayer ? 95 : 40) * cs * (he ? 1.15 : 1), 1.0, 0.72, 0.38, 20)
  }

  function spawnSmallExplosion(x: number, y: number, z: number, power: number): void {
    const fireN = Math.max(2, Math.round(9 * power * rateScale))
    for (let i = 0; i < fireN; i++) {
      coneVelocity(0, 1, 0, -0.4, 1, 4.5)
      const s = rr(0.7, 1.3) * power
      emitGlow(
        x + rr(-0.5, 0.5), y + rr(-0.3, 0.5), z + rr(-0.5, 0.5),
        vel.x, vel.y + rr(0.4, 2.2), vel.z,
        s, s * rr(1.9, 2.6), rr(0.35, 0.7),
        3.0 * power, 1.7 * power, 0.45 * power, 0.9, 0.6, 1.8,
        0.7 * power, 0.12, 0.02,
      )
    }
    const smokeN = Math.max(2, Math.round(6 * power * rateScale))
    for (let i = 0; i < smokeN; i++) {
      coneVelocity(0, 1, 0, -0.2, 0.8, 3.0)
      const s = rr(0.8, 1.4) * power
      const shade = rr(0.045, 0.09)
      emitSmoke(
        x + rr(-0.6, 0.6), y + rr(0.2, 0.9), z + rr(-0.6, 0.6),
        vel.x, vel.y + rr(0.6, 1.8), vel.z,
        s, s * rr(2.6, 3.6), rr(1.5, 2.7),
        shade, shade * 0.95, shade * 0.9, rr(0.42, 0.58), 0.35, 0.8,
      )
    }
    const sparkN = Math.max(2, Math.round(7 * rateScale))
    for (let i = 0; i < sparkN; i++) {
      coneVelocity(0, 1, 0, -0.2, 4, 12)
      emitGlow(x, y + 0.2, z, vel.x, vel.y, vel.z, rr(0.07, 0.14), 0.03, rr(0.35, 0.8),
        2.6, 1.2, 0.3, 0.9, -8, 0.3, 0.8, 0.15, 0.02)
    }
    const gy = groundHeightAt(x, z)
    spawnRing(x, gy + 0.06, z, 1.2, 7.5 * power, 0.55, 0.62, 0.52, 0.38)
    setFlash(x, y + 0.5, z, 170 * power, 1.0, 0.62, 0.3, 7)
  }

  function spawnProjectileHit(ev: ProjectileHitEvent): void {
    const x = ev.x
    const y = ev.y
    const z = ev.z
    const cs = clamp(ev.caliber / 100, 0.7, 1.3)
    const nx = ev.nx
    const ny = ev.ny
    const nz = ev.nz

    if (ev.kind === 'water') {
      const dropN = Math.max(2, Math.round(13 * cs * rateScale))
      for (let i = 0; i < dropN; i++) {
        const spread = rr(0, Math.PI * 2)
        const rad = rr(0.2, 1.4) * cs
        emitSmoke(
          x + Math.cos(spread) * rad * 0.4, y + rr(0, 0.4), z + Math.sin(spread) * rad * 0.4,
          Math.cos(spread) * rad, rr(4.5, 10.5) * cs, Math.sin(spread) * rad,
          rr(0.16, 0.34) * cs, rr(0.32, 0.55) * cs, rr(0.7, 1.35),
          0.52, 0.64, 0.74, rr(0.45, 0.65), -11, 0.1,
        )
      }
      const mistN = Math.max(2, Math.round(5 * cs * rateScale))
      for (let i = 0; i < mistN; i++) {
        emitSmoke(
          x + rr(-0.8, 0.8), y + rr(0.3, 1.2), z + rr(-0.8, 0.8),
          rr(-0.6, 0.6), rr(0.5, 1.4), rr(-0.6, 0.6),
          rr(0.7, 1.0) * cs, rr(2.6, 3.6) * cs, rr(1.2, 2.2),
          0.58, 0.68, 0.78, rr(0.22, 0.34), 0.1, 1.5,
        )
      }
      const glowN = Math.max(1, Math.round(4 * cs * rateScale))
      for (let i = 0; i < glowN; i++) {
        emitGlow(x + rr(-0.5, 0.5), y + rr(0.2, 0.8), z + rr(-0.5, 0.5),
          rr(-1.5, 1.5), rr(4, 9), rr(-1.5, 1.5), rr(0.1, 0.22), 0.08, rr(0.35, 0.7),
          0.55, 0.7, 0.9, 0.5, -10, 0.2)
      }
      const wy = Math.max(WATER_LEVEL, y) + 0.05
      spawnRing(x, wy, z, 0.9, rr(5.0, 7.0) * cs, rr(1.0, 1.4), 0.38, 0.52, 0.62)
      spawnRing(x, wy + 0.01, z, 0.5, rr(2.6, 4.0) * cs, rr(0.7, 1.0), 0.45, 0.6, 0.7)
      return
    }

    if (ev.kind === 'obstacle') {
      const sparkN = Math.max(3, Math.round(12 * cs * rateScale))
      for (let i = 0; i < sparkN; i++) {
        coneVelocity(nx, ny, nz, 0.25, 5, 16)
        emitGlow(x, y, z, vel.x, vel.y, vel.z, rr(0.06, 0.15), 0.025, rr(0.22, 0.5),
          2.8, 1.9, 0.8, 0.95, -7, 0.8, 1.6, 0.4, 0.06)
      }
      emitGlow(x, y, z, 0, 0, 0, 0.7 * cs, 1.6 * cs, 0.06, 2.6 * cs, 1.9 * cs, 0.9 * cs, 0.85, 0, 2)
      const dustN = Math.max(2, Math.round(5 * cs * rateScale))
      for (let i = 0; i < dustN; i++) {
        coneVelocity(nx, ny, nz, 0.1, 1, 2.8)
        const tone = rr(0.17, 0.25)
        emitSmoke(x + rr(-0.3, 0.3), y + rr(-0.1, 0.3), z + rr(-0.3, 0.3),
          vel.x, vel.y + rr(0.2, 0.7), vel.z,
          rr(0.45, 0.7) * cs, rr(1.8, 2.8) * cs, rr(0.8, 1.6),
          tone, tone * 0.96, tone * 0.9, rr(0.28, 0.42), 0.1, 1.4)
      }
      const chipN = Math.max(1, Math.round(5 * cs * rateScale))
      for (let i = 0; i < chipN; i++) {
        coneVelocity(nx, ny, nz, 0.0, 3, 9)
        emitSmoke(x, y, z, vel.x, vel.y, vel.z, rr(0.1, 0.2), rr(0.08, 0.16), rr(0.5, 0.9),
          0.06, 0.055, 0.05, 0.85, -12, 0.2)
      }
      if (ev.shell === 'HE') spawnSmallExplosion(x, y, z, 0.7 * cs)
      return
    }

    // terrain (treat stray 'armor' hits like terrain dust)
    const kind = groundKindAt(x, z)
    const dc = DUST_COLORS[kind]
    const dustN = Math.max(2, Math.round(6 * cs * rateScale))
    for (let i = 0; i < dustN; i++) {
      coneVelocity(nx, ny, nz, 0.15, 1.5, 4.5)
      const k = rr(0.8, 1.12)
      emitSmoke(x + rr(-0.25, 0.25), y + rr(0.05, 0.3), z + rr(-0.25, 0.25),
        vel.x, vel.y + rr(0.1, 0.6), vel.z,
        rr(0.45, 0.8) * cs, rr(1.8, 3.3) * cs, rr(0.9, 1.8),
        dc[0] * k, dc[1] * k, dc[2] * k, rr(0.3, 0.48), 0.1, 1.5)
    }
    const debrisN = Math.max(2, Math.round(7 * cs * rateScale))
    for (let i = 0; i < debrisN; i++) {
      coneVelocity(nx, ny, nz, 0.0, 3, 8.5)
      emitSmoke(x, y + 0.1, z, vel.x, vel.y, vel.z, rr(0.09, 0.2) * cs, rr(0.08, 0.18) * cs, rr(0.5, 0.95),
        dc[0] * 0.55, dc[1] * 0.55, dc[2] * 0.55, 0.85, -10, 0.15)
    }
    if (kind === 'cobble' || kind === 'bridge') {
      const sparkN = Math.max(1, Math.round(4 * rateScale))
      for (let i = 0; i < sparkN; i++) {
        coneVelocity(nx, ny, nz, 0.3, 4, 10)
        emitGlow(x, y + 0.05, z, vel.x, vel.y, vel.z, rr(0.05, 0.11), 0.02, rr(0.15, 0.35),
          2.2, 1.6, 0.7, 0.85, -6, 0.5)
      }
    }
    if (ev.shell === 'HE') spawnSmallExplosion(x, y + 0.15, z, 0.7 * cs)
  }

  function spawnArmor(ev: ArmorEvent): void {
    const x = ev.x + ev.nx * 0.08
    const y = ev.y + ev.ny * 0.08
    const z = ev.z + ev.nz * 0.08
    const nx = ev.nx
    const ny = ev.ny
    const nz = ev.nz
    const outcome = ev.outcome

    if (outcome === 'penetrated') {
      if (ev.shell === 'HE') spawnSmallExplosion(x, y, z, 1.15)
      emitGlow(x, y, z, nx * 1.5, ny * 1.5, nz * 1.5, 0.8, 2.0, 0.07, 3.2, 2.4, 1.1, 1.0, 0, 2)
      const sparkN = Math.max(4, Math.round(18 * rateScale))
      for (let i = 0; i < sparkN; i++) {
        coneVelocity(nx, ny, nz, -0.15, 5, 18)
        emitGlow(x, y, z, vel.x, vel.y, vel.z, rr(0.055, 0.14), 0.02, rr(0.22, 0.55),
          3.0, 2.0, 0.75, 0.95, -8, 0.9, 1.5, 0.4, 0.05)
      }
      const chipN = Math.max(2, Math.round(5 * rateScale))
      for (let i = 0; i < chipN; i++) {
        coneVelocity(nx, ny, nz, 0.0, 3, 9)
        emitSmoke(x, y, z, vel.x, vel.y, vel.z, rr(0.1, 0.24), rr(0.09, 0.2), rr(0.5, 0.95),
          0.055, 0.05, 0.048, 0.9, -12, 0.2)
      }
      const smokeN = Math.max(2, Math.round(4 * rateScale))
      for (let i = 0; i < smokeN; i++) {
        coneVelocity(nx, ny, nz, 0.1, 0.8, 2.2)
        const tone = rr(0.13, 0.19)
        emitSmoke(x, y, z, vel.x, vel.y + 0.4, vel.z, rr(0.35, 0.55), rr(1.4, 2.0), rr(0.8, 1.5),
          tone, tone * 0.96, tone * 0.92, rr(0.3, 0.45), 0.18, 1.3)
      }
      setFlash(x, y, z, 30, 1.0, 0.8, 0.5, 16)
      return
    }

    if (outcome === 'nonPenetrated') {
      emitGlow(x, y, z, nx, ny, nz, 0.55, 1.25, 0.06, 2.2, 2.1, 1.9, 0.9, 0, 2)
      const sparkN = Math.max(2, Math.round(8 * rateScale))
      for (let i = 0; i < sparkN; i++) {
        coneVelocity(nx, ny, nz, 0.1, 3, 11)
        emitGlow(x, y, z, vel.x, vel.y, vel.z, rr(0.05, 0.11), 0.02, rr(0.16, 0.38),
          2.2, 2.2, 2.0, 0.9, -8, 0.8, 1.8, 1.0, 0.6)
      }
      const dustN = Math.max(2, Math.round(5 * rateScale))
      for (let i = 0; i < dustN; i++) {
        coneVelocity(nx, ny, nz, 0.15, 1, 2.6)
        const tone = rr(0.11, 0.17)
        emitSmoke(x, y, z, vel.x, vel.y + 0.25, vel.z, rr(0.4, 0.6), rr(1.4, 2.0), rr(0.8, 1.4),
          tone, tone * 0.96, tone * 0.92, rr(0.3, 0.44), 0.1, 1.4)
      }
      return
    }

    if (outcome === 'ricochet') {
      emitGlow(x, y, z, nx * 2, ny * 2, nz * 2, 0.6, 1.5, 0.06, 3.2, 2.8, 1.8, 1.0, 0, 2)
      const sparkN = Math.max(3, Math.round(10 * rateScale))
      for (let i = 0; i < sparkN; i++) {
        coneVelocity(nx, ny, nz, 0.15, 10, 26)
        emitGlow(x, y, z, vel.x, vel.y, vel.z, rr(0.06, 0.15), 0.02, rr(0.16, 0.34),
          3.4, 2.6, 1.2, 1.0, -4, 0.6, 1.2, 0.5, 0.1)
      }
      for (let i = 0; i < 2; i++) {
        emitSmoke(x + rr(-0.2, 0.2), y + rr(-0.1, 0.2), z + rr(-0.2, 0.2),
          nx * rr(0.5, 1.5), ny * rr(0.5, 1.5) + 0.3, nz * rr(0.5, 1.5),
          0.25, 0.9, rr(0.5, 0.9), 0.15, 0.14, 0.13, 0.28, 0.1, 1.5)
      }
      setFlash(x, y, z, 26, 1.0, 0.9, 0.7, 18)
      return
    }

    if (outcome === 'tracked') {
      const dustKind = groundKindAt(x, z)
      const dc = DUST_COLORS[dustKind]
      const dustN = Math.max(2, Math.round(7 * rateScale))
      for (let i = 0; i < dustN; i++) {
        coneVelocity(nx, ny, nz, 0.0, 1.5, 4.2)
        const k = rr(0.75, 1.1)
        emitSmoke(x + rr(-0.3, 0.3), y + rr(-0.2, 0.2), z + rr(-0.3, 0.3),
          vel.x, vel.y + 0.2, vel.z,
          rr(0.4, 0.65), rr(1.5, 2.2), rr(0.9, 1.6),
          dc[0] * k, dc[1] * k, dc[2] * k, rr(0.32, 0.46), 0.12, 1.4)
      }
      const debrisN = Math.max(2, Math.round(7 * rateScale))
      for (let i = 0; i < debrisN; i++) {
        coneVelocity(nx, ny, nz, 0.0, 3, 8)
        emitSmoke(x, y, z, vel.x, vel.y, vel.z, rr(0.1, 0.22), rr(0.09, 0.18), rr(0.5, 0.9),
          0.06, 0.055, 0.05, 0.88, -12, 0.2)
      }
      const sparkN = Math.max(1, Math.round(6 * rateScale))
      for (let i = 0; i < sparkN; i++) {
        coneVelocity(nx, ny, nz, 0.0, 3, 9)
        emitGlow(x, y, z, vel.x, vel.y, vel.z, rr(0.05, 0.11), 0.02, rr(0.15, 0.35),
          2.4, 1.7, 0.7, 0.85, -8, 0.6)
      }
      return
    }

    // heSplash
    spawnSmallExplosion(x, y, z, 0.95)
    const gy = groundHeightAt(x, z)
    const dc = DUST_COLORS[groundKindAt(x, z)]
    for (let i = 0; i < Math.max(2, Math.round(5 * rateScale)); i++) {
      const ang = rr(0, Math.PI * 2)
      const spd = rr(1.5, 4)
      emitSmoke(x + rr(-0.4, 0.4), gy + rr(0.15, 0.5), z + rr(-0.4, 0.4),
        Math.cos(ang) * spd, rr(0.4, 1.2), Math.sin(ang) * spd,
        rr(0.5, 0.8), rr(1.8, 2.8), rr(1.0, 1.8),
        dc[0], dc[1], dc[2], rr(0.3, 0.42), 0.12, 1.4)
    }
  }

  function spawnTankDestroyed(ev: TankDestroyedEvent): void {
    const x = ev.x
    const y = ev.y
    const z = ev.z
    const gy = groundHeightAt(x, z)
    const cy = y + 1.0

    emitGlow(x, cy, z, 0, 1.2, 0, 2.4, 7.0, 0.16, 5.0, 3.0, 1.0, 1.0, 0, 1.6)
    emitGlow(x + rr(-0.9, 0.9), cy + rr(-0.3, 0.8), z + rr(-0.9, 0.9), rr(-1, 1), rr(1, 3), rr(-1, 1),
      1.6, 4.6, 0.14, 4.2, 2.3, 0.6, 0.95, 0, 1.6)

    const fireN = Math.max(4, Math.round(20 * rateScale))
    for (let i = 0; i < fireN; i++) {
      coneVelocity(0, 1, 0, -0.3, 1, 6)
      const s = rr(1.3, 2.3)
      emitGlow(
        x + rr(-1.5, 1.5), cy + rr(-0.5, 1.0), z + rr(-1.5, 1.5),
        vel.x, Math.max(0.5, vel.y + rr(1, 3)), vel.z,
        s, s * rr(2.1, 2.8), rr(0.45, 1.05),
        3.6, 2.2, 0.55, 0.95, 0.6, 2.0,
        0.8, 0.14, 0.02,
      )
    }

    const smokeN = Math.max(4, Math.round(18 * rateScale))
    for (let i = 0; i < smokeN; i++) {
      const shade = rr(0.04, 0.075)
      emitSmoke(
        x + rr(-1.2, 1.2), y + rr(1.2, 2.4), z + rr(-1.2, 1.2),
        rr(-1.4, 1.4), rr(2.6, 5.5), rr(-1.4, 1.4),
        rr(1.2, 2.1), rr(4.4, 7.0), rr(2.8, 5.0),
        shade, shade * 0.96, shade * 0.92, rr(0.48, 0.65), 0.25, 0.55,
        0.02, 0.02, 0.02,
      )
    }

    const debrisN = Math.max(4, Math.round(22 * rateScale))
    for (let i = 0; i < debrisN; i++) {
      coneVelocity(0, 1, 0, -0.15, 5, 15)
      emitSmoke(x, cy + rr(-0.3, 0.6), z, vel.x, Math.max(vel.y, rr(3, 10)), vel.z,
        rr(0.11, 0.3), rr(0.09, 0.24), rr(0.8, 1.6),
        0.045, 0.04, 0.036, 0.95, -15, 0.15)
    }

    const emberN = Math.max(3, Math.round(14 * rateScale))
    for (let i = 0; i < emberN; i++) {
      coneVelocity(0, 1, 0, -0.2, 3, 11)
      emitGlow(x, cy, z, vel.x, vel.y + 2, vel.z, rr(0.07, 0.15), 0.02, rr(0.6, 1.5),
        2.6, 0.9, 0.18, 0.95, -7, 0.3, 0.8, 0.15, 0.02)
    }

    const skirtN = Math.max(3, Math.round(10 * rateScale))
    const dc = DUST_COLORS[groundKindAt(x, z)]
    for (let i = 0; i < skirtN; i++) {
      const ang = rr(0, Math.PI * 2)
      const spd = rr(2, 5.5)
      const k = rr(0.8, 1.15)
      emitSmoke(x + Math.cos(ang) * rr(0.3, 1.2), gy + rr(0.15, 0.6), z + Math.sin(ang) * rr(0.3, 1.2),
        Math.cos(ang) * spd, rr(0.2, 1.0), Math.sin(ang) * spd,
        rr(0.8, 1.3), rr(2.8, 4.2), rr(1.4, 2.4),
        dc[0] * k, dc[1] * k, dc[2] * k, rr(0.26, 0.4), 0.1, 1.2)
    }

    spawnRing(x, gy + 0.08, z, 2.0, 22.0, 0.7, 0.85, 0.72, 0.5)
    setFlash(x, cy + 0.5, z, 620, 1.0, 0.55, 0.22, 4.5)
  }

  /* ---------------- API implementation ---------------- */
  function updateTank(tank: TankState, dt: number, time: number): void {
    const step = clamp(dt, 0, 0.1)
    const st = getTankState(tank.id)
    const spec = tank.spec
    const fwdX = Math.sin(tank.yaw)
    const fwdZ = Math.cos(tank.yaw)
    const rightX = -Math.cos(tank.yaw)
    const rightZ = Math.sin(tank.yaw)

    if (tank.alive) {
      if (st.wasDead) {
        st.wasDead = false
        st.dustAcc = 0
        st.exhaustAcc = 0
        st.damageAcc = 0
        st.trackValid = false
      }
      const speedAbs = Math.abs(tank.speed)
      const maxSpeed = Math.max(0.1, spec.mobility.maxSpeed / 3.6)
      const speedFrac = clamp(speedAbs / maxSpeed, 0, 1)
      const dxJump = tank.x - st.lastX
      const dzJump = tank.z - st.lastZ
      if (dxJump * dxJump + dzJump * dzJump > 900) st.trackValid = false

      // single ground sample per tank per frame for dust colour and track-mark gating
      const moving = speedAbs > 1.0 && !tank.modules.track
      const groundKind: GroundKind = moving ? groundKindAt(tank.x, tank.z) : 'grass'

      // dust from the tracks
      if (moving && groundKind !== 'water') {
        const dc = DUST_COLORS[groundKind]
          const rate = (2.0 + 8.5 * speedFrac) * rateScale * (tank.isPlayer ? 1.12 : 1)
          st.dustAcc += rate * step
          let n = Math.min(6, Math.floor(st.dustAcc))
          st.dustAcc -= n
          const back = spec.hitbox.hull.sz * 0.42
          const lateral = spec.dimensions.width * 0.4
          while (n-- > 0) {
            const side = rnd() < 0.5 ? -1 : 1
            const ox = tank.x - fwdX * back + rightX * lateral * side + rr(-0.55, 0.55)
            const oz = tank.z - fwdZ * back + rightZ * lateral * side + rr(-0.55, 0.55)
            const oy = tank.y + rr(0.12, 0.4)
            const k = rr(0.8, 1.1)
            emitSmoke(ox, oy, oz,
              -fwdX * tank.speed * rr(0.05, 0.18) + rightX * side * rr(0.1, 0.5) + rr(-0.3, 0.3),
              rr(0.35, 1.0) * (0.5 + speedFrac * 0.7),
              -fwdZ * tank.speed * rr(0.05, 0.18) + rightZ * side * rr(0.1, 0.5) + rr(-0.3, 0.3),
              rr(0.45, 0.75), rr(1.8, 3.0) * (0.8 + speedFrac * 0.4), rr(1.2, 2.2),
              dc[0] * k, dc[1] * k, dc[2] * k, rr(0.24, 0.4), 0.12, 1.35)
          }
      } else {
        st.dustAcc = Math.min(st.dustAcc, 1)
      }

      // engine exhaust (idle small / accelerating more)
      const accel = step > 0 ? (tank.speed - st.lastSpeed) / step : 0
      const accelFactor = clamp(accel / Math.max(spec.mobility.accel, 0.1), -1, 1)
      const exhaustRate = (1.4 + speedFrac * 5 + Math.max(0, accelFactor) * 6) * rateScale
      st.exhaustAcc += exhaustRate * step
      let ecount = Math.min(4, Math.floor(st.exhaustAcc))
      st.exhaustAcc -= ecount
      const exBase = tank.x - fwdX * (spec.hitbox.hull.sz * 0.48) + rightX * (-spec.dimensions.width * 0.22)
      const ezBase = tank.z - fwdZ * (spec.hitbox.hull.sz * 0.48) + rightZ * (-spec.dimensions.width * 0.22)
      const eyBase = tank.y + spec.hitbox.hull.cy + spec.hitbox.hull.sy * 0.52
      while (ecount-- > 0) {
        const tone = rr(0.16, 0.24)
        emitSmoke(
          exBase + rr(-0.2, 0.2), eyBase + rr(-0.1, 0.12), ezBase + rr(-0.2, 0.2),
          -fwdX * rr(0.3, 1.0) + rr(-0.15, 0.15), rr(0.8, 1.6), -fwdZ * rr(0.3, 1.0) + rr(-0.15, 0.15),
          0.28, rr(0.9, 1.5), rr(0.8, 1.4),
          tone, tone * 0.97, tone * 0.92, rr(0.15, 0.26), -0.08, 1.2,
        )
      }

      // black smoke when engine is damaged or health is low
      const hpFrac = tank.hp / Math.max(tank.maxHp, 1)
      let damageLevel = 0
      if (tank.modules.engine) damageLevel = Math.max(damageLevel, 0.75)
      if (hpFrac < 0.42) damageLevel = Math.max(damageLevel, clamp((0.42 - hpFrac) / 0.42, 0, 1) * 0.9 + 0.15)
      if (damageLevel > 0.02) {
        const rate = (2.5 + 12 * damageLevel) * rateScale
        st.damageAcc += rate * step
        let dcount = Math.min(5, Math.floor(st.damageAcc))
        st.damageAcc -= dcount
        while (dcount-- > 0) {
          const shade = rr(0.025, 0.055)
          emitSmoke(
            tank.x - fwdX * (spec.hitbox.hull.sz * 0.32) + rr(-0.6, 0.6),
            tank.y + spec.dimensions.height * 0.82 + rr(-0.1, 0.28),
            tank.z - fwdZ * (spec.hitbox.hull.sz * 0.32) + rr(-0.6, 0.6),
            -fwdX * rr(0.3, 1.2) + rr(-0.4, 0.4), rr(1.2, 2.4), -fwdZ * rr(0.3, 1.2) + rr(-0.4, 0.4),
            rr(0.42, 0.78), rr(2.0, 3.6), rr(1.6, 2.8),
            shade, shade * 0.96, shade * 0.93, rr(0.32, 0.5), -0.15, 0.9,
          )
        }
      } else {
        st.damageAcc = Math.min(st.damageAcc, 0.8)
      }

      // track marks
      if (moving) {
        if (groundKind !== 'water') {
          if (!st.trackValid) {
            st.trackValid = true
            st.trackX = tank.x
            st.trackZ = tank.z
            st.trackYaw = tank.yaw
          } else {
            const tdx = tank.x - st.trackX
            const tdz = tank.z - st.trackZ
            const dist = Math.hypot(tdx, tdz)
            if (dist > 30) {
              st.trackX = tank.x
              st.trackZ = tank.z
              st.trackYaw = tank.yaw
            } else if (dist >= 2.0) {
              addTrackQuad(st.trackX, st.trackZ, st.trackYaw, tank.x, tank.z, tank.yaw, spec.dimensions.width * 0.48, time)
              st.trackX = tank.x
              st.trackZ = tank.z
              st.trackYaw = tank.yaw
            }
          }
        } else {
          st.trackValid = false
        }
      } else if (speedAbs < 0.25) {
        st.trackValid = false
      }

      st.lastSpeed = tank.speed
      st.lastX = tank.x
      st.lastZ = tank.z
      st.wreckAge = 0
      st.flameAcc = 0
      st.smokeAcc = 0
    } else {
      if (!st.wasDead) {
        st.wasDead = true
        st.wreckAge = 0
        st.flameAcc = 0
        st.smokeAcc = 0
        st.dustAcc = 0
        st.damageAcc = 0
        st.trackValid = false
        st.lastSpeed = 0
      }
      st.wreckAge += step
      const age = st.wreckAge
      const fuse = age < 8 ? 1 : age < 25 ? lerp(1, 0.16, (age - 8) / 17) : 0.06

      const flameRate = 15 * fuse * rateScale
      st.flameAcc += flameRate * step
      let fcount = Math.min(5, Math.floor(st.flameAcc))
      st.flameAcc -= fcount
      while (fcount-- > 0) {
        const ox = tank.x + fwdX * rr(-1.4, 1.6) + rightX * rr(-1.0, 1.0)
        const oz = tank.z + fwdZ * rr(-1.4, 1.6) + rightZ * rr(-1.0, 1.0)
        const oy = tank.y + rr(0.9, 1.9)
        const k = rr(0.75, 1.3) * (0.65 + fuse * 0.5)
        emitGlow(ox, oy, oz,
          rr(-0.35, 0.35), rr(1.2, 2.3) * (0.8 + 0.4 * fuse), rr(-0.35, 0.35),
          rr(0.7, 1.1) * k, rr(1.6, 2.4) * k, rr(0.45, 0.85),
          3.2 * k, 1.8 * k, 0.45 * k, 0.9, 0.55, 1.9,
          0.75 * k, 0.12 * k, 0.02 * k)
      }

      const smokeRate = (8.5 * fuse + 0.6) * rateScale
      st.smokeAcc += smokeRate * step
      let scount = Math.min(4, Math.floor(st.smokeAcc))
      st.smokeAcc -= scount
      while (scount-- > 0) {
        const shade = rr(0.035, 0.075)
        emitSmoke(
          tank.x + fwdX * rr(-1.2, 1.2) + rightX * rr(-0.9, 0.9),
          tank.y + rr(1.8, 2.6),
          tank.z + fwdZ * rr(-1.2, 1.2) + rightZ * rr(-0.9, 0.9),
          rr(-0.5, 0.5) + 0.35, rr(2.2, 3.8) * (0.7 + 0.4 * fuse), rr(-0.5, 0.5) + 0.15,
          rr(1.1, 1.9), rr(3.8, 6.0), rr(3.0, 5.2),
          shade, shade * 0.95, shade * 0.9, rr(0.4, 0.6) * (0.7 + 0.3 * fuse), 0.28, 0.5,
          0.03, 0.03, 0.03)
      }

      if (fuse > 0.2 && rnd() < 0.4 * fuse * rateScale) {
        emitGlow(
          tank.x + rr(-1.2, 1.2), tank.y + rr(1.0, 2.0), tank.z + rr(-1.2, 1.2),
          rr(-0.6, 0.6), rr(1.5, 3.0), rr(-0.6, 0.6),
          rr(0.06, 0.12), 0.02, rr(0.5, 1.1),
          2.6, 1.0, 0.2, 0.9, -2, 0.4, 0.8, 0.18, 0.02,
        )
      }
    }
  }

  function syncProjectiles(projectiles: readonly ProjectileState[]): void {
    seenProjectiles.clear()
    trailEmitBudget = Math.max(3, Math.round(8 * rateScale))
    const camX = lastCamPos.x
    const camY = lastCamPos.y
    const camZ = lastCamPos.z
    let count = 0
    const maxN = Math.min(cfg.tracers, MAX_TRACERS)

    for (let i = 0; i < projectiles.length && count < maxN; i++) {
      const p = projectiles[i]
      if (!p.alive) continue
      const speed = Math.hypot(p.vx, p.vy, p.vz)
      if (speed < 1) continue
      const inv = 1 / speed
      const fx = p.vx * inv
      const fy = p.vy * inv
      const fz = p.vz * inv

      const dist = Math.hypot(p.x - camX, p.y - camY, p.z - camZ)
      const fade = clamp(1.38 - dist / 400, 0.2, 1)
      const isPlayerShell = playerOwnerIds.has(p.ownerId)
      const isHe = p.shell === 'HE'
      const isApcr = p.shell === 'APCR'
      let cr = isHe ? 2.0 : isApcr ? 1.6 : 1.85
      let cg = isHe ? 0.68 : isApcr ? 1.42 : 1.32
      let cb = isHe ? 0.22 : isApcr ? 0.95 : 0.62
      if (isPlayerShell) {
        cr *= 1.18
        cg *= 1.18
        cb *= 1.18
      }
      tvColor.setRGB(cr * fade, cg * fade, cb * fade)

      const len = clamp(speed * 0.013, 2.4, 15) * (p.caliber > 110 ? 1.12 : 1) * (isPlayerShell ? 1.1 : 1)
      const width = (0.13 + p.caliber * 0.0021) * (0.75 + 0.25 * fade)
      tvHead.set(p.x, p.y, p.z)
      tvFwd.set(fx, fy, fz)
      tvToCam.set(camX - p.x, camY - p.y, camZ - p.z)
      tvSide.crossVectors(tvFwd, tvToCam)
      if (tvSide.lengthSq() < 1e-6) tvSide.set(0, 1, 0)
      else tvSide.normalize()
      tvX.copy(tvFwd).multiplyScalar(len)
      tvY.copy(tvSide).multiplyScalar(width)
      tvZ.crossVectors(tvFwd, tvSide)
      tvCenter.copy(tvHead).addScaledVector(tvFwd, -len * 0.5)
      tvMat.makeBasis(tvX, tvY, tvZ)
      tvMat.setPosition(tvCenter)
      tracerMesh.setMatrixAt(count, tvMat)
      tracerMesh.setColorAt(count, tvColor)
      count++

      // faint smoke trail
      seenProjectiles.add(p.id)
      if (rateScale >= 0.65 && trailEmitBudget > 0) {
        const last = trailLast.get(p.id)
        if (last === undefined || timeNow - last >= 0.045) {
          trailLast.set(p.id, timeNow)
          trailEmitBudget--
          const back = len * rr(0.3, 0.55)
          emitSmoke(
            p.x - fx * back, p.y - fy * back, p.z - fz * back,
            0, rr(0.1, 0.3), 0,
            rr(0.14, 0.22), rr(0.6, 1.0), rr(0.5, 0.85),
            0.36, 0.35, 0.33, rr(0.12, 0.2), 0.05, 1.4,
          )
        }
      }
    }

    tracerMesh.count = count
    tracerMesh.instanceMatrix.needsUpdate = true
    if (tracerMesh.instanceColor) tracerMesh.instanceColor.needsUpdate = true

    if (trailLast.size > 96) {
      for (const id of trailLast.keys()) {
        if (!seenProjectiles.has(id)) trailLast.delete(id)
      }
    }
  }

  function onEvent(ev: BattleEvent): void {
    switch (ev.type) {
      case 'shot':
        if (ev.isPlayer) playerOwnerIds.add(ev.tankId)
        spawnShot(ev)
        break
      case 'projectileHit':
        spawnProjectileHit(ev)
        break
      case 'armor':
        spawnArmor(ev)
        break
      case 'tankDestroyed':
        spawnTankDestroyed(ev)
        break
      default:
        break
    }
  }

  function updateRings(dt: number): void {
    let dirty = false
    for (let i = 0; i < MAX_RINGS; i++) {
      const r = rings[i]
      if (!r.active) continue
      r.age += dt
      if (r.age >= r.life) {
        r.active = false
        ringMesh.setMatrixAt(i, ringMat4.makeScale(0, 0, 0))
        ringMesh.setColorAt(i, ringBlack)
        dirty = true
        continue
      }
      const t = r.age / r.life
      const ease = 1 - (1 - t) * (1 - t) * (1 - t)
      const s = lerp(r.s0, r.s1, ease)
      const fade = (1 - t) * (1 - t)
      ringPosV.set(r.x, r.y, r.z)
      ringQuat.identity()
      ringScaleV.set(s, 1, s)
      ringMat4.compose(ringPosV, ringQuat, ringScaleV)
      ringMesh.setMatrixAt(i, ringMat4)
      ringCol.setRGB(r.r * fade, r.g * fade, r.b * fade)
      ringMesh.setColorAt(i, ringCol)
      dirty = true
    }
    if (dirty) {
      ringMesh.instanceMatrix.needsUpdate = true
      if (ringMesh.instanceColor) ringMesh.instanceColor.needsUpdate = true
    }
  }

  function reset(): void {
    // clear per-battle state: track marks, emitter memory, projectile trails / tracers
    trackBirth.fill(-1e6)
    trackBirthAttr.needsUpdate = true
    trackHead = 0
    tankStates.clear()
    trailLast.clear()
    seenProjectiles.clear()
    playerOwnerIds.clear()
    tracerMesh.count = 0
    lastUpdateTime = 0
  }

  function update(dt: number, time: number, camera: THREE.Camera): void {
    timeNow = time
    if (time + 0.5 < lastUpdateTime) {
      // scene clock restarted (new battle) — clear stale track marks and emitter state
      reset()
    }
    lastUpdateTime = time
    const step = clamp(dt, 0, 0.1)
    lastCamPos.copy(camera.position)

    let projY = 1.0
    const persp = camera as THREE.PerspectiveCamera
    if (persp.isPerspectiveCamera && persp.projectionMatrix) {
      const e = persp.projectionMatrix.elements[5]
      if (Number.isFinite(e) && e > 0) projY = e
    }
    const win = typeof window !== 'undefined' ? window : undefined
    const bufferHeight = (win ? win.innerHeight : 900) * effectivePixelRatio(quality, win ? win.devicePixelRatio || 1 : 1)
    const pixelScale = Math.max(100, 0.5 * bufferHeight * projY)
    smoke.setPixelScale(pixelScale)
    glow.setPixelScale(pixelScale)

    smoke.update(step)
    glow.update(step)
    updateRings(step)
    updateBirds(step, time)

    trackMat.uniforms.uTime.value = time
    motesMat.uniforms.uTime.value = time
    motesMat.uniforms.uCamPos.value.copy(lastCamPos)
    motesMat.uniforms.uPixelScale.value = pixelScale

    if (flashIntensity > 0) {
      flashIntensity *= Math.exp(-flashDecay * step)
      if (flashIntensity < 0.5) flashIntensity = 0
      flashLight.intensity = flashIntensity
    }
  }

  function setQuality(q: Quality): void {
    if (q === quality) return
    quality = q
    cfg = QUALITY[q]
    rateScale = cfg.rate
    smoke.setCapacity(cfg.smokeCap)
    glow.setCapacity(cfg.glowCap)
    motesGeo.setDrawRange(0, cfg.motes)
    trackCap = Math.min(cfg.tracks, MAX_TRACKS)
    if (trackHead >= trackCap) trackHead = 0
    trackGeo.setDrawRange(0, trackCap * 6)
  }

  function dispose(): void {
    scene.remove(group)
    smoke.dispose()
    glow.dispose()
    tracerGeo.dispose()
    tracerMat.dispose()
    tracerTex.dispose()
    trackGeo.dispose()
    trackMat.dispose()
    ringGeo.dispose()
    ringMat.dispose()
    ringTex.dispose()
    motesGeo.dispose()
    motesMat.dispose()
    birdGeo.dispose()
    birdMat.dispose()
    birdTex.dispose()
    tankStates.clear()
    trailLast.clear()
    seenProjectiles.clear()
    playerOwnerIds.clear()
  }

  return {
    update,
    syncProjectiles,
    onEvent,
    updateTank,
    reset,
    setQuality,
    dispose,
  }
}
