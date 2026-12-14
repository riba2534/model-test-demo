import * as THREE from 'three'
import { WATER_LEVEL } from '../config.ts'
import type { WorldTextures } from './textures.ts'
import { WATER_DEPTH_HALF } from './textures.ts'
import { sampleRiverRibbon } from './worldMath.ts'
import { FOG_COLOR, SKY_HORIZON, SKY_ZENITH, SUN_COLOR, SUN_DIRECTION } from './sky.ts'

export interface WaterSystem {
  mesh: THREE.Mesh
  update(time: number): void
  dispose(): void
}

const halfWidth = 34

const waterVertex = /* glsl */ `
varying vec3 vWorldPos;
#include <fog_pars_vertex>

void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorldPos = wp.xyz;
  vec4 mvPosition = viewMatrix * wp;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}
`

const waterFragment = /* glsl */ `
uniform float uTime;
uniform sampler2D uDepthTex;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uZenith;
uniform vec3 uHorizon;
uniform vec3 uFog;
uniform vec3 uDeep;
uniform vec3 uShallow;

varying vec3 vWorldPos;

#include <fog_pars_fragment>

float w_hash(vec2 p) {
  p = fract(p * vec2(127.1, 311.7));
  p += dot(p, p + 34.7);
  return fract(p.x * p.y);
}

float w_noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = w_hash(i);
  float b = w_hash(i + vec2(1.0, 0.0));
  float c = w_hash(i + vec2(0.0, 1.0));
  float d = w_hash(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

float w_fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 3; i++) {
    v += a * w_noise(p);
    p = p * 2.1 + vec2(11.7, 5.3);
    a *= 0.5;
  }
  return v;
}

void main() {
  vec2 p = vWorldPos.xz;
  float t = uTime;

  // depth below the water plane baked from terrainHeightAt
  vec2 duv = (p + vec2(${WATER_DEPTH_HALF.toFixed(1)})) / ${(WATER_DEPTH_HALF * 2).toFixed(1)};
  float depth = texture2D(uDepthTex, duv).r * 4.5;

  // layered flowing ripples: gradient of a small sum of directional waves + noise chop
  vec2 grad = vec2(0.0);
  float ph;
  ph = dot(p, vec2(0.21, 0.13)) + t * 1.15;
  grad += vec2(0.21, 0.13) * cos(ph) * 0.065;
  ph = dot(p, vec2(-0.17, 0.29)) + t * 1.4;
  grad += vec2(-0.17, 0.29) * cos(ph) * 0.06;
  ph = dot(p, vec2(0.48, 0.37)) + t * 1.9;
  grad += vec2(0.48, 0.37) * cos(ph) * 0.045;
  ph = dot(p, vec2(-0.62, -0.31)) + t * 2.3;
  grad += vec2(-0.62, -0.31) * cos(ph) * 0.038;
  ph = dot(p, vec2(1.3, -0.9)) + t * 3.1;
  grad += vec2(1.3, -0.9) * cos(ph) * 0.03;
  ph = dot(p, vec2(-1.7, 1.4)) + t * 3.9;
  grad += vec2(-1.7, 1.4) * cos(ph) * 0.025;
  ph = dot(p, vec2(3.1, 2.2)) + t * 4.6;
  grad += vec2(3.1, 2.2) * cos(ph) * 0.017;

  // choppy noise perturbation (finite differences), two scales
  vec2 np = p * 1.25 + vec2(t * 0.24, -t * 0.11);
  float nC = w_noise(np);
  float nX = w_noise(np + vec2(0.1, 0.0));
  float nY = w_noise(np + vec2(0.0, 0.1));
  grad += vec2(nX - nC, nY - nC) * 0.8;
  vec2 np2 = p * 3.4 + vec2(-t * 0.35, t * 0.22);
  float mC = w_noise(np2);
  float mX = w_noise(np2 + vec2(0.12, 0.0));
  float mY = w_noise(np2 + vec2(0.0, 0.12));
  grad += vec2(mX - mC, mY - mC) * 0.45;
  // calm the surface a touch in very shallow water
  float chop = mix(0.35, 1.0, smoothstep(0.0, 0.6, depth));
  grad *= chop;

  vec3 N = normalize(vec3(-grad.x, 1.0, -grad.y));
  vec3 V = normalize(cameraPosition - vWorldPos);
  vec3 L = normalize(uSunDir);

  float ndv = max(dot(N, V), 0.0);
  float fresnel = 0.02 + 0.36 * pow(1.0 - ndv, 4.0);

  // reflected sky gradient (kept blue and muted so the river keeps its body colour)
  vec3 R = reflect(-V, N);
  float up = clamp(R.y, 0.0, 1.0);
  vec3 refl = mix(uHorizon * vec3(0.32, 0.38, 0.44), uZenith * vec3(0.52, 0.66, 0.8), pow(up, 0.3));
  // horizon haze on grazing reflections
  refl = mix(uFog * 0.45, refl, smoothstep(0.0, 0.1, up));

  // water body colours by depth
  vec3 body = mix(uShallow, uDeep, smoothstep(0.15, 1.35, depth));
  // flowing tonal streaks inside the water
  float flow = w_fbm(p * vec2(0.35, 1.1) + vec2(t * 0.16, -t * 0.05));
  body *= 0.82 + 0.36 * flow;
  // add some sky ambient into the body
  body += uZenith * 0.03;

  vec3 col = mix(body, refl, clamp(fresnel, 0.0, 0.62));

  // sun glints
  vec3 H = normalize(L + V);
  float ndh = max(dot(N, H), 0.0);
  float spec = pow(ndh, 240.0) * 3.0 + pow(ndh, 30.0) * 0.15;
  col += uSunColor * spec;

  // shoreline foam
  float foamNoise = w_fbm(p * 1.35 + vec2(t * 0.25, -t * 0.16));
  float foamBand = 1.0 - smoothstep(0.015, 0.24, depth + (foamNoise - 0.5) * 0.15);
  float foam = smoothstep(0.34, 0.78, foamBand * (0.5 + foamNoise * 0.78)) * 0.82;
  // faint drifting foam streaks in shallows
  float streaks = smoothstep(0.66, 0.82, w_fbm(p * vec2(0.6, 2.4) + vec2(t * 0.18, 0.0))) * (1.0 - smoothstep(0.2, 0.9, depth)) * 0.22;
  foam = clamp(foam + streaks, 0.0, 1.0);
  col = mix(col, vec3(0.76, 0.8, 0.78), foam * 0.65);

  float alpha = mix(0.74, 0.97, smoothstep(0.0, 0.75, depth));
  alpha = max(alpha, foam * 0.85);
  alpha *= smoothstep(0.0, 0.05, depth);

  gl_FragColor = vec4(col, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}
`

export function buildWater(tex: WorldTextures): WaterSystem {
  const samples = sampleRiverRibbon(11)
  const n = samples.length
  const positions = new Float32Array(n * 2 * 3)
  const uvs = new Float32Array(n * 2 * 2)
  const indices: number[] = []
  for (let i = 0; i < n; i++) {
    const s = samples[i]
    const lx = s.x + s.nx * halfWidth
    const lz = s.z + s.nz * halfWidth
    const rx = s.x - s.nx * halfWidth
    const rz = s.z - s.nz * halfWidth
    positions[i * 6] = lx
    positions[i * 6 + 1] = 0
    positions[i * 6 + 2] = lz
    positions[i * 6 + 3] = rx
    positions[i * 6 + 4] = 0
    positions[i * 6 + 5] = rz
    uvs[i * 4] = 0
    uvs[i * 4 + 1] = s.arc * 0.05
    uvs[i * 4 + 2] = 1
    uvs[i * 4 + 3] = s.arc * 0.05
    if (i < n - 1) {
      const a = i * 2
      const b = i * 2 + 1
      const c = (i + 1) * 2
      const d = (i + 1) * 2 + 1
      indices.push(a, c, b, b, c, d)
    }
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  geo.computeBoundingSphere()

  const uniforms = THREE.UniformsUtils.merge([
    THREE.UniformsLib.fog,
    {
      uTime: { value: 0 },
      uDepthTex: { value: null as THREE.Texture | null },
      uSunDir: { value: SUN_DIRECTION.clone() },
      uSunColor: { value: SUN_COLOR.clone() },
      uZenith: { value: SKY_ZENITH.clone() },
      uHorizon: { value: SKY_HORIZON.clone() },
      uFog: { value: FOG_COLOR.clone() },
      uDeep: { value: new THREE.Color('#133a40') },
      uShallow: { value: new THREE.Color('#46553a') },
    },
  ])
  uniforms.uDepthTex.value = tex.waterDepth

  const material = new THREE.ShaderMaterial({
    name: 'IronFrontWater',
    uniforms,
    vertexShader: waterVertex,
    fragmentShader: waterFragment,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    fog: true,
  })

  const mesh = new THREE.Mesh(geo, material)
  mesh.name = 'river-water'
  mesh.position.y = WATER_LEVEL
  mesh.renderOrder = 2
  mesh.frustumCulled = false

  return {
    mesh,
    update(time) {
      uniforms.uTime.value = time
    },
    dispose() {
      geo.dispose()
      material.dispose()
    },
  }
}
