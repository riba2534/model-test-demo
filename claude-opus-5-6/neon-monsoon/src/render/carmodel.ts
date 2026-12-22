import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { MeshData } from './carsdf.ts'
import { SHAPES, type CarShape } from './carshape.ts'
import { material } from './shared.ts'

/** 四视图贴图：左上侧视、右上俯视、左下前视、右下后视。每格覆盖 5.4m × 2.7m */
const W = 2048, H = 1024
const SPAN = 5.4

type G = CanvasRenderingContext2D
type P2 = [number, number]

function views(draw: (g: G, view: 'side' | 'top' | 'front' | 'rear', path: (pts: P2[], close?: boolean) => void) => void) {
  const cv = document.createElement('canvas')
  cv.width = W; cv.height = H
  const g = cv.getContext('2d')!
  g.fillStyle = '#000'; g.fillRect(0, 0, W, H)
  const s = W / 2 / SPAN
  const slots = { side: [0, 0], top: [1, 0], front: [0, 1], rear: [1, 1] } as const
  for (const v of ['side', 'top', 'front', 'rear'] as const) {
    const [i, j] = slots[v]
    g.save()
    g.beginPath(); g.rect((i * W) / 2, (j * H) / 2, W / 2, H / 2); g.clip()
    g.translate((i + 0.5) * (W / 2), v === 'top' ? (j + 0.5) * (H / 2) : (j + 1) * (H / 2) - 0.2 * s)
    g.scale(s, v === 'top' ? s : -s)
    g.lineJoin = 'round'; g.lineCap = 'round'
    draw(g, v, (pts, close = true) => {
      g.beginPath()
      pts.forEach(([a, b], k) => (k ? g.lineTo(a, b) : g.moveTo(a, b)))
      if (close) g.closePath()
    })
    g.restore()
  }
  const t = new THREE.CanvasTexture(cv)
  t.anisotropy = 8
  t.minFilter = THREE.LinearMipmapLinearFilter
  return t
}

const sym = (pts: P2[]): P2[] => [...pts, ...[...pts].reverse().map(([a, b]) => [a, -b] as P2)]

/** r 玻璃，g 深色饰件，b 接缝 */
function drawMask(c: CarShape) {
  return views((g, v, path) => {
    const add = (color: string) => { g.globalCompositeOperation = 'lighter'; g.fillStyle = g.strokeStyle = color }
    const seam = (pts: P2[], close = true) => { add('#00f'); g.lineWidth = 0.011; path(pts, close); g.stroke() }
    if (v === 'side') {
      for (const w of c.windows) { add('#0f0'); g.lineWidth = 0.035; path(w); g.stroke(); g.globalCompositeOperation = 'source-over'; g.fillStyle = '#f00'; path(w); g.fill() }
      for (const d of c.doors) seam(d)
      add('#0f0'); g.beginPath(); g.roundRect(c.doors[0][2][0] + 0.1, c.windows[0].at(-1)![1] - 0.11, 0.17, 0.022, 0.01); g.fill()
      const zs = c.side.map((p) => p[0]), a = Math.min(...zs), b = Math.max(...zs)
      seam([[c.front + c.wheelR + 0.16, 0.2], [c.front + c.wheelR + 0.1, 0.52], [b, 0.56]], false)
      seam([[c.rear - c.wheelR - 0.16, 0.2], [c.rear - c.wheelR - 0.12, 0.62], [a, 0.66]], false)
      seam([[c.front - c.wheelR - 0.12, 0.2], [c.front - c.wheelR - 0.12, 0.6], [c.windows[0][0][0] + 0.12, 0.8]], false)
    } else if (v === 'top') {
      for (const w of [c.windshield, c.rearGlass]) {
        const p = sym(w)
        add('#0f0'); g.lineWidth = 0.05; path(p); g.stroke()
        g.globalCompositeOperation = 'source-over'; g.fillStyle = '#f00'; path(p); g.fill()
      }
      for (const [z, x, l, w] of c.louvers) for (const s of x ? [-1, 1] : [1]) {
        add('#0c0'); g.beginPath(); g.roundRect(z - l, x * s - w, l * 2, w * 2, 0.03); g.fill()
        add('#00f'); g.lineWidth = 0.012
        for (let k = 1; k < 7; k++) { const q = z - l + (k / 7) * l * 2; path([[q, x * s - w], [q, x * s + w]], false); g.stroke() }
      }
      const nose = c.plan[0][0]
      const hood = c.windshield[0][0] + 0.1
      seam(sym([[hood, 0.05], [hood - 0.04, 0.6], [hood + 0.35, 0.72], [nose - 0.32, 0.62], [nose - 0.22, 0.05]]))
      const tail = c.plan.at(-1)![0]
      seam(sym([[c.rearGlass[0][0] - 0.02, 0.03], [c.rearGlass[0][0] - 0.05, 0.6], [tail + 0.16, 0.68], [tail + 0.12, 0.03]]))
    } else if (v === 'front') {
      add('#0f0'); g.beginPath(); g.roundRect(-0.6, 0.19, 1.2, 0.17, 0.04); g.fill()
      for (const s of [-1, 1]) { g.beginPath(); g.roundRect(s * 0.78 - 0.1, 0.24, 0.2, 0.13, 0.03); g.fill() }
      seam([[-0.95, 0.42], [0.95, 0.42]], false)
    } else {
      add('#0f0'); g.beginPath(); g.roundRect(-0.74, 0.18, 1.48, 0.27, 0.05); g.fill()
      const y = tailY(c)
      g.beginPath(); g.roundRect(-0.86, y - 0.085, 1.72, 0.17, 0.05); g.fill()
      seam([[-0.95, 0.5], [0.95, 0.5]], false)
      add('#0a0'); g.beginPath(); g.roundRect(-0.23, y - 0.28, 0.46, 0.13, 0.02); g.fill()
    }
  })
}

const tailY = (c: CarShape) => (c.side.reduce((m, p) => Math.max(m, p[0] < -1.7 ? p[1] : 0), 0) + 0.5) / 2 + 0.06

/** 自发光：r 尾灯，g 车头灯，b 装饰灯 */
function drawGlow(c: CarShape) {
  return views((g, v, path) => {
    g.globalCompositeOperation = 'lighter'
    const line = (color: string, w: number, pts: P2[], close = false) => {
      g.strokeStyle = color
      g.globalAlpha = 0.25; g.lineWidth = w * 2.6; path(pts, close); g.stroke()
      g.globalAlpha = 1; g.lineWidth = w; path(pts, close); g.stroke()
    }
    const both = (f: (s: number) => void) => { f(-1); f(1) }
    if (v === 'front') {
      const y = 0.5 + (c.side.find((p) => p[0] < c.side[1][0] - 0.05 && p[1] > 0.38)?.[1] ?? 0.48) - 0.48
      if (c.head === 'slit') both((s) => { line('#0f0', 0.026, [[s * 0.4, y - 0.03], [s * 0.82, y + 0.035]]); line('#0f0', 0.014, [[s * 0.52, y - 0.06], [s * 0.8, y - 0.02]]) })
      if (c.head === 'ring') both((s) => { for (const k of [0.62, 0.79]) { g.strokeStyle = '#0f0'; g.lineWidth = 0.02; g.beginPath(); g.arc(s * k, y - 0.07, 0.055, 0, 7); g.stroke() } })
      if (c.head === 'quad') { both((s) => { for (const k of [0.56, 0.8]) { g.fillStyle = '#0f0'; g.beginPath(); g.roundRect(s * k - 0.09, 0.56, 0.18, 0.085, 0.015); g.fill() } }); line('#00f', 0.014, [[-0.42, 0.6], [0.42, 0.6]]) }
      if (c.head === 'bar') { line('#0f0', 0.02, [[-0.8, y], [0.8, y]]); both((s) => { g.fillStyle = '#0f0'; for (let k = 0; k < 3; k++) { g.beginPath(); g.roundRect(s * (0.6 + k * 0.09) - 0.032, y - 0.13, 0.064, 0.07, 0.012); g.fill() } }) }
    } else if (v === 'rear') {
      const y = tailY(c)
      if (c.tail === 'bar') { line('#f00', 0.026, [[-0.82, y + 0.02], [-0.5, y], [0.5, y], [0.82, y + 0.02]]); both((s) => line('#f00', 0.02, [[s * 0.8, y + 0.02], [s * 0.7, y - 0.055], [s * 0.45, y - 0.055]])) }
      if (c.tail === 'twin') both((s) => { for (const k of [0.45, 0.66]) { g.strokeStyle = '#f00'; g.lineWidth = 0.03; g.beginPath(); g.arc(s * k, y, 0.062, 0, 7); g.stroke() } })
      if (c.tail === 'cross') { both((s) => { for (let k = 0; k < 4; k++) { g.fillStyle = '#f00'; g.beginPath(); g.roundRect(s * (0.35 + k * 0.135) - 0.05, y - 0.055, 0.1, 0.11, 0.012); g.fill() } }) }
      if (c.tail === 'dots') { for (let k = -8; k <= 8; k++) { g.fillStyle = '#f00'; g.beginPath(); g.roundRect(k * 0.093 - 0.034, y - 0.03, 0.068, 0.06, 0.01); g.fill() } }
      line('#00f', 0.012, [[-0.66, 0.46], [0.66, 0.46]])
    } else if (v === 'side') {
      line('#00f', 0.016, [[c.rear + c.wheelR + 0.14, 0.205], [c.front - c.wheelR - 0.14, 0.205]])
      const [z, y, l, h] = c.intake
      line('#00f', 0.011, [[z - l, y + h * 1.05], [z + l * 0.9, y + h * 0.55]])
      g.fillStyle = '#f00'; const t = c.side.reduce((m, p) => Math.min(m, p[0]), 9); g.beginPath(); g.roundRect(t + 0.06, tailY(c) - 0.02, 0.2, 0.03, 0.01); g.fill()
      g.fillStyle = '#0f0'; const n = c.side.reduce((m, p) => Math.max(m, p[0]), -9); g.beginPath(); g.roundRect(n - 0.42, 0.48, 0.2, 0.02, 0.01); g.fill()
    } else {
      const n = c.windshield[0][0]
      line('#00f', 0.012, [[c.plan[0][0] - 0.35, 0.02], [n + 0.16, 0.02]])
    }
  })
}

const PAINT_VERT = /* glsl */ `
attribute float part;
centroid varying vec3 vW, vP, vNo, vN; centroid varying float vPart;
void main() {
  vP = position; vNo = normal; vPart = part;
  mat3 m = mat3(modelMatrix);
  vN = normalize(m * normal);
  vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`

const PAINT_FRAG = /* glsl */ `
centroid varying vec3 vW, vP, vNo, vN; centroid varying float vPart;
uniform mat4 modelMatrix;
uniform sampler2D tMask, tGlow; uniform vec3 uBase, uFlake, uGlow; uniform float uBrake, uBoost, uCharge, uWet, uAlpha; uniform vec3 uChargeColor;
// uLane: 沿途路程, 横向位置, 半幅路宽, 开关  uTan: 路的切向 xz, 路灯间距
uniform vec4 uLane; uniform vec3 uTan;
vec2 slot(vec2 p, vec2 cell, bool top) {
  vec2 q = vec2(p.x / ${SPAN.toFixed(2)} + .5, top ? .5 + p.y / ${(SPAN / 2).toFixed(2)} : 1.0 - (p.y + .2) / ${(SPAN / 2).toFixed(2)});
  q = clamp(q, .002, .998);
  return vec2((q.x + cell.x) * .5, 1.0 - (q.y + cell.y) * .5);
}
// 沿街路灯在清漆上的倒影：反射光线与灯具平面求交，过一盏灯就有一道光带掠过车身
float lamps(vec3 R, float blur) {
  if (uLane.w < .01 || R.y < .04) return 0.0;
  vec3 d = vW - vec3(modelMatrix[3]) + R * ((8.2 - (vW.y - modelMatrix[3].y)) / R.y);
  float z = uLane.x + dot(d.xz, uTan.xy), x = uLane.y + dot(d.xz, vec2(-uTan.y, uTan.x));
  float i = floor(z / uTan.z + .5), side = mod(i, 2.0) < .5 ? 1.0 : -1.0;
  float dz = z - i * uTan.z, dx = abs(x - side * (uLane.z - 1.85)), w = .16 + blur;
  return exp(-dz * dz / (w * w)) * smoothstep(1.6 + blur, 1.4 - blur * .5, dx) * uLane.w * .3 / (.14 + w);
}
// 清漆上的水珠与顺流的水痕
vec3 beads(vec3 p, vec3 n) {
  vec3 o = vec3(0.0);
  vec2 q = abs(n.y) > .5 ? p.xz : abs(n.x) > .5 ? p.zy : p.xy;
  // 水珠小于两个像素时法线会乱跳，按像素密度淡出
  float pw = max(length(dFdx(p)), length(dFdy(p)));
  for (int k = 0; k < 2; k++) {
    float s = k == 0 ? 34.0 : 62.0; vec2 c = q * s; vec2 id = floor(c), f = fract(c) - .5;
    float h = hash21(id + float(k) * 17.0); vec2 d = f - (hash22(id + 2.0) - .5) * .5; float r = .1 + .26 * fract(h * 9.0);
    float m = step(.42, h) * smoothstep(r, r * .5, length(d));
    vec2 g = d / r * m * .55 * smoothstep(.34, .12, pw * s);
    o += abs(n.y) > .5 ? vec3(g.x, 0.0, g.y) : abs(n.x) > .5 ? vec3(0.0, g.y, g.x) : vec3(g.x, g.y, 0.0);
  }
  return o;
}
void main() {
  vec3 V = normalize(cameraPosition - vW), n = normalize(vN), no = normalize(vNo);
  if (dot(n, V) < 0.0) n = n - 1.02 * dot(n, V) * V;
  n = normalize(n);
  bool sx = abs(no.x) > .58, fr = !sx && no.z > .6, re = !sx && no.z < -.55;
  vec2 uv = sx ? slot(vec2(vP.z, vP.y), vec2(0, 0), false) : fr ? slot(vec2(vP.x, vP.y), vec2(0, 1), false) : re ? slot(vec2(vP.x, vP.y), vec2(1, 1), false) : slot(vec2(vP.z, vP.x), vec2(1, 0), true);
  // 视图切换处导数会跳变，直接给定 mip 避免出现一圈杂线
  float px = length(fwidth(vP)) / ${SPAN.toFixed(2)} * ${(W / 2).toFixed(1)};
  float lod = clamp(log2(max(px, .5)) - .3, 0.0, 6.0);
  vec3 mask = textureLod(tMask, uv, lod).rgb, em = textureLod(tGlow, uv, lod).rgb;
  float body = 1.0 - smoothstep(.3, .7, vPart), well = smoothstep(1.4, 1.7, vPart) * (1.0 - smoothstep(2.3, 2.6, vPart));
  float weave = smoothstep(.3, .7, vPart) * (1.0 - smoothstep(1.3, 1.6, vPart)), carbon = max(weave, body * mask.g), glass = body * mask.r;
  float rubber = step(2.6, vPart) * step(vPart, 3.5), rim = step(3.5, vPart) * step(vPart, 4.5), led = step(4.5, vPart);
  float paint = body * (1.0 - sat(mask.r + mask.g));
  float seam = mask.b * body;

  float NoV = sat(dot(n, V));
  vec3 nb = n;
  if (uWet > 0.0) nb = normalize(n + mat3(modelMatrix) * beads(vP, no) * uWet * (paint + glass) * smoothstep(9.0, 4.0, length(cameraPosition - vW)));
  vec3 R = reflect(-V, n), Rb = reflect(-V, nb);
  vec3 amb = ambient(vW, n);
  // 车底与轮腔遮蔽
  float ao = mix(.18, 1.0, smoothstep(.02, .55, vP.y)) * mix(1.0, .55, sat(-no.y));

  // 金属底漆：随视角从基色滑向闪片色，掺入细闪
  vec3 cell = floor(vP * 420.0);
  float sp = hash21(cell.xy + cell.z * 17.0), tw = pow(sat(dot(normalize(vec3(hash21(cell.xz), sp, hash21(cell.yz + 3.0)) - .5), normalize(V + R))), 10.0);
  float flop = pow(1.0 - NoV, 1.6);
  vec3 tint = mix(uBase, uFlake, flop * .75);
  vec3 spec = probe(R, .3), diff = probe(n, .85);
  float lm = lamps(Rb, 0.0), lw = lamps(R, 1.1);
  vec3 lampC = vec3(.78, .9, 1.0);
  vec3 col = tint * (amb * 1.0 + diff * .7) * ao;
  // 闪片小于一个像素时并入平均值，否则会闪成噪点
  float fine = sat(1.6 - length(fwidth(vP)) * 420.0);
  col += tint * (spec * 2.7 + lampC * lw * 2.4) * ao + mix(uFlake, vec3(1.0), .35) * tw * dot(spec, vec3(.6)) * 1.3 * fine;
  float Fc = .14 + .86 * pow(1.0 - sat(dot(nb, V)), 4.2);
  // 折边处法线变化快于像素，按曲率放宽反射锥，避免一串亮点
  float curv = length(fwidth(vN));
  vec3 coat = min(probe(Rb, clamp(.015 + curv * .8, .015, .7)) + lampC * lm * 5.0 / (1.0 + curv * 6.0), vec3(9.0));
  col = col * (1.0 - Fc) + coat * Fc * 1.9;

  // 碳纤维斜纹
  vec2 w = (abs(no.y) > .5 ? vP.xz : abs(no.x) > .5 ? vP.zy : vP.xy) * 46.0;
  float tow = mod(floor(w.x) + floor(w.y), 4.0) < 2.0 ? 1.0 : 0.0;
  tow = mix(.5, tow, weave * sat(1.0 - fwidth(w.x) * 1.4 - fwidth(w.y) * 1.4));
  vec3 cf = vec3(.012, .013, .015) * (1.0 + tow * 1.6) * amb * 3.0 * ao + probe(normalize(R + (tow - .5) * .22), .28) * (.05 + .1 * tow + .5 * pow(1.0 - NoV, 5.0)) + coat * Fc * .55;
  col = mix(col, cf, sat(carbon));

  // 玻璃：深色贴膜 + 强反射
  float Fg = .1 + .9 * pow(1.0 - sat(dot(nb, V)), 5.0);
  vec3 gl = vec3(.004, .005, .007) + uGlow * .012 * smoothstep(1.2, .7, vP.y) + coat * Fg * 2.1;
  col = mix(col, gl, glass);

  col *= 1.0 - seam * .88;
  col = mix(col, vec3(.004) * amb, well);
  col = mix(col, vec3(.013) * amb * 2.4 + probe(R, .7) * (.02 + .16 * pow(1.0 - NoV, 5.0)), rubber);
  col = mix(col, vec3(.10, .105, .115) * amb + probe(R, .22) * vec3(.62, .64, .68), rim);

  em *= body;
  vec3 e = vec3(1.0, .035, .03) * em.r * (2.6 + uBrake * 9.0) + vec3(.82, .92, 1.0) * em.g * 9.0;
  vec3 deco = mix(uGlow, uChargeColor, uCharge);
  e += deco * em.b * (2.6 + uBeat * 2.2 + uCharge * 3.0 + uBoost * 4.0);
  e += deco * led * (2.6 + uBeat * 1.6 + uCharge * 3.0);
  col += e;
  gl_FragColor = vec4(applyFog(max(col, 0.0), vW), uAlpha);
}`

export interface CarAssets { body: THREE.BufferGeometry[]; extra: THREE.BufferGeometry; wheel: THREE.BufferGeometry; mask: THREE.Texture; glow: THREE.Texture }

const withPart = (g: THREE.BufferGeometry, id: number) => {
  const q = g.index ? g.toNonIndexed() : g
  q.deleteAttribute('uv')
  q.setAttribute('part', new THREE.BufferAttribute(new Float32Array(q.attributes.position.count).fill(id), 1))
  return q
}
const chamfer = (w: number, h: number, d: number, b: number) => {
  const s = new THREE.Shape()
  const x = w / 2 - b, y = h / 2 - b
  s.moveTo(-x, -y); s.lineTo(x, -y); s.lineTo(x, y); s.lineTo(-x, y)
  return new THREE.ExtrudeGeometry(s, { depth: d - b * 2, bevelEnabled: true, bevelSize: b, bevelThickness: b, bevelSegments: 2 }).translate(0, 0, -(d - b * 2) / 2)
}

/** 尾翼、后视镜、排气口等薄件用常规几何，比距离场省顶点也更锐利 */
function extras(c: CarShape) {
  const out: THREE.BufferGeometry[] = []
  const w = c.wing
  const both = (f: (s: number) => void) => { f(-1); f(1) }
  if (w.style === 'blade' || w.style === 'lip') {
    const foil = chamfer(w.span * 2, 0.026, w.chord, 0.009)
    foil.rotateX(w.style === 'lip' ? 0.32 : 0.14).translate(0, w.y, w.z)
    out.push(withPart(foil, 1))
    if (w.style === 'blade') {
      both((s) => {
        out.push(withPart(chamfer(0.02, 0.17, w.chord + 0.1, 0.006).translate(s * w.span, w.y - 0.02, w.z), 1))
        out.push(withPart(chamfer(0.026, 0.2, 0.13, 0.006).rotateX(-0.35).translate(s * 0.48, w.y - 0.09, w.z + 0.03), 1))
      })
      out.push(withPart(new THREE.BoxGeometry(w.span * 1.96, 0.012, 0.014).translate(0, w.y - 0.012, w.z - w.chord / 2 - 0.004), 5))
    }
  } else if (w.style === 'fin') {
    const s = new THREE.Shape()
    s.moveTo(0.1, 0); s.lineTo(-1.25, -0.24); s.lineTo(-1.42, 0.16); s.lineTo(-1.1, 0.2)
    const fin = new THREE.ExtrudeGeometry(s, { depth: 0.016, bevelEnabled: true, bevelSize: 0.006, bevelThickness: 0.006, bevelSegments: 1 })
    fin.translate(0, 0, -0.008).rotateY(-Math.PI / 2).translate(0, 0.98, -1.0)
    out.push(withPart(fin, 0))
    both((q) => out.push(withPart(chamfer(0.36, 0.022, w.chord, 0.007).rotateZ(q * 0.12).translate(q * 0.62, w.y, w.z), 1)))
  } else {
    out.push(withPart(chamfer(w.span * 2, 0.03, w.chord, 0.01).rotateX(0.1).translate(0, w.y, w.z), 0))
    out.push(withPart(new THREE.BoxGeometry(0.5, 0.012, 0.012).translate(0, w.y - 0.03, w.z - w.chord / 2 + 0.01), 5))
  }
  // 后视镜：细臂 + 镜壳
  const mz = c.windows[0][0][0] - 0.12, my = c.windows[0][0][1] + 0.03
  both((s) => {
    out.push(withPart(chamfer(0.19, 0.075, 0.1, 0.02).rotateY(s * 0.25).translate(s * 0.99, my + 0.05, mz), 0))
    out.push(withPart(chamfer(0.2, 0.018, 0.04, 0.005).rotateZ(s * 0.18).translate(s * 0.86, my + 0.01, mz), 1))
  })
  const tail = c.side.reduce((m, p) => Math.min(m, p[0]), 9)
  for (const [x, y] of c.exhaust) for (const s of x ? [-1, 1] : [1]) {
    out.push(withPart(new THREE.CylinderGeometry(0.062, 0.056, 0.16, 20, 1, true).rotateX(Math.PI / 2).translate(x * s, y, tail + 0.1), 4))
    out.push(withPart(new THREE.CircleGeometry(0.055, 20).rotateY(Math.PI).translate(x * s, y, tail + 0.12), 2))
  }
  const g = mergeGeometries(out)
  for (const o of out) o.dispose()
  return g
}

/** 车轮：轴沿 x，外侧朝 +x */
function wheel(c: CarShape) {
  const R = c.wheelR, W2 = 0.135, r = R * 0.74
  const out: THREE.BufferGeometry[] = []
  const lathe = (pts: P2[], id: number, seg = 48) => out.push(withPart(new THREE.LatheGeometry(pts.map(([a, b]) => new THREE.Vector2(a, b)), seg).rotateZ(-Math.PI / 2), id))
  lathe([[r, -W2], [R - 0.03, -W2], [R - 0.006, -W2 + 0.03], [R, -0.03], [R - 0.004, 0], [R, 0.03], [R - 0.006, W2 - 0.03], [R - 0.03, W2], [r + 0.012, W2 + 0.004], [r, W2 - 0.01]], 3)
  lathe([[r, W2 - 0.008], [r - 0.012, W2 - 0.004], [r - 0.022, W2 - 0.03], [r - 0.03, -W2]], 4)
  lathe([[r - 0.018, W2 - 0.012], [r - 0.034, W2 - 0.016]], 5)
  lathe([[r * 0.66, -0.01], [r * 0.66, 0.01], [0.05, 0.012]], 2, 32)
  lathe([[0.075, 0.03], [0.07, W2 - 0.03], [0.045, W2 - 0.015], [0, W2 - 0.012]], 4, 24)
  const n = c.spokes
  for (let k = 0; k < n; k++) {
    const twin = n === 5 ? [-0.11, 0.11] : [0]
    for (const o of twin) {
      const s = new THREE.Shape()
      const a = n === 5 ? 0.014 : 0.018, b = n === 5 ? 0.022 : 0.03
      s.moveTo(-a, 0.05); s.lineTo(a, 0.05); s.lineTo(b, r - 0.014); s.lineTo(-b, r - 0.014)
      const g = new THREE.ExtrudeGeometry(s, { depth: 0.022, bevelEnabled: true, bevelSize: 0.005, bevelThickness: 0.006, bevelSegments: 1 })
      // 轮辐从轮心向外略微外凸
      const p = g.attributes.position
      for (let i = 0; i < p.count; i++) { const y = p.getY(i) / r; p.setZ(i, p.getZ(i) + W2 - 0.062 + Math.sin(y * Math.PI) * 0.012 + y * 0.018); p.setX(i, p.getX(i) + o * r * (n === 5 ? y * 0.9 : 0)) }
      g.computeVertexNormals()
      g.rotateZ((k / n) * Math.PI * 2 + (n === 8 ? 0.2 : 0)).rotateY(Math.PI / 2)
      out.push(withPart(g, 4))
    }
  }
  const g = mergeGeometries(out)
  for (const o of out) o.dispose()
  return g
}

const toGeometry = (m: MeshData) => {
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(m.position, 3))
  g.setAttribute('normal', new THREE.BufferAttribute(m.normal, 3))
  g.setAttribute('part', new THREE.BufferAttribute(m.part, 1))
  g.setIndex(new THREE.BufferAttribute(m.index, 1))
  g.computeBoundingSphere()
  return g
}

/** 四台车的几何并行生成，近景和远景各一级细节 */
export async function loadCars(onStep: () => void): Promise<CarAssets[]> {
  return Promise.all(SHAPES.map(async (c, spec) => {
    const worker = new Worker(new URL('./car.worker.ts', import.meta.url), { type: 'module' })
    try {
      const ask = (h: number) => new Promise<MeshData>((ok, no) => {
        const key = String(h)
        const on = (e: MessageEvent<{ key: string; mesh: MeshData }>) => { if (e.data.key === key) { worker.removeEventListener('message', on); ok(e.data.mesh) } }
        worker.addEventListener('message', on)
        worker.addEventListener('error', (e) => no(new Error(e.message || '车身生成失败')), { once: true })
        worker.postMessage({ spec, h, key })
      })
      const [near, far] = await Promise.all([ask(0.022), ask(0.045)])
      onStep()
      return { body: [toGeometry(near), toGeometry(far)], extra: extras(c), wheel: wheel(c), mask: drawMask(c), glow: drawGlow(c) }
    } finally { worker.terminate() }
  }))
}

export function carMaterial(a: CarAssets, transparent = false) {
  return material({
    vertex: PAINT_VERT, fragment: PAINT_FRAG, side: THREE.DoubleSide, transparent,
    // 残影也写深度，动态模糊才能认出它的像素
    depthWrite: true,
    uniforms: {
      tMask: { value: a.mask }, tGlow: { value: a.glow }, uBase: { value: new THREE.Color() }, uFlake: { value: new THREE.Color() }, uGlow: { value: new THREE.Color() },
      uBrake: { value: 0 }, uBoost: { value: 0 }, uCharge: { value: 0 }, uChargeColor: { value: new THREE.Color() }, uWet: { value: 1 }, uAlpha: { value: 1 },
      uLane: { value: new THREE.Vector4() }, uTan: { value: new THREE.Vector3(0, 1, 34) },
    },
  })
}
