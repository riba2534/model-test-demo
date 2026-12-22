import * as THREE from 'three'
import { rng } from '../game/math.ts'
import { newFrame, type Track } from '../game/track.ts'
import { GLOW, Kit, kitMaterial } from './kit.ts'
import { REFLECT, type RoadView } from './road.ts'
import { LAYER, type LightMap, material } from './shared.ts'
import { towerGeometry } from './towers.ts'

/** 每条赛道的地标：先给城市划出预留区和灯光，再建模型 */
export interface Site {
  /** 任何楼都不能占的地方 */
  keepOut(x: number, z: number, r: number): boolean
  /** 沿街不盖楼、留出视野的位置 */
  open(x: number, z: number): boolean
  lights(l: LightMap): void
  build(road: RoadView): Landmark
}
export interface Landmark { group: THREE.Group; update(time: number, camera: THREE.Vector3): void; dispose(): void }

const hull = { color: '#23262e', rough: 0.4, metal: 0.6 }
const pale = { color: '#5b616e', rough: 0.35, metal: 0.5 }

class Stage {
  readonly group = new THREE.Group()
  readonly trash: { dispose(): void }[] = []
  readonly mat = kitMaterial()
  constructor() { this.trash.push(this.mat) }
  mesh(g: THREE.BufferGeometry, m: THREE.Material = this.mat, layer: number = LAYER.solid, order = 0) {
    const o = new THREE.Mesh(g, m)
    o.layers.set(layer); o.renderOrder = order
    this.group.add(o)
    this.trash.push(g)
    return o
  }
  done(update: Landmark['update'] = () => {}): Landmark {
    return { group: this.group, update, dispose: () => { for (const t of this.trash) t.dispose() } }
  }
}

const HOLO = (body: string) => material({
  additive: true, side: THREE.DoubleSide,
  vertex: `varying vec3 vW, vN; varying vec2 vUv; void main() { vUv = uv; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vN = mat3(modelMatrix) * normal; gl_Position = projectionMatrix * viewMatrix * w; }`,
  fragment: `varying vec3 vW, vN; varying vec2 vUv; void main() { vec3 V = normalize(cameraPosition - vW); float ndv = abs(dot(normalize(vN), V)); vec3 col = vec3(0.0); ${body} gl_FragColor = vec4(col * (1.0 - fogAlpha(vW) * .8), 1.0); }`,
})

// —— 雨港：海湾、集装箱船、岸桥与跨海大桥 ——
const SHORE = -27
function harbour(track: Track): Site {
  const inBay = (x: number, z: number) => x < SHORE + 14 && z > -262 && z < 345
  return {
    keepOut: (x, z, r) => x - r < SHORE + 6 && x > -620 && z > -560 && z < 620,
    open: (x, z) => inBay(x, z),
    lights(l) {
      const warm = new THREE.Color(1, 0.72, 0.42), cyan = new THREE.Color(0.1, 0.85, 1), pink = new THREE.Color(1, 0.16, 0.45)
      for (let z = -240; z <= 320; z += 40) { l.add(-24, 4, z, z % 80 ? cyan : pink, 0.55, 22); l.add(-92, 14, z, warm, 0.8, 34) }
    },
    build(road) {
      const st = new Stage(), r = rng(track.def.seed + 71)
      st.trash.push(road.addWet(new THREE.PlaneGeometry(1500, 1500, 1, 1).rotateX(-Math.PI / 2).translate(SHORE - 750, -0.75, 30), WATER_FRAG, st.group))
      // 码头平台与护栏
      const quay = new Kit()
      quay.box(16, 4, 640, { color: '#2a2c31', rough: 0.5 }, SHORE + 8, 0.02, 40)
      quay.box(0.3, 0.3, 640, { color: '#000', glow: '#18e0ff', power: 2.6, mode: GLOW.chase }, SHORE + 0.1, 1.95, 40)
      for (let z = -275; z < 358; z += 4) quay.box(0.09, 1, 0.09, pale, SHORE + 0.9, 2.5, z)
      for (const y of [2.55, 3]) quay.box(0.06, 0.06, 634, pale, SHORE + 0.9, y, 41)
      for (let z = -270; z < 350; z += 21) quay.cyl(0.36, 0.28, 0.8, 10, { color: '#c98a1d', rough: 0.5 }, SHORE + 1.9, 2.4, z)
      st.mesh(quay.build())

      // 岸桥：四条腿、长臂、机房和吊具
      const crane = new Kit(), paint = { color: '#b3431d', rough: 0.4, metal: 0.3 }
      for (const x of [-9, 9]) for (const z of [-8, 8]) { crane.box(1.3, 46, 1.3, paint, x, 23, z); crane.box(2.2, 1.6, 3.4, hull, x, 0.8, z) }
      for (const x of [-9, 9]) { crane.box(1.1, 1.8, 17, paint, x, 13, 0); crane.beam([x, 14, -8], [x, 44, 8], 0.6, paint) }
      for (const z of [-8, 8]) { crane.box(19, 1.4, 1.1, paint, 0, 28, z); crane.box(19, 1.8, 1.4, paint, 0, 45, z) }
      crane.box(104, 2.2, 1.4, paint, -28, 47.5, -3).box(104, 2.2, 1.4, paint, -28, 47.5, 3)
      for (let i = 0; i < 26; i++) crane.box(0.4, 0.6, 7, paint, -78 + i * 4, 47.4, 0)
      for (const z of [-3, 3]) { crane.beam([0, 47, z], [0, 68, 0], 1, paint); crane.beam([0, 68, 0], [-74, 48.6, z], 0.35, pale); crane.beam([0, 68, 0], [-38, 48.6, z], 0.35, pale); crane.beam([0, 68, 0], [23, 48.6, z], 0.35, pale) }
      crane.box(12, 5.5, 7, { color: '#4a4e57', rough: 0.5, glow: '#ffcf8a', power: 1.2, mode: GLOW.windows }, 14, 51, 0)
      crane.box(5, 3, 3.4, { color: '#15161b', rough: 0.15, glow: '#bfe6ff', power: 0.5 }, -44, 44.4, 0)
      for (const z of [-1.1, 1.1]) crane.beam([-46, 46, z], [-46, 25, z], 0.09, hull)
      crane.box(6.2, 0.7, 2.5, { color: '#d8a01d', rough: 0.4 }, -46, 25, 0).box(12.2, 2.6, 2.44, { color: '#1c6f8a', rough: 0.5 }, -46, 23.2, 0)
      for (const z of [-3.8, 3.8]) crane.box(100, 0.16, 0.16, { color: '#000', glow: '#ff2a78', power: 5, mode: GLOW.chase }, -28, 46.3, z)
      crane.box(1.2, 1.2, 1.2, { color: '#000', glow: '#ff140c', power: 14, mode: GLOW.beat }, 0, 68.6, 0)
      for (const x of [-60, -30, -5]) crane.box(1.6, 0.4, 1.6, { color: '#000', glow: '#fff0d0', power: 12 }, x, 46, 0)
      const cg = crane.build()
      const cranes = [-170, -62, 74, 190].map((z, i) => { const m = st.mesh(cg); m.position.set(SHORE - 8, 1.6, z); if (i % 2) m.scale.set(1, 0.92, 1); return m })
      const feet = new Kit()
      for (const c of cranes) feet.box(26, 6, 24, { color: '#1c1d22', rough: 0.6 }, c.position.x, -1.4, c.position.z)
      st.mesh(feet.build())

      // 集装箱船
      const ship = new Kit(), B = 24, L = 210
      const side = new THREE.Shape([[-L / 2, 0], [L / 2 - 26, 0], [L / 2, 13], [-L / 2 - 4, 13]].map(([a, b]) => new THREE.Vector2(a, b)))
      ship.add(new THREE.ExtrudeGeometry(side, { depth: B, bevelEnabled: true, bevelSize: 1.4, bevelThickness: 3, bevelSegments: 3 }), { color: '#17202b', rough: 0.35, metal: 0.4 }, 0, -1, 0, 0, -Math.PI / 2, 0)
      for (const e of [-3.2, B + 3.2]) ship.box(0.2, 0.35, L - 16, { color: '#000', glow: '#ffa22e', power: 3.4 }, -e, 11.4, -2)
      const boxes = ['#8c2d1f', '#1d5d7a', '#a5741a', '#3b4a53', '#5f2a55', '#2a6a4b', '#8b8f96']
      for (let i = 0; i < 12; i++) for (let j = 0; j < 9; j++) {
        const h = 2 + Math.floor(r() * 5)
        for (let k = 0; k < h; k++) ship.box(2.4, 2.5, 12.1, { color: boxes[Math.floor(r() * 7)], rough: 0.55 }, -1.3 - j * 2.7, 13.4 + k * 2.6, -78 + i * 13)
      }
      ship.box(22, 32, 11, { color: '#a7adb8', rough: 0.4, glow: '#ffd9a0', power: 1.5, mode: GLOW.windows }, -B / 2, 28, -92)
      ship.box(29, 4.4, 12, { color: '#1b1e25', rough: 0.1, glow: '#9fdcff', power: 0.8 }, -B / 2, 45, -91).cyl(3, 2.4, 10, 14, { color: '#8c2d1f' }, -B / 2, 50, -98)
      ship.box(0.7, 16, 0.7, pale, -B / 2, 55, -90).box(1.1, 1.1, 1.1, { color: '#000', glow: '#ff140c', power: 12, mode: GLOW.beat }, -B / 2, 63, -90)
      const sm = st.mesh(ship.build())
      sm.position.set(-88, 0, 24)

      // 远处停泊的小船与浮标
      const buoy = new Kit()
      for (let i = 0; i < 22; i++) {
        const x = -190 - r() * 330, z = -330 + r() * 680, c = ['#ff2a78', '#18e0ff', '#ffa22e'][i % 3]
        buoy.cyl(1.4, 0.9, 2.2, 8, hull, x, 0, z).cyl(0.2, 0.14, 4, 6, pale, x, 2.6, z).add(new THREE.SphereGeometry(0.7, 8, 6), { color: '#000', glow: c, power: 14, mode: GLOW.beat }, x, 4.8, z)
      }
      st.mesh(buoy.build())

      // 横跨海湾的斜拉桥
      const br = new Kit(), T = [-150, 150], cable = { color: '#20242c', glow: '#18e0ff', power: 1.1, mode: GLOW.chase }
      br.box(900, 3.4, 22, { ...hull, glow: '#ffd9a0', power: 1, mode: GLOW.windows }, 0, 34, 0).box(900, 0.5, 0.5, { color: '#000', glow: '#ff2a78', power: 7 }, 0, 36.4, 11.4).box(900, 0.5, 0.5, { color: '#000', glow: '#ff2a78', power: 7 }, 0, 36.4, -11.4)
      for (const x of T) {
        for (const z of [-1, 1]) { br.beam([x, -4, z * 17], [x, 80, z * 12], 7, pale); br.beam([x, 78, z * 12], [x, 172, 0], 6, pale); br.beam([x + 3.6, 4, z * 16.6], [x + 3.6, 168, z * 0.5], 0.7, { color: '#000', glow: '#18e0ff', power: 7, mode: GLOW.beat }) }
        br.box(5, 5, 30, pale, x, 78, 0).box(3, 3, 3, { color: '#000', glow: '#ff140c', power: 20, mode: GLOW.beat }, x, 174, 0)
        for (let k = 1; k <= 14; k++) for (const d of [-1, 1]) for (const z of [-1, 1]) br.beam([x, 96 + k * 5, z * 1.5], [x + d * k * 10.4, 36, z * 10.4], 0.42, cable)
      }
      const bm = st.mesh(br.build())
      bm.position.set(-430, 0, -210); bm.rotation.y = 1.05
      return st.done((t) => { sm.position.y = Math.sin(t * 0.4) * 0.25; sm.rotation.z = Math.sin(t * 0.31) * 0.004 })
    },
  }
}

const WATER_FRAG = /* glsl */ `
varying vec3 vW, vN; varying vec2 vUv;
${REFLECT}
float wave(vec2 p) { return texture2D(uNoise, p * .011 + uTime * vec2(.0035, .0021)).r * 1.4 + texture2D(uNoise, p * .034 - uTime * vec2(.006, .003)).r * .55 + texture2D(uNoise, p * .11 + uTime * .012).a * .22; }
void main() {
  vec3 V = normalize(cameraPosition - vW); float d = length(cameraPosition - vW), e = .35 + d * .004;
  float h = wave(vW.xz), hx = wave(vW.xz + vec2(e, 0.0)), hz = wave(vW.xz + vec2(0.0, e));
  vec2 rip = ripples(vW.xz * .8) * .07 * smoothstep(50.0, 10.0, d);
  vec3 n = normalize(vec3((h - hx) / e * .5 + rip.x, 1.0, (h - hz) / e * .5 + rip.y));
  float F = .03 + .97 * pow(1.0 - sat(dot(n, V)), 5.0);
  vec3 col = vec3(.004, .009, .014) * (1.0 + ambient(vW, vec3(0, 1, 0)) * 4.0);
  col += reflectWet(vW, n, V, .16) * F * 1.5 + localLight(vW, vec3(0)) * .05 * h;
  gl_FragColor = vec4(applyFog(col, vW), 1.0);
}`

// —— 天穹螺旋：匝道中央的扭转巨塔，和立在高架上的穿环 ——
function spire(track: Track): Site {
  const X = 92, Z = -84
  return {
    // 起跑直道右侧让出一片广场，进弯前就能看到整座塔
    keepOut: (x, z, r) => Math.hypot(x - X, z - Z) < 62 + r || (x > 0 && x - r < 150 && z + r > -40 && z - r < 175),
    open: (x, z) => Math.hypot(x - X, z - Z) < 95 || (x > 4 && x < 60 && z > -40 && z < 190),
    lights(l) { l.add(X, 20, Z, new THREE.Color(0.13, 0.94, 0.82), 1.5, 90); l.add(X, 20, Z, new THREE.Color(0.3, 0.45, 1), 0.8, 120) },
    build() {
      const st = new Stage(), H = 380
      const shell = material({
        vertex: `attribute vec4 aFace; varying vec3 vW, vN; varying vec2 vUv; flat varying float vId; void main() { vUv = uv; vId = aFace.z; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vN = normal; gl_Position = projectionMatrix * viewMatrix * w; }`,
        fragment: /* glsl */ `varying vec3 vW, vN; varying vec2 vUv; flat varying float vId;
          void main() {
            vec3 V = normalize(cameraPosition - vW), n = normalize(cross(dFdx(vW), dFdy(vW))); if (dot(n, V) < 0.0) n = -n;
            float y = vUv.y * ${H.toFixed(1)}, u = vUv.x, wide = step(.5, mod(vId, 2.0)) < .5 ? 1.0 : 0.0;
            vec2 g = vec2(u * mix(2.0, 14.0, wide), y / 4.2), id = floor(g), f = fract(g), fw = fwidth(g);
            float lod = smoothstep(.35, 1.0, max(fw.x, fw.y)), h = hash21(id + vId * 13.0);
            float win = step(.1, f.x) * step(f.x, .9) * step(.22, f.y) * step(f.y, .86), on = step(.52, h);
            vec3 col = vec3(.02, .024, .03) * ambient(vW, n) * 2.6 + probe(reflect(-V, n), .05) * (.05 + .95 * pow(1.0 - sat(dot(n, V)), 5.0)) * 1.4;
            vec3 room = mix(vec3(.55, .85, 1.0), vec3(1.0, .75, .45), step(.72, fract(h * 9.0)));
            col += room * on * mix(win, .5, lod) * (.12 + .5 * fract(h * 23.0)) * wide;
            // 沿塔身盘旋上升的能量带
            float coil = fract(y / 96.0 - (vId + u) / 8.0 - uTime * .05);
            float band = smoothstep(.0, .02, coil) * smoothstep(.13, .1, coil), core = smoothstep(.055, .0, abs(coil - .06));
            float px = step(.3, fract(g.x)) * step(.3, fract(g.y * 2.0));
            col += mix(uNeonA, uNeonB, sat(y / 380.0)) * (band * mix(px, .55, lod) * (1.2 + uBeat * 1.2) + core * 2.4);
            col += mix(uNeonA, vec3(1.0), .25) * (1.0 - wide) * (.7 + 2.6 * pow(sat(sin(y * .045 - uTime * 3.2)), 8.0));
            gl_FragColor = vec4(applyFog(col, vW), 1.0);
          }`,
      })
      st.trash.push(shell)
      const tower = st.mesh(towerGeometry('twist'), shell)
      tower.scale.set(66, H, 66); tower.position.set(X, H / 2 - 1, Z)

      const base = new Kit()
      for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; base.beam([Math.cos(a) * 58, -1, Math.sin(a) * 58], [Math.cos(a) * 26, 74, Math.sin(a) * 26], 3.4, pale); base.beam([Math.cos(a) * 59.8, -1, Math.sin(a) * 59.8], [Math.cos(a) * 27.8, 74, Math.sin(a) * 27.8], 0.55, { color: '#000', glow: '#22f0d2', power: 6, mode: GLOW.beat }) }
      base.add(new THREE.TorusGeometry(27, 2.4, 8, 48), hull, 0, 74, 0, Math.PI / 2).add(new THREE.TorusGeometry(29.6, 0.4, 6, 64), { color: '#000', glow: '#22f0d2', power: 7 }, 0, 74, 0, Math.PI / 2)
      base.cyl(60, 60, 3, 40, { color: '#1d2027', rough: 0.4 }, 0, 0, 0).add(new THREE.TorusGeometry(60, 0.35, 6, 80), { color: '#000', glow: '#4a74ff', power: 6, mode: GLOW.beat }, 0, 1.6, 0, Math.PI / 2)
      base.beam([0, H - 8, 0], [0, H + 80, 0], 2.2, pale).box(3, 3, 3, { color: '#000', glow: '#ff140c', power: 24, mode: GLOW.beat }, 0, H + 80, 0)
      st.mesh(base.build()).position.set(X, 0, Z)

      // 绕塔的全息环
      const holo = HOLO(`vec2 g = vUv * vec2(120.0, 1.0); float seg = step(.12, fract(g.x)) * step(.25, hash11(floor(g.x) + floor(uTime * 1.5) * 17.0)); col = mix(uNeonA, uNeonB, .5 + .5 * sin(vUv.x * 12.566)) * (.25 + seg * .8) * (.7 + uBeat * .6) * 1.1;`)
      st.trash.push(holo)
      const rings = [[118, 54, 9], [196, 48, 6], [262, 43, 11], [318, 38, 5]].map(([y, rad, h]) => {
        const m = st.mesh(new THREE.CylinderGeometry(rad, rad, h, 96, 1, true), holo, LAYER.fx, 7)
        m.position.set(X, y, Z)
        return m
      })
      const arch = arches(st, track, [0.335, 0.365, 0.395, 0.425, 0.455, 0.485, 0.515])
      return st.done((t) => { rings.forEach((m, i) => { m.rotation.y = t * (i % 2 ? -0.14 : 0.1) * (1 + i * 0.2); m.rotation.x = Math.sin(t * 0.2 + i) * 0.06 }); arch(t) })
    },
  }
}

/** 立在路上的巨环，车从中间穿过。灯带沿环流动 */
function arches(st: Stage, track: Track, at: number[]) {
  const f = newFrame(), k = new Kit(), R = 25
  k.add(new THREE.TorusGeometry(R, 1.05, 8, 72), { color: '#2c313b', rough: 0.3, metal: 0.8 }, 0, 0, 0)
  for (let i = 0; i < 18; i++) { const a = (i / 18) * Math.PI * 2; k.box(2.9, 1.5, 3.2, hull, Math.cos(a) * R, Math.sin(a) * R, 0, 0, 0, a) }
  const g = k.build()
  const glow = material({
    vertex: `varying vec2 vUv; varying vec3 vW; void main() { vUv = uv; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragment: `varying vec2 vUv; varying vec3 vW; void main() { float a = fract(vUv.x * 3.0 - uTime * .45); vec3 c = mix(uNeonA, uNeonB, step(.5, fract(vUv.x * 1.5))); c = mix(c, vec3(1.0), .15) * (1.1 + 6.0 * pow(a, 6.0) + uBeat * 2.2); float fa = fogAlpha(vW); gl_FragColor = vec4(c * (1.0 - fa * .8), 1.0); }`,
  })
  const tube = new THREE.TorusGeometry(R - 1.35, 0.2, 6, 96)
  st.trash.push(glow, g, tube)
  for (const u of at) {
    // 匝道上下叠着，环底可能伸进下层路面，碰到就不立
    if (track.ringBlocked(u, R, 7)) continue
    track.frame(u * track.length, f)
    const o = new THREE.Group()
    o.position.set(f.x, f.y + 7, f.z); o.rotation.y = Math.atan2(f.tx, f.tz)
    const a = new THREE.Mesh(g, st.mat); a.layers.set(LAYER.solid)
    o.add(a)
    for (const z of [-0.7, 0.7]) { const b = new THREE.Mesh(tube, glow); b.position.z = z; b.layers.set(LAYER.solid); o.add(b) }
    st.group.add(o)
  }
  return (_t: number) => {}
}

// —— 熔芯：悬在环架里的等离子球、冷却塔与管廊 ——
function reactor(track: Track): Site {
  const X = 4, Z = 112, Y = 58, TOWERS: [number, number][] = [[250, 88], [318, 240], [-190, 330], [350, 450]]
  return {
    // 起跑直道右侧空出来，反应堆从发车起就在视野里
    keepOut: (x, z, r) => Math.hypot(x - X, z - Z) < 70 + r || (x + r > -190 && x - r < 110 && z + r > 0 && z - r < 120) || TOWERS.some(([a, b]) => Math.hypot(x - a, z - b) < 34 + r),
    open: (x, z) => Math.hypot(x - X, z - Z) < 112 || (x > -200 && x < 110 && z > 0 && z < 60),
    lights(l) { l.add(X, 24, Z, new THREE.Color(1, 0.42, 0.1), 2.4, 130); for (const [a, b] of TOWERS) l.add(a, 12, b, new THREE.Color(1, 0.3, 0.08), 0.7, 60) },
    build() {
      const st = new Stage(), f = newFrame(), r = rng(track.def.seed + 5)
      const plasma = material({
        vertex: `varying vec3 vP, vW, vN; void main() { vP = position; float d = texture2D(uNoise, position.xy * .5 + uTime * .04).r + texture2D(uNoise, position.zy * .5 - uTime * .05).r - 1.0; vec4 w = modelMatrix * vec4(position * (1.0 + d * .09 + uBeat * .025), 1.0); vW = w.xyz; vN = mat3(modelMatrix) * normal; gl_Position = projectionMatrix * viewMatrix * w; }`,
        fragment: `varying vec3 vP, vW, vN; void main() { vec3 V = normalize(cameraPosition - vW), n = normalize(vN); vec3 a = abs(normalize(vP)); a /= a.x + a.y + a.z;
          vec2 fl = vec2(uTime * .03, -uTime * .02); vec3 q = vP * .42;
          float w1 = texture2D(uNoise, q.zy + fl).r * a.x + texture2D(uNoise, q.xz + fl).r * a.y + texture2D(uNoise, q.xy + fl).r * a.z;
          float w2 = texture2D(uNoise, q.zy * 2.1 - fl * 2.0 + w1 * .5).r * a.x + texture2D(uNoise, q.xz * 2.1 - fl * 2.0 + w1 * .5).r * a.y + texture2D(uNoise, q.xy * 2.1 - fl * 2.0 + w1 * .5).r * a.z;
          float vein = 1.0 - smoothstep(.0, .13, abs(w2 - .5)); float rim = pow(1.0 - abs(dot(n, V)), 2.0);
          vec3 c = mix(vec3(.9, .1, .01), vec3(1.0, .5, .08), smoothstep(.3, .7, w1)) * (.7 + w2 * 1.2); c += vec3(1.0, .82, .45) * vein * (2.4 + uBeat * 2.0) + vec3(1.0, .35, .08) * rim * 3.4;
          float fa = fogAlpha(vW) * .7; gl_FragColor = vec4(mix(c * 1.25, fogColor(vW), fa), 1.0); }`,
      })
      st.trash.push(plasma)
      const ball = st.mesh(new THREE.SphereGeometry(1, 64, 40), plasma)
      ball.position.set(X, Y, Z); ball.scale.setScalar(25)

      const gim = [34, 39, 44].map((R, i) => {
        const k = new Kit()
        k.add(new THREE.TorusGeometry(R, 1.5, 8, 72), { color: '#3a3431', rough: 0.3, metal: 0.8 })
        for (let q = 0; q < 12; q++) { const a = (q / 12) * Math.PI * 2; k.box(4.2, 2.6, 4.4, hull, Math.cos(a) * R, Math.sin(a) * R, 0, 0, 0, a); k.box(0.5, 1.5, 4.6, { color: '#000', glow: i === 1 ? '#b04bff' : '#ffb02e', power: 7, mode: GLOW.beat }, Math.cos(a) * (R - 2.1), Math.sin(a) * (R - 2.1), 0, 0, 0, a) }
        const m = st.mesh(k.build())
        m.position.set(X, Y, Z)
        return m
      })
      const cage = new Kit()
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a)
        cage.beam([c * 66, -1, s * 66], [c * 52, 70, s * 52], 5.5, pale).beam([c * 52, 68, s * 52], [c * 30, 116, s * 30], 4.4, pale)
        cage.beam([c * 62.6, 4, s * 62.6], [c * 48.6, 70, s * 48.6], 0.7, { color: '#000', glow: '#ff7a1e', power: 8, mode: GLOW.beat })
        cage.beam([c * 30, 116, s * 30], [c * 9, 118, s * 9], 2.6, hull)
      }
      cage.add(new THREE.TorusGeometry(31, 2.4, 8, 48), hull, 0, 116, 0, Math.PI / 2).cyl(9, 13, 22, 20, hull, 0, 122, 0).cyl(17, 26, 16, 24, { ...hull, glow: '#ffb060', power: 1.6, mode: GLOW.windows }, 0, 7, 0).cyl(13, 8, 12, 24, pale, 0, 20, 0)
      cage.add(new THREE.TorusGeometry(33.6, 0.5, 6, 64), { color: '#000', glow: '#ffd23e', power: 8, mode: GLOW.beat }, 0, 116, 0, Math.PI / 2)
      st.mesh(cage.build()).position.set(X, 0, Z)

      const beam = HOLO(`float n = texture2D(uNoise, vec2(vUv.x * 2.0, vUv.y * 3.0 - uTime * .9)).r; col = mix(vec3(1.0, .4, .08), vec3(1.0, .85, .55), pow(ndv, 3.0)) * pow(ndv, 1.4) * (.35 + n * 1.1) * (1.0 - vUv.y) * (1.5 + uBeat * 1.4);`)
      st.trash.push(beam)
      st.mesh(new THREE.CylinderGeometry(9, 6, 520, 32, 1, true), beam, LAYER.fx, 7).position.set(X, 133 + 260, Z)
      st.mesh(new THREE.CylinderGeometry(3.4, 3.4, 34, 24, 1, true), beam, LAYER.fx, 7).position.set(X, 100, Z)

      // 冷却塔
      const cool = new Kit(), prof: THREE.Vector2[] = []
      for (let i = 0; i <= 18; i++) { const v = i / 18; prof.push(new THREE.Vector2(30 * Math.sqrt(0.36 + ((v - 0.72) * 1.13) ** 2), v * 92)) }
      cool.add(new THREE.LatheGeometry(prof, 40), { color: '#6a625c', rough: 0.7, metal: 0 })
      for (const v of [0.72, 0.99]) cool.add(new THREE.TorusGeometry(30 * Math.sqrt(0.36 + ((v - 0.72) * 1.13) ** 2) + 0.5, 0.4, 6, 48), { color: '#000', glow: '#ff3a14', power: 7, mode: GLOW.beat }, 0, v * 92, 0, Math.PI / 2)
      const cg = cool.build()
      const steam = HOLO(`float v = vUv.y; float n = texture2D(uNoise, vec2(vUv.x * 1.5 + v * .3, v * .7 - uTime * .035)).r * .65 + texture2D(uNoise, vec2(vUv.x * 4.0, v * 2.0 - uTime * .08)).r * .35; col = (vec3(.42, .15, .07) + uFogLow * .8 + uFlash * .5) * smoothstep(.36, .72, n) * pow(ndv, 1.7) * smoothstep(0.0, .06, v) * pow(1.0 - v, 1.5) * 1.4;`)
      st.trash.push(steam)
      const puff = new THREE.CylinderGeometry(58, 19, 130, 40, 1, true)
      TOWERS.forEach(([x, z]) => {
        st.mesh(cg).position.set(x, -1, z)
        st.mesh(puff, steam, LAYER.fx, 6).position.set(x, 92 + 62, z)
      })

      // 管廊：沿路外侧的成束管道，和横跨路面的门形支架
      const pipe = new Kit(), cols = ['#7a3a1c', '#5b616e', '#8a7430']
      for (let i = 0; i < 26; i++) {
        const u = (i + 0.4) / 26, s = u * track.length
        if (track.def.tunnels.some(([a, b]) => u > a - 0.02 && u < b + 0.02) || track.def.gates.some((g) => Math.abs(g - u) < 0.012)) continue
        track.frame(s, f)
        const yaw = Math.atan2(f.tx, f.tz), w = f.half + 1.7, y = 14 + r() * 5
        const at = (e: number, h: number, d = 0): [number, number, number] => [f.x + Math.cos(yaw) * e + Math.sin(yaw) * d, f.y + h, f.z - Math.sin(yaw) * e + Math.cos(yaw) * d]
        for (const q of [-1, 1]) pipe.beam(at(w * q, -1), at(w * q, y), 0.55, hull)
        for (let k = 0; k < 3; k++) {
          const R = 0.34 + r() * 0.5, d = (k - 1) * 1.7
          pipe.add(new THREE.CylinderGeometry(R, R, w * 2 + 14, 12), { color: cols[k], rough: 0.32, metal: 0.7 }, ...at(0, y + 0.5, d), 0, yaw, Math.PI / 2)
          for (const e of [-0.6, 0, 0.6]) pipe.add(new THREE.CylinderGeometry(R + 0.13, R + 0.13, 0.3, 12), hull, ...at(w * e, y + 0.5, d), 0, yaw, Math.PI / 2)
        }
        pipe.add(new THREE.BoxGeometry(w * 2, 0.12, 0.12), { color: '#000', glow: ['#ff5a1c', '#ffd23e', '#b04bff'][i % 3], power: 5, mode: GLOW.beat }, ...at(0, y - 0.35), 0, yaw, 0)
      }
      st.mesh(pipe.build())
      return st.done((t) => {
        ball.rotation.y = t * 0.12
        gim[0].rotation.set(t * 0.5, t * 0.21, 0); gim[1].rotation.set(1.2 + t * 0.31, -t * 0.42, 0); gim[2].rotation.set(-t * 0.23, 0.7 + t * 0.3, 0)
      })
    },
  }
}

export const siteOf = (track: Track): Site => [harbour, spire, reactor][track.def.theme.creature](track)
