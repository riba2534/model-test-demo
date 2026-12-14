import * as THREE from 'three'
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js'
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js'
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js'
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js'
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js'
import type { Quality } from '../config.ts'
import type { RendererHandle } from '../contracts.ts'
import { effectivePixelRatio } from './pixelRatio.ts'

/**
 * Final post pass, executed after OutputPass so it works on sRGB-encoded colour:
 * subtle warm grade, contrast, vignette, film grain, optional chromatic aberration and FXAA.
 */
const GradeShader = {
  name: 'IronFrontGradeShader',
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uResolution: { value: new THREE.Vector2(1, 1) },
    uTime: { value: 0 },
    uWarmth: { value: 0.05 },
    uContrast: { value: 1.045 },
    uSaturation: { value: 1.06 },
    uVignette: { value: 0.36 },
    uGrain: { value: 0.028 },
    uChroma: { value: 0.0012 },
    uFxaa: { value: 1 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    precision highp float;

    uniform sampler2D tDiffuse;
    uniform vec2 uResolution;
    uniform float uTime;
    uniform float uWarmth;
    uniform float uContrast;
    uniform float uSaturation;
    uniform float uVignette;
    uniform float uGrain;
    uniform float uChroma;
    uniform float uFxaa;

    varying vec2 vUv;

    const float FXAA_SPAN_MAX = 8.0;
    const float FXAA_REDUCE_MUL = 0.125;
    const float FXAA_REDUCE_MIN = 0.0078125;

    float luma(vec3 c) {
      return dot(c, vec3(0.299, 0.587, 0.114));
    }

    vec3 sampleFxaa(vec2 uv) {
      vec3 rgbM = texture2D(tDiffuse, uv).rgb;
      if (uFxaa < 0.5) return rgbM;
      vec2 texel = 1.0 / uResolution;
      vec3 rgbNW = texture2D(tDiffuse, uv + vec2(-1.0, -1.0) * texel).rgb;
      vec3 rgbNE = texture2D(tDiffuse, uv + vec2(1.0, -1.0) * texel).rgb;
      vec3 rgbSW = texture2D(tDiffuse, uv + vec2(-1.0, 1.0) * texel).rgb;
      vec3 rgbSE = texture2D(tDiffuse, uv + vec2(1.0, 1.0) * texel).rgb;

      float lumaM = luma(rgbM);
      float lumaNW = luma(rgbNW);
      float lumaNE = luma(rgbNE);
      float lumaSW = luma(rgbSW);
      float lumaSE = luma(rgbSE);

      float lumaMin = min(lumaM, min(min(lumaNW, lumaNE), min(lumaSW, lumaSE)));
      float lumaMax = max(lumaM, max(max(lumaNW, lumaNE), max(lumaSW, lumaSE)));
      if (lumaMax - lumaMin < max(0.0312, lumaMax * 0.125)) return rgbM;

      vec2 dir;
      dir.x = -((lumaNW + lumaNE) - (lumaSW + lumaSE));
      dir.y = ((lumaNW + lumaSW) - (lumaNE + lumaSE));

      float dirReduce = max((lumaNW + lumaNE + lumaSW + lumaSE) * (0.25 * FXAA_REDUCE_MUL), FXAA_REDUCE_MIN);
      float rcpDirMin = 1.0 / (min(abs(dir.x), abs(dir.y)) + dirReduce);
      dir = min(vec2(FXAA_SPAN_MAX), max(vec2(-FXAA_SPAN_MAX), dir * rcpDirMin)) * texel;

      vec3 rgbA = 0.5 * (
        texture2D(tDiffuse, uv + dir * (1.0 / 3.0 - 0.5)).rgb +
        texture2D(tDiffuse, uv + dir * (2.0 / 3.0 - 0.5)).rgb
      );
      vec3 rgbB = rgbA * 0.5 + 0.25 * (
        texture2D(tDiffuse, uv + dir * -0.5).rgb +
        texture2D(tDiffuse, uv + dir * 0.5).rgb
      );
      float lumaB = luma(rgbB);
      if ((lumaB < lumaMin) || (lumaB > lumaMax)) return rgbA;
      return rgbB;
    }

    void main() {
      vec3 color = sampleFxaa(vUv);

      if (uChroma > 0.00001) {
        vec2 d = vUv - 0.5;
        vec2 shift = d * (uChroma * dot(d, d));
        color.r = texture2D(tDiffuse, vUv + shift).r;
        color.b = texture2D(tDiffuse, vUv - shift).b;
      }

      // gentle cinematic grade: slight saturation lift, warm bias, mild contrast
      float l = luma(color);
      color = mix(vec3(l), color, uSaturation);
      color *= vec3(1.0 + uWarmth, 1.0 + uWarmth * 0.22, 1.0 - uWarmth * 0.85);
      color = (color - 0.5) * uContrast + 0.5;
      color = max(color, vec3(0.0));

      // vignette
      float dist = length(vUv - 0.5);
      float vig = 1.0 - smoothstep(0.3, 0.86, dist);
      color *= mix(1.0, vig, uVignette);

      // film grain (less intrusive in bright areas)
      float seed = fract(sin(dot(vUv * uResolution + fract(uTime) * 97.0, vec2(12.9898, 78.233))) * 43758.5453);
      float grain = seed - 0.5;
      color += grain * uGrain * (1.0 - 0.55 * clamp(luma(color), 0.0, 1.0));

      gl_FragColor = vec4(clamp(color, 0.0, 1.0), 1.0);
    }
  `,
}

interface GradeParams {
  bloom: boolean
  bloomStrength: number
  bloomRadius: number
  bloomThreshold: number
  warmth: number
  contrast: number
  saturation: number
  vignette: number
  grain: number
  chroma: number
  fxaa: boolean
}

const QUALITY_PARAMS: Record<Quality, GradeParams> = {
  0: {
    bloom: false,
    bloomStrength: 0,
    bloomRadius: 0.4,
    bloomThreshold: 0.9,
    warmth: 0.04,
    contrast: 1.03,
    saturation: 1.04,
    vignette: 0.3,
    grain: 0.022,
    chroma: 0,
    fxaa: true,
  },
  1: {
    bloom: true,
    bloomStrength: 0.15,
    bloomRadius: 0.45,
    bloomThreshold: 0.87,
    warmth: 0.045,
    contrast: 1.04,
    saturation: 1.05,
    vignette: 0.33,
    grain: 0.026,
    chroma: 0,
    fxaa: true,
  },
  2: {
    bloom: true,
    bloomStrength: 0.22,
    bloomRadius: 0.5,
    bloomThreshold: 0.85,
    warmth: 0.05,
    contrast: 1.045,
    saturation: 1.06,
    vignette: 0.36,
    grain: 0.028,
    chroma: 0.0012,
    fxaa: true,
  },
  3: {
    bloom: true,
    bloomStrength: 0.28,
    bloomRadius: 0.55,
    bloomThreshold: 0.84,
    warmth: 0.055,
    contrast: 1.05,
    saturation: 1.07,
    vignette: 0.38,
    grain: 0.03,
    chroma: 0.0022,
    fxaa: true,
  },
}

export function createRenderer(canvas: HTMLCanvasElement, initialQuality: Quality): RendererHandle {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: initialQuality <= 1,
    powerPreference: 'high-performance',
    alpha: false,
    stencil: false,
  })
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.08
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFSoftShadowMap
  renderer.setClearColor(0x000000, 1)

  const composer = new EffectComposer(renderer)
  const dummyScene = new THREE.Scene()
  const dummyCamera = new THREE.PerspectiveCamera(55, 1, 0.1, 2000)
  const renderPass = new RenderPass(dummyScene, dummyCamera)
  const bloomPass = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.22, 0.5, 0.85)
  const outputPass = new OutputPass()
  const fxPass = new ShaderPass(GradeShader)

  composer.addPass(renderPass)
  composer.addPass(bloomPass)
  composer.addPass(outputPass)
  composer.addPass(fxPass)

  let quality: Quality = initialQuality
  let cssWidth = 1
  let cssHeight = 1
  let deviceDpr = 1
  let disposed = false

  function applyQuality(q: Quality): void {
    quality = q
    const p = QUALITY_PARAMS[q]
    bloomPass.enabled = p.bloom
    bloomPass.strength = p.bloomStrength
    bloomPass.radius = p.bloomRadius
    bloomPass.threshold = p.bloomThreshold
    const u = fxPass.uniforms
    u.uWarmth.value = p.warmth
    u.uContrast.value = p.contrast
    u.uSaturation.value = p.saturation
    u.uVignette.value = p.vignette
    u.uGrain.value = p.grain
    u.uChroma.value = p.chroma
    u.uFxaa.value = p.fxaa ? 1 : 0
  }

  function resize(): void {
    const eff = effectivePixelRatio(quality, deviceDpr)
    renderer.setPixelRatio(eff)
    renderer.setSize(cssWidth, cssHeight, false)
    composer.setPixelRatio(eff)
    composer.setSize(cssWidth, cssHeight)
    fxPass.uniforms.uResolution.value.set(Math.max(1, Math.round(cssWidth * eff)), Math.max(1, Math.round(cssHeight * eff)))
  }

  applyQuality(initialQuality)
  cssWidth = Math.max(1, canvas.clientWidth || 1)
  cssHeight = Math.max(1, canvas.clientHeight || 1)
  deviceDpr = typeof window !== 'undefined' && window.devicePixelRatio ? window.devicePixelRatio : 1
  resize()

  return {
    canvas,
    render(scene: THREE.Scene, camera: THREE.Camera, dt: number, time: number) {
      if (disposed) return
      renderPass.scene = scene
      renderPass.camera = camera
      fxPass.uniforms.uTime.value = time
      composer.render(dt)
    },
    setSize(width: number, height: number, pixelRatio: number) {
      if (disposed) return
      cssWidth = Math.max(1, width)
      cssHeight = Math.max(1, height)
      deviceDpr = Number.isFinite(pixelRatio) && pixelRatio > 0 ? pixelRatio : 1
      resize()
    },
    setQuality(q: Quality) {
      if (disposed) return
      if (q !== quality) {
        applyQuality(q)
        resize()
      }
    },
    dispose() {
      if (disposed) return
      disposed = true
      bloomPass.dispose()
      outputPass.dispose()
      fxPass.dispose()
      renderPass.dispose()
      composer.dispose()
      renderer.dispose()
    },
  }
}
