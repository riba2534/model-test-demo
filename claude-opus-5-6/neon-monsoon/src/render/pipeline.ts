import * as THREE from 'three'
import { carUniforms, MAX_CARS } from './road.ts'
import { COMMON, LAYER, shared } from './shared.ts'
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
  /** 环境光遮蔽采样数，0 关闭 */
  ao: number
  /** 体积光步数，0 关闭 */
  vol: number
  /** 动态模糊采样数，0 时退回径向模糊 */
  blur: number
  dof: boolean
}

export const QUALITY: Record<Quality['id'], Quality> = {
  low: { id: 'low', label: '流畅', dpr: 0.8, msaa: 0, ssr: 0, probe: 64, probeFaces: 1, rain: 2500, atlas: 2048, density: 0.55, ao: 0, vol: 0, blur: 0, dof: false },
  medium: { id: 'medium', label: '均衡', dpr: 1, msaa: 2, ssr: 18, probe: 128, probeFaces: 1, rain: 5000, atlas: 2048, density: 0.8, ao: 6, vol: 8, blur: 7, dof: false },
  high: { id: 'high', label: '精致', dpr: 1.25, msaa: 4, ssr: 28, probe: 256, probeFaces: 1, rain: 9000, atlas: 4096, density: 1, ao: 12, vol: 14, blur: 11, dof: true },
  ultra: { id: 'ultra', label: '全开', dpr: 2, msaa: 4, ssr: 44, probe: 256, probeFaces: 2, rain: 14000, atlas: 4096, density: 1, ao: 18, vol: 22, blur: 15, dof: true },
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
  /** 景深：对焦距离（米）与强度，强度 0 时不跑这一步 */
  focus = 7
  aperture = 0
  /** 玩家车头灯：体积光里照出的两道光束。w 为亮度 */
  readonly head = { pos: new THREE.Vector4(), dir: new THREE.Vector3(0, 0, 1) }
  /** 距上一帧的秒数，动态模糊按 1/60 秒快门归一 */
  dt = 1 / 60
  /** 画面定格（暂停）时关掉动态模糊 */
  frozen = false
  /** 计时赛残影的位置（w 为 1 时有效）与本帧位移 */
  readonly ghost = { pos: new THREE.Vector4(), vel: new THREE.Vector3() }
  private readonly viewProj = new THREE.Matrix4()
  private readonly prevProj = new THREE.Matrix4()
  private readonly invProj = new THREE.Matrix4()
  private readonly lastEye = new THREE.Vector3(1e9, 0, 0)
  private readonly white = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1)
  private gi: THREE.WebGLRenderTarget[] = []
  private streak: THREE.WebGLRenderTarget[] = []
  private bokeh: THREE.WebGLRenderTarget | null = null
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
  private readonly mats: Record<'copy' | 'down' | 'up' | 'final' | 'fxaa' | 'gi' | 'giBlur' | 'streak' | 'dof', THREE.ShaderMaterial>

  constructor(renderer: THREE.WebGLRenderer, quality: Quality) {
    this.renderer = renderer
    this.quality = quality
    this.white.needsUpdate = true
    const m = (fragmentShader: string, uniforms: Record<string, THREE.IUniform>) =>
      new THREE.ShaderMaterial({ vertexShader: FULLSCREEN, fragmentShader, uniforms, depthTest: false, depthWrite: false })
    this.mats = {
      copy: m(COPY, { tColor: { value: null }, tDepth: { value: null }, uNear: { value: 0.1 }, uFar: { value: 1000 } }),
      down: m(DOWN, { tMap: { value: null }, uTexel: { value: new THREE.Vector2() }, uFirst: { value: 0 } }),
      up: m(UP, { tMap: { value: null }, tBase: { value: null }, uTexel: { value: new THREE.Vector2() }, uMix: { value: 0.6 } }),
      final: m(FINAL, {
        tMap: { value: null }, tBloom: { value: null }, tCopy: { value: null }, tNoise: shared.uNoise, uTime: shared.uTime, uRush: { value: 0 },
        uDim: { value: 0 }, uAspect: { value: 1 }, uLens: { value: 0 }, uTint: shared.uFogLow,
        tGi: { value: null }, tStreak: { value: null }, tDepth: { value: null }, uInv: { value: this.invProj }, uPrev: { value: this.prevProj }, uZ: { value: new THREE.Vector2() },
        uShutter: { value: 0 }, uCarPos: carUniforms.uCarPos, uCarVel: carUniforms.uCarVel, uCarCount: carUniforms.uCarCount, uGhost: { value: this.ghost.pos }, uGhostVel: { value: this.ghost.vel },
      }),
      gi: m(COMMON + GI, {
        ...shared, tDepth: { value: null }, uInv: { value: this.invProj }, uEye: { value: new THREE.Vector3() }, uPx: { value: new THREE.Vector2() }, uZ: { value: new THREE.Vector2() },
        uHead: { value: this.head.pos }, uHeadDir: { value: this.head.dir }, uFocal: { value: 1 },
      }),
      giBlur: m(GI_BLUR, { tMap: { value: null }, tDepth: { value: null }, uPx: { value: new THREE.Vector2() }, uZ: { value: new THREE.Vector2() } }),
      streak: m(STREAK, { tMap: { value: null }, uStep: { value: 0 }, uFirst: { value: 0 } }),
      dof: m(DOF, { tMap: { value: null }, tDepth: { value: null }, uPx: { value: new THREE.Vector2() }, uZ: { value: new THREE.Vector2() }, uFocus: { value: 7 }, uAperture: { value: 0 } }),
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
    this.gi = this.quality.ao || this.quality.vol ? [0, 1].map(() => new THREE.WebGLRenderTarget(hw, hh, HALF)) : []
    this.streak = [0, 1].map(() => new THREE.WebGLRenderTarget(Math.max(2, w >> 3), Math.max(2, h >> 3), HALF))
    this.bokeh = null
    const d = this.mats.gi.defines, samples = this.quality.ao, steps = this.quality.vol
    if (d.AO !== samples || d.VOL !== steps) { d.AO = samples; d.VOL = steps; this.mats.gi.needsUpdate = true }
    if (this.mats.final.defines.BLUR !== this.quality.blur) { this.mats.final.defines.BLUR = this.quality.blur; this.mats.final.needsUpdate = true }
    shared.uScene.value = this.copy.texture
    shared.uSceneMip.value = Math.floor(Math.log2(Math.min(hw, hh)))
    shared.uRes.value.set(w, h)
  }

  private releaseTargets() {
    this.main?.depthTexture?.dispose()
    for (const t of [this.main, this.copy, this.ldr, this.bokeh, ...this.gi, ...this.streak, ...this.down, ...this.up]) t?.dispose()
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

    const near = camera.near, far = camera.far, depth = this.main.depthTexture
    this.viewProj.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
    this.invProj.copy(this.viewProj).invert()
    // 切机位的那一帧没有可比的上一帧，不做动态模糊
    const cut = this.lastEye.distanceToSquared(camera.position) > 36
    this.lastEye.copy(camera.position)

    if (this.gi.length) {
      const g = mats.gi.uniforms, b = mats.giBlur.uniforms, t = this.gi[0]
      g.tDepth.value = b.tDepth.value = depth
      g.uEye.value.copy(camera.position)
      g.uFocal.value = camera.projectionMatrix.elements[5] * 0.5
      for (const u of [g, b]) { u.uPx.value.set(1 / t.width, 1 / t.height); u.uZ.value.set(near, far) }
      blit(r, mats.gi, t)
      b.tMap.value = t.texture
      blit(r, mats.giBlur, this.gi[1])
    }

    let lit = this.main.texture
    if (this.aperture > 0.01 && this.quality.dof) {
      this.bokeh ??= new THREE.WebGLRenderTarget(this.main.width, this.main.height, HALF)
      const u = mats.dof.uniforms
      u.tMap.value = lit; u.tDepth.value = depth; u.uZ.value.set(near, far)
      u.uPx.value.set(1 / this.main.width, 1 / this.main.height); u.uFocus.value = this.focus; u.uAperture.value = this.aperture * this.main.height
      blit(r, mats.dof, this.bokeh)
      lit = this.bokeh.texture
    }

    // 泛光：逐级降采样再逐级升采样叠加
    let src: THREE.Texture = lit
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

    // 横向光晕：把最亮的灯沿水平方向拉开，两遍即可得到长而细的一条
    for (let i = 0; i < 2; i++) {
      const u = mats.streak.uniforms
      u.tMap.value = i ? this.streak[0].texture : this.down[1].texture
      u.uFirst.value = i ? 0 : 1
      u.uStep.value = (i ? 7 : 1) / this.streak[0].width
      blit(r, mats.streak, this.streak[i])
    }

    const f = mats.final.uniforms
    f.tMap.value = lit
    f.tGi.value = this.gi[1]?.texture ?? this.white
    f.tStreak.value = this.streak[1].texture
    f.tDepth.value = depth
    f.uZ.value.set(near, far)
    f.uShutter.value = cut || this.frozen ? 0 : 0.45 * Math.min(2, 1 / 60 / Math.max(this.dt, 1 / 240))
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
    this.prevProj.copy(this.viewProj)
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

const LINEAR = /* glsl */ `
uniform sampler2D tDepth; uniform vec2 uZ;
float lin(float d) { return uZ.x * uZ.y / (uZ.y - d * (uZ.y - uZ.x)); }
float depthAt(vec2 uv) { return lin(textureLod(tDepth, uv, 0.0).x); }
`

/** 半分辨率一次算两样：rgb 体积雾光（沿视线累加灯光图与车灯），a 环境光遮蔽 */
const GI = LINEAR + /* glsl */ `
varying vec2 vUv; uniform mat4 uInv; uniform vec3 uEye, uHeadDir; uniform vec2 uPx; uniform vec4 uHead; uniform float uFocal;
vec3 worldAt(vec2 uv, float d) { vec4 p = uInv * vec4(uv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0); return p.xyz / p.w; }
vec3 at(vec2 uv) { return worldAt(uv, textureLod(tDepth, uv, 0.0).x); }
void main() {
  float raw = textureLod(tDepth, vUv, 0.0).x, z = lin(raw), j = ign(gl_FragCoord.xy);
  vec3 P = worldAt(vUv, raw);
  float ao = 1.0; vec3 vol = vec3(0.0);
#if AO > 0
  if (z < 90.0) {
    // 用左右上下里离得近的一侧求法线，物体边缘不会糊
    vec3 l = P - at(vUv - vec2(uPx.x, 0.0)), r = at(vUv + vec2(uPx.x, 0.0)) - P, b = P - at(vUv - vec2(0.0, uPx.y)), t = at(vUv + vec2(0.0, uPx.y)) - P;
    vec3 N = normalize(cross(dot(l, l) < dot(r, r) ? l : r, dot(b, b) < dot(t, t) ? b : t));
    float occ = 0.0;
    for (int i = 0; i < AO; i++) {
      float k = (float(i) + j) / float(AO), a = (float(i) + j) * 2.39996, R = mix(.12, 2.6, k * k);
      vec2 o = vec2(cos(a), sin(a) * uPx.y / uPx.x) * min(R * uFocal / z, .22) * vec2(uPx.x / uPx.y, 1.0) * vec2(1.0, uPx.x / uPx.y);
      vec3 d = at(vUv + o) - P; float q = dot(d, d);
      occ += max(0.0, dot(d, N) - .012 * z * .2 - .015) / (q + .02) * sqrt(R) * smoothstep(9.0, 2.0, q);
    }
    ao = mix(pow(sat(1.0 - occ * 1.5 / float(AO)), 1.3), 1.0, smoothstep(55.0, 90.0, z));
  }
#endif
#if VOL > 0
  vec3 D = P - uEye; float L = min(length(D), 120.0); D = normalize(D);
  float prev = 0.0;
  for (int i = 0; i < VOL; i++) {
    float k = (float(i) + j) / float(VOL), s = L * k * k, ds = s - prev; prev = s;
    vec3 p = uEye + D * s;
    float n = texture2D(uNoise, p.xz * .018 + vec2(p.y * .02, uTime * .012)).r * .65 + texture2D(uNoise, p.xz * .055 - uTime * .02 + p.y * .05).r * .35;
    float dens = smoothstep(.3, .75, n) * exp(-max(0.0, p.y - uEye.y + 2.0) * .055);
    vol += localLight(p, vec3(0.0)) * dens * ds * .0085;
    // 车头灯的两道光束
    vec3 h = p - uHead.xyz; float along = dot(h, uHeadDir);
    if (uHead.w > 0.0 && along > 0.0) {
      vec3 side = normalize(cross(uHeadDir, vec3(0, 1, 0)));
      float x = abs(dot(h, side)) - .62, y = dot(h, cross(side, uHeadDir)) + along * .035, w = .1 + along * .085;
      vol += vec3(.7, .85, 1.0) * uHead.w * exp(-(x * x + y * y) / (w * w)) * exp(-along * .07) / (1.0 + along * .16) * (.5 + n) * ds * .045;
    }
  }
#endif
  gl_FragColor = vec4(min(vol, vec3(4.0)), ao);
}`

/** 按深度加权的 4×4 模糊，正好盖住抖动图案的一个周期 */
const GI_BLUR = LINEAR + /* glsl */ `
varying vec2 vUv; uniform sampler2D tMap; uniform vec2 uPx;
void main() {
  float z = depthAt(vUv); vec4 c = vec4(0.0); float w = 0.0;
  for (int y = -2; y <= 1; y++) for (int x = -2; x <= 1; x++) {
    vec2 q = vUv + (vec2(x, y) + .5) * uPx; float k = 1.0 / (.02 + abs(depthAt(q) - z) / z);
    c += textureLod(tMap, q, 0.0) * k; w += k;
  }
  c /= w; gl_FragColor = any(isnan(c)) ? vec4(0, 0, 0, 1) : c;
}`

const STREAK = /* glsl */ `
varying vec2 vUv; uniform sampler2D tMap; uniform float uStep, uFirst;
void main() {
  vec3 c = vec3(0.0); float w = 0.0;
  for (int i = -7; i <= 7; i++) { float k = exp(-float(i * i) * .035); vec3 s = texture2D(tMap, vUv + vec2(float(i) * uStep, 0.0)).rgb; if (uFirst > .5) s *= smoothstep(1.2, 4.5, max(s.r, max(s.g, s.b))); c += s * k; w += k; }
  gl_FragColor = vec4(c / w, 1.0);
}`

const DOF = LINEAR + /* glsl */ `
varying vec2 vUv; uniform sampler2D tMap; uniform vec2 uPx; uniform float uFocus, uAperture;
float coc(float z) { return clamp(uAperture * max(0.0, abs(z - uFocus) - 2.4) / z, 0.0, 22.0); }
void main() {
  float z = depthAt(vUv), c0 = coc(z), R = max(c0, 6.0), a = fract(52.98 * fract(dot(gl_FragCoord.xy, vec2(.0671, .00584)))) * 6.283;
  vec3 c = texture2D(tMap, vUv).rgb; float w = 1.0;
  if (c0 > .5) for (int i = 1; i < 44; i++) {
    float r = sqrt(float(i) / 44.0) * R; a += 2.39996;
    vec2 q = vUv + vec2(cos(a), sin(a)) * r * uPx; float zs = depthAt(q), cs = coc(zs);
    // 清晰的前景不会渗到虚化的背景里
    float k = smoothstep(r - 1.0, r + 1.0, zs > z ? min(cs, c0) : cs);
    vec3 s = min(textureLod(tMap, q, 0.0).rgb, vec3(24.0)); k *= 1.0 + max(s.r, max(s.g, s.b)) * .25;
    c += s * k; w += k;
  }
  gl_FragColor = vec4(c / w, 1.0);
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

const FINAL = LINEAR + /* glsl */ `
varying vec2 vUv; uniform sampler2D tMap, tBloom, tCopy, tNoise; uniform float uTime, uRush, uDim, uAspect, uLens; uniform vec3 uTint;
uniform sampler2D tGi, tStreak; uniform mat4 uInv, uPrev; uniform float uShutter; uniform vec4 uCarPos[${MAX_CARS}]; uniform vec3 uCarVel[${MAX_CARS}]; uniform int uCarCount; uniform vec4 uGhost; uniform vec3 uGhostVel;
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
  float raw = textureLod(tDepth, uv, 0.0).x, zc = lin(raw);
  float near = smoothstep(5.0, 16.0, zc);
  vec3 c = vec3(0.0); float n = 0.0;
  float j = h1(gl_FragCoord.xy + fract(uTime) * 61.0);
  float ca = .0012 + uRush * .0045 * r2 * 3.0;
  vec2 d = q * ca * (r2 * 4.0);
#if BLUR > 0
  // 由深度还原世界坐标，重投影到上一帧得到像素速度；车身上的像素再减去车自己的位移
  vec4 wp = uInv * vec4(uv * 2.0 - 1.0, raw * 2.0 - 1.0, 1.0); wp /= wp.w;
  vec3 was = wp.xyz;
  for (int i = 0; i < ${MAX_CARS}; i++) { if (i >= uCarCount) break; vec3 e = wp.xyz - uCarPos[i].xyz - vec3(0.0, .62, 0.0); if (dot(e.xz, e.xz) < 6.6 && abs(e.y) < .62) { was -= uCarVel[i]; break; } }
  vec3 gd = wp.xyz - uGhost.xyz - vec3(0.0, .62, 0.0);
  if (uGhost.w > .5 && dot(gd.xz, gd.xz) < 6.6 && abs(gd.y) < .62) was = wp.xyz - uGhostVel;
  vec4 pp = uPrev * vec4(was, 1.0);
  vec2 vel = (uv - (pp.xy / pp.w * .5 + .5)) * uShutter;
  vel -= q * uRush * smoothstep(.02, .42, r2) * near * -.028;
  vel *= min(1.0, .055 / max(length(vel), 1e-5));
  if (pp.w <= 0.0) vel = vec2(0.0);
  for (int i = 0; i < BLUR; i++) {
    vec2 o = uv + vel * ((float(i) + j) / float(BLUR) - .5);
    // 近处清晰的车不能被拖进后面的背景
    float k = lin(textureLod(tDepth, o, 0.0).x) < zc * .8 - .5 ? .02 : 1.0;
    c += vec3(texture2D(tMap, o + d).r, texture2D(tMap, o).g, texture2D(tMap, o - d).b) * k; n += k;
  }
#else
  float amt = uRush * smoothstep(.02, .42, r2) * mix(.12, 1.0, near) * .085;
  for (int i = 0; i < 9; i++) {
    vec2 o = uv - q * amt * (float(i) + j) / 9.0;
    c += vec3(texture2D(tMap, o + d).r, texture2D(tMap, o).g, texture2D(tMap, o - d).b); n += 1.0;
  }
#endif
  c = max(c / n, 0.0);
  c = any(isnan(c)) ? vec3(0.0) : c;
  vec4 gi = texture2D(tGi, uv);
  // 自发光的灯和招牌不吃遮蔽
  c *= mix(gi.a, 1.0, smoothstep(.35, 1.4, max(c.r, max(c.g, c.b))));
  c += gi.rgb;
  vec3 b = texture2D(tBloom, uv).rgb;
  c += b * .34 + texture2D(tStreak, uv).rgb * vec3(.6, .78, 1.0) * .085;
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
