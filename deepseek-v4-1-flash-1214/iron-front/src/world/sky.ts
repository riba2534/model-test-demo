import * as THREE from 'three'
import type { Quality } from '../config.ts'
import { renderedTerrainHeightAt, worldQuality } from './worldMath.ts'

/** Sun sits low in the west-south-west for a warm late-afternoon look. */
export const SUN_DIRECTION = new THREE.Vector3(-0.58, 0.36, 0.73).normalize()

export const FOG_COLOR = new THREE.Color('#c3b7a1')
export const SUN_COLOR = new THREE.Color('#ffd2a0')
export const SKY_ZENITH = new THREE.Color('#2f5fa8')
export const SKY_HORIZON = new THREE.Color('#e2cba6')
export const HEMI_SKY = new THREE.Color('#b8c8e0')
export const HEMI_GROUND = new THREE.Color('#6d5c42')

const skyVertex = /* glsl */ `
varying vec3 vDirection;

void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  vDirection = world.xyz - cameraPosition;
  vec4 clip = projectionMatrix * viewMatrix * world;
  gl_Position = clip.xyww;
}
`

const skyFragment = /* glsl */ `
uniform vec3 uSunDir;
uniform float uTime;
uniform vec3 uZenith;
uniform vec3 uHorizon;
uniform vec3 uFog;
uniform vec3 uSunColor;
uniform vec3 uCloudLit;
uniform vec3 uCloudDark;
uniform vec3 uGround;

varying vec3 vDirection;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
  for (int i = 0; i < 5; i++) {
    v += a * vnoise(p);
    p = rot * p * 2.03 + vec2(17.3, 9.1);
    a *= 0.5;
  }
  return v;
}

void main() {
  vec3 d = normalize(vDirection);
  vec3 sunDir = normalize(uSunDir);
  float h = max(d.y, 0.0);

  // base atmospheric gradient
  float gradT = pow(1.0 - h, 3.2);
  vec3 col = mix(uZenith, uHorizon, gradT);
  // slightly deeper rich band overhead
  col = mix(col, uZenith * 0.86, smoothstep(0.45, 1.0, d.y) * 0.45);

  float sd = max(dot(d, sunDir), 0.0);

  // horizon warm scattering toward the sun
  vec3 flatDir = normalize(vec3(d.x, 0.0001, d.z));
  vec3 flatSun = normalize(vec3(sunDir.x, 0.0001, sunDir.z));
  float az = max(dot(flatDir, flatSun), 0.0);
  col += uSunColor * pow(az, 4.0) * exp(-h * 6.5) * 0.42;
  col += uSunColor * pow(az, 16.0) * exp(-h * 12.0) * 0.35;

  // sun halo and disc
  col += uSunColor * (pow(sd, 4.0) * 0.085 + pow(sd, 30.0) * 0.32 + pow(sd, 260.0) * 1.1);
  float disc = smoothstep(0.99976, 0.99994, sd);
  col += uSunColor * disc * 7.0;

  // procedural clouds on a dome projection
  if (d.y > -0.02) {
    float domeDen = max(d.y + 0.16, 0.06);
    vec2 cuv = d.xz / domeDen;
    vec2 wind = vec2(uTime * 0.0035, uTime * 0.0012);
    vec2 p1 = cuv * 0.42 + wind;
    float base = fbm(p1);
    float detail = fbm(p1 * 2.6 - wind * 1.7 + 4.1);
    float dens = base * 0.72 + detail * 0.28;
    // second thin high layer
    float wisp = fbm(cuv * 0.8 + wind * 2.4 + 11.0);
    float cover = smoothstep(0.535, 0.64, dens);
    float wispCover = smoothstep(0.6, 0.78, wisp) * 0.22;
    float cloudAmount = clamp(cover + wispCover * (1.0 - cover), 0.0, 1.0);
    // fake self-shadowing: sample toward the sun
    float baseSun = fbm(p1 + sunDir.xz * 0.11 + vec2(0.03, 0.02));
    float lit = clamp(0.56 + (base - baseSun) * 3.0 + (dens - 0.55) * 1.4, 0.0, 1.0);
    vec3 cloudCol = mix(uCloudDark, uCloudLit, lit);
    cloudCol += uSunColor * pow(sd, 5.0) * 0.5 * (0.4 + lit * 0.6);
    float horizonFade = smoothstep(0.02, 0.2, d.y);
    // soften clouds near horizon
    col = mix(col, cloudCol, cloudAmount * 0.88 * horizonFade);
  }

  // below the horizon: haze / distant land
  if (d.y < 0.05) {
    vec3 low = mix(uFog, uGround, smoothstep(0.02, -0.25, d.y));
    col = mix(col, low, smoothstep(0.07, 0.0, d.y));
  }
  // horizon haze band merges with scene fog
  col = mix(col, uFog * 1.02, smoothstep(0.11, 0.0, d.y) * 0.55);

  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`

export interface SkySystem {
  group: THREE.Group
  skyMesh: THREE.Mesh
  skyMaterial: THREE.ShaderMaterial
  sunLight: THREE.DirectionalLight
  hemiLight: THREE.HemisphereLight
  fog: THREE.FogExp2
  sunDir: THREE.Vector3
  update(dt: number, time: number, camera: THREE.Camera): void
  setQuality(q: Quality): void
  dispose(): void
}

const _camDir = new THREE.Vector3()
const _focus = new THREE.Vector3()
const _right = new THREE.Vector3()
const _up = new THREE.Vector3()
const _tmp = new THREE.Vector3()
const WORLD_UP = new THREE.Vector3(0, 1, 0)

export function buildSky(scene: THREE.Scene, quality: Quality, envTexture: THREE.Texture): SkySystem {
  const qs = worldQuality(quality)
  const group = new THREE.Group()
  group.name = 'sky-system'

  const uniforms = {
    uSunDir: { value: SUN_DIRECTION.clone() },
    uTime: { value: 0 },
    uZenith: { value: SKY_ZENITH.clone() },
    uHorizon: { value: SKY_HORIZON.clone() },
    uFog: { value: FOG_COLOR.clone() },
    uSunColor: { value: SUN_COLOR.clone() },
    uCloudLit: { value: new THREE.Color('#fff0d8') },
    uCloudDark: { value: new THREE.Color('#76829a') },
    uGround: { value: new THREE.Color('#8a8069') },
  }

  const skyMaterial = new THREE.ShaderMaterial({
    name: 'IronFrontSky',
    uniforms,
    vertexShader: skyVertex,
    fragmentShader: skyFragment,
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: false,
    fog: false,
  })
  const skyMesh = new THREE.Mesh(new THREE.SphereGeometry(10, 32, 16), skyMaterial)
  skyMesh.name = 'sky-dome'
  skyMesh.frustumCulled = false
  skyMesh.renderOrder = -1000
  skyMesh.matrixAutoUpdate = true
  group.add(skyMesh)

  const sunLight = new THREE.DirectionalLight(SUN_COLOR, 3.0)
  sunLight.name = 'sun-light'
  sunLight.castShadow = true
  sunLight.shadow.mapSize.set(qs.shadowMapSize, qs.shadowMapSize)
  sunLight.shadow.camera.near = 10
  sunLight.shadow.camera.far = 560
  sunLight.shadow.bias = -0.00025
  sunLight.shadow.normalBias = 0.55
  sunLight.shadow.radius = 1.6
  sunLight.shadow.camera.left = -qs.shadowExtent
  sunLight.shadow.camera.right = qs.shadowExtent
  sunLight.shadow.camera.top = qs.shadowExtent
  sunLight.shadow.camera.bottom = -qs.shadowExtent
  sunLight.shadow.camera.updateProjectionMatrix()
  group.add(sunLight)
  group.add(sunLight.target)

  const hemiLight = new THREE.HemisphereLight(HEMI_SKY, HEMI_GROUND, 0.82)
  hemiLight.name = 'hemi-light'
  group.add(hemiLight)

  const fog = new THREE.FogExp2(FOG_COLOR.getHex(), 0.00105)
  fog.color.copy(FOG_COLOR)
  scene.fog = fog
  scene.background = null
  scene.environment = envTexture
  scene.environmentIntensity = 0.66

  scene.add(group)

  let extent = qs.shadowExtent
  let mapSize = qs.shadowMapSize

  const applyFocus = (camera: THREE.Camera) => {
    camera.getWorldDirection(_camDir)
    _focus.copy(camera.position).addScaledVector(_camDir, 36)
    const groundY = renderedTerrainHeightAt(_focus.x, _focus.z)
    const midY = groundY + 1.2
    _focus.y = _focus.y * 0.5 + midY * 0.5
    // snap target to shadow texel grid in light space to prevent shimmering
    const forward = _tmp.copy(SUN_DIRECTION).multiplyScalar(-1)
    _right.crossVectors(WORLD_UP, forward)
    if (_right.lengthSq() < 1e-6) _right.set(1, 0, 0)
    _right.normalize()
    _up.crossVectors(forward, _right).normalize()
    const texel = (extent * 2) / mapSize
    const rx = Math.round(_focus.dot(_right) / texel) * texel
    const ry = Math.round(_focus.dot(_up) / texel) * texel
    const rz = _focus.dot(forward)
    _focus.set(0, 0, 0).addScaledVector(_right, rx).addScaledVector(_up, ry).addScaledVector(forward, rz)
    sunLight.target.position.copy(_focus)
    sunLight.position.copy(_focus).addScaledVector(SUN_DIRECTION, 230)
  }

  return {
    group,
    skyMesh,
    skyMaterial,
    sunLight,
    hemiLight,
    fog,
    sunDir: SUN_DIRECTION.clone(),
    update(_dt, time, camera) {
      uniforms.uTime.value = time
      skyMesh.position.copy(camera.position)
      applyFocus(camera)
    },
    setQuality(q) {
      const nq = worldQuality(q)
      if (nq.shadowMapSize !== mapSize) {
        mapSize = nq.shadowMapSize
        sunLight.shadow.mapSize.set(mapSize, mapSize)
        if (sunLight.shadow.map) {
          sunLight.shadow.map.dispose()
          sunLight.shadow.map = null
        }
      }
      if (nq.shadowExtent !== extent) {
        extent = nq.shadowExtent
        sunLight.shadow.camera.left = -extent
        sunLight.shadow.camera.right = extent
        sunLight.shadow.camera.top = extent
        sunLight.shadow.camera.bottom = -extent
        sunLight.shadow.camera.updateProjectionMatrix()
      }
    },
    dispose() {
      if (scene.fog === fog) scene.fog = null
      if (scene.environment === envTexture) scene.environment = null
      scene.remove(group)
      skyMesh.geometry.dispose()
      skyMaterial.dispose()
      if (sunLight.shadow.map) {
        sunLight.shadow.map.dispose()
        sunLight.shadow.map = null
      }
      sunLight.dispose()
      hemiLight.dispose()
    },
  }
}
