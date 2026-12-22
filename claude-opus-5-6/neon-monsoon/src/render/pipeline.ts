import * as THREE from 'three'
import { LAYER, shared } from './shared.ts'
import { blit, FULLSCREEN } from './textures.ts'

export interface Quality {
  id: 'low' | 'medium' | 'high' | 'ultra'
  label: string
  /** 渲染分辨率相对 CSS 像素的上限 */
  dpr: number
  msaa: number
  ssr: number
  probe: number
  probeFaces: number
  rain: number
  atlas: number
  density: number
}

export const QUALITY: Record<Quality['id'], Quality> = {
  low: { id: 'low', label: '流畅', dpr: 0.8, msaa: 0, ssr: 0, probe: 64, probeFaces: 1, rain: 2500, atlas: 2048, density: 0.55 },
  medium: { id: 'medium', label: '均衡', dpr: 1, msaa: 2, ssr: 18, probe: 128, probeFaces: 1, rain: 5000, atlas: 2048, density: 0.8 },
  high: { id: 'high', label: '精致', dpr: 1.25, msaa: 4, ssr: 28, probe: 256, probeFaces: 1, rain: 9000, atlas: 4096, density: 1 },
  ultra: { id: 'ultra', label: '全开', dpr: 2, msaa: 4, ssr: 44, probe: 256, probeFaces: 2, rain: 14000, atlas: 4096, density: 1 },
}

const HALF = { type: THREE.HalfFloatType, depthBuffer: false } as const
const BLOOM_LEVELS = 6

export class Pipeline {
  readonly renderer: THREE.WebGLRenderer
  quality: Quality
  /** 动态分辨率系数，由帧时间调节 */
  scale = 1
  /** 0..1 速度感：径向模糊与色散 */
  rush = 0
  /** 完赛/菜单时压暗边缘 */
  dim = 0
  wetLens = 0
  private main!: THREE.WebGLRenderTarget
  private copy!: THREE.WebGLRenderTarget
  private ldr!: THREE.WebGLRenderTarget
  private down: THREE.WebGLRenderTarget[] = []
  private up: THREE.WebGLRenderTarget[] = []
  /** 双缓冲：拍 [1] 时材质读 [0]，六面拍完再交换，避免读写同一张贴图 */
  private cubes: THREE.WebGLCubeRenderTarget[] = []
  private cubeCams: THREE.PerspectiveCamera[] = []
  private face = 0
  private w = 1
  private h = 1
  private readonly mats: Record<'copy' | 'down' | 'up' | 'final' | 'fxaa', THREE.ShaderMaterial>

  constructor(renderer: THREE.WebGLRenderer, quality: Quality) {
    this.renderer = renderer
    this.quality = quality
    const m = (fragmentShader: string, uniforms: Record<string, THREE.IUniform>) =>
      new THREE.ShaderMaterial({ vertexShader: FULLSCREEN, fragmentShader, uniforms, depthTest: false, depthWrite: false })
    this.mats = {
      copy: m(COPY, { tColor: { value: null }, tDepth: { value: null }, uNear: { value: 0.1 }, uFar: { value: 1000 } }),
      down: m(DOWN, { tMap: { value: null }, uTexel: { value: new THREE.Vector2() }, uFirst: { value: 0 } }),
      up: m(UP, { tMap: { value: null }, tBase: { value: null }, uTexel: { value: new THREE.Vector2() }, uMix: { value: 0.6 } }),
      final: m(FINAL, {
        tMap: { value: null }, tBloom: { value: null }, tCopy: { value: null }, tNoise: shared.uNoise, uTime: shared.uTime, uRush: { value: 0 },
        uDim: { value: 0 }, uAspect: { value: 1 }, uLens: { value: 0 }, uTint: shared.uFogLow,
      }),
      fxaa: m(FXAA, { tMap: { value: null }, uTexel: { value: new THREE.Vector2() } }),
    }
    this.buildProbe()
  }

  private buildProbe() {
    for (const c of this.cubes) c.dispose()
    this.face = 0
    this.cubes = [0, 1].map(() => new THREE.WebGLCubeRenderTarget(this.quality.probe, {
      type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter,
    }))
    for (const c of this.cubes) {
      for (let i = 0; i < 6; i++) { this.renderer.setRenderTarget(c, i); this.renderer.clear() }
    }
    this.renderer.setRenderTarget(null)
    shared.uProbe.value = this.cubes[0].texture
    shared.uProbeMip.value = Math.log2(this.quality.probe) - 1
    // 与 three 的 CubeCamera 相同的六面朝向约定
    const dirs: [number, number, number, number, number, number][] = [
      [-1, 0, 0, 0, -1, 0], [1, 0, 0, 0, -1, 0], [0, 1, 0, 0, 0, 1], [0, -1, 0, 0, 0, -1], [0, 0, 1, 0, -1, 0], [0, 0, -1, 0, -1, 0],
    ]
    this.cubeCams = dirs.map(([x, y, z, ux, uy, uz]) => {
      const c = new THREE.PerspectiveCamera(-90, 1, 0.5, 1600)
      c.up.set(ux, uy, uz)
      c.lookAt(x, y, z)
      c.layers.set(LAYER.solid)
      c.layers.enable(LAYER.probeOnly)
      return c
    })
  }

  setQuality(q: Quality) {
    this.quality = q
    this.buildProbe()
    this.resize(this.w, this.h, true)
  }

  resize(cssW: number, cssH: number, force = false) {
    this.w = cssW; this.h = cssH
    const dpr = Math.min(window.devicePixelRatio || 1, this.quality.dpr) * this.scale
    const w = Math.max(320, Math.round(cssW * dpr)), h = Math.max(180, Math.round(cssH * dpr))
    if (!force && this.main && this.main.width === w && this.main.height === h) return
    this.renderer.setPixelRatio(1)
    this.renderer.setSize(w, h, false)
    this.releaseTargets()
    this.main = new THREE.WebGLRenderTarget(w, h, { ...HALF, depthBuffer: true, samples: this.quality.msaa })
    this.main.depthTexture = new THREE.DepthTexture(w, h, THREE.UnsignedIntType)
    const hw = w >> 1, hh = h >> 1
    this.copy = new THREE.WebGLRenderTarget(hw, hh, { ...HALF, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter })
    this.ldr = new THREE.WebGLRenderTarget(w, h, { depthBuffer: false })
    this.down = []; this.up = []
    for (let i = 0, a = hw, b = hh; i < BLOOM_LEVELS; i++, a = Math.max(2, a >> 1), b = Math.max(2, b >> 1)) {
      this.down.push(new THREE.WebGLRenderTarget(a, b, HALF))
      this.up.push(new THREE.WebGLRenderTarget(a, b, HALF))
    }
    shared.uScene.value = this.copy.texture
    shared.uSceneMip.value = Math.floor(Math.log2(Math.min(hw, hh)))
    shared.uRes.value.set(w, h)
  }

  private releaseTargets() {
    this.main?.depthTexture?.dispose()
    for (const t of [this.main, this.copy, this.ldr, ...this.down, ...this.up]) t?.dispose()
  }

  /** 逐帧轮换更新环境探针的面；full 用于切场景时一次拍完 */
  updateProbe(scene: THREE.Scene, at: THREE.Vector3, full = false) {
    if (full) this.face = 0
    const n = full ? 6 : this.quality.probeFaces
    const { renderer } = this
    for (let i = 0; i < n; i++) {
      const cam = this.cubeCams[this.face], target = this.cubes[1]
      cam.position.copy(at)
      cam.updateMatrixWorld()
      // mip 只在一轮拍完后生成一次
      target.texture.generateMipmaps = this.face === 5
      renderer.setRenderTarget(target, this.face)
      renderer.clear()
      renderer.render(scene, cam)
      if (++this.face === 6) {
        this.face = 0
        this.cubes.reverse()
        shared.uProbe.value = this.cubes[0].texture
      }
    }
    renderer.setRenderTarget(null)
  }

  render(scene: THREE.Scene, camera: THREE.PerspectiveCamera) {
    const { renderer: r, mats } = this
    r.setRenderTarget(this.main)
    r.clear()
    camera.layers.set(LAYER.solid)
    camera.layers.enable(LAYER.car)
    r.render(scene, camera)

    mats.copy.uniforms.tColor.value = this.main.texture
    mats.copy.uniforms.tDepth.value = this.main.depthTexture
    mats.copy.uniforms.uNear.value = camera.near
    mats.copy.uniforms.uFar.value = camera.far
    blit(r, mats.copy, this.copy)

    r.setRenderTarget(this.main)
    camera.layers.set(LAYER.wet)
    camera.layers.enable(LAYER.fx)
    r.render(scene, camera)

    // 泛光：逐级降采样再逐级升采样叠加
    let src: THREE.Texture = this.main.texture
    let sw = this.main.width, sh = this.main.height
    this.down.forEach((t, i) => {
      mats.down.uniforms.tMap.value = src
      mats.down.uniforms.uTexel.value.set(1 / sw, 1 / sh)
      mats.down.uniforms.uFirst.value = i === 0 ? 1 : 0
      blit(r, mats.down, t)
      src = t.texture; sw = t.width; sh = t.height
    })
    for (let i = BLOOM_LEVELS - 2; i >= 0; i--) {
      const from = i === BLOOM_LEVELS - 2 ? this.down[i + 1] : this.up[i + 1]
      mats.up.uniforms.tMap.value = from.texture
      mats.up.uniforms.tBase.value = this.down[i].texture
      mats.up.uniforms.uTexel.value.set(1 / from.width, 1 / from.height)
      blit(r, mats.up, this.up[i])
    }

    const f = mats.final.uniforms
    f.tMap.value = this.main.texture
    f.tBloom.value = this.up[0].texture
    f.tCopy.value = this.copy.texture
    f.uRush.value = this.rush
    f.uDim.value = this.dim
    f.uLens.value = this.wetLens
    f.uAspect.value = camera.aspect
    blit(r, mats.final, this.ldr)
    mats.fxaa.uniforms.tMap.value = this.ldr.texture
    mats.fxaa.uniforms.uTexel.value.set(1 / this.ldr.width, 1 / this.ldr.height)
    blit(r, mats.fxaa, null)
  }
}

const COPY = /* glsl */ `
varying vec2 vUv; uniform sampler2D tColor, tDepth; uniform float uNear, uFar;
void main() {
  float z = texture2D(tDepth, vUv).x * 2.0 - 1.0;
  float d = 2.0 * uNear * uFar / (uFar + uNear - z * (uFar - uNear));
  vec3 c = texture2D(tColor, vUv).rgb;
  gl_FragColor = vec4(min(c, vec3(24.0)), d);
}`

const DOWN = /* glsl */ `
varying vec2 vUv; uniform sampler2D tMap; uniform vec2 uTexel; uniform float uFirst;
vec3 s(vec2 o) { vec3 c = texture2D(tMap, vUv + o * uTexel).rgb; return min(max(c, vec3(0.0)), vec3(40.0)); }
float w(vec3 c) { return 1.0 / (1.0 + max(c.r, max(c.g, c.b)) * uFirst); }
void main() {
  vec3 a = s(vec2(-1, -1)), b = s(vec2(1, -1)), c = s(vec2(-1, 1)), d = s(vec2(1, 1));
  vec3 e = s(vec2(0)), f = s(vec2(-2, 0)), g = s(vec2(2, 0)), h = s(vec2(0, -2)), i = s(vec2(0, 2));
  vec4 k = vec4(0.0);
  k += vec4(a, 1) * w(a) * .16; k += vec4(b, 1) * w(b) * .16; k += vec4(c, 1) * w(c) * .16; k += vec4(d, 1) * w(d) * .16;
  k += vec4(e, 1) * w(e) * .16; k += vec4(f, 1) * w(f) * .05; k += vec4(g, 1) * w(g) * .05; k += vec4(h, 1) * w(h) * .05; k += vec4(i, 1) * w(i) * .05;
  vec3 o = k.rgb / k.a;
  if (uFirst > .5) { float l = max(o.r, max(o.g, o.b)); o *= smoothstep(.25, 1.6, l); }
  // 任何坏像素都不允许进入泛光链
  gl_FragColor = vec4(any(isnan(o)) || any(isinf(o)) ? vec3(0.0) : o, 1.0);
}`

const UP = /* glsl */ `
varying vec2 vUv; uniform sampler2D tMap, tBase; uniform vec2 uTexel; uniform float uMix;
void main() {
  vec3 c = vec3(0.0);
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    float k = (x == 0 ? 2.0 : 1.0) * (y == 0 ? 2.0 : 1.0) / 16.0;
    c += texture2D(tMap, vUv + vec2(x, y) * uTexel).rgb * k;
  }
  gl_FragColor = vec4(mix(texture2D(tBase, vUv).rgb, c, uMix), 1.0);
}`

const FINAL = /* glsl */ `
varying vec2 vUv; uniform sampler2D tMap, tBloom, tCopy, tNoise; uniform float uTime, uRush, uDim, uAspect, uLens; uniform vec3 uTint;
// ACES 拟合（Narkowicz / Hill 形式的常用近似），先转入 AP1 近似空间保住霓虹色相
const mat3 IN = mat3(.59719, .07600, .02840, .35458, .90834, .13383, .04823, .01566, .83777);
const mat3 OUT = mat3(1.60475, -.10208, -.00327, -.53108, 1.10813, -.07276, -.07367, -.00605, 1.07602);
vec3 tone(vec3 c) { c = IN * c; vec3 a = c * (c + .0245786) - .000090537, b = c * (.983729 * c + .4329510) + .238081; return clamp(OUT * (a / b), 0.0, 1.0); }
float h1(vec2 p) { vec3 a = fract(vec3(p.xyx) * .1031); a += dot(a, a.yzx + 33.33); return fract((a.x + a.y) * a.z); }
// 镜头上的水珠：返回折射偏移
vec2 drops(vec2 uv) {
  vec2 off = vec2(0.0);
  for (int k = 0; k < 2; k++) {
    float sc = k == 0 ? 9.0 : 17.0;
    vec2 p = vec2(uv.x * uAspect, uv.y) * sc; p.y += uTime * (k == 0 ? .22 : .08);
    vec2 id = floor(p), f = fract(p) - .5;
    float r = h1(id + float(k) * 31.0), life = fract(r * 7.0 + uTime * .16);
    vec2 c = (vec2(h1(id + 3.1), h1(id + 9.7)) - .5) * .6;
    float rad = mix(.05, .2, h1(id + 5.5)) * smoothstep(0.0, .1, life) * (1.0 - life);
    float m = smoothstep(rad, rad * .4, length((f - c) * vec2(1.0, .8))) * step(.72, r);
    off += (f - c) * m * .22;
  }
  return off * uLens;
}
void main() {
  vec2 uv = vUv, q = vUv - vec2(.5, .53);
  uv += drops(vUv);
  float r2 = dot(q * vec2(uAspect * .7, 1.0), q * vec2(uAspect * .7, 1.0));
  float near = smoothstep(5.0, 16.0, texture2D(tCopy, uv).a);
  float amt = uRush * smoothstep(.02, .42, r2) * mix(.12, 1.0, near) * .085;
  vec3 c = vec3(0.0); float n = 0.0;
  float j = h1(gl_FragCoord.xy + fract(uTime) * 61.0);
  float ca = .0012 + uRush * .0045 * r2 * 3.0;
  for (int i = 0; i < 9; i++) {
    float t = (float(i) + j) / 9.0;
    vec2 o = uv - q * amt * t;
    vec2 d = q * ca * (r2 * 4.0);
    c += vec3(texture2D(tMap, o + d).r, texture2D(tMap, o).g, texture2D(tMap, o - d).b); n += 1.0;
  }
  c = max(c / n, 0.0);
  c = any(isnan(c)) ? vec3(0.0) : c;
  vec3 b = texture2D(tBloom, uv).rgb;
  c += b * .34;
  float v = 1.0 - smoothstep(.12, .95, r2) * .62;
  c *= v * (1.0 - uDim * .55);
  c = tone(c * 1.12);
  // 分离色调：暗部偏环境色，亮部略暖
  float l = dot(c, vec3(.2126, .7152, .0722));
  vec3 shade = normalize(uTint + .02) * .055;
  c += shade * (1.0 - smoothstep(0.0, .32, l)) * .35;
  c = mix(vec3(l), c, 1.14);
  c = pow(clamp(c, 0.0, 1.0), vec3(1.0 / 2.2));
  c += (h1(gl_FragCoord.xy * 1.3 + fract(uTime * 7.0) * 113.0) - .5) * .022 * (1.0 - l * .6);
  gl_FragColor = vec4(c, 1.0);
}`

const FXAA = /* glsl */ `
varying vec2 vUv; uniform sampler2D tMap; uniform vec2 uTexel;
float L(vec3 c) { return dot(c, vec3(.299, .587, .114)); }
void main() {
  vec3 m = texture2D(tMap, vUv).rgb;
  float a = L(texture2D(tMap, vUv + uTexel * vec2(-1, -1)).rgb), b = L(texture2D(tMap, vUv + uTexel * vec2(1, -1)).rgb);
  float c = L(texture2D(tMap, vUv + uTexel * vec2(-1, 1)).rgb), d = L(texture2D(tMap, vUv + uTexel * vec2(1, 1)).rgb), e = L(m);
  float lo = min(e, min(min(a, b), min(c, d))), hi = max(e, max(max(a, b), max(c, d)));
  if (hi - lo < max(.04, hi * .1)) { gl_FragColor = vec4(m, 1.0); return; }
  vec2 dir = vec2(-((a + b) - (c + d)), (a + c) - (b + d));
  float red = max((a + b + c + d) * .03125, .0078125), k = 1.0 / (min(abs(dir.x), abs(dir.y)) + red);
  dir = clamp(dir * k, -8.0, 8.0) * uTexel;
  vec3 A = .5 * (texture2D(tMap, vUv + dir * (1.0 / 3.0 - .5)).rgb + texture2D(tMap, vUv + dir * (2.0 / 3.0 - .5)).rgb);
  vec3 B = A * .5 + .25 * (texture2D(tMap, vUv - dir * .5).rgb + texture2D(tMap, vUv + dir * .5).rgb);
  float lb = L(B);
  gl_FragColor = vec4(lb < lo || lb > hi ? A : B, 1.0);
}`
