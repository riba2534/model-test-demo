import * as THREE from 'three'

/** 渲染分层：探针不拍车和湿路面，湿路面要等实景拍完才能做反射 */
export const LAYER = { solid: 0, wet: 1, fx: 2, car: 3, probeOnly: 4 } as const

const black = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1)
black.needsUpdate = true

/** 所有材质共用的 uniform 对象（按引用共享，改一次全场生效） */
export const shared = {
  uTime: { value: 0 },
  /** 每拍为 1 随后衰减 */
  uBeat: { value: 0 },
  uFlash: { value: 0 },
  uLight: { value: black as THREE.Texture },
  uLightRect: { value: new THREE.Vector4(0, 0, 1, 1) },
  uNoise: { value: black as THREE.Texture },
  uProbe: { value: null as THREE.CubeTexture | null },
  uProbeMip: { value: 7 },
  uFogLow: { value: new THREE.Color() },
  uFogHigh: { value: new THREE.Color() },
  uSkyGlow: { value: new THREE.Color() },
  uFogDensity: { value: 0.004 },
  uNeonA: { value: new THREE.Color() },
  uNeonB: { value: new THREE.Color() },
  uNeonC: { value: new THREE.Color() },
  uRain: { value: 1 },
  /** 上一步实景的半分辨率拷贝：rgb 颜色，a 视线深度 */
  uScene: { value: black as THREE.Texture },
  uSceneMip: { value: 8 },
  uRes: { value: new THREE.Vector2(1, 1) },
}

export const COMMON = /* glsl */ `
#define PI 3.14159265359
#define sat(x) clamp(x, 0.0, 1.0)
uniform float uTime, uBeat, uFlash, uFogDensity, uRain, uProbeMip, uSceneMip;
uniform vec2 uRes;
uniform vec4 uLightRect;
uniform vec3 uFogLow, uFogHigh, uSkyGlow, uNeonA, uNeonB, uNeonC;
uniform sampler2D uLight, uNoise, uScene;
uniform samplerCube uProbe;

float hash11(float p) { p = fract(p * .1031); p *= p + 33.33; p *= p + p; return fract(p); }
float hash21(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
vec2 hash22(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * vec3(.1031, .1030, .0973)); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.xx + p3.yz) * p3.zy); }
float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }

/** 附近招牌与灯具落在这一点上的颜色 */
vec3 localLight(vec3 wp, vec3 n) {
  vec4 l = textureLod(uLight, (wp.xz + n.xz * 5.0 - uLightRect.xy) * uLightRect.zw, 0.0);
  return l.rgb * exp(-abs(wp.y - l.a) * .04);
}
float fogAlpha(vec3 wp) {
  vec3 d = wp - cameraPosition;
  float L = length(d), dy = d.y * .016;
  float k = abs(dy) < 1e-3 ? 1.0 : (1.0 - exp(-dy)) / dy;
  return 1.0 - exp(-uFogDensity * max(0.0, L - 6.0) * (.3 + .8 * exp(-max(0.0, cameraPosition.y) * .016) * min(k, 6.0)));
}
vec3 fogColor(vec3 wp) {
  vec3 d = wp - cameraPosition;
  float L = length(d);
  vec3 dir = d / max(L, 1e-3);
  vec3 c = mix(uFogLow, uFogHigh, sat((cameraPosition.y + d.y * .6) / 140.0));
  float m = min(L, 110.0);
  c += (localLight(cameraPosition + dir * m * .35, vec3(0)) + localLight(cameraPosition + dir * m * .85, vec3(0))) * .11;
  return c + uFlash * vec3(.10, .12, .20);
}
vec3 applyFog(vec3 c, vec3 wp) { return mix(c, fogColor(wp), fogAlpha(wp)); }

vec3 probe(vec3 dir, float rough) { return textureLod(uProbe, vec3(-dir.x, dir.yz), rough * uProbeMip).rgb; }

/** 城市夜景的低频环境光：天光来自云底，侧光和下光来自街面 */
vec3 ambient(vec3 wp, vec3 n) {
  vec3 sky = mix(uFogLow, uSkyGlow, .5) * (.35 + .25 * n.y);
  return sky * .34 + localLight(wp, n) * (.75 - .3 * n.y) + uFlash * vec3(.5, .6, .9) * max(0.0, n.y * .6 + .4);
}
`

export interface MatOptions {
  vertex: string
  fragment: string
  uniforms?: Record<string, THREE.IUniform>
  defines?: Record<string, string | number>
  transparent?: boolean
  additive?: boolean
  side?: THREE.Side
  depthWrite?: boolean
  depthTest?: boolean
}

/** 创建自定义材质：自动带上公共 uniform 与 GLSL 公共段 */
export function material(o: MatOptions) {
  return new THREE.ShaderMaterial({
    vertexShader: COMMON.replace(/uniform samplerCube[^\n]*\n/, '').replace(/vec3 probe\([^\n]*\n/, '') + o.vertex,
    fragmentShader: COMMON + o.fragment,
    uniforms: { ...shared, ...o.uniforms },
    defines: o.defines ?? {},
    transparent: o.transparent ?? o.additive ?? false,
    blending: o.additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    side: o.side ?? THREE.FrontSide,
    depthWrite: o.depthWrite ?? !(o.transparent || o.additive),
    depthTest: o.depthTest ?? true,
  })
}

/** 灯光图：把每个发光体的颜色铺到 xz 平面的纹理上，供任何表面和雾取用 */
export class LightMap {
  private readonly size = 512
  private readonly data = new Float32Array(this.size * this.size * 5)
  private readonly x0: number
  private readonly z0: number
  private readonly span: number
  texture: THREE.DataTexture | null = null

  constructor(box: THREE.Box2) {
    const w = Math.max(box.max.x - box.min.x, box.max.y - box.min.y) + 160
    this.span = w
    this.x0 = (box.min.x + box.max.x - w) / 2
    this.z0 = (box.min.y + box.max.y - w) / 2
  }

  add(x: number, y: number, z: number, color: THREE.Color, intensity: number, radius: number) {
    const { size, data } = this
    const k = size / this.span
    const cx = (x - this.x0) * k, cz = (z - this.z0) * k, r = Math.max(1.5, radius * k)
    for (let j = Math.max(0, Math.floor(cz - r)); j <= Math.min(size - 1, cz + r); j++) {
      for (let i = Math.max(0, Math.floor(cx - r)); i <= Math.min(size - 1, cx + r); i++) {
        const d = Math.hypot(i + 0.5 - cx, j + 0.5 - cz) / r
        if (d >= 1) continue
        const w = (1 - d * d) ** 2 * intensity
        const o = (j * size + i) * 5
        data[o] += color.r * w; data[o + 1] += color.g * w; data[o + 2] += color.b * w
        data[o + 3] += y * w; data[o + 4] += w
      }
    }
  }

  build() {
    const n = this.size * this.size
    const out = new Uint16Array(n * 4)
    const half = THREE.DataUtils.toHalfFloat
    for (let i = 0; i < n; i++) {
      const o = i * 5
      // 软压缩，灯多的地方不至于爆掉
      const peak = Math.max(this.data[o], this.data[o + 1], this.data[o + 2])
      const s = 1 / (1 + peak * 0.32)
      out[i * 4] = half(this.data[o] * s); out[i * 4 + 1] = half(this.data[o + 1] * s); out[i * 4 + 2] = half(this.data[o + 2] * s)
      out[i * 4 + 3] = half(this.data[o + 4] > 0 ? this.data[o + 3] / this.data[o + 4] : 0)
    }
    const t = new THREE.DataTexture(out, this.size, this.size, THREE.RGBAFormat, THREE.HalfFloatType)
    t.minFilter = t.magFilter = THREE.LinearFilter
    t.needsUpdate = true
    this.texture = t
    shared.uLight.value = t
    shared.uLightRect.value.set(this.x0, this.z0, 1 / this.span, 1 / this.span)
  }

  dispose() { this.texture?.dispose() }
}
