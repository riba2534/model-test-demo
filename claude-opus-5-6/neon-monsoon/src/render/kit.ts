import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { material } from './shared.ts'

/** 构件表面的灯光方式 */
export const GLOW = { steady: 0, beat: 1, chase: 2, windows: 3, screen: 4 } as const

export interface Finish {
  color: number | string
  /** 自发光颜色与强度 */
  glow?: number | string
  power?: number
  rough?: number
  metal?: number
  mode?: number
  /** 逐实例换色时，这个构件是否吃实例颜色 */
  tint?: boolean
}

/** 把带颜色、发光、粗糙度的小几何合并成一个网格，一次绘制画完整件道具或地标 */
export class Kit {
  private readonly parts: THREE.BufferGeometry[] = []

  add(g: THREE.BufferGeometry, f: Finish, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, s: number | [number, number, number] = 1) {
    const q = g.index ? g.toNonIndexed() : g.clone()
    g.dispose()
    q.deleteAttribute('uv')
    const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), Array.isArray(s) ? new THREE.Vector3(...s) : new THREE.Vector3(s, s, s))
    q.applyMatrix4(m)
    const n = q.attributes.position.count
    const c = new THREE.Color(f.color), e = new THREE.Color(f.glow ?? 0).multiplyScalar(f.glow === undefined ? 0 : (f.power ?? 3))
    const fill = (v: number[]) => { const a = new Float32Array(n * 4); for (let i = 0; i < n; i++) a.set(v, i * 4); return new THREE.BufferAttribute(a, 4) }
    q.setAttribute('aCol', fill([c.r, c.g, c.b, f.rough ?? 0.45]))
    q.setAttribute('aGlow', fill([e.r, e.g, e.b, f.mode ?? 0]))
    q.setAttribute('aMix', new THREE.BufferAttribute(new Float32Array(n * 2).map((_, i) => (i % 2 ? (f.tint ? 1 : 0) : (f.metal ?? 0.3))), 2))
    this.parts.push(q)
    return this
  }

  box(w: number, h: number, d: number, f: Finish, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) { return this.add(new THREE.BoxGeometry(w, h, d), f, x, y, z, rx, ry, rz) }
  cyl(r0: number, r1: number, h: number, seg: number, f: Finish, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) { return this.add(new THREE.CylinderGeometry(r1, r0, h, seg), f, x, y, z, rx, ry, rz) }
  /** 两点之间的一根杆 */
  beam(a: [number, number, number], b: [number, number, number], t: number, f: Finish) {
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A)
    const g = new THREE.BoxGeometry(t, d.length(), t).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()))
    const c = A.add(B).multiplyScalar(0.5)
    return this.add(g, f, c.x, c.y, c.z)
  }

  build() {
    const g = mergeGeometries(this.parts)
    for (const p of this.parts) p.dispose()
    this.parts.length = 0
    g.computeBoundingSphere()
    return g
  }
}

const KIT_VERT = /* glsl */ `
attribute vec4 aCol, aGlow; attribute vec2 aMix;
#ifdef USE_INSTANCING
attribute vec4 aA, aB;
#endif
varying vec3 vW, vN, vL; varying vec4 vC, vG; varying float vM; flat varying float vSeed;
void main() {
  vec3 p = position; vC = aCol; vG = aGlow; vM = aMix.x; vL = position; vSeed = 0.0;
  mat4 M = modelMatrix;
#ifdef USE_INSTANCING
  M = M * instanceMatrix; vSeed = aB.x;
  vC.rgb = mix(vC.rgb, vC.rgb * aA.rgb, aMix.y); vG.rgb = mix(vG.rgb, vG.rgb * aA.rgb, aMix.y);
  // 行人与树随风轻摆，越高幅度越大
  float sway = aB.y * p.y * p.y; p.x += sin(uTime * 1.3 + aB.x * 40.0) * sway; p.z += sin(uTime * 1.7 + aB.x * 70.0) * sway * .6;
#endif
  vec4 w = M * vec4(p, 1.0); vW = w.xyz; vN = mat3(M) * normal;
  gl_Position = projectionMatrix * viewMatrix * w;
}`

const KIT_FRAG = /* glsl */ `
varying vec3 vW, vN, vL; varying vec4 vC, vG; varying float vM; flat varying float vSeed;
void main() {
  vec3 V = normalize(cameraPosition - vW), n = normalize(vN);
  if (dot(n, V) < 0.0) n = -n;
  vec3 a = abs(normalize(vN));
  vec2 p = a.y > .6 ? vW.xz : a.x > a.z ? vW.zy : vW.xy;
  float grime = texture2D(uNoise, p * .07).r * .6 + texture2D(uNoise, p * .31).a * .4;
  float px = max(fwidth(p.x), fwidth(p.y));
  vec3 alb = vC.rgb * (.45 + .95 * grime), glow = vG.rgb;
  float mode = vG.a;
  if (mode > .5 && mode < 1.5) glow *= .7 + uBeat * 1.1;
  else if (mode > 1.5 && mode < 2.5) glow *= .3 + 1.9 * pow(sat(sin((vL.x + vL.y + vL.z) * .35 - uTime * 5.0) * .5 + .5), 5.0) + uBeat * .3;
  else if (mode > 2.5 && mode < 3.5) {
    // 巨型结构的外壳：错落的面板、接缝与成排舷窗
    vec2 g = p / vec2(9.0, 6.0); vec2 id = floor(g), f = fract(g); float h = hash21(id + 3.0);
    alb *= .6 + .7 * h; float seam = smoothstep(.02 + px * .12, .0, min(min(f.x, 1.0 - f.x) * 1.5, min(f.y, 1.0 - f.y))); alb *= 1.0 - seam * .7;
    vec2 w = p / vec2(1.5, 3.0), wf = fract(w); float wh = hash21(floor(w)), far = smoothstep(.3, 1.0, px / 1.5);
    float win = step(.18, wf.x) * step(wf.x, .82) * step(.34, wf.y) * step(wf.y, .72);
    float row = step(.45, hash21(vec2(id.y, id.x * .13))) * step(.58, wh) * step(a.y, .6);
    glow = vG.rgb * row * mix(win, .26, far) * (.4 + 1.2 * fract(wh * 7.0));
  } else if (mode > 3.5) {
    vec2 s = floor(vL.xy * 14.0) + floor(uTime * 2.0 + vSeed * 9.0);
    glow *= .45 + .9 * step(.5, hash21(s + vSeed * 50.0));
  }
  vec3 col = alb * ambient(vW, n) * 2.4;
  float NoV = sat(dot(n, V)), F0 = mix(.04, .42, vM), F = F0 + (1.0 - F0) * pow(1.0 - NoV, 5.0);
  float rough = clamp(vC.a * (.75 + .5 * grime), .05, 1.0);
  col += probe(reflect(-V, n), rough) * F * mix(vec3(1.0), alb * 5.0 + .25, vM * .7) * mix(1.15, .45, rough);
  float fa = fogAlpha(vW);
  gl_FragColor = vec4(mix(col, fogColor(vW), fa) + glow * (1.0 - fa * .82), 1.0);
}`

export const kitMaterial = () => material({ vertex: KIT_VERT, fragment: KIT_FRAG, side: THREE.DoubleSide })
