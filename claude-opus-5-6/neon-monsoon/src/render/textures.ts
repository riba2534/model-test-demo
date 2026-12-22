import * as THREE from 'three'
import { shared } from './shared.ts'

const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2))
const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)
quad.frustumCulled = false

/** 全屏跑一次片元着色器 */
export function blit(renderer: THREE.WebGLRenderer, mat: THREE.Material, target: THREE.WebGLRenderTarget | null) {
  quad.material = mat
  renderer.setRenderTarget(target)
  renderer.render(quad, cam)
}

export const FULLSCREEN = /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`

const PERIODIC = /* glsl */ `
varying vec2 vUv;
vec2 h22(vec2 p) { vec3 a = fract(vec3(p.xyx) * vec3(.1031, .1030, .0973)); a += dot(a, a.yzx + 33.33); return fract((a.xx + a.yz) * a.zy); }
float h21(vec2 p) { return h22(p).x; }
float vnoise(vec2 p, float per) {
  vec2 i = floor(p), f = fract(p); f = f * f * f * (f * (f * 6. - 15.) + 10.);
  vec2 a = mod(i, per), b = mod(i + 1., per);
  return mix(mix(h21(a), h21(vec2(b.x, a.y)), f.x), mix(h21(vec2(a.x, b.y)), h21(b), f.x), f.y);
}
float fbm(vec2 uv, float per, int oct) { float s = 0., a = .5, n = 0.; for (int i = 0; i < oct; i++) { s += a * vnoise(uv * per, per); n += a; per *= 2.; a *= .5; } return s / n; }
vec2 worley(vec2 uv, float per) {
  vec2 p = uv * per, i = floor(p), f = fract(p); float d1 = 9., d2 = 9.;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 g = vec2(x, y), o = h22(mod(i + g, per)); float d = length(g + o - f);
    if (d < d1) { d2 = d1; d1 = d; } else d2 = min(d2, d);
  }
  return vec2(d1, d2);
}
`

function bake(renderer: THREE.WebGLRenderer, size: number, body: string) {
  const rt = new THREE.WebGLRenderTarget(size, size, {
    depthBuffer: false, generateMipmaps: true,
    minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter,
    wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping,
    anisotropy: Math.min(12, renderer.capabilities.getMaxAnisotropy()),
  })
  const m = new THREE.ShaderMaterial({ vertexShader: FULLSCREEN, fragmentShader: PERIODIC + body, depthTest: false, depthWrite: false })
  blit(renderer, m, rt)
  renderer.setRenderTarget(null)
  m.dispose()
  return rt.texture
}

export interface Baked { asphalt: THREE.Texture; panel: THREE.Texture }

/** 启动时在 GPU 上烘焙可平铺纹理：有完整 mip 与各向异性过滤，比逐像素算噪声干净 */
export function bakeTextures(renderer: THREE.WebGLRenderer): Baked {
  // r: fbm, g: 细胞噪声, b: 白噪声, a: 高频 fbm
  shared.uNoise.value = bake(renderer, 512, /* glsl */ `
    void main() {
      vec2 w = worley(vUv, 16.);
      gl_FragColor = vec4(fbm(vUv, 4., 7), w.x, h21(floor(vUv * 512.) + 7.), fbm(vUv + .37, 24., 4));
    }`)
  // 沥青：rg 法线, b 骨料明度, a 高度
  const asphalt = bake(renderer, 1024, /* glsl */ `
    float height(vec2 uv) {
      vec2 a = worley(uv, 96.), b = worley(uv + .31, 170.);
      float stone = smoothstep(.62, .12, a.x) * .7 + smoothstep(.6, .1, b.x) * .35;
      float worn = fbm(uv, 6., 5);
      vec2 c = worley(uv + (fbm(uv, 12., 3) - .5) * .09, 5.);
      float crack = smoothstep(.0, .035, c.y - c.x) ;
      crack = mix(1., crack, smoothstep(.52, .7, fbm(uv + .5, 5., 3)));
      return stone * mix(.5, 1., worn) * mix(.5, 1., crack) - (1. - crack) * .35;
    }
    void main() {
      float e = 1. / 1024.;
      float h = height(vUv), hx = height(vUv + vec2(e, 0.)), hy = height(vUv + vec2(0., e));
      vec2 n = vec2(h - hx, h - hy) * 1.15;
      vec2 cell = floor(vUv * 96.);
      float tone = mix(.55, 1., h21(cell)) * (.55 + .6 * h) * (.7 + .6 * fbm(vUv, 8., 4));
      gl_FragColor = vec4(n * .5 + .5, tone, h * .6 + .4);
    }`)
  // 旧金属与混凝土共用：rg 法线, b 污渍, a 竖向水痕
  const panel = bake(renderer, 512, /* glsl */ `
    float height(vec2 uv) { return fbm(uv, 32., 4) * .5 + smoothstep(.5, .2, worley(uv, 40.).x) * .12; }
    void main() {
      float e = 1. / 512.;
      float h = height(vUv);
      vec2 n = vec2(h - height(vUv + vec2(e, 0.)), h - height(vUv + vec2(0., e))) * 3.;
      float streak = fbm(vec2(vUv.x, vUv.y * .0625 * 2.), 64., 2) * fbm(vUv, 5., 4) * 1.9;
      gl_FragColor = vec4(n * .5 + .5, fbm(vUv + .2, 7., 6), streak);
    }`)
  return { asphalt, panel }
}
