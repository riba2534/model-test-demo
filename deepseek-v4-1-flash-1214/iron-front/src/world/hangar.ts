import * as THREE from 'three'
import { mulberry32, type Quality } from '../config.ts'
import type { WorldHandle } from '../contracts.ts'
import { hash2i, tileFbm2 } from './noise.ts'
import { worldQuality } from './worldMath.ts'

/* ------------------------------------------------------------------ *
 * Hangar textures
 * ------------------------------------------------------------------ */

function makeCanvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  return c
}

function makeFloorTexture(): THREE.CanvasTexture {
  const size = 1024
  const c = makeCanvas(size, size)
  const ctx = c.getContext('2d')!
  const img = ctx.createImageData(size, size)
  const d = img.data
  for (let y = 0; y < size; y++) {
    const v = y / size
    for (let x = 0; x < size; x++) {
      const u = x / size
      const n1 = tileFbm2(u, v, 4, 4, 5101)
      const n2 = tileFbm2(u, v, 22, 3, 5117)
      const sp = hash2i(x, y, 5131)
      const stain = Math.max(0, tileFbm2(u, v, 3, 3, 5141) - 0.48) * 2.4
      let base = 46 + n2 * 22 + (sp - 0.5) * 10
      const dark = 74
      const r = lerp(dark, base + 18, 0.55)
      const g = lerp(dark + 2, base + 20, 0.55)
      const b = lerp(dark - 4, base + 12, 0.55)
      const k = (y * size + x) * 4
      d[k] = Math.round(clampVal(r - stain * 26 + n1 * 12))
      d[k + 1] = Math.round(clampVal(g - stain * 24 + n1 * 12))
      d[k + 2] = Math.round(clampVal(b - stain * 20 + n1 * 8))
      d[k + 3] = 255
    }
  }
  ctx.putImageData(img, 0, 0)

  // expansion joints (slab grid)
  ctx.strokeStyle = 'rgba(18,19,17,0.65)'
  ctx.lineWidth = 3
  for (let i = 0; i <= 8; i++) {
    const p = (i / 8) * size
    ctx.beginPath()
    ctx.moveTo(p, 0)
    ctx.lineTo(p, size)
    ctx.stroke()
    ctx.beginPath()
    ctx.moveTo(0, p)
    ctx.lineTo(size, p)
    ctx.stroke()
  }
  ctx.strokeStyle = 'rgba(120,118,104,0.14)'
  ctx.lineWidth = 1
  for (let i = 0; i <= 8; i++) {
    const p = (i / 8) * size + 2
    ctx.beginPath()
    ctx.moveTo(p, 0)
    ctx.lineTo(p, size)
    ctx.stroke()
  }

  // central display bay markings (canvas maps 34m -> 1024px; 1m = 30.1px)
  const pxm = size / 34
  const cx = size / 2
  const cy = size / 2
  const amber = 'rgba(222,178,72,0.92)'
  const amberDim = 'rgba(222,178,72,0.5)'
  // outer bay
  const bw = 9.0 * pxm
  const bd = 10.5 * pxm
  ctx.strokeStyle = amber
  ctx.lineWidth = 9
  ctx.strokeRect(cx - bw / 2, cy - bd / 2, bw, bd)
  // corner ticks
  ctx.lineWidth = 10
  const tick = 1.1 * pxm
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      const x0 = cx + (sx * bw) / 2
      const y0 = cy + (sy * bd) / 2
      ctx.beginPath()
      ctx.moveTo(x0 - sx * tick, y0)
      ctx.lineTo(x0, y0)
      ctx.lineTo(x0, y0 - sy * tick)
      ctx.stroke()
    }
  }
  // dashed inner guide lines
  ctx.strokeStyle = amberDim
  ctx.lineWidth = 4
  ctx.setLineDash([22, 16])
  ctx.strokeRect(cx - bw / 2 + 0.55 * pxm, cy - bd / 2 + 0.55 * pxm, bw - 1.1 * pxm, bd - 1.1 * pxm)
  ctx.setLineDash([])
  // hazard edge stripes along left & right bays
  for (const sx of [-1, 1]) {
    const hx = cx + sx * (13.4 * pxm)
    ctx.save()
    ctx.beginPath()
    ctx.rect(hx - 0.55 * pxm, cy - 7 * pxm, 1.1 * pxm, 14 * pxm)
    ctx.clip()
    ctx.fillStyle = 'rgba(30,30,26,0.75)'
    ctx.fillRect(hx - 0.6 * pxm, cy - 7 * pxm, 1.3 * pxm, 14 * pxm)
    ctx.strokeStyle = 'rgba(206,166,66,0.62)'
    ctx.lineWidth = 0.35 * pxm
    for (let k = -24; k < 24; k++) {
      ctx.beginPath()
      ctx.moveTo(hx - 0.7 * pxm, cy - 7 * pxm + k * 0.75 * pxm)
      ctx.lineTo(hx + 0.7 * pxm, cy - 7 * pxm + k * 0.75 * pxm + 0.9 * pxm)
      ctx.stroke()
    }
    ctx.restore()
  }
  // stencilled bay numbers & markings
  ctx.fillStyle = 'rgba(226,210,170,0.36)'
  ctx.font = 'bold 150px "Arial Narrow", Arial, sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText('01', cx, cy - 11.6 * pxm)
  ctx.font = 'bold 44px Arial, sans-serif'
  ctx.fillStyle = 'rgba(208,166,66,0.42)'
  ctx.fillText('IRON  FRONT  ·  MALINOVKA', cx, cy + 12.7 * pxm)
  ctx.font = 'bold 28px Arial, sans-serif'
  ctx.fillStyle = 'rgba(200,196,178,0.3)'
  ctx.fillText('三号 装甲 维修 机库', cx, cy + 13.6 * pxm)
  // oil stains and scuffs
  const rng = mulberry32(5201)
  for (let i = 0; i < 26; i++) {
    const x = rng() * size
    const y = rng() * size
    const r = 12 + rng() * 60
    const g = ctx.createRadialGradient(x, y, 0, x, y, r)
    g.addColorStop(0, 'rgba(10,10,9,0.45)')
    g.addColorStop(0.6, 'rgba(12,11,9,0.2)')
    g.addColorStop(1, 'rgba(12,11,9,0)')
    ctx.fillStyle = g
    ctx.fillRect(x - r, y - r, r * 2, r * 2)
  }

  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.wrapS = THREE.ClampToEdgeWrapping
  tex.wrapT = THREE.ClampToEdgeWrapping
  tex.anisotropy = 8
  tex.needsUpdate = true
  tex.name = 'hangar-floor'
  return tex
}

function clampVal(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : v
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t
}

function makeCorrugatedTexture(): THREE.CanvasTexture {
  const size = 512
  const c = makeCanvas(size, size)
  const ctx = c.getContext('2d')!
  const img = ctx.createImageData(size, size)
  const d = img.data
  const ridges = 28
  for (let y = 0; y < size; y++) {
    const v = y / size
    for (let x = 0; x < size; x++) {
      const u = x / size
      const ridge = 0.5 + 0.5 * Math.sin(u * ridges * Math.PI * 2)
      const rust = Math.max(0, tileFbm2(u, v, 5, 3, 5311) - 0.52) * 2.4
      const streak = tileFbm2(u * 0.5, v, 14, 2, 5331)
      let r = lerp(92, 146, ridge)
      let g = lerp(100, 156, ridge)
      let b = lerp(92, 140, ridge)
      const rustMix = Math.min(1, rust * (0.4 + streak * 0.7))
      r = lerp(r, 116, rustMix * 0.55)
      g = lerp(g, 74, rustMix * 0.55)
      b = lerp(b, 48, rustMix * 0.55)
      const grime = 0.78 + tileFbm2(u, v, 4, 3, 5351) * 0.32
      const k = (y * size + x) * 4
      d[k] = clampVal(r * grime)
      d[k + 1] = clampVal(g * grime)
      d[k + 2] = clampVal(b * grime)
      d[k + 3] = 255
    }
  }
  ctx.putImageData(img, 0, 0)
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  tex.anisotropy = 4
  tex.needsUpdate = true
  tex.name = 'hangar-corrugated'
  return tex
}

function makeDustTexture(): THREE.CanvasTexture {
  const size = 64
  const c = makeCanvas(size, size)
  const ctx = c.getContext('2d')!
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
  g.addColorStop(0, 'rgba(255,255,255,1)')
  g.addColorStop(0.35, 'rgba(255,255,255,0.55)')
  g.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, size, size)
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.needsUpdate = true
  return tex
}

function makeBannerTexture(): THREE.CanvasTexture {
  const w = 512
  const h = 224
  const c = makeCanvas(w, h)
  const ctx = c.getContext('2d')!
  const grad = ctx.createLinearGradient(0, 0, 0, h)
  grad.addColorStop(0, '#3f4726')
  grad.addColorStop(1, '#262c17')
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, w, h)
  // woven fabric texture
  const rng = mulberry32(6101)
  for (let i = 0; i < 1600; i++) {
    ctx.fillStyle = `rgba(${rng() < 0.5 ? 255 : 0},${rng() < 0.5 ? 255 : 0},${rng() < 0.5 ? 220 : 0},0.03)`
    ctx.fillRect(rng() * w, rng() * h, 2 + rng() * 12, 1)
  }
  ctx.strokeStyle = '#c79f45'
  ctx.lineWidth = 8
  ctx.strokeRect(10, 10, w - 20, h - 20)
  // star
  const sx = 86
  const sy = h / 2
  ctx.beginPath()
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? 40 : 17
    const a = -Math.PI / 2 + (i / 10) * Math.PI * 2
    if (i === 0) ctx.moveTo(sx + Math.cos(a) * r, sy + Math.sin(a) * r)
    else ctx.lineTo(sx + Math.cos(a) * r, sy + Math.sin(a) * r)
  }
  ctx.closePath()
  ctx.fillStyle = '#b52e25'
  ctx.fill()
  ctx.lineWidth = 4
  ctx.strokeStyle = '#dcb456'
  ctx.stroke()
  ctx.fillStyle = '#e6dcc0'
  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  ctx.font = 'bold 68px "Arial Narrow", Arial, sans-serif'
  ctx.fillText('IRON FRONT', 146, h * 0.42)
  ctx.fillStyle = '#c9a64f'
  ctx.font = 'bold 28px Arial, sans-serif'
  ctx.fillText('钢铁前线 · 第 一 装 甲 营', 148, h * 0.7)
  // grime
  for (let i = 0; i < 10; i++) {
    const x = rng() * w
    const y = rng() * h
    const r = 12 + rng() * 40
    const g = ctx.createRadialGradient(x, y, 0, x, y, r)
    g.addColorStop(0, 'rgba(16,14,10,0.25)')
    g.addColorStop(1, 'rgba(16,14,10,0)')
    ctx.fillStyle = g
    ctx.fillRect(x - r, y - r, r * 2, r * 2)
  }
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 4
  tex.needsUpdate = true
  tex.name = 'hangar-banner'
  return tex
}

/* ------------------------------------------------------------------ *
 * Volumetric light beam shader
 * ------------------------------------------------------------------ */

const beamVertex = /* glsl */ `
uniform float uHeight;
varying vec3 vNormalW;
varying vec3 vViewDirW;
varying vec3 vWorldPos;
varying float vAlong;

void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorldPos = wp.xyz;
  vNormalW = normalize(mat3(modelMatrix) * normal);
  vViewDirW = cameraPosition - wp.xyz;
  vAlong = clamp(-position.y / max(uHeight, 0.001), 0.0, 1.0);
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`

const beamFragment = /* glsl */ `
uniform vec3 uColor;
uniform float uOpacity;
uniform float uTime;
varying vec3 vNormalW;
varying vec3 vViewDirW;
varying vec3 vWorldPos;
varying float vAlong;

float b_hash(vec2 p) {
  p = fract(p * vec2(127.1, 311.7));
  p += dot(p, p + 34.7);
  return fract(p.x * p.y);
}

float b_noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = b_hash(i);
  float b = b_hash(i + vec2(1.0, 0.0));
  float c = b_hash(i + vec2(0.0, 1.0));
  float d = b_hash(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

void main() {
  vec3 N = normalize(vNormalW);
  vec3 V = normalize(vViewDirW);
  float facing = abs(dot(N, V));
  float edge = pow(smoothstep(0.0, 1.0, facing), 3.0);
  float along = clamp(vAlong, 0.0, 1.0);
  float falloff = mix(0.55, 0.9, smoothstep(0.0, 0.55, along)) * (1.0 - smoothstep(0.72, 1.0, along) * 0.65);
  float dustN = b_noise(vec2(vWorldPos.x * 0.55 + vWorldPos.z * 0.31 + uTime * 0.08, vWorldPos.y * 0.6 - uTime * 0.12));
  float dustN2 = b_noise(vec2(vWorldPos.x * 1.7 - uTime * 0.1, vWorldPos.z * 1.3 + vWorldPos.y * 0.8));
  float streaks = 0.55 + 0.3 * dustN + 0.15 * dustN2;
  float a = edge * falloff * streaks * uOpacity * smoothstep(0.0, 0.12, along);
  gl_FragColor = vec4(uColor * a, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`

/* ------------------------------------------------------------------ *
 * Hangar
 * ------------------------------------------------------------------ */

export function buildHangar(scene: THREE.Scene, quality: Quality): WorldHandle {
  const qs = worldQuality(quality)
  const group = new THREE.Group()
  group.name = 'iron-front-hangar'

  const floorTex = makeFloorTexture()
  const corrTex = makeCorrugatedTexture()
  const dustTex = makeDustTexture()

  const mats: THREE.Material[] = []
  const geos: THREE.BufferGeometry[] = []

  const floorMat = new THREE.MeshStandardMaterial({
    name: 'hangar-floor',
    map: floorTex,
    roughness: 0.76,
    metalness: 0.06,
  })
  const corrMat = new THREE.MeshStandardMaterial({
    name: 'hangar-corrugated',
    map: corrTex,
    roughness: 0.66,
    metalness: 0.45,
    color: 0xffffff,
  })
  const concreteMat = new THREE.MeshStandardMaterial({
    name: 'hangar-concrete',
    color: 0x6f7068,
    roughness: 0.9,
    metalness: 0.04,
  })
  const steelMat = new THREE.MeshStandardMaterial({
    name: 'hangar-steel',
    color: 0x434a4e,
    roughness: 0.46,
    metalness: 0.72,
  })
  const darkSteelMat = new THREE.MeshStandardMaterial({
    name: 'hangar-dark-steel',
    color: 0x24282a,
    roughness: 0.55,
    metalness: 0.6,
  })
  const lampMat = new THREE.MeshStandardMaterial({
    name: 'hangar-lamp',
    color: 0x302c24,
    roughness: 0.5,
    metalness: 0.65,
  })
  const bulbMat = new THREE.MeshStandardMaterial({
    name: 'hangar-bulb',
    color: 0xffe6bc,
    emissive: 0xffc070,
    emissiveIntensity: 5.5,
    roughness: 0.3,
  })
  const skyPanelMat = new THREE.MeshStandardMaterial({
    name: 'hangar-skylight',
    color: 0x22303f,
    emissive: 0x5d7ea3,
    emissiveIntensity: 1.25,
    roughness: 0.4,
  })
  mats.push(floorMat, corrMat, concreteMat, steelMat, darkSteelMat, lampMat, bulbMat, skyPanelMat)

  // ---- floor (top surface exactly y = 0) ----
  const floorGeo = new THREE.PlaneGeometry(34, 34)
  floorGeo.rotateX(-Math.PI / 2)
  const floor = new THREE.Mesh(floorGeo, floorMat)
  floor.name = 'hangar-floor'
  floor.receiveShadow = true
  floor.position.y = 0
  group.add(floor)
  geos.push(floorGeo)

  // ---- helper for walls / parts ----
  const merge = (parts: THREE.BufferGeometry[]): THREE.BufferGeometry | null => {
    if (parts.length === 0) return null
    // manual merge supporting indexed or non-indexed
    let total = 0
    const prepared: THREE.BufferGeometry[] = []
    for (const g of parts) {
      let ng = g.index ? g.toNonIndexed() : g
      if (ng !== g) g.dispose()
      // strip unwanted attributes, keep position/normal/uv
      for (const name of Object.keys(ng.attributes)) {
        if (!['position', 'normal', 'uv'].includes(name)) ng.deleteAttribute(name)
      }
      if (!ng.getAttribute('normal')) ng.computeVertexNormals()
      if (!ng.getAttribute('uv')) {
        ng.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(ng.getAttribute('position').count * 2), 2))
      }
      total += ng.getAttribute('position').count
      prepared.push(ng)
    }
    const pos = new Float32Array(total * 3)
    const nrm = new Float32Array(total * 3)
    const uv = new Float32Array(total * 2)
    let off = 0
    for (const ng of prepared) {
      const p = ng.getAttribute('position')
      pos.set(p.array as Float32Array, off * 3)
      nrm.set(ng.getAttribute('normal').array as Float32Array, off * 3)
      uv.set(ng.getAttribute('uv').array as Float32Array, off * 2)
      off += p.count
      ng.dispose()
    }
    const out = new THREE.BufferGeometry()
    out.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    out.setAttribute('normal', new THREE.BufferAttribute(nrm, 3))
    out.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
    out.computeBoundingSphere()
    return out
  }

  const transformedBox = (
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    rx = 0,
    ry = 0,
    rz = 0,
    uvs = 1,
  ): THREE.BufferGeometry => {
    const g = new THREE.BoxGeometry(w, h, d)
    const uv = g.getAttribute('uv')
    const pos = g.getAttribute('position')
    const nrm = g.getAttribute('normal')
    // scale uvs in metres for corrugated walls
    for (let i = 0; i < uv.count; i++) {
      const nx = Math.abs(nrm.getX(i))
      const ny = Math.abs(nrm.getY(i))
      if (ny > 0.5) uv.setXY(i, pos.getX(i) * uvs, pos.getZ(i) * uvs)
      else if (nx > 0.5) uv.setXY(i, pos.getZ(i) * uvs, pos.getY(i) * uvs)
      else uv.setXY(i, pos.getX(i) * uvs, pos.getY(i) * uvs)
    }
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(x, y, z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')),
      new THREE.Vector3(1, 1, 1),
    )
    g.applyMatrix4(m)
    return g
  }

  // ---- walls ----
  const W = 17
  const D = 17
  const H = 7.7
  const wallParts: THREE.BufferGeometry[] = []
  wallParts.push(transformedBox(34, H, 0.3, 0, H / 2, -D, 0, 0, 0, 0.34))
  wallParts.push(transformedBox(34, H, 0.3, 0, H / 2, D, 0, 0, 0, 0.34))
  wallParts.push(transformedBox(0.3, H, 34, -W, H / 2, 0, 0, 0, 0, 0.34))
  wallParts.push(transformedBox(0.3, H, 34, W, H / 2, 0, 0, 0, 0, 0.34))
  // roof deck
  wallParts.push(transformedBox(34, 0.25, 34, 0, H + 0.25, 0, 0, 0, 0, 0.2))
  const wallGeo = merge(wallParts)
  if (wallGeo) {
    const walls = new THREE.Mesh(wallGeo, corrMat)
    walls.name = 'hangar-walls'
    walls.receiveShadow = true
    walls.castShadow = false
    group.add(walls)
    geos.push(wallGeo)
  }

  // concrete wainscot strips
  const wains: THREE.BufferGeometry[] = []
  wains.push(transformedBox(34.2, 1.5, 0.38, 0, 0.75, -D + 0.05))
  wains.push(transformedBox(34.2, 1.5, 0.38, 0, 0.75, D - 0.05))
  wains.push(transformedBox(0.38, 1.5, 34.2, -W + 0.05, 0.75, 0))
  wains.push(transformedBox(0.38, 1.5, 34.2, W - 0.05, 0.75, 0))
  // interior concrete step edge around the floor perimeter
  wains.push(transformedBox(34.4, 0.22, 1.4, 0, 0.11, -D + 0.7))
  wains.push(transformedBox(34.4, 0.22, 1.4, 0, 0.11, D - 0.7))
  wains.push(transformedBox(1.4, 0.22, 34.4, -W + 0.7, 0.11, 0))
  wains.push(transformedBox(1.4, 0.22, 34.4, W - 0.7, 0.11, 0))
  // steel columns along walls
  for (const z of [-12, -6, 0, 6, 12]) {
    wains.push(transformedBox(0.55, H, 0.55, -W + 0.38, H / 2, z))
    wains.push(transformedBox(0.55, H, 0.55, W - 0.38, H / 2, z))
  }
  for (const x of [-11, -5.5, 0, 5.5, 11]) {
    wains.push(transformedBox(0.55, H, 0.55, x, H / 2, -D + 0.38))
    wains.push(transformedBox(0.55, H, 0.55, x, H / 2, D - 0.38))
  }
  const wainGeo = merge(wains)
  if (wainGeo) {
    const wm = new THREE.Mesh(wainGeo, concreteMat)
    wm.name = 'hangar-wainscot'
    wm.receiveShadow = true
    wm.castShadow = true
    group.add(wm)
    geos.push(wainGeo)
  }

  // ---- steel roof trusses (main chords cast clean shadow bands) ----
  const trussMain: THREE.BufferGeometry[] = []
  const trussWebs: THREE.BufferGeometry[] = []
  const trussZ = [-12, -6, 0, 6, 12]
  const bottomY = 5.5
  const topY = 6.42
  for (const z of trussZ) {
    if (z === -12 || z === 0 || z === 12) {
      trussMain.push(transformedBox(33.4, 0.2, 0.22, 0, bottomY, z))
    } else {
      trussWebs.push(transformedBox(33.4, 0.2, 0.22, 0, bottomY, z))
    }
    trussWebs.push(transformedBox(33.4, 0.2, 0.22, 0, topY, z))
    // diagonal webs forming a W pattern
    const bays = 8
    const span = 32.4
    for (let i = 0; i < bays; i++) {
      const x0 = -span / 2 + (span * i) / bays
      const x1 = -span / 2 + (span * (i + 1)) / bays
      const xm = (x0 + x1) / 2
      const up = i % 2 === 0
      const len = Math.hypot(x1 - x0, topY - bottomY)
      const ang = Math.atan2(topY - bottomY, x1 - x0)
      const cy = (bottomY + topY) / 2
      trussWebs.push(transformedBox(len, 0.11, 0.12, xm, cy, z, 0, 0, up ? ang : -ang))
      if (i > 0) {
        trussWebs.push(transformedBox(0.1, topY - bottomY, 0.1, x0, cy, z))
      }
    }
  }
  // longitudinal purlins
  for (const x of [-12, -6, 0, 6, 12]) {
    trussWebs.push(transformedBox(0.12, 0.12, 33, x, topY + 0.16, 0))
  }
  const trussGeo = merge(trussMain)
  if (trussGeo) {
    const tm = new THREE.Mesh(trussGeo, steelMat)
    tm.name = 'hangar-trusses'
    tm.castShadow = true
    tm.receiveShadow = true
    group.add(tm)
    geos.push(trussGeo)
  }
  const webGeo = merge(trussWebs)
  if (webGeo) {
    const wm = new THREE.Mesh(webGeo, steelMat)
    wm.name = 'hangar-truss-webs'
    wm.castShadow = false
    wm.receiveShadow = true
    group.add(wm)
    geos.push(webGeo)
  }

  // ---- skylight strips + high clerestory windows ----
  const skyParts: THREE.BufferGeometry[] = []
  for (const x of [-7, 7]) {
    skyParts.push(transformedBox(2.4, 0.08, 26, x, H - 0.2, 0))
  }
  for (const sx of [-1, 1]) {
    for (let k = 0; k < 4; k++) {
      skyParts.push(transformedBox(0.12, 0.62, 2.4, sx * (W - 0.36), 5.35, -9 + k * 6))
    }
  }
  skyParts.push(transformedBox(2.2, 0.62, 0.12, -5.5, 5.35, -D + 0.36))
  skyParts.push(transformedBox(2.2, 0.62, 0.12, 5.5, 5.35, -D + 0.36))
  const skyGeo = merge(skyParts)
  if (skyGeo) {
    const sm = new THREE.Mesh(skyGeo, skyPanelMat)
    sm.name = 'hangar-skylights'
    group.add(sm)
    geos.push(skyGeo)
  }

  // ---- big sliding door on +z wall ----
  const doorParts: THREE.BufferGeometry[] = []
  doorParts.push(transformedBox(11, 4.5, 0.2, 0, 2.25, D - 0.25))
  for (let i = 0; i < 9; i++) {
    doorParts.push(transformedBox(0.16, 4.5, 0.12, -4.8 + i * 1.2, 2.25, D - 0.36))
  }
  doorParts.push(transformedBox(11.6, 0.32, 0.3, 0, 4.7, D - 0.28))
  doorParts.push(transformedBox(0.35, 5.0, 0.3, -5.7, 2.5, D - 0.28))
  doorParts.push(transformedBox(0.35, 5.0, 0.3, 5.7, 2.5, D - 0.28))
  const doorGeo = merge(doorParts)
  if (doorGeo) {
    const dm = new THREE.Mesh(doorGeo, darkSteelMat)
    dm.name = 'hangar-door'
    dm.receiveShadow = true
    dm.castShadow = true
    group.add(dm)
    geos.push(doorGeo)
  }

  // ---- lamp fixtures (housings, rods, glowing bulbs) ----
  interface LampSpot {
    pos: [number, number, number]
    target: [number, number, number]
    color: number
    intensity: number
    angle: number
    penumbra: number
    castShadow: boolean
    beam: number
  }
  const lampSpots: LampSpot[] = [
    { pos: [-11.0, 5.35, 6.6], target: [0, 0.7, 0], color: 0xffb86e, intensity: 520, angle: 0.5, penumbra: 0.58, castShadow: true, beam: 0.04 },
    { pos: [11.2, 5.1, 6.2], target: [0, 0.8, 0], color: 0xffc27a, intensity: 240, angle: 0.55, penumbra: 0.65, castShadow: false, beam: 0.0 },
    { pos: [7.2, 4.85, -11.2], target: [0, 1.1, 0], color: 0x6e9dff, intensity: 460, angle: 0.55, penumbra: 0.72, castShadow: false, beam: 0.028 },
  ]
  const fixtureParts: THREE.BufferGeometry[] = []
  for (const ls of lampSpots) {
    const [lx, ly, lz] = ls.pos
    // rod to ceiling
    fixtureParts.push(transformedBox(0.07, H - ly, 0.07, lx, ly + (H - ly) / 2, lz))
    // shade (stacked cones)
    const shade = new THREE.ConeGeometry(0.62, 0.55, 14, 1, true)
    shade.rotateX(Math.PI)
    shade.translate(lx, ly + 0.1, lz)
    fixtureParts.push(shade)
    const cap = new THREE.CylinderGeometry(0.16, 0.22, 0.3, 10)
    cap.translate(lx, ly + 0.48, lz)
    fixtureParts.push(cap)
  }
  const fixtureGeo = merge(fixtureParts)
  if (fixtureGeo) {
    const fm = new THREE.Mesh(fixtureGeo, lampMat)
    fm.name = 'hangar-fixtures'
    fm.castShadow = true
    group.add(fm)
    geos.push(fixtureGeo)
  }
  for (const ls of lampSpots) {
    const bulbGeo = new THREE.SphereGeometry(0.15, 12, 8)
    const bulb = new THREE.Mesh(bulbGeo, bulbMat)
    bulb.position.set(ls.pos[0], ls.pos[1] - 0.12, ls.pos[2])
    bulb.name = 'hangar-bulb'
    group.add(bulb)
    geos.push(bulbGeo)
  }

  // ---- lights ----
  const lights: THREE.Light[] = []
  const hemi = new THREE.HemisphereLight(0x7c90aa, 0x3a2e20, 1.08)
  group.add(hemi)
  lights.push(hemi)

  const shadowLights: THREE.SpotLight[] = []
  for (const ls of lampSpots) {
    const spot = new THREE.SpotLight(ls.color, ls.intensity, 45, ls.angle, ls.penumbra, 1.8)
    spot.position.set(ls.pos[0], ls.pos[1], ls.pos[2])
    spot.target.position.set(ls.target[0], ls.target[1], ls.target[2])
    spot.castShadow = ls.castShadow
    if (ls.castShadow) {
      spot.shadow.mapSize.set(qs.shadowMapSize === 1024 ? 1024 : 2048, qs.shadowMapSize === 1024 ? 1024 : 2048)
      spot.shadow.camera.near = 1.5
      spot.shadow.camera.far = 30
      spot.shadow.bias = -0.0016
      spot.shadow.normalBias = 0.08
      shadowLights.push(spot)
    }
    group.add(spot)
    group.add(spot.target)
    lights.push(spot)
  }
  // overhead truss-shadow light (passes through the roof grid, casts lattice shadows)
  const overhead = new THREE.SpotLight(0xd7e2f0, 170, 40, 0.75, 0.6, 1.6)
  overhead.position.set(1.5, 11.5, -2.5)
  overhead.target.position.set(0, 0, 0.6)
  overhead.castShadow = true
  overhead.shadow.mapSize.set(2048, 2048)
  overhead.shadow.camera.near = 2
  overhead.shadow.camera.far = 32
  overhead.shadow.bias = -0.0022
  overhead.shadow.normalBias = 0.1
  shadowLights.push(overhead)
  group.add(overhead)
  group.add(overhead.target)
  lights.push(overhead)

  // ---- volumetric beams ----
  const beamMats: THREE.ShaderMaterial[] = []
  const beamGeos: THREE.BufferGeometry[] = []
  for (const ls of lampSpots) {
    if (ls.beam <= 0) continue
    const from = new THREE.Vector3(ls.pos[0], ls.pos[1] - 0.1, ls.pos[2])
    const to = new THREE.Vector3(ls.target[0], ls.target[1] - 0.5, ls.target[2])
    const dir = to.clone().sub(from)
    const len = dir.length()
    const geom = new THREE.ConeGeometry(1.3, len, 22, 6, true)
    // apex at origin pointing down -Y
    geom.translate(0, -len / 2, 0)
    const mat = new THREE.ShaderMaterial({
      name: 'hangar-beam',
      uniforms: {
        uColor: { value: new THREE.Color(ls.color) },
        uOpacity: { value: ls.beam },
        uTime: { value: 0 },
        uHeight: { value: len },
      },
      vertexShader: beamVertex,
      fragmentShader: beamFragment,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    })
    const beam = new THREE.Mesh(geom, mat)
    beam.position.copy(from)
    beam.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), dir.clone().normalize())
    beam.renderOrder = 5
    beam.name = 'hangar-beam'
    group.add(beam)
    beamMats.push(mat)
    beamGeos.push(geom)
  }

  // ---- floating dust ----
  const maxDust = 360
  const dustPositions = new Float32Array(maxDust * 3)
  const dustBase = new Float32Array(maxDust * 3)
  const dustPhase = new Float32Array(maxDust)
  const dustSpeed = new Float32Array(maxDust)
  const rng = mulberry32(0xd057)
  for (let i = 0; i < maxDust; i++) {
    const a = rng() * Math.PI * 2
    const r = Math.sqrt(rng()) * 8.5
    const x = Math.cos(a) * r
    const z = Math.sin(a) * r
    const y = 0.25 + rng() * 5.4
    dustBase[i * 3] = x
    dustBase[i * 3 + 1] = y
    dustBase[i * 3 + 2] = z
    dustPositions[i * 3] = x
    dustPositions[i * 3 + 1] = y
    dustPositions[i * 3 + 2] = z
    dustPhase[i] = rng() * Math.PI * 2
    dustSpeed[i] = 0.04 + rng() * 0.08
  }
  const dustGeo = new THREE.BufferGeometry()
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPositions, 3))
  dustGeo.setDrawRange(0, qs.hangarDust)
  const dustMat = new THREE.PointsMaterial({
    name: 'hangar-dust',
    map: dustTex,
    color: 0xffe2b8,
    size: 0.04,
    sizeAttenuation: true,
    transparent: true,
    opacity: 0.24,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: false,
  })
  mats.push(dustMat)
  geos.push(dustGeo)
  const dust = new THREE.Points(dustGeo, dustMat)
  dust.name = 'hangar-dust'
  dust.frustumCulled = false
  dust.renderOrder = 6
  group.add(dust)

  // ---- wall banners, hazard trim and pipes for eye-level detail ----
  const bannerTex = makeBannerTexture()
  const bannerMat = new THREE.MeshStandardMaterial({ name: 'hangar-banner', map: bannerTex, emissive: 0xffffff, emissiveMap: bannerTex, emissiveIntensity: 0.28, roughness: 0.88, metalness: 0 })
  const bannerGeo = new THREE.PlaneGeometry(5.2, 2.28)
  const bannerMeshes: THREE.Mesh[] = []
  for (const [bx, bz, byaw] of [
    [0, -D + 0.55, 0],
    [-W + 0.55, 0, Math.PI / 2],
  ] as Array<[number, number, number]>) {
    const bm = new THREE.Mesh(bannerGeo, bannerMat)
    bm.position.set(bx, 3.55, bz)
    bm.rotation.y = byaw
    bm.name = 'hangar-banner'
    group.add(bm)
    bannerMeshes.push(bm)
  }
  // amber safety trim above the wainscot
  const trimParts: THREE.BufferGeometry[] = []
  for (const sz of [-1, 1]) {
    trimParts.push(transformedBox(33.4, 0.2, 0.08, 0, 1.58, sz * (D - 0.42)))
    trimParts.push(transformedBox(0.08, 0.2, 33.4, sz * (W - 0.42), 1.58, 0))
  }
  const trimGeo = merge(trimParts)
  const trimMat = new THREE.MeshStandardMaterial({ name: 'hangar-trim', color: 0xb58a35, roughness: 0.6, metalness: 0.35 })
  mats.push(trimMat)
  if (trimGeo) {
    const tm2 = new THREE.Mesh(trimGeo, trimMat)
    tm2.name = 'hangar-trim'
    group.add(tm2)
    geos.push(trimGeo)
  }
  // service pipes along the back wall
  const pipeParts: THREE.BufferGeometry[] = []
  for (const [py, pr] of [[4.55, 0.11], [4.2, 0.07], [3.85, 0.09]] as Array<[number, number]>) {
    const pg = new THREE.CylinderGeometry(pr, pr, 32, 8)
    pg.rotateZ(Math.PI / 2)
    pg.translate(0, py, -D + 0.72)
    pipeParts.push(pg)
  }
  // vertical drops and valve boxes
  for (const px of [-10.5, -2.5, 8.5]) {
    const vg = new THREE.CylinderGeometry(0.08, 0.08, 3.0, 8)
    vg.translate(px, 2.55, -D + 0.72)
    pipeParts.push(vg)
    pipeParts.push(transformedBox(0.5, 0.7, 0.34, px, 2.1, -D + 0.85))
  }
  const pipeGeo = merge(pipeParts)
  const pipeMat = new THREE.MeshStandardMaterial({ name: 'hangar-pipes', color: 0x5b6266, roughness: 0.42, metalness: 0.7 })
  mats.push(pipeMat)
  if (pipeGeo) {
    const pm = new THREE.Mesh(pipeGeo, pipeMat)
    pm.name = 'hangar-pipes'
    pm.castShadow = true
    group.add(pm)
    geos.push(pipeGeo)
  }
  // floor clutter silhouettes near the walls: crates and drums
  const clutterParts: THREE.BufferGeometry[] = []
  const clutterSpots: Array<[number, number, number, number]> = [
    [-13.6, -6.5, 1.3, 0.3],
    [-13.7, -5.1, 1.0, -0.1],
    [-13.5, -5.9, 0.85, 0.5],
    [13.4, 4.2, 1.4, -0.2],
    [13.5, 5.6, 1.1, 0.4],
    [13.3, 6.5, 0.9, 0.1],
    [-8.4, 13.8, 1.25, 0.2],
    [9.2, 13.6, 1.15, -0.3],
  ]
  for (const [cx, cz, cs, ry] of clutterSpots) {
    clutterParts.push(transformedBox(cs, cs * 0.82, cs, cx, cs * 0.41, cz, 0, ry, 0))
    clutterParts.push(transformedBox(cs * 1.03, 0.07, cs * 1.03, cx, cs * 0.8, cz, 0, ry, 0))
  }
  for (const [dx, dz] of [[-13.2, 7.8], [-12.3, 8.2], [13.0, -7.4], [12.2, -7.9]] as Array<[number, number]>) {
    const drum = new THREE.CylinderGeometry(0.38, 0.38, 1.05, 12)
    drum.translate(dx, 0.525, dz)
    clutterParts.push(drum)
  }
  const clutterGeo = merge(clutterParts)
  const clutterMat = new THREE.MeshStandardMaterial({ name: 'hangar-clutter', color: 0x4d4a3c, roughness: 0.85, metalness: 0.15 })
  mats.push(clutterMat)
  if (clutterGeo) {
    const cm = new THREE.Mesh(clutterGeo, clutterMat)
    cm.name = 'hangar-clutter'
    cm.castShadow = true
    cm.receiveShadow = true
    group.add(cm)
    geos.push(clutterGeo)
  }

  // ---- scene ambience ----
  const prevFog = scene.fog
  const ownFog = new THREE.FogExp2(0x0a0c0a, 0.012)
  scene.fog = ownFog
  const ownBg = new THREE.Color('#060706')
  const prevBg = scene.background
  scene.background = ownBg
  scene.environment = null

  scene.add(group)

  let currentQuality = quality
  let disposed = false

  return {
    update(_dt, time, _camera) {
      if (disposed) return
      for (const m of beamMats) m.uniforms.uTime.value = time
      const active = Math.min(maxDust, worldQuality(currentQuality).hangarDust)
      dustGeo.setDrawRange(0, active)
      const arr = dustGeo.getAttribute('position') as THREE.BufferAttribute
      for (let i = 0; i < active; i++) {
        const bx = dustBase[i * 3]
        const by = dustBase[i * 3 + 1]
        const bz = dustBase[i * 3 + 2]
        const ph = dustPhase[i]
        const sp = dustSpeed[i]
        let y = by + time * sp
        y = 0.15 + (((y - 0.15) % 5.7) + 5.7) % 5.7
        arr.setXYZ(
          i,
          bx + Math.sin(time * 0.23 + ph) * 0.55,
          y,
          bz + Math.cos(time * 0.19 + ph * 1.3) * 0.55,
        )
      }
      arr.needsUpdate = true
      // subtle flicker on bulbs / fill
      const flick = 1 + Math.sin(time * 13.7) * 0.012 + Math.sin(time * 7.3) * 0.018
      bulbMat.emissiveIntensity = 5.5 * flick
    },
    setQuality(q) {
      if (disposed || q === currentQuality) return
      currentQuality = q
      const nq = worldQuality(q)
      dustGeo.setDrawRange(0, Math.min(maxDust, nq.hangarDust))
      const size = nq.shadowMapSize === 1024 ? 1024 : 2048
      for (const spot of shadowLights) {
        if (spot === overhead) {
          spot.shadow.mapSize.set(size, size)
        } else {
          spot.shadow.mapSize.set(size, size)
        }
        if (spot.shadow.map) {
          spot.shadow.map.dispose()
          spot.shadow.map = null
        }
      }
    },
    dispose() {
      if (disposed) return
      disposed = true
      scene.remove(group)
      if (scene.fog === ownFog) scene.fog = prevFog
      if (scene.background === ownBg) scene.background = prevBg
      for (const l of lights) {
        if (l instanceof THREE.SpotLight && l.shadow.map) {
          l.shadow.map.dispose()
          l.shadow.map = null
        }
        l.dispose()
      }
      for (const g of geos) g.dispose()
      for (const g of beamGeos) g.dispose()
      for (const m of beamMats) m.dispose()
      for (const m of mats) m.dispose()
      for (const bm of bannerMeshes) {
        group.remove(bm)
      }
      bannerGeo.dispose()
      bannerMat.dispose()
      bannerTex.dispose()
      floorTex.dispose()
      corrTex.dispose()
      dustTex.dispose()
      // remove any remaining children (e.g. beam meshes)
      for (const child of [...group.children]) group.remove(child)
    },
  }
}
