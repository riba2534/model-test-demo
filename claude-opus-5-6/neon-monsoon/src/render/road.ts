import * as THREE from 'three'
import type { Track } from '../game/track.ts'
import { PAD_HALF_WIDTH, PAD_LENGTH } from '../game/vehicle.ts'
import { LAYER, material } from './shared.ts'
import type { Baked } from './textures.ts'

export const MAX_CARS = 8

/** 每帧由车辆视图写入：路面据此计算车底阴影、底盘灯、车头灯与尾灯 */
export const carUniforms = {
  uCarPos: { value: Array.from({ length: MAX_CARS }, () => new THREE.Vector4(0, -999, 0, 0)) },
  /** xy = 前向 xz；z = 刹车；w = 推进 */
  uCarDir: { value: Array.from({ length: MAX_CARS }, () => new THREE.Vector4(0, 1, 0, 0)) },
  uCarGlow: { value: Array.from({ length: MAX_CARS }, () => new THREE.Color(0, 0, 0)) },
  /** 上一帧到这一帧的位移，动态模糊用来让车身保持清晰 */
  uCarVel: { value: Array.from({ length: MAX_CARS }, () => new THREE.Vector3()) },
  uCarCount: { value: 0 },
}

/** 沿赛道把一条横截面折线挤出成带状网格。profile 每点为 [横向, 高度]，可随位置变化 */
export function extrude(track: Track, from: number, to: number, step: number, profile: (s: number, half: number) => [number, number][]) {
  const n = Math.max(1, Math.round((to - from) / step))
  const pos: number[] = [], uv: number[] = [], nor: number[] = [], idx: number[] = []
  const count = profile(0, 9).length
  const f = { x: 0, y: 0, z: 0, tx: 0, ty: 0, tz: 1, rx: 1, ry: 0, rz: 0, ux: 0, uy: 1, uz: 0, half: 9, curv: 0 }
  for (let i = 0; i <= n; i++) {
    const s = from + ((to - from) * i) / n
    track.frame(s, f)
    const p = profile(s, f.half)
    let run = 0
    for (let k = 0; k < count; k++) {
      const [a, b] = p[k]
      if (k) run += Math.hypot(a - p[k - 1][0], b - p[k - 1][1])
      pos.push(f.x + f.rx * a + f.ux * b, f.y + f.ry * a + f.uy * b, f.z + f.rz * a + f.uz * b)
      uv.push(run, s)
      // 截面切线转 90 度得到法线，左侧朝外
      const q0 = p[Math.max(0, k - 1)], q1 = p[Math.min(count - 1, k + 1)]
      const dx = q1[0] - q0[0], dy = q1[1] - q0[1], l = Math.hypot(dx, dy) || 1
      const na = -dy / l, nb = dx / l
      nor.push(f.rx * na + f.ux * nb, f.ry * na + f.uy * nb, f.rz * na + f.uz * nb)
      if (i < n && k < count - 1) {
        const o = i * count + k
        idx.push(o, o + 1, o + count, o + 1, o + count + 1, o + count)
      }
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  g.setIndex(idx)
  return g
}

/** 把整圈切成若干段，便于视锥剔除 */
export function segments(track: Track, len: number): [number, number][] {
  const n = Math.max(1, Math.round(track.length / len))
  return Array.from({ length: n }, (_, i) => [(i * track.length) / n, ((i + 1) * track.length) / n])
}

const VERT = /* glsl */ `
varying vec3 vW, vN; varying vec2 vUv;
void main() {
  vUv = uv; vN = normal;
  vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`

/** 湿面通用：屏幕空间反射，落空时退回环境探针 */
export const REFLECT = /* glsl */ `
uniform mat4 uProj;
vec3 sceneAt(vec2 uv, float lod) {
  // 纵向多取几点，得到湿地面特有的竖向拉丝
  float k = exp2(lod) * 1.6 / uRes.y * 2.0;
  vec3 c = textureLod(uScene, uv, lod).rgb * .34;
  c += textureLod(uScene, uv + vec2(0.0, k), lod).rgb * .2 + textureLod(uScene, uv - vec2(0.0, k), lod).rgb * .2;
  c += textureLod(uScene, uv + vec2(0.0, k * 2.4), lod).rgb * .13 + textureLod(uScene, uv - vec2(0.0, k * 2.4), lod).rgb * .13;
  return c;
}
vec3 reflectWet(vec3 wp, vec3 n, vec3 v, float rough) {
  vec3 r = reflect(-v, n); r.y = abs(r.y) + .004;
  vec3 far = probe(normalize(r), sat(rough * .75 + .16));
#if SSR_STEPS > 0
  vec3 vp = (viewMatrix * vec4(wp, 1.0)).xyz, vr = normalize((viewMatrix * vec4(r, 0.0)).xyz);
  float j = ign(gl_FragCoord.xy), dt = .2, t = .12 + dt * j, grow = pow(210.0, 1.0 / float(SSR_STEPS));
  vec2 uv = vec2(0.0); float hit = 0.0, prev = 0.0;
  for (int i = 0; i < SSR_STEPS; i++) {
    vec3 p = vp + vr * t;
    vec4 c = uProj * vec4(p, 1.0);
    if (c.w <= 0.05) break;
    vec2 q = c.xy / c.w * .5 + .5;
    if (q.x < 0.0 || q.x > 1.0 || q.y < 0.0 || q.y > 1.0) break;
    float z = textureLod(uScene, q, 0.0).a, diff = -p.z - z;
    if (diff > 0.0 && diff < dt * 1.5 + .45) {
      float a = prev, b = t;
      for (int k = 0; k < 5; k++) {
        float m = (a + b) * .5; vec3 pm = vp + vr * m; vec4 cm = uProj * vec4(pm, 1.0); vec2 qm = cm.xy / cm.w * .5 + .5;
        if (-pm.z > textureLod(uScene, qm, 0.0).a) { b = m; q = qm; } else a = m;
      }
      uv = q; t = b; hit = 1.0; break;
    }
    prev = t; dt *= grow; t += dt;
  }
  if (hit < .5) {
    // 没撞到东西但方向仍在屏内：直接取远景
    vec4 c = uProj * vec4(vp + vr * 900.0, 1.0);
    vec2 q = c.xy / max(c.w, .01) * .5 + .5;
    if (c.w > 0.0 && q.x > 0.0 && q.x < 1.0 && q.y > 0.0 && q.y < 1.0 && textureLod(uScene, q, 0.0).a > 50.0) { uv = q; t = 200.0; hit = 1.0; }
  }
  if (hit > .5) {
    float fade = smoothstep(0.0, .07, uv.x) * smoothstep(1.0, .93, uv.x) * smoothstep(1.0, .86, uv.y) * smoothstep(0.0, .04, uv.y);
    // 反射锥角与粗糙度平方成正比；除以总光程换算成屏幕半径
    float cone = rough * rough * t / max(1.0, -vp.z + t);
    float lod = clamp(log2(1.0 + cone * uRes.y * .42), 0.0, min(6.0, uSceneMip - 2.0));
    far = mix(far, sceneAt(uv, lod), fade);
  }
#endif
  return far;
}
// 雨滴涟漪：若干层随机格子里扩散的圆环，返回法线扰动
vec2 ripples(vec2 p) {
  vec2 n = vec2(0.0);
  for (int k = 0; k < 3; k++) {
    vec2 q = p * (1.5 + float(k) * .7) + float(k) * 13.7, id = floor(q), f = fract(q) - .5;
    float h = hash21(id + float(k) * 7.0), t = fract(uTime * (1.1 + h * .7) + h * 9.0);
    vec2 c = f - (hash22(id + 4.0) - .5) * .5; float d = length(c);
    float w = sin((d - t * .5) * 46.0) * smoothstep(.09, 0.0, abs(d - t * .5)) * (1.0 - t) * (1.0 - t);
    n += c / max(d, 1e-3) * w;
  }
  return n * uRain;
}
// 与 game/race.ts 的 puddleAt 同一公式，看得见的水洼就是物理里的水洼
float puddleMask(vec2 p, float amount) {
  float w = sin(p.x * .071 + sin(p.y * .043) * 1.7) * sin(p.y * .083 + sin(p.x * .057) * 1.9);
  return smoothstep(0.0, .16, w - (.62 - amount * .2));
}
`

const ROAD_FRAG = /* glsl */ `
varying vec3 vW, vN; varying vec2 vUv;
uniform sampler2D tAsphalt;
uniform float uPuddle, uLength;
uniform vec4 uPads[4];
uniform vec4 uTunnel[2];
uniform vec4 uCarPos[${MAX_CARS}], uCarDir[${MAX_CARS}];
uniform vec3 uCarGlow[${MAX_CARS}];
uniform int uCarCount;
varying float vHalf;
${REFLECT}
float along(float a, float b) { float d = mod(b - a, uLength); return d > uLength * .5 ? d - uLength : d; }
float aa(float d, float w) { return 1.0 - smoothstep(0.0, w, d); }
void main() {
  vec3 N = normalize(vN), V = normalize(cameraPosition - vW);
  float s = vUv.y, t = vUv.x - vHalf, dist = length(cameraPosition - vW);
  vec3 T = normalize(cross(N, vec3(1, 0, 0))), B = cross(N, T);
  float dry = 0.0;
  for (int i = 0; i < 2; i++) dry = max(dry, smoothstep(-14.0, 6.0, s - uTunnel[i].x) * smoothstep(14.0, -6.0, s - uTunnel[i].y));

  vec4 a1 = texture2D(tAsphalt, vW.xz * .42), a2 = texture2D(tAsphalt, vW.zx * .131 + .4);
  vec4 big = texture2D(uNoise, vW.xz * .013), mid = texture2D(uNoise, vW.xz * .11);
  // 水面先漫过骨料间的低处，边缘就不会是一条硬线
  float grain = mix(a1.a, .5, smoothstep(12.0, 45.0, dist));
  float pud = sat(puddleMask(vW.xz, uPuddle) * 1.7 - grain * .5 - mid.r * .25) * (1.0 - dry);
  // 车辙里常年积一层薄水
  float rut = exp(-pow((abs(abs(t) - 3.6) - .85) * 1.7, 2.0));
  float film = sat(uRain * .74 + rut * .3 + (big.r - .5) * 1.1) * (1.0 - dry * .3);

  float tone = mix(.022, .046, a1.b) * mix(.75, 1.2, a2.b) * mix(.75, 1.25, big.r);
  vec3 alb = vec3(tone) * vec3(.96, 1.0, 1.06);
  // 补丁与接缝
  float seam = aa(abs(abs(t) - 3.62), fwidth(t) + .02) * .5 + aa(abs(fract(s / 24.0) - .5) * 24.0, fwidth(s) + .03) * .35;
  alb *= 1.0 - seam * .55 * (1.0 - smoothstep(60.0, 140.0, dist));
  // 标线
  float wear = smoothstep(.2, .55, mid.r * .7 + a1.b * .5), fw = fwidth(t);
  float edge = aa(abs(abs(t) - (vHalf - 1.15)) - .09, fw + .01);
  float dash = aa(abs(abs(t) - vHalf / 3.0) - .075, fw + .01) * smoothstep(.02, .0, abs(fract(s / 12.0) - .5) - .2);
  float paint = (edge + dash) * wear;
  // 起跑线
  float ss = along(0.0, s), start = step(abs(ss), 1.6) * step(abs(t), vHalf - .8);
  float chk = step(.5, fract((floor(t / .8) + floor(ss / .8)) * .5));
  paint = mix(paint, chk * (.5 + .5 * wear), start);
  alb = mix(alb, vec3(.5, .52, .55), sat(paint) * .85);

  vec2 nx = (a1.rg - .5) * 1.5 + (a2.rg - .5) * .8;
  nx *= mix(.8, .13, film) * (1.0 - pud) / (1.0 + dist * .03);
  vec2 rip = ripples(vW.xz) * mix(.10, .24, pud) * (1.0 - dry) / (1.0 + dist * .06);
  vec2 wave = (texture2D(uNoise, vW.xz * .06 + uTime * .018).ra - texture2D(uNoise, vW.xz * .06 - uTime * .014).ar) * .035 * pud;
  vec3 n = normalize(N + T * (nx.y + rip.y + wave.y) + B * (nx.x + rip.x + wave.x));
  float rough = mix(mix(.5, .13, film) * mix(1.12, .9, a1.a), .03, pud);

  vec3 amb = ambient(vW, N) * (1.0 - dry * .3);
  vec3 col = alb * amb * 2.2;
  float NoV = sat(dot(n, V)), F = .03 + .97 * pow(1.0 - NoV, 5.0);
  F = max(F, .095 * film) * mix(.42, 1.0, max(film, pud));

  // 车：遮蔽、底盘灯、车头灯、尾灯
  float occ = 1.0; vec3 add = vec3(0.0);
  for (int i = 0; i < ${MAX_CARS}; i++) {
    if (i >= uCarCount) break;
    vec3 d = vW - uCarPos[i].xyz;
    if (dot(d, d) > 3600.0) continue;
    vec2 fwd = uCarDir[i].xy, side = vec2(-fwd.y, fwd.x);
    float z = dot(d.xz, fwd), x = dot(d.xz, side), lift = max(0.0, -d.y);
    if (abs(d.y) > 7.0) continue;
    vec2 q = abs(vec2(x, z)) - vec2(.78, 1.95);
    float box = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0);
    float soft = .42 + lift * .8;
    occ *= 1.0 - .93 * smoothstep(soft, -.25, box) / (1.0 + lift * .7);
    float glow = exp(-max(box + .12, 0.0) * 1.9) / (1.0 + lift);
    add += uCarGlow[i] * glow * (1.0 + uBeat * .5) * (.12 + .9 * smoothstep(-.35, .15, box));
    // 近光灯：两束光在前方铺开
    float zz = z - 2.1;
    if (zz > 0.0) {
      float spread = .55 + zz * .24;
      float beam = exp(-pow((abs(x) - .62) / spread, 2.0)) * smoothstep(0.0, 3.0, zz) * exp(-zz * .055);
      beam *= .7 + .6 * texture2D(uNoise, vec2(x * .06, zz * .012)).r;
      add += vec3(.78, .9, 1.0) * beam * uCarPos[i].w * .95;
    }
    float rz = -z - 2.1;
    if (rz > -.4) {
      float tail = exp(-abs(x) * .9) * exp(-max(rz, 0.0) * .62) * smoothstep(-.4, .2, rz);
      add += (vec3(1.0, .03, .03) * (.22 + uCarDir[i].z * 1.5) + uCarGlow[i] * uCarDir[i].w * 1.6) * tail;
    }
  }
  col += alb * add * 5.0;
  col *= occ;

  vec3 refl = reflectWet(vW, n, V, rough);
  // 灯光在粗糙湿面上的宽高光
  refl += localLight(vW, vec3(0)) * (.35 + .3 * a1.b) * rough;
  col += refl * F * mix(.5, 1.0, occ) * 1.9;
  col += add * F * .5;

  // 充能带：流动箭头
  for (int i = 0; i < 4; i++) {
    float ds = along(uPads[i].x, s), dt = t - uPads[i].y;
    if (uPads[i].z > .5 && ds > 0.0 && ds < ${PAD_LENGTH.toFixed(1)} && abs(dt) < ${PAD_HALF_WIDTH.toFixed(1)}) {
      float u = abs(dt) / ${PAD_HALF_WIDTH.toFixed(1)};
      float ch = fract(ds / 2.6 + u * .62 - uTime * 2.6);
      float a = smoothstep(.0, .06, ch) * smoothstep(.5, .4, ch) * smoothstep(1.0, .94, u);
      float rim = smoothstep(.9, .97, u) + smoothstep(.35, .0, min(ds, ${PAD_LENGTH.toFixed(1)} - ds));
      float led = .55 + .45 * step(.3, fract(ds * 7.0)) * step(.3, fract(dt * 7.0));
      col += mix(uNeonB, vec3(1.0), .15) * (a * 2.6 * led + rim * 2.0) * (.8 + uBeat * .7);
    }
  }
  gl_FragColor = vec4(applyFog(max(col, 0.0), vW), 1.0);
}`

const BARRIER_FRAG = /* glsl */ `
varying vec3 vW, vN; varying vec2 vUv; varying float vCurv;
uniform sampler2D tPanel; uniform vec3 uStrip; uniform float uSide;
void main() {
  vec3 N = normalize(vN), V = normalize(cameraPosition - vW);
  if (dot(N, V) < 0.0) N = -N;
  float h = vUv.x, s = vUv.y;
  vec4 p = texture2D(tPanel, vec2(s * .25, h * .5));
  float seam = smoothstep(.03, .0, abs(fract(s / 4.0) - .5) * 4.0 - .015);
  vec3 alb = mix(vec3(.075, .08, .09), vec3(.03), p.b * .9) * (1.0 - p.a * .45) * (1.0 - seam * .8);
  // 急弯外侧：指向箭头灯板
  float bend = smoothstep(.006, .011, vCurv * -uSide);
  float haz = step(.5, fract((s + h * 1.2) / 1.6)) * smoothstep(.28, .32, h) * smoothstep(.62, .58, h);
  vec3 col = alb * ambient(vW, N) * 2.2;
  vec3 R = reflect(-V, N);
  float F = .05 + .6 * pow(1.0 - sat(dot(N, V)), 5.0);
  col += probe(R, .42 + p.b * .25) * F * (1.0 - seam);
  float strip = smoothstep(.86, .9, h) * smoothstep(1.03, .99, h);
  float run = pow(sat(sin(s * .06 - uTime * 5.0) * .5 + .5), 8.0);
  vec3 lamp = uStrip * (1.5 + run * 2.6 + uBeat * 1.7);
  col = mix(col, lamp, strip);
  float cell = fract(s / 3.2);
  float arrow = fract(cell + abs(h - .45) * 1.1 - uTime * 1.1);
  float on = smoothstep(.0, .05, arrow) * smoothstep(.36, .3, arrow) * smoothstep(.14, .18, h) * smoothstep(.76, .72, h);
  col += bend * on * mix(vec3(1.0, .62, .12), uStrip, .15) * (2.0 + uBeat * 1.6);
  col += (1.0 - bend) * haz * vec3(.05, .032, .004) * ambient(vW, N) * 4.0;
  gl_FragColor = vec4(applyFog(col, vW), 1.0);
}`

const TUNNEL_FRAG = /* glsl */ `
varying vec3 vW, vN; varying vec2 vUv;
uniform sampler2D tPanel; uniform float uArc;
void main() {
  vec3 N = normalize(vN), V = normalize(cameraPosition - vW);
  if (dot(N, V) < 0.0) N = -N;
  float u = vUv.x / uArc, s = vUv.y;
  vec4 p = texture2D(tPanel, vec2(s * .16, vUv.x * .16));
  float rib = smoothstep(.34, .3, abs(fract(s / 9.0) - .5) * 9.0);
  float tile = smoothstep(.05, .0, abs(fract(vUv.x / 1.5) - .5) * 1.5) + smoothstep(.05, .0, abs(fract(s / 3.0) - .5) * 3.0);
  vec3 alb = vec3(.09, .1, .115) * (1.0 - p.a * .5) * (1.0 - tile * .5) * (1.0 - rib * .6);
  float side = abs(u - .5) * 2.0;
  // 两条纵向灯带 + 每 9 米一圈肋灯，随拍点推进
  float line = smoothstep(.012, .006, abs(side - .52));
  float wave = pow(sat(sin(s * .11 - uTime * 9.0) * .5 + .5), 6.0);
  float ring = smoothstep(.16 + fwidth(s), .1, abs(fract(s / 9.0) - .5) * 9.0) * smoothstep(.98, .9, side);
  vec3 hue = mix(uNeonB, uNeonA, step(.5, fract(floor(s / 9.0) * .25)));
  vec3 lit = vec3(.85, .93, 1.0) * line * 5.0 + hue * ring * (1.4 + wave * 5.0 + uBeat * 1.6);
  float near = exp(-abs(side - .52) * 5.0);
  vec3 col = alb * (vec3(.6, .68, .78) * near * 1.5 + hue * (.35 + wave * .7) + .06);
  float F = .05 + .75 * pow(1.0 - sat(dot(N, V)), 5.0);
  col += probe(reflect(-V, N), .3 + p.b * .3) * F * .8;
  gl_FragColor = vec4(applyFog(col + lit, vW), 1.0);
}`

const SIDEWALK_FRAG = /* glsl */ `
varying vec3 vW, vN; varying vec2 vUv;
uniform sampler2D tPanel; uniform float uPuddle;
${REFLECT}
void main() {
  vec3 N = normalize(vN), V = normalize(cameraPosition - vW);
  if (dot(N, V) < 0.0) N = -N;
  vec2 g = abs(fract(vW.xz / 1.2) - .5) * 1.2; float seam = smoothstep(.03, .0, min(.6 - g.x, .6 - g.y));
  vec4 p = texture2D(tPanel, vW.xz * .2);
  float tone = hash21(floor(vW.xz / 1.2)), pud = puddleMask(vW.xz * 1.7 + 40.0, uPuddle * .7) * .7 * step(.8, N.y);
  vec3 alb = vec3(.05, .052, .058) * (.7 + .5 * tone) * (1.0 - seam * .6) * (1.0 - p.b * .35);
  vec3 col = alb * ambient(vW, N) * 2.4;
  vec2 rip = ripples(vW.xz) * .16 * pud;
  vec3 n = normalize(N + vec3((p.r - .5) * .3, 0.0, (p.g - .5) * .3) * (1.0 - pud) + vec3(rip.x, 0.0, rip.y));
  float F = .03 + .97 * pow(1.0 - sat(dot(n, V)), 5.0);
  col += reflectWet(vW, n, V, mix(.38, .05, pud)) * F * mix(.6, 1.2, pud) * step(.5, N.y);
  gl_FragColor = vec4(applyFog(col, vW), 1.0);
}`

const TUNNEL_R = 11.5

export class RoadView {
  readonly group = new THREE.Group()
  private readonly proj = { value: new THREE.Matrix4() }
  private readonly wetMats: THREE.ShaderMaterial[] = []
  private readonly disposables: { dispose(): void }[] = []

  private ssr: number

  constructor(track: Track, tex: Baked, ssrSteps: number) {
    this.ssr = ssrSteps
    const theme = track.def.theme
    const L = track.length
    const tun = [0, 1].map((i) => {
      const r = track.def.tunnels[i]
      return r ? new THREE.Vector4(r[0] * L, r[1] * L, 0, 0) : new THREE.Vector4(-9999, -9999, 0, 0)
    })
    const pads = [0, 1, 2, 3].map((i) => {
      const b = track.def.boosts[i]
      return b ? new THREE.Vector4(b.u * L, b.t, 1, 0) : new THREE.Vector4()
    })
    const wet = (vertex: string, fragment: string, uniforms: Record<string, THREE.IUniform>) => {
      const m = material({ vertex, fragment, uniforms: { ...uniforms, uProj: this.proj }, defines: { SSR_STEPS: ssrSteps }, side: THREE.DoubleSide })
      this.wetMats.push(m)
      return m
    }
    const road = wet(
      VERT.replace('varying vec2 vUv;', 'varying vec2 vUv; varying float vHalf; attribute float half_;').replace('vUv = uv;', 'vUv = uv; vHalf = half_;'),
      ROAD_FRAG,
      { tAsphalt: { value: tex.asphalt }, uPuddle: { value: theme.puddle }, uLength: { value: L }, uPads: { value: pads }, uTunnel: { value: tun }, ...carUniforms })
    const probeRoad = material({
      vertex: VERT, side: THREE.DoubleSide,
      fragment: `varying vec3 vW, vN; varying vec2 vUv; void main() { gl_FragColor = vec4(applyFog(vec3(.03) * ambient(vW, normalize(vN)) * 2.0 + localLight(vW, vec3(0)) * .05, vW), 1.0); }`,
    })
    const strip = (c: string) => ({ value: new THREE.Color(c) })
    const barrierVert = VERT.replace('varying vec2 vUv;', 'varying vec2 vUv; varying float vCurv; attribute float curv;').replace('vUv = uv;', 'vUv = uv; vCurv = curv;')
    const barrier = [-1, 1].map((side) => material({
      vertex: barrierVert, fragment: BARRIER_FRAG, side: THREE.DoubleSide,
      uniforms: { tPanel: { value: tex.panel }, uStrip: strip(theme.neon[side < 0 ? 0 : 1]), uSide: { value: side } },
    }))
    const walk = wet(VERT, SIDEWALK_FRAG, { tPanel: { value: tex.panel }, uPuddle: { value: theme.puddle } })
    const under = material({
      vertex: VERT, side: THREE.DoubleSide, uniforms: { tPanel: { value: tex.panel } },
      fragment: /* glsl */ `varying vec3 vW, vN; varying vec2 vUv; uniform sampler2D tPanel;
        void main() { vec3 N = normalize(vN); vec4 p = texture2D(tPanel, vW.xz * .1 + vW.y * .1);
          float beam = smoothstep(.5, .4, abs(fract(vUv.y / 12.0) - .5) * 12.0);
          vec3 c = vec3(.06) * (1.0 - p.a * .5) * (1.0 - beam * .4) * ambient(vW, N) * 2.2;
          gl_FragColor = vec4(applyFog(c, vW), 1.0); }`,
    })
    this.disposables.push(road, probeRoad, ...barrier, walk, under)

    for (const [a, b] of segments(track, 150)) {
      const g = extrude(track, a, b, 2, (_s, h) => [[-h, 0], [-h / 2, 0], [0, 0], [h / 2, 0], [h, 0]])
      const rows = g.attributes.position.count / 5
      const half = new Float32Array(rows * 5)
      for (let i = 0; i < rows; i++) half.fill(track.at(track.half, a + ((b - a) * i) / (rows - 1)), i * 5, i * 5 + 5)
      g.setAttribute('half_', new THREE.BufferAttribute(half, 1))
      this.add(g, road, LAYER.wet)
      this.add(g, probeRoad, LAYER.probeOnly)
      for (const side of [-1, 1]) {
        const bg = extrude(track, a, b, 2.5, (_s, h) => {
          const e = h * side, o = side
          return [[e, 0], [e, 0.3], [e + o * 0.12, 0.85], [e + o * 0.14, 1.0], [e + o * 0.34, 1.0], [e + o * 0.4, 0]]
        })
        const n6 = bg.attributes.position.count / 6
        const curv = new Float32Array(n6 * 6)
        for (let i = 0; i < n6; i++) curv.fill(track.at(track.curv, a + ((b - a) * i) / (n6 - 1)), i * 6, i * 6 + 6)
        bg.setAttribute('curv', new THREE.BufferAttribute(curv, 1))
        this.add(bg, barrier[side < 0 ? 0 : 1], LAYER.solid)
        const low = track.at(track.py, (a + b) / 2) < 7.5
        if (low) {
          this.add(extrude(track, a, b, 3, (_s, h) => {
            const e = (h + 0.4) * side, o = side
            return [[e, 0.16], [e + o * 6.4, 0.22], [e + o * 6.45, -0.5]]
          }), walk, LAYER.wet)
        }
      }
      this.add(extrude(track, a, b, 5, (_s, h) => [[-h - 0.4, 0], [-h - 0.3, -0.9], [-h * 0.45, -2], [h * 0.45, -2], [h + 0.3, -0.9], [h + 0.4, 0]]), under, LAYER.solid)
    }

    const arcPts = 40
    for (const [u0, u1] of track.def.tunnels) {
      const m = material({ vertex: VERT, fragment: TUNNEL_FRAG, side: THREE.DoubleSide, uniforms: { tPanel: { value: tex.panel }, uArc: { value: 1 } } })
      this.disposables.push(m)
      const shape = (h: number, grow: number): [number, number][] => Array.from({ length: arcPts + 1 }, (_, k) => {
        const an = Math.PI * (1 - k / arcPts)
        const c = Math.cos(an), s = Math.sin(an)
        // 超椭圆拱，侧壁更直
        return [Math.sign(c) * Math.abs(c) ** 0.7 * (h + 0.4 + grow), s ** 0.8 * (TUNNEL_R - 2.5 + grow)]
      })
      const n = Math.ceil(((u1 - u0) * L) / 90)
      let arc = 0
      const probe = shape(9.5, 0)
      for (let k = 1; k < probe.length; k++) arc += Math.hypot(probe[k][0] - probe[k - 1][0], probe[k][1] - probe[k - 1][1])
      m.uniforms.uArc.value = arc
      for (let i = 0; i < n; i++) {
        const a = (u0 + ((u1 - u0) * i) / n) * L, b = (u0 + ((u1 - u0) * (i + 1)) / n) * L
        this.add(extrude(track, a, b, 2.5, (_s, h) => shape(h, 0)), m, LAYER.solid)
        this.add(extrude(track, a, b, 5, (_s, h) => shape(h, 1.4)), under, LAYER.solid)
      }
      for (const s of [u0 * L, u1 * L]) {
        // 洞口环形端面
        const g = extrude(track, s - 0.4, s + 0.4, 0.8, (_s, h) => shape(h, 0))
        const f = extrude(track, s - 0.4, s + 0.4, 0.8, (_s, h) => shape(h, 1.4))
        const P = g.attributes.position, Q = f.attributes.position
        const pos: number[] = [], nor: number[] = [], uv: number[] = [], idx: number[] = []
        for (let k = 0; k <= arcPts; k++) {
          pos.push(P.getX(k), P.getY(k), P.getZ(k), Q.getX(k), Q.getY(k), Q.getZ(k))
          nor.push(0, 0.3, 0.9, 0, 0.3, 0.9)
          uv.push((k / arcPts) * arc, 4.5, (k / arcPts) * arc, 4.6)
          if (k < arcPts) idx.push(k * 2, k * 2 + 1, k * 2 + 2, k * 2 + 1, k * 2 + 3, k * 2 + 2)
        }
        const cap = new THREE.BufferGeometry()
        cap.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
        cap.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3))
        cap.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
        cap.setIndex(idx)
        this.add(cap, m, LAYER.solid)
        g.dispose(); f.dispose()
      }
    }
  }

  private add(g: THREE.BufferGeometry, m: THREE.Material, layer: number) {
    const mesh = new THREE.Mesh(g, m)
    mesh.layers.set(layer)
    mesh.matrixAutoUpdate = false
    this.group.add(mesh)
    this.disposables.push(g)
  }

  /** 给地标用的水面：与路面共用反射代码，随画质一起切换反射步数。返回材质与几何的释放句柄 */
  addWet(g: THREE.BufferGeometry, fragment: string, group: THREE.Group) {
    const m = material({ vertex: VERT, fragment, uniforms: { uProj: this.proj }, defines: { SSR_STEPS: this.ssr } })
    this.wetMats.push(m)
    const mesh = new THREE.Mesh(g, m)
    mesh.layers.set(LAYER.wet)
    group.add(mesh)
    return { dispose: () => { g.dispose(); m.dispose() } }
  }

  update(camera: THREE.PerspectiveCamera) { this.proj.value.copy(camera.projectionMatrix) }

  setSsr(steps: number) {
    this.ssr = steps
    for (const m of this.wetMats) { m.defines.SSR_STEPS = steps; m.needsUpdate = true }
  }

  dispose() { for (const d of this.disposables) d.dispose() }
}
