import * as THREE from 'three'
import { rng } from '../game/math.ts'
import { newFrame, type Track } from '../game/track.ts'
import { LAYER, LightMap, material, shared } from './shared.ts'
import { drawAtlas, HORIZONTAL, POSTER, signColor, VERTICAL, type SignRect } from './signs.ts'
import { kitMaterial } from './kit.ts'
import type { Site } from './landmarks.ts'
import type { Baked } from './textures.ts'
import { FLAT_TOP, towerGeometry, TOWER_SHAPES, type TowerShape } from './towers.ts'
import { propKinds } from './props.ts'

/** 路灯间距，左右交替；车漆的灯光倒影按同一间距计算 */
export const LAMP_GAP = 34
const UP = new THREE.Vector3(0, 1, 0)

interface Item { m: THREE.Matrix4; a: [number, number, number, number]; b: [number, number, number, number] }

/** 按空间格子分批的实例集合，构建完一次性转成 InstancedMesh */
class Batch {
  private readonly cells = new Map<string, Item[]>()
  private readonly geo: THREE.BufferGeometry
  readonly mat: THREE.Material
  private readonly layer: number
  private readonly cell: number
  constructor(geo: THREE.BufferGeometry, mat: THREE.Material, layer: number, cell = 180) { this.geo = geo; this.mat = mat; this.layer = layer; this.cell = cell }
  add(m: THREE.Matrix4, a: Item['a'], b: Item['b'] = [0, 0, 0, 0]) {
    const k = `${Math.floor(m.elements[12] / this.cell)},${Math.floor(m.elements[14] / this.cell)}`
    let list = this.cells.get(k)
    if (!list) this.cells.set(k, (list = []))
    list.push({ m: m.clone(), a, b })
  }
  build(group: THREE.Group, trash: { dispose(): void }[]) {
    trash.push(this.geo, this.mat)
    for (const list of this.cells.values()) {
      const g = this.geo.clone()
      const mesh = new THREE.InstancedMesh(g, this.mat, list.length)
      const a = new Float32Array(list.length * 4), b = new Float32Array(list.length * 4)
      list.forEach((it, i) => { mesh.setMatrixAt(i, it.m); a.set(it.a, i * 4); b.set(it.b, i * 4) })
      g.setAttribute('aA', new THREE.InstancedBufferAttribute(a, 4))
      g.setAttribute('aB', new THREE.InstancedBufferAttribute(b, 4))
      mesh.computeBoundingSphere()
      mesh.layers.set(this.layer)
      mesh.matrixAutoUpdate = false
      group.add(mesh)
      trash.push(g, mesh)
    }
  }
}

const BOX_VERT = /* glsl */ `
attribute vec4 aA, aB;
varying vec3 vW, vL, vVo; varying vec2 vUv; flat varying vec3 vN, vS; flat varying vec4 vA, vB;
void main() {
  vA = aA; vB = aB; vUv = uv;
  mat3 m = mat3(instanceMatrix);
  vS = vec3(length(m[0]), length(m[1]), length(m[2]));
  vL = position * vS;
  mat3 rot = mat3(m[0] / vS.x, m[1] / vS.y, m[2] / vS.z);
  vN = normal;
  vec4 w = instanceMatrix * vec4(position, 1.0); vW = w.xyz;
  vVo = transpose(rot) * (w.xyz - cameraPosition);
  gl_Position = projectionMatrix * viewMatrix * w;
}`

/** 楼面顶点：把世界坐标换算成面内坐标与面内视线，轮廓是方是圆、有没有扭转都一样处理 */
const FACADE_VERT = /* glsl */ `
attribute vec4 aA, aB, aFace;
varying vec3 vW, vR, vT; varying vec2 vP; flat varying vec3 vS; flat varying vec4 vA, vB; flat varying vec2 vF; varying float vWid;
void main() {
  vA = aA; vB = aB; vF = aFace.zw;
  mat3 m = mat3(instanceMatrix);
  vS = vec3(length(m[0]), length(m[1]), length(m[2]));
  vec3 t = m * vec3(aFace.x, 0.0, aFace.y);
  vWid = length(t); vT = t / vWid;
  vP = vec2(uv.x * vWid, uv.y * vS.y);
  vec4 w = instanceMatrix * vec4(position, 1.0); vW = w.xyz;
  vec3 d = w.xyz - cameraPosition, N = cross(vT, vec3(0.0, 1.0, 0.0));
  vR = vec3(dot(d, vT), d.y, -dot(d, N));
  gl_Position = projectionMatrix * viewMatrix * w;
}`

/** 楼面：窗格 + 室内视差（在虚拟房间里做射线求交），远处按像素密度淡出成平均亮度 */
const FACADE_FRAG = /* glsl */ `
varying vec3 vW, vR, vT; varying vec2 vP; flat varying vec3 vS; flat varying vec4 vA, vB; flat varying vec2 vF; varying float vWid;
uniform sampler2D tPanel; uniform float uWarm;
// aA: 种子, 样式, 亮窗率, 底高  aB: 霓虹色 rgb, 描边强度
void main() {
  float seed = vA.x, style = vA.y;
  bool top = vF.x < -.5;
  vec2 p = top ? vW.xz : vP;
  float width = vWid;
  vec3 V = normalize(cameraPosition - vW);
  vec4 tx = texture2D(tPanel, p * .09 + seed), tx2 = texture2D(tPanel, p * .021 + seed * 3.1);
  float fid = vF.x * 3.7;

  vec2 cell = style < .5 ? vec2(3.4, 3.2) : style < 1.5 ? vec2(2.6, 3.8) : style < 2.5 ? vec2(1.7, 4.4) : vec2(5.2, 4.6);
  cell.x = width / max(1.0, floor(width / cell.x + .5));
  vec2 g = p / cell, id = floor(g), f = fract(g), fw = fwidth(g);
  vec2 lo = style < .5 ? vec2(.16, .28) : style < 1.5 ? vec2(.03, .2) : style < 2.5 ? vec2(.3, .06) : vec2(.05, .1);
  vec2 hi = style < .5 ? vec2(.84, .86) : style < 1.5 ? vec2(.97, .97) : style < 2.5 ? vec2(.7, .94) : vec2(.95, .8);
  vec2 aa = max(fw, .012);
  vec2 wm = smoothstep(lo - aa, lo + aa, f) * (1.0 - smoothstep(hi - aa, hi + aa, f));
  float win = top ? 0.0 : wm.x * wm.y;
  float far = smoothstep(.35, 1.1, max(fw.x, fw.y));

  float r1 = hash21(id + seed * 91.0 + fid), r2 = hash21(id.yx + seed * 37.0 + fid + 3.0), floorOn = hash21(vec2(id.y, seed * 17.0));
  float on = step(1.0 - vA.z * (.5 + floorOn), r1);
  vec3 warm = mix(vec3(1.0, .62, .28), vec3(1.0, .83, .6), r2), cool = mix(vec3(.5, .78, 1.0), vec3(.75, .92, 1.0), r2);
  vec3 room = r2 > uWarm ? cool : warm;
  if (r2 > .93) room = mix(uNeonA, uNeonB, step(.965, r2));
  float power = on * mix(.35, 1.5, fract(r1 * 17.0)) * (r1 > .985 ? .6 + .4 * step(.2, fract(uTime * 3.0 + r2 * 9.0)) : 1.0);

  // 室内视差
  vec3 ray = vR;
  ray.z = max(ray.z, .05);
  ray = normalize(ray);
  vec3 sz = vec3(cell, 4.5), o = vec3(f * cell, 0.0);
  vec3 tt = (step(0.0, ray) * sz - o) / (ray + vec3(1e-5));
  float tm = min(tt.x, min(tt.y, tt.z));
  vec3 q = (o + ray * tm) / sz;
  float lamp = exp(-length((q - vec3(.5, .96, .45)) * vec3(1.6, 1.2, 1.4)) * 2.0);
  bool back = tt.z <= tt.x && tt.z <= tt.y, slab = !back && tt.y <= tt.x;
  vec3 wall = back ? vec3(.8) * (.75 + .25 * step(.5, hash21(floor(q.xy * vec2(5.0, 3.0)) + id))) : slab ? (ray.y > 0.0 ? vec3(1.1) + 5.0 * step(abs(q.x - .5), .06) * step(.2, q.z) * step(q.z, .8) : vec3(.3)) : vec3(.62);
  // 家具与人影的剪影
  float sil = step(q.y, .18 + .28 * hash21(vec2(floor(q.x * 4.0), id.x + id.y * 7.0))) * step(.5, q.z);
  wall *= 1.0 - sil * .75;
  float curtain = step(.6, r2) * step(abs(f.x - .5), .5) * step(lo.y + (hi.y - lo.y) * (1.0 - fract(r2 * 13.0) * .7), f.y);
  vec3 inside = room * mix(wall * (.14 + 1.5 * lamp), vec3(.3) * (.7 + .3 * sin(f.x * cell.x * 26.0)), curtain) * power;
  // 窗框与中梃
  vec2 wuv = (f - lo) / (hi - lo);
  float frame = max(smoothstep(.04, .025, min(min(wuv.x, 1.0 - wuv.x), min(wuv.y, 1.0 - wuv.y))), smoothstep(.022, .012, abs(wuv.x - .5)) * step(style, 1.5));
  inside *= 1.0 - frame * .92;
  vec3 avg = room * power * .42 * (hi.x - lo.x) * (hi.y - lo.y) * 1.6;

  // 墙体
  vec3 base = style < .5 ? vec3(.085, .08, .082) : style < 1.5 ? vec3(.03, .035, .045) : style < 2.5 ? vec3(.022, .022, .03) : vec3(.06, .052, .048);
  base *= .7 + .6 * hash11(seed * 7.7);
  float ledge = smoothstep(.06, .0, f.y) * (style < 1.0 ? 1.0 : .4), rib = smoothstep(.05, .0, min(f.x, 1.0 - f.x)) * step(style, 1.5);
  vec3 alb = base * (1.0 - tx.a * .55) * (.75 + .5 * tx2.b) * (1.0 + (ledge + rib) * .5) ;
  vec3 bump = vT * (tx.r - .5) * .5 + vec3(0.0, (tx.g - .5) * .5, 0.0);
  vec3 wn = normalize(cross(dFdx(vW), dFdy(vW)));
  if (dot(wn, V) < 0.0) wn = -wn;
  float ground = exp(-max(0.0, p.y + vA.w) * .05);
  vec3 col = alb * ambient(vW, wn) * (1.9 + ground * 1.2);
  // 逐层排水的亮湿痕
  float NoV = sat(dot(wn, V)), F = .04 + .96 * pow(1.0 - NoV, 5.0);
  vec3 R = reflect(-V, normalize(wn + bump * .25));
  float glassy = mix(.5, .06, win * (1.0 - far));
  vec3 env = probe(R, glassy) * mix(.35, 1.0, win);
  col = mix(col, vec3(.004), win * (1.0 - far));
  col += env * F * (style < .5 ? mix(.35, 1.0, win) : 1.0);
  col += top ? vec3(0.0) : mix(inside * win, avg, far) * 1.35;

  // 商铺层：卷帘、货架橱窗、雨棚
  if (style > 2.5 && !top) {
    float shut = step(.74, r1), slat = .55 + .45 * sin(f.y * 90.0), kindS = fract(r2 * 7.3);
    vec3 tint = kindS < .3 ? uNeonA : kindS < .5 ? uNeonB : kindS < .7 ? vec3(1.0, .95, .85) : vec3(1.0, .68, .34);
    // 相邻两格同属一家店；四种店内景：便利店、面馆、游戏厅、诊所
    float kind = hash21(vec2(floor((id.x + .5) * .5), seed * 53.0 + fid));
    vec2 wq = back ? q.xy : q.zy;
    vec3 shop = mix(tint, vec3(1.0, .8, .58), .45) * wall * (.12 + 1.25 * lamp);
    if (kind < .3) {
      if (!slab) {
        // 货架：高矮不一的商品，每层隔板下有灯
        vec2 sh = wq * vec2(back ? 26.0 : 22.0, 6.0), si = floor(sh) + (back ? 0.0 : 40.0), sf = fract(sh);
        float hh = hash21(si + id), item = step(.08, sf.x) * step(sf.x, .92) * step(sf.y, .4 + .42 * hh) * step(.08, sf.y);
        vec3 goods = mix(vec3(.75), .5 + .5 * cos(6.283 * (hash21(vec2(floor(si.x / 4.0), si.y) * 1.7 + seed) + vec3(0.0, .33, .67))), .55) * (.35 + .65 * hh);
        shop = mix(vec3(.9, .96, 1.0) * (.12 + 1.1 * smoothstep(.5, 1.0, sf.y)), goods * (.3 + .5 * sf.y + lamp * .5), item) * .8;
      }
    } else if (kind < .58) {
      // 面馆：木墙、吊灯、布帘、吧台热气
      vec3 wood = vec3(.5, .24, .1) * (.6 + .4 * hash11(floor(wq.x * 14.0) + seed));
      shop = wood * wall * (.16 + 1.9 * lamp);
      vec2 lp = vec2(fract(q.x * 3.0) - .5, (q.y - .76) * 2.4);
      if (!slab) shop += vec3(1.0, .42, .12) * (2.6 * smoothstep(.2, .1, length(lp)) + .55 * exp(-length(lp) * 4.0));
      shop += vec3(1.0, .7, .45) * .16 * smoothstep(.3, .5, q.y) * smoothstep(.75, .5, q.y) * texture2D(uNoise, vec2(q.x * .4 + seed, q.y * .3 - uTime * .05)).r;
    } else if (kind < .82) {
      // 游戏厅：两排机台屏幕各自闪动
      shop = mix(uNeonA, uNeonB, .5 + .5 * sin(q.x * 3.0 + seed * 9.0)) * wall * (.05 + .5 * lamp);
      if (!slab) {
        vec2 sc = wq * vec2(7.0, 2.6), si = floor(sc), sf = fract(sc);
        float scr = step(.16, sf.x) * step(sf.x, .84) * step(.34, sf.y) * step(sf.y, .82) * step(si.y, 1.5);
        vec2 px = floor(sf * vec2(9.0, 7.0));
        vec3 sprite = .5 + .5 * cos(6.283 * (hash21(si + seed) + vec3(0.0, .33, .67)) + px.y * .5);
        float lit = step(.45, hash21(px + si * 7.0 + floor(uTime * (2.0 + 3.0 * hash21(si)))));
        shop = mix(shop, mix(sprite, tint, .55) * (.16 + .8 * lit), scr);
      }
    } else {
      // 诊所：白瓷砖与一枚环形灯
      vec2 tl = abs(fract(wq * vec2(12.0, 8.0)) - .5);
      shop = vec3(.7, .92, 1.0) * wall * (.12 + .95 * lamp) * (.8 + .2 * step(max(tl.x, tl.y), .47));
      if (back) shop += tint * 3.0 * smoothstep(.035, .012, abs(length((q.xy - vec2(.5, .6)) * vec2(1.13, 1.0)) - .2));
    }
    // 吧台与坐着的人
    float cx = (q.x - .5) * 5.0 + hash21(id + 5.0) * 3.0, ci = floor(cx), cf = fract(cx) - .5;
    float person = step(hash21(vec2(ci, id.x + seed * 9.0)), .55);
    float body = max(step(length(vec2(cf * 1.35, (q.y - .40) * 4.2)), .22), step(abs(cf), .2) * step(q.y, .36)) * person;
    shop *= 1.0 - .9 * max(step(q.y, .22), body) * step(.35, q.z);
    float mull = smoothstep(.022, .012, abs(fract(f.x * 3.0) - .5) - .47);
    float bar = 1.0 - smoothstep(.0, .012, abs(f.y - .62) - .006);
    shop *= 1.0 - .8 * bar; shop *= .35 + .65 * mull;
    float glassw = win * (1.0 - far);
    vec3 shopAvg = (kind < .3 ? vec3(.8, .86, .9) : kind < .58 ? vec3(1.0, .5, .22) : kind < .82 ? mix(uNeonA, uNeonB, .5) : vec3(.6, .85, 1.0)) * .24;
    col = mix(col, mix(mix(shop * 1.5, shopAvg, far), alb * ambient(vW, wn) * 3.0 * slat, shut), max(glassw, win * far) * .94);
    col += env * F * glassw;
    float awn = smoothstep(.8, .83, f.y) * (1.0 - smoothstep(.93, .96, f.y));
    float stripe = step(.5, fract(f.x * 7.0));
    vec3 cloth = mix(vec3(.28), vB.rgb * .55, stripe) * (.6 + .4 * tx.b);
    col = mix(col, cloth * (ambient(vW, vec3(0, -.5, 0)) + tint * .12) * .8, awn * (1.0 - shut) * (1.0 - far));
  }
  // 大型建筑的结构灯带
  if (style > 1.5 && style < 2.5) {
    float bay = abs(fract(p.x / (width / max(1.0, floor(width / 11.0)))) - .5);
    float v = smoothstep(.02 + fwidth(p.x) * .05, .008, .5 - bay);
    float seg = .55 + .45 * sin(p.y * .16 - uTime * 1.6 + seed * 20.0);
    col += vB.rgb * v * seg * vB.w * 1.6 * (1.0 + uBeat * .6) * vF.y * (top ? 0.0 : 1.0);
  }
  // 部分塔楼隔几层亮一圈避难层灯环，灯光自下而上流动
  float bandOn = step(.62, hash11(seed * 13.7)) * step(.5, style) * step(style, 2.5) * step(40.0, vS.y);
  if (bandOn > .5 && !top) {
    float by = p.y / 26.4, bd = abs(fract(by) - .5) * 26.4;
    float ring = smoothstep(.55 + fwidth(p.y), .3, abs(bd - 13.0) );
    col += mix(vB.rgb, vec3(1.0), .2) * ring * (1.1 + 3.0 * pow(sat(sin(floor(by) * .8 - uTime * 2.4 + seed * 30.0)), 4.0));
  }
  float edge = min(p.x, width - p.x), crown = vS.y - p.y;
  col += vB.rgb * vB.w * (smoothstep(.22 + fwidth(p.x), .1, edge) * step(1.5, style) * vF.y + smoothstep(.35 + fwidth(p.y), .15, crown)) * 2.0 * (top ? 0.0 : 1.0) * (1.0 + uBeat * .8);
  gl_FragColor = vec4(applyFog(max(col, 0.0), vW), 1.0);
}`

const TRIM_FRAG = /* glsl */ `
varying vec3 vW, vL, vVo; varying vec2 vUv; flat varying vec3 vN, vS; flat varying vec4 vA, vB;
uniform sampler2D tPanel;
// aA: 反照率 rgb, 粗糙度  aB: 种子
void main() {
  vec3 V = normalize(cameraPosition - vW), n = normalize(cross(dFdx(vW), dFdy(vW)));
  if (dot(n, V) < 0.0) n = -n;
  vec2 p = abs(vN.y) > .5 ? vL.xz : abs(vN.x) > .5 ? vL.zy : vL.xy;
  vec4 t = texture2D(tPanel, p * .23 + vB.x);
  vec3 alb = vA.rgb * (1.0 - t.a * .6) * (.6 + .8 * t.b);
  vec3 col = alb * ambient(vW, n) * 2.3;
  float F = .05 + .8 * pow(1.0 - sat(dot(n, V)), 5.0);
  col += probe(reflect(-V, normalize(n + vec3(t.r - .5, t.g - .5, 0.0) * .25)), vA.w) * F * mix(1.0, .35, vA.w);
  gl_FragColor = vec4(applyFog(col, vW), 1.0);
}`

const TUBE_FRAG = /* glsl */ `
varying vec3 vW, vL, vVo; varying vec2 vUv; flat varying vec3 vN, vS; flat varying vec4 vA, vB;
// aA: 颜色 rgb, 强度  aB: 闪烁种子, 节拍响应
void main() {
  float fl = vB.x > .94 ? step(.35, hash11(floor(uTime * 14.0) + vB.x * 99.0)) : 1.0;
  vec3 c = mix(vA.rgb, vec3(1.0), .22) * vA.w * fl * (1.0 + uBeat * vB.y);
  float fa = fogAlpha(vW);
  gl_FragColor = vec4(c * (1.0 - fa * .82) + fogColor(vW) * fa, 1.0);
}`

const SIGN_FRAG = /* glsl */ `
varying vec3 vW, vL, vVo; varying vec2 vUv; flat varying vec3 vN, vS; flat varying vec4 vA, vB;
uniform sampler2D tAtlas;
// aA: 图集矩形  aB: 种子, 类型(0 灯箱 1 LED 屏), 亮度, 朝向轴
void main() {
  vec3 V = normalize(cameraPosition - vW), n = normalize(cross(dFdx(vW), dFdy(vW)));
  if (dot(n, V) < 0.0) n = -n;
  if (abs(vN.z) < .5) {
    vec3 c = vec3(.03) * ambient(vW, n) * 2.0 + probe(reflect(-V, n), .3) * .08;
    gl_FragColor = vec4(applyFog(c, vW), 1.0); return;
  }
  vec2 uv = vUv;
  float led = vB.y, seed = vB.x;
  vec2 px = uv * vec2(vS.x, vS.y) / .09;
  float dens = max(fwidth(px.x), fwidth(px.y));
  vec2 suv = uv;
  if (led > .5) {
    float band = step(.985, hash11(floor(uTime * 5.0) + seed * 50.0)) * step(.5, hash11(floor(uv.y * 14.0) + floor(uTime * 20.0)));
    suv.x = fract(suv.x + band * .06);
    suv = mix((floor(px) + .5) * .09 / vS.xy, suv, sat(dens * 2.0));
  }
  suv = clamp(suv, .004, .996);
  vec3 c = texture2D(tAtlas, vec2(vA.x + suv.x * vA.z, 1.0 - (vA.y + (1.0 - suv.y) * vA.w))).rgb;
  float lum = max(c.r, max(c.g, c.b));
  c *= .35 + 2.1 * lum;
  if (led > .5) {
    vec2 q = abs(fract(px) - .5);
    c *= mix(smoothstep(.5, .3, max(q.x, q.y)) * 1.7, 1.0, sat(dens * 2.0));
    c *= .82 + .18 * sin(uv.y * 5.0 - uTime * 3.0 + seed * 20.0);
  }
  float fl = seed > .93 ? .35 + .65 * step(.3, hash11(floor(uTime * 12.0) + seed * 77.0)) : 1.0;
  c *= vB.z * fl * (1.0 + uBeat * .22);
  c += probe(reflect(-V, n), .1) * .05;
  float fa = fogAlpha(vW);
  gl_FragColor = vec4(c * (1.0 - fa * .85) + fogColor(vW) * fa, 1.0);
}`

const GROUND_FRAG = /* glsl */ `
varying vec3 vW;
void main() {
  vec3 V = normalize(cameraPosition - vW);
  vec2 p = vW.xz, c = p / 46.0, g = abs(fract(c) - .5) * 46.0;
  float dx = 23.0 - g.x, dz = 23.0 - g.y;
  float road = max(smoothstep(5.0, 4.0, dx), smoothstep(5.0, 4.0, dz));
  vec3 col = vec3(.02) * ambient(vW, vec3(0, 1, 0)) * 2.0;
  // 脚下街区的车流
  float on = 0.0; vec3 cars = vec3(0.0);
  for (int k = 0; k < 2; k++) {
    float d = k == 0 ? dx : dz, a = k == 0 ? p.y : p.x, lane = floor((k == 0 ? c.x : c.y) + .5), sgn = (k == 0 ? fract(c.x) : fract(c.y)) > .5 ? 1.0 : -1.0;
    float u = a / 17.0 + uTime * sgn * (.5 + .4 * hash11(lane + 3.0)), id = floor(u), f = fract(u) - .5;
    float has = step(.45, hash21(vec2(id, lane * 7.0 + sgn)));
    float spot = exp(-f * f * 160.0) * exp(-pow(d - 2.2, 2.0) * 1.4) * has;
    cars += spot * (sgn > 0.0 ? vec3(1.0, .08, .04) : vec3(1.0, .9, .7)) * 3.0;
  }
  col += cars;
  float NoV = sat(V.y);
  col += probe(reflect(-V, vec3(0, 1, 0)), .3) * (.04 + .96 * pow(1.0 - NoV, 5.0)) * mix(.3, .9, road);
  col += localLight(vW, vec3(0)) * .07 * (1.0 + road);
  gl_FragColor = vec4(applyFog(col, vW), 1.0);
}`

export interface CityOptions { density: number; atlas: number; site: Site }

export class City {
  readonly group = new THREE.Group()
  readonly light: LightMap
  private readonly trash: { dispose(): void }[] = []

  constructor(track: Track, tex: Baked, opt: CityOptions) {
    const { theme, seed } = track.def
    const r = rng(seed)
    const neon = theme.neon.map((c) => new THREE.Color(c))
    const box2 = new THREE.Box2()
    for (let i = 0; i < track.n; i += 10) box2.expandByPoint(new THREE.Vector2(track.px[i], track.pz[i]))
    const light = (this.light = new LightMap(box2))

    const cube = new THREE.BoxGeometry(1, 1, 1)
    const atlas = drawAtlas(opt.atlas, seed)
    this.trash.push(atlas)
    const mk = (fragment: string, uniforms: Record<string, THREE.IUniform>) => material({ vertex: BOX_VERT, fragment, uniforms })
    const facadeMat = material({ vertex: FACADE_VERT, fragment: FACADE_FRAG, uniforms: { tPanel: { value: tex.panel }, uWarm: { value: theme.windowWarm } } })
    const trimMat = mk(TRIM_FRAG, { tPanel: { value: tex.panel } })
    const facades = Object.fromEntries(TOWER_SHAPES.map((k) => [k, new Batch(towerGeometry(k), facadeMat, LAYER.solid, k === 'box' ? 180 : 420)])) as Record<TowerShape, Batch>
    const facade = facades.box
    const trim = new Batch(cube, trimMat, LAYER.solid)
    const slabs = Object.fromEntries([...FLAT_TOP].map((k) => [k, k === 'box' ? trim : new Batch(towerGeometry(k), trimMat, LAYER.solid, 420)])) as Record<TowerShape, Batch>
    const kitMat = kitMaterial()
    const props = propKinds().map((k) => ({ ...k, batch: new Batch(k.geometry, kitMat, LAYER.solid) }))
    const tube = new Batch(cube.clone(), mk(TUBE_FRAG, {}), LAYER.solid)
    const sign = new Batch(cube.clone(), mk(SIGN_FRAG, { tAtlas: { value: atlas } }), LAYER.solid)

    const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), P = new THREE.Vector3(), S = new THREE.Vector3()
    /** 以建筑局部坐标放一个盒子。局部 +z 朝向道路 */
    const place = (o: { x: number; y: number; z: number; yaw: number }, lx: number, ly: number, lz: number, sx: number, sy: number, sz: number, twist = 0) => {
      const c = Math.cos(o.yaw), s = Math.sin(o.yaw)
      P.set(o.x + lx * c + lz * s, o.y + ly, o.z - lx * s + lz * c)
      Q.setFromAxisAngle(UP, o.yaw + twist)
      return M.compose(P, Q, S.set(sx, sy, sz))
    }
    const rectOf = (q: SignRect): Item['a'] => [q.x / 16, q.y / 16, q.w / 16, q.h / 16]
    const f = newFrame()

    // —— 占地检查 ——
    const taken: { x: number; z: number; hw: number; hd: number; c: number; s: number }[] = []
    const clear = (x: number, z: number, yaw: number, w: number, d: number, margin: number) => {
      if (opt.site.keepOut(x, z, Math.max(w, d) / 2)) return false
      const c = Math.cos(yaw), s = Math.sin(yaw)
      for (let i = 0; i < track.n; i += 4) {
        const dx = track.px[i] - x, dz = track.pz[i] - z
        const lx = Math.abs(dx * c - dz * s), lz = Math.abs(dx * s + dz * c)
        const m = track.half[i] + margin
        const ox = Math.max(0, lx - w / 2), oz = Math.max(0, lz - d / 2)
        if (ox * ox + oz * oz < m * m) return false
      }
      const me = { x, z, hw: w / 2, hd: d / 2, c, s }
      return !taken.some((t) => overlap(t, me))
    }
    const claim = (x: number, z: number, yaw: number, w: number, d: number) => taken.push({ x, z, hw: w / 2, hd: d / 2, c: Math.cos(yaw), s: Math.sin(yaw) })

    const addSign = (o: { x: number; y: number; z: number; yaw: number }, kind: 'v' | 'h' | 'p', lx: number, ly: number, lz: number, w: number, h: number, twist: number, led: boolean, power = 1) => {
      const list = kind === 'v' ? VERTICAL : kind === 'h' ? HORIZONTAL : POSTER
      const i = Math.floor(r() * list.length)
      const m = place(o, lx, ly, lz, w, h, 0.28, twist)
      sign.add(m, rectOf(list[i]), [r(), led ? 1 : 0, 1.5 * power, 0])
      const col = new THREE.Color(signColor(kind, i))
      const e = m.elements
      light.add(e[12], e[13], e[14], col, Math.min(1.5, (w * h) / 26) * power, 9 + Math.sqrt(w * h) * 1.5)
    }

    /** 楼体：底座 + 1~3 段塔身 + 屋顶杂物。shape 不是方盒时整栋用同一种轮廓 */
    const building = (x: number, z: number, yaw: number, w: number, d: number, h: number, street: number | null, shape: TowerShape = 'box') => {
      const o = { x, y: 0, z, yaw }
      const col = neon[Math.floor(r() * 3)]
      const kind = r()
      const style = shape !== 'box' ? (kind < 0.6 ? 2 : 1) : h > 75 ? (kind < 0.55 ? 2 : 1) : kind < 0.55 ? 0 : kind < 0.8 ? 1 : 2
      const base = street === null ? 0 : street - 0.6
      const lit = 0.18 + r() * 0.42
      const sd = r()
      const edge = style === 2 ? 0.7 + r() * 0.8 : r() < 0.35 ? 0.6 : 0
      let y0 = -1
      if (street !== null) {
        // 临街底座：先把地面垫到人行道高度，再放商铺层
        if (base > -0.5) trim.add(place(o, 0, (base - 1) / 2, 0, w, base + 1.02, d), [0.05, 0.05, 0.055, 0.6], [r(), 0, 0, 0])
        const ph = 4.7
        facade.add(place(o, 0, base + ph / 2, 0, w, ph, d), [sd, 3, 0.95, 0], [col.r, col.g, col.b, 0])
        light.add(x + Math.sin(yaw) * (d / 2 + 3), base + 2.5, z + Math.cos(yaw) * (d / 2 + 3), neon[2].clone().lerp(new THREE.Color(1, 0.8, 0.6), 0.5), 0.34, 13)
        trim.add(place(o, 0, base + ph + 0.18, 0.35, w + 0.5, 0.36, d + 0.7), [0.09, 0.09, 0.1, 0.5], [r(), 0, 0, 0])
        y0 = base + ph
      }
      const tiers = !FLAT_TOP.has(shape) ? 1 : h > 60 ? 2 + Math.floor(r() * 2) : r() < 0.4 ? 2 : 1
      let y = y0, tw = w, td = d
      for (let t = 0; t < tiers; t++) {
        const th = t === tiers - 1 ? y0 + h - y : (h / tiers) * (0.75 + r() * 0.5)
        facades[shape].add(place(o, 0, y + th / 2, 0, tw, th, td), [sd + t * 0.13, style, lit, y], [col.r, col.g, col.b, edge])
        if (shape !== 'box') { /* 异形塔身只靠轮廓与灯线 */ }
        else if (style === 0 && street !== null) {
          // 阳台、空调外机、落水管
          const floors = Math.min(12, Math.floor(th / 3.2)), cols = Math.max(1, Math.floor(tw / 3.4))
          for (let k = 0; k < floors; k++) for (let c = 0; c < cols; c++) {
            const lx = ((c + 0.5) / cols - 0.5) * tw, ly = y + k * 3.2 + 0.55
            const q = k === 0 ? 1 : r()
            if (q < 0.24) {
              trim.add(place(o, lx, ly, td / 2 + 0.5, 2.7, 0.14, 1), [0.11, 0.1, 0.1, 0.6], [r(), 0, 0, 0])
              trim.add(place(o, lx, ly + 0.5, td / 2 + 0.97, 2.7, 0.9, 0.05), [0.12, 0.13, 0.15, 0.35], [r(), 0, 0, 0])
            } else if (q < 0.5) trim.add(place(o, lx + 1.1, ly + 0.25, td / 2 + 0.24, 0.85, 0.6, 0.46), [0.22, 0.22, 0.21, 0.5], [r(), 0, 0, 0])
          }
          if (r() < 0.7) trim.add(place(o, tw / 2 - 0.4, y + th / 2, td / 2 + 0.12, 0.16, th, 0.16), [0.1, 0.07, 0.06, 0.45], [r(), 0, 0, 0])
        } else if (street !== null) {
          const fins = 2 + Math.floor(r() * 4)
          for (let k = 0; k <= fins; k++) trim.add(place(o, (k / fins - 0.5) * tw, y + th / 2, td / 2 + 0.2, 0.3, th, 0.5), [0.05, 0.055, 0.065, 0.3], [r(), 0, 0, 0])
        }
        slabs[shape]?.add(place(o, 0, y + th + 0.3, 0, tw + 0.4, 0.6, td + 0.4), [0.06, 0.06, 0.07, 0.5], [r(), 0, 0, 0])
        y += th
        tw *= 0.68 + r() * 0.2; td *= 0.68 + r() * 0.2
      }
      tw /= 0.8; td /= 0.8
      if (!FLAT_TOP.has(shape)) {
        // 收分塔顶：一根发光的尖塔
        const mh = 14 + r() * 26
        trim.add(place(o, 0, y + mh / 2 - 3, 0, 0.9, mh, 0.9), [0.1, 0.1, 0.11, 0.3], [r(), 0, 0, 0])
        tube.add(place(o, 0, y + mh / 2 - 3, 0, 0.3, mh * 0.96, 1.05), [col.r, col.g, col.b, 4], [0.2, 1.4, 0, 0])
        return { o, y0, top: y, style }
      }
      for (let k = 0, n = 2 + Math.floor(r() * 4); k < n; k++) {
        const s = 1 + r() * 2.4
        trim.add(place(o, (r() - 0.5) * tw * 0.7, y + 0.6 + s * 0.4, (r() - 0.5) * td * 0.7, s, s * 0.8, s * (0.7 + r() * 0.8)), [0.1, 0.1, 0.1, 0.55], [r(), 0, 0, 0])
      }
      if (r() < 0.55) {
        const mh = 5 + r() * (h > 70 ? 26 : 9), mx = (r() - 0.5) * tw * 0.4
        trim.add(place(o, mx, y + mh / 2, 0, 0.22, mh, 0.22), [0.1, 0.1, 0.11, 0.4], [r(), 0, 0, 0])
        tube.add(place(o, mx, y + mh, 0, 0.45, 0.45, 0.45), [1, 0.06, 0.04, 9], [0.2, 2.2, 0, 0])
      }
      return { o, y0, top: y, style }
    }

    // —— 近街：沿赛道两侧排布 ——
    for (const side of [-1, 1]) {
      let s = 6
      while (s < track.length - 6) {
        const w = 13 + r() * 13
        const mid = s + w / 2
        const u = mid / track.length
        track.frame(mid, f)
        const inTun = track.def.tunnels.some(([a, b]) => u > a - 0.006 && u < b + 0.006)
        const low = f.y < 7.5
        const d = 13 + r() * 8
        const setback = f.half + (low ? 7.2 : 10 + r() * 7) + d / 2 + (inTun ? 5 : 0)
        const rh = Math.hypot(f.rx, f.rz)
        const x = f.x + (f.rx / rh) * side * setback, z = f.z + (f.rz / rh) * side * setback
        if (opt.site.open(x, z)) { s += 7; continue }
        const yaw = Math.atan2(-f.rx * side, -f.rz * side)
        if (r() < (inTun ? 0.35 : 0.93) && clear(x, z, yaw, w, d, low ? 6.4 : 5)) {
          claim(x, z, yaw, w, d)
          const h = (low ? 14 : f.y + 8) + r() ** 1.8 * 46
          const q = r(), b = building(x, z, yaw, w, d, h, low && !inTun ? f.y : null, h > 30 && q < 0.3 ? (q < 0.12 ? 'round' : q < 0.24 ? 'chamfer' : 'cross') : 'box')
          const front = d / 2
          const street = low ? f.y + 4.4 : Math.max(f.y - 2, 3)
          if (!inTun) {
            // 垂直于墙面伸出的竖招牌，迎着来车
            for (let k = 0, n = 1 + Math.floor(r() * 3 * opt.density); k < n; k++) {
              const sh = 5 + r() * 5, sw = sh / 4
              const lx = (r() - 0.5) * (w - 2), ly = street + 1.2 + sh / 2 + r() * Math.min(10, b.top * 0.3)
              addSign(b.o, 'v', lx, ly, front + 0.5 + sw / 2, sw, sh, Math.PI / 2, false)
              trim.add(place(b.o, lx, ly + sh / 2 - 0.4, front + 0.35, 0.1, 0.1, 0.9), [0.1, 0.1, 0.1, 0.4], [r(), 0, 0, 0])
            }
            if (r() < 0.75) addSign(b.o, 'h', (r() - 0.5) * w * 0.2, low ? street + 0.5 : street + 3, front + 0.55, Math.min(w * 0.8, 9.6), Math.min(w * 0.8, 9.6) / 4, 0, false)
            if (r() < 0.34 && b.top > street + 16) { const ps = 6 + r() * 4.5; addSign(b.o, 'p', 0, street + 7 + ps / 2 + r() * 4, front + 0.6, ps, ps, 0, true, 0.8) }
            if (r() < 0.4) {
              const c = neon[Math.floor(r() * 3)], lx = (r() < 0.5 ? -1 : 1) * (w / 2 - 0.3), th = Math.min(b.top - street, 26)
              tube.add(place(b.o, lx, street + th / 2, front + 0.35, 0.14, th, 0.14), [c.r, c.g, c.b, 4.2], [r(), 0.7, 0, 0])
              light.add(x, street + th / 2, z, c, 0.4, 16)
            }
          }
          s += w + r() * 2.5
        } else s += 7
      }
    }

    // —— 中景塔楼 ——
    const c0 = box2.getCenter(new THREE.Vector2()), ext = box2.getSize(new THREE.Vector2())
    const want = Math.round(230 * opt.density)
    const towers: { x: number; z: number; h: number; w: number }[] = []
    for (let k = 0, made = 0; k < 2600 && made < want; k++) {
      const x = c0.x + (r() - 0.5) * (ext.x + 560), z = c0.y + (r() - 0.5) * (ext.y + 560)
      const w = 20 + r() * 22, d = 20 + r() * 22, yaw = (Math.floor(r() * 4) * Math.PI) / 2 + (r() - 0.5) * 0.12
      if (!clear(x, z, yaw, w, d, 20)) continue
      claim(x, z, yaw, w, d)
      const h = 42 + r() ** 2 * 170
      const shape = h < 62 ? 'box' : TOWER_SHAPES[Math.floor(r() * TOWER_SHAPES.length)]
      const g = shape === 'box' ? 1 : 1.12
      building(x, z, yaw, w * g, d * g, h * (FLAT_TOP.has(shape) ? 1 : 1.18), null, shape)
      towers.push({ x, z, h, w })
      made++
      if (shape === 'box' && r() < 0.62) {
        // 面向最近路段的巨幅屏幕
        let best = 1e9, bi = 0
        for (let i = 0; i < track.n; i += 12) { const q = (track.px[i] - x) ** 2 + (track.pz[i] - z) ** 2; if (q < best) { best = q; bi = i } }
        const face = Math.round((Math.atan2(track.px[bi] - x, track.pz[bi] - z) - yaw) / (Math.PI / 2)) * (Math.PI / 2)
        const o = { x, y: 0, z, yaw: yaw + face }
        const depth = (Math.abs(Math.sin(face)) > 0.5 ? w : d) / 2, wide = Math.abs(Math.sin(face)) > 0.5 ? d : w
        const ps = Math.min(wide * 0.82, 26)
        const vert = r() < 0.4
        const ly = track.py[bi] + 16 + r() * 18
        if (vert) addSign(o, 'v', (r() - 0.5) * wide * 0.4, ly + ps * 0.5, depth + 0.7, ps * 0.42, ps * 1.68, 0, true, 0.9)
        else addSign(o, 'p', 0, ly + ps * 0.3, depth + 0.7, ps, ps, 0, true, 0.62)
      }
    }

    // —— 空中连廊：把相邻的高楼连起来 ——
    let bridges = 0
    for (let i = 0; i < towers.length && bridges < 46; i++) for (let j = i + 1; j < towers.length; j++) {
      const a = towers[i], b = towers[j], len = Math.hypot(b.x - a.x, b.z - a.z)
      if (len > 92 || Math.min(a.h, b.h) < 58 || r() < 0.35) continue
      const mx = (a.x + b.x) / 2, mz = (a.z + b.z) / 2
      let top = 0
      for (let k = 0; k < track.n; k += 8) if (Math.hypot(track.px[k] - mx, track.pz[k] - mz) < len / 2 + 16) top = Math.max(top, track.py[k])
      const y = Math.max(top + 26, 34 + r() * (Math.min(a.h, b.h) - 50))
      if (y > Math.min(a.h, b.h) - 6 || opt.site.keepOut(mx, mz, 4)) continue
      const o = { x: mx, y, z: mz, yaw: Math.atan2(b.x - a.x, b.z - a.z) }, c = neon[bridges % 3]
      facade.add(place(o, 0, 0, 0, 5, 4.4, len), [r(), 1, 0.9, y], [c.r, c.g, c.b, 1.2])
      for (const e of [-1, 1]) tube.add(place(o, 2.55 * e, -2.25, 0, 0.12, 0.16, len), [c.r, c.g, c.b, 4.4], [0.2, 1, 0, 0])
      trim.add(place(o, 0, -2.5, 0, 5.6, 0.5, len), [0.05, 0.05, 0.06, 0.4], [r(), 0, 0, 0])
      bridges++
      break
    }

    // —— 远景天际线 ——
    for (let k = 0; k < 420; k++) {
      const a = r() * Math.PI * 2, rad = Math.max(ext.x, ext.y) * 0.5 + 330 + r() * 640
      const h = 60 + r() ** 2.4 * 330, w = 26 + r() * 40
      const c = neon[Math.floor(r() * 3)]
      const o = { x: c0.x + Math.cos(a) * rad, y: 0, z: c0.y + Math.sin(a) * rad, yaw: r() * 3 }
      const shape = h > 130 ? TOWER_SHAPES[Math.floor(r() * TOWER_SHAPES.length)] : 'box'
      if (opt.site.keepOut(o.x, o.z, w)) continue
      facades[shape].add(place(o, 0, h / 2, 0, w, h, w * (0.6 + r() * 0.6)), [r(), r() < 0.5 ? 2 : 1, 0.2 + r() * 0.3, 0], [c.r, c.g, c.b, r() < 0.4 ? 1.4 : 0])
    }

    // —— 街面道具：行人、摊位、贩卖机、停着的悬浮摩托 ——
    if (opt.density > 0.6) for (const side of [-1, 1]) {
      for (let s = 9; s < track.length - 9; s += (5 + r() * 9) / opt.density) {
        track.frame(s, f)
        if (f.y >= 7.5 || track.inTunnel(s) || track.inTunnel(s + 12) || track.inTunnel(s - 12)) continue
        const pick = r(), kind = props.find((k) => pick < k.upTo)!
        const rh = Math.hypot(f.rx, f.rz), e = f.half + kind.off[0] + r() * (kind.off[1] - kind.off[0])
        const o = { x: f.x + (f.rx / rh) * e * side, y: f.y + 0.2 + (f.ry / rh) * e * side, z: f.z + (f.rz / rh) * e * side, yaw: Math.atan2(-f.rx * side, -f.rz * side) }
        const c = neon[Math.floor(r() * 3)]
        const g = kind.size * (0.92 + r() * 0.16), count = kind.group ? 1 + Math.floor(r() * 3) : 1
        for (let k = 0; k < count; k++) {
          kind.batch.add(place(o, k * 0.95 * (r() < 0.5 ? 1 : 0.8), 0, (r() - 0.5) * (count > 1 ? 1.2 : 0), g, g, g, kind.turn * (r() - 0.5)), [c.r * 1.4, c.g * 1.4, c.b * 1.4, 0], [r(), kind.sway, 0, 0])
        }
        if (kind.light) light.add(o.x, o.y + 1.4, o.z, c, kind.light, 9)
      }
    }
    opt.site.lights(light)

    this.roadside(track, r, neon, trim, tube, place, addSign, light, opt)

    const ground = new THREE.Mesh(new THREE.PlaneGeometry(4200, 4200).rotateX(-Math.PI / 2), material({
      vertex: `varying vec3 vW; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`, fragment: GROUND_FRAG,
    }))
    ground.position.set(c0.x, -1, c0.y)
    ground.layers.set(LAYER.solid)
    this.group.add(ground)
    this.trash.push(ground.geometry, ground.material as THREE.Material)

    for (const b of new Set([...Object.values(facades), trim, ...Object.values(slabs), tube, sign, ...props.map((k) => k.batch)])) b.build(this.group, this.trash)
    light.build()
    this.trash.push(light)
  }

  /** 路灯、龙门架、桥墩、横跨街道的电缆灯串 */
  private roadside(
    track: Track, r: () => number, neon: THREE.Color[], trim: Batch, tube: Batch,
    place: (o: { x: number; y: number; z: number; yaw: number }, lx: number, ly: number, lz: number, sx: number, sy: number, sz: number, twist?: number) => THREE.Matrix4,
    addSign: (o: { x: number; y: number; z: number; yaw: number }, kind: 'v' | 'h' | 'p', lx: number, ly: number, lz: number, w: number, h: number, twist: number, led: boolean, power?: number) => void,
    light: LightMap, opt: CityOptions,
  ) {
    const f = newFrame()
    const metal: [number, number, number, number] = [0.08, 0.085, 0.095, 0.35]
    const lampColor = new THREE.Color(0.72, 0.88, 1).lerp(neon[2], 0.25)
    const at = (s: number) => { track.frame(s, f); return { x: f.x, y: f.y, z: f.z, yaw: Math.atan2(f.tx, f.tz) } }
    const blocked = (s: number, pad = 0.004) => { const u = s / track.length; return track.def.tunnels.some(([a, b]) => u > a - pad && u < b + pad) }
    const overRoad = (o: { x: number; y: number; z: number; yaw: number }, e: number) => {
      const x = o.x + e * Math.cos(o.yaw), z = o.z - e * Math.sin(o.yaw)
      for (let i = 0; i < track.n; i += 2) {
        if (track.py[i] < o.y - 4 && Math.hypot(track.px[i] - x, track.pz[i] - z) < track.half[i] + 2.6) return true
      }
      return false
    }
    // 局部坐标里 +z 是行进方向，因此路的右侧是 -x
    const n = Math.round(track.length / LAMP_GAP)
    for (let i = 0; i < n; i++) {
      const s = (i / n) * track.length
      const o = at(s)
      const h = f.half
      if (!blocked(s)) {
        const side = i % 2 ? 1 : -1, e = (h + 0.75) * side
        trim.add(place(o, e, 4.2, 0, 0.2, 8.4, 0.26), metal, [r(), 0, 0, 0])
        trim.add(place(o, e - side * 2.1, 8.45, 0, 4.4, 0.16, 0.3), metal, [r(), 0, 0, 0])
        tube.add(place(o, e - side * 2.6, 8.33, 0, 3, 0.07, 0.22), [lampColor.r, lampColor.g, lampColor.b, 8], [0.1, 0.12, 0, 0])
        const c = neon[i % 3]
        tube.add(place(o, e - side * 0.14, 3.6, 0, 0.05, 4.6, 0.08), [c.r, c.g, c.b, 3.6], [0.1, 1.2, 0, 0])
        light.add(o.x - Math.cos(o.yaw) * -(e - side * 3), o.y + 3, o.z - Math.sin(o.yaw) * (e - side * 3), lampColor, 0.5, 15)
        light.add(o.x, o.y + 1, o.z, c, 0.2, 20)
      } else light.add(o.x, o.y + 2, o.z, neon[1], 0.6, 20)
      // 高架桥墩
      if (o.y > 5) {
        // 下方有另一段路时，中墩改成两侧立柱，仍然压路就省掉
        const legs = overRoad(o, 0) ? [-1, 1].map((q) => q * (h + 1.2)).filter((e) => !overRoad(o, e)) : [0]
        for (const e of legs) trim.add(place(o, e, -o.y / 2 - 1.4, 0, e ? 1.6 : 3, o.y - 0.8, 2), [0.07, 0.07, 0.075, 0.6], [r(), 0, 0, 0])
        trim.add(place(o, 0, -2.2, 0, legs[0] ? h * 2 + 4 : h * 1.5, 1.1, 2.4), [0.07, 0.07, 0.075, 0.6], [r(), 0, 0, 0])
      }
    }
    // 龙门架
    const gantries = Math.round(track.length / 270)
    for (let i = 0; i < gantries; i++) {
      const s = ((i + 0.55) / gantries) * track.length
      if (blocked(s, 0.012)) continue
      const o = at(s), h = f.half
      for (const side of [-1, 1]) trim.add(place(o, (h + 1) * side, 4.6, 0, 0.5, 9.2, 0.6), metal, [r(), 0, 0, 0])
      trim.add(place(o, 0, 9, 0, h * 2 + 2.6, 0.5, 0.9), metal, [r(), 0, 0, 0])
      trim.add(place(o, 0, 7, 0, h * 2 + 2.6, 0.22, 0.6), metal, [r(), 0, 0, 0])
      for (let k = 0; k < 3; k++) addSign(o, 'h', (k - 1) * h * 0.64, 7.95, -0.55, h * 0.6, h * 0.15, Math.PI, true, 0.8)
      const c = neon[i % 3]
      tube.add(place(o, 0, 9.35, -0.3, h * 2 + 2.4, 0.09, 0.09), [c.r, c.g, c.b, 5], [0.1, 1.4, 0, 0])
    }
    // 横跨街道的灯串
    const cables = Math.round((track.length / 75) * opt.density)
    for (let i = 0; i < cables; i++) {
      const s = ((i + r() * 0.7) / cables) * track.length
      if (blocked(s, 0.01)) continue
      const o = at(s)
      if (o.y > 7.5) continue
      const span = f.half + 9, y0 = 11 + r() * 4, sag = 1.6 + r() * 1.6, tw = (r() - 0.5) * 0.5
      const c = neon[Math.floor(r() * 3)], N = 14
      const lantern = r() < 0.5
      for (let k = 0; k < N; k++) {
        const a = k / N, b = (k + 1) / N
        const ya = y0 - Math.sin(a * Math.PI) * sag, yb = y0 - Math.sin(b * Math.PI) * sag
        const xa = (a - 0.5) * 2 * span, xb = (b - 0.5) * 2 * span
        const m = place(o, (xa + xb) / 2, (ya + yb) / 2, ((xa + xb) / 2) * tw, Math.hypot(xb - xa, yb - ya) * 1.02, 0.05, 0.05)
        const tilt = new THREE.Matrix4().makeRotationZ(Math.atan2(yb - ya, xb - xa))
        const pos = new THREE.Vector3().setFromMatrixPosition(m)
        const sc = new THREE.Vector3(Math.hypot(xb - xa, yb - ya) * 1.02, 0.05, 0.05)
        trim.add(new THREE.Matrix4().makeRotationY(o.yaw - tw).multiply(tilt).scale(sc).setPosition(pos), [0.04, 0.04, 0.045, 0.6], [0, 0, 0, 0])
        if (lantern && k % 2 === 0) tube.add(place(o, xa, ya - 0.45, xa * tw, 0.5, 0.62, 0.5), [c.r, c.g * 0.8, c.b * 0.8, 3.4], [r() * 0.9, 0.5, 0, 0])
        else if (!lantern) tube.add(place(o, xa, ya - 0.12, xa * tw, 0.11, 0.11, 0.11), [1, 0.8, 0.5, 9], [r() * 0.9, 0.4, 0, 0])
      }
    }
  }

  dispose() {
    for (const t of this.trash) t.dispose()
    shared.uLight.value = null as unknown as THREE.Texture
  }
}

type Rect = { x: number; z: number; hw: number; hd: number; c: number; s: number }
/** 两个带朝向矩形的分离轴检测 */
function overlap(a: Rect, b: Rect) {
  const dx = b.x - a.x, dz = b.z - a.z
  if (dx * dx + dz * dz > (a.hw + a.hd + b.hw + b.hd) ** 2) return false
  const axes: [number, number][] = [[a.c, -a.s], [a.s, a.c], [b.c, -b.s], [b.s, b.c]]
  return axes.every(([x, z]) => {
    const ra = a.hw * Math.abs(a.c * x - a.s * z) + a.hd * Math.abs(a.s * x + a.c * z)
    const rb = b.hw * Math.abs(b.c * x - b.s * z) + b.hd * Math.abs(b.s * x + b.c * z)
    return Math.abs(dx * x + dz * z) < ra + rb - 0.3
  })
}
