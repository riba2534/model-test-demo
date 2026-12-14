import * as THREE from 'three'
import type { Quality } from '../config.ts'
import { fieldUniforms } from './textures.ts'
import type { WorldTextures } from './textures.ts'
import { buildTerrainGrid, worldQuality } from './worldMath.ts'

export interface TerrainSystem {
  mesh: THREE.Mesh
  setQuality(q: Quality): void
  dispose(): void
}

const FIELD_COUNT = 7

const terrainVertexHead = /* glsl */ `
varying vec3 vWPos;
varying vec3 vWNorm;
`

const terrainVertexBody = /* glsl */ `
  #include <begin_vertex>
  vec4 tfWorld = modelMatrix * vec4(transformed, 1.0);
  vWPos = tfWorld.xyz;
  vWNorm = normalize(mat3(modelMatrix) * objectNormal);
`

const terrainFragmentHead = /* glsl */ `
uniform sampler2D uSplat;
uniform sampler2D uGrassMap;
uniform sampler2D uGrassN;
uniform sampler2D uDirtMap;
uniform sampler2D uDirtN;
uniform sampler2D uCobbleMap;
uniform sampler2D uCobbleN;
uniform sampler2D uSandMap;
uniform sampler2D uSandN;
uniform sampler2D uRockMap;
uniform sampler2D uRockN;
uniform vec4 uFieldXZ[${FIELD_COUNT}];
uniform vec4 uFieldWD[${FIELD_COUNT}];
varying vec3 vWPos;
varying vec3 vWNorm;

float tf_hash(vec2 p) {
  p = fract(p * vec2(127.1, 311.7));
  p += dot(p, p + 34.7);
  return fract(p.x * p.y);
}

float tf_noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = tf_hash(i);
  float b = tf_hash(i + vec2(1.0, 0.0));
  float c = tf_hash(i + vec2(0.0, 1.0));
  float d = tf_hash(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

float tf_fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++) {
    v += a * tf_noise(p);
    p = p * 2.07 + vec2(13.7, 7.3);
    a *= 0.5;
  }
  return v;
}
`

const terrainAlbedoCode = /* glsl */ `
  // ---- terrain splat / procedural surface ----
  vec2 tfW = vWPos.xz;
  float tfInMap = step(abs(tfW.x), 500.5) * step(abs(tfW.y), 500.5);
  vec4 tfSplat = texture2D(uSplat, (tfW + vec2(500.0)) / 1000.0) * tfInMap;
  float tfMacro = tf_fbm(tfW * 0.011);
  float tfMacro2 = tf_fbm(tfW * 0.047 + vec2(11.3, 5.7));
  float tfMicro = tf_noise(tfW * 2.3 + vec2(3.1, 8.4));
  float tfEdge = tf_fbm(tfW * 0.37 + vec2(1.7, 4.2)) - 0.5;

  float tfSlope = 1.0 - clamp(normalize(vWNorm).y, 0.0, 1.0);
  float tfRockW = smoothstep(0.13, 0.33, tfSlope + (tfMacro2 - 0.5) * 0.09);
  // outside the playable map: rolling distant grass/forest cover
  float tfFar = 1.0 - tfInMap;

  // sample ground textures (world-space tiling, linearised by sRGB textures)
  vec3 tfGrass1 = texture2D(uGrassMap, tfW * 0.16).rgb;
  vec3 tfGrass2 = texture2D(uGrassMap, tfW * 0.055 + vec2(0.37, 0.11)).rgb;
  vec3 tfGrass = mix(tfGrass1, tfGrass2, 0.38);
  float tfGrassPatch = tfMacro * 0.52 + tfMacro2 * 0.32 + tf_noise(tfW * 0.021 + vec2(4.7, 1.3)) * 0.16;
  // dry/golden patches and deep green swathes
  tfGrass = mix(tfGrass * vec3(0.72, 0.78, 0.66), tfGrass * vec3(1.08, 1.02, 0.8) + vec3(0.03, 0.022, 0.0), smoothstep(0.34, 0.74, tfGrassPatch));
  tfGrass = mix(tfGrass, tfGrass * vec3(0.64, 0.72, 0.58), smoothstep(0.55, 0.2, tfGrassPatch) * 0.6);
  tfGrass *= 0.84 + tfMicro * 0.28;

  vec3 tfDirt = texture2D(uDirtMap, tfW * 0.22).rgb;
  vec3 tfCobble = texture2D(uCobbleMap, tfW * 0.3).rgb;
  vec3 tfSand = texture2D(uSandMap, tfW * 0.18).rgb;
  vec3 tfRock = texture2D(uRockMap, tfW * 0.13).rgb;
  tfDirt *= 0.86 + tfMacro2 * 0.3;
  tfCobble *= 0.84 + tfMacro * 0.28;
  tfSand *= 0.88 + tfMacro2 * 0.24;
  tfRock *= 0.82 + tfMacro * 0.34;

  vec3 tfCol = tfGrass;
  // distant hills darken slightly toward muted forest tones
  tfCol = mix(tfCol, tfCol * vec3(0.66, 0.76, 0.62), tfFar * 0.72);

  // rock on steep slopes
  tfCol = mix(tfCol, tfRock, tfRockW);

  // riverbank sand
  float tfSandW = smoothstep(0.16, 0.72, tfSplat.b + tfEdge * 0.26);
  tfCol = mix(tfCol, tfSand, tfSandW);

  // fields with furrows (analytic per field)
  float tfFieldMask = 0.0;
  vec3 tfFieldCol = vec3(0.0);
  vec2 tfFieldGrad = vec2(0.0);
  for (int i = 0; i < ${FIELD_COUNT}; i++) {
    vec2 tfRel = tfW - uFieldXZ[i].xy;
    float tfYaw = uFieldWD[i].z;
    float tfCy = cos(tfYaw);
    float tfSy = sin(tfYaw);
    float tfLx = tfRel.x * tfCy - tfRel.y * tfSy;
    float tfLz = tfRel.x * tfSy + tfRel.y * tfCy;
    vec2 tfHalf = uFieldWD[i].xy * 0.5;
    vec2 tfD = abs(vec2(tfLx, tfLz)) - tfHalf;
    float tfInside = 1.0 - smoothstep(-0.8, 0.5, max(tfD.x, tfD.y) + tfEdge * 1.6);
    if (tfInside > 0.002 && tfInside > tfFieldMask) {
      float tfCrop = uFieldWD[i].w;
      float tfWarp = tf_noise(tfW * 0.55 + float(i) * 3.1) * 0.8;
      float tfPhase = tfLz * 5.4 + tfWarp;
      float tfStripe = sin(tfPhase);
      float tfFurrow = smoothstep(-0.35, 0.85, tfStripe);
      vec3 tfFc;
      if (tfCrop < 0.5) {
        // wheat / stubble: gold with darker row shadows
        vec3 soil = texture2D(uDirtMap, tfW * 0.26 + vec2(float(i) * 0.13)).rgb;
        tfFc = mix(soil * vec3(0.95, 0.78, 0.48), soil * vec3(1.55, 1.32, 0.82) + vec3(0.06, 0.045, 0.0), tfFurrow * 0.85 + 0.12);
      } else if (tfCrop < 1.5) {
        // ploughed earth: dark furrows with sunlit ridges
        vec3 soil = texture2D(uDirtMap, tfW * 0.25 + vec2(float(i) * 0.21)).rgb;
        tfFc = soil * vec3(0.86, 0.72, 0.58) * mix(0.42, 1.12, tfFurrow);
      } else {
        // green crop rows
        vec3 soil = texture2D(uDirtMap, tfW * 0.24 + vec2(float(i) * 0.17)).rgb;
        vec3 veg = mix(vec3(0.09, 0.15, 0.045), vec3(0.3, 0.44, 0.15), tfFurrow);
        tfFc = mix(soil * vec3(0.5, 0.48, 0.36), veg, 0.42 + 0.42 * tfFurrow) * (0.85 + 0.3 * tfMacro2);
      }
      tfFc *= 0.84 + 0.3 * tf_fbm(tfW * 0.035 + float(i) * 1.9);
      tfFieldCol = tfFc;
      tfFieldMask = tfInside;
      tfFieldGrad = vec2(tfSy, tfCy) * cos(tfPhase) * 0.5 * tfFurrow * (1.0 - tfFurrow) * 4.0;
    }
  }
  tfCol = mix(tfCol, tfFieldCol, tfFieldMask);

  // village trampled mud
  float tfMudW = smoothstep(0.12, 0.68, tfSplat.a * (0.85 + tfMacro2 * 0.3) + tfEdge * 0.14);
  vec3 tfMud = tfDirt * vec3(0.62, 0.56, 0.48) * (0.9 + tfMicro * 0.2);
  tfCol = mix(tfCol, tfMud, tfMudW * 0.9);

  // dirt roads and cobble streets (cobble wins)
  float tfDirtW = smoothstep(0.14, 0.72, tfSplat.r + tfEdge * 0.24);
  tfCol = mix(tfCol, tfDirt, tfDirtW * (1.0 - tfFieldMask * 0.3));
  float tfCobbleW = smoothstep(0.2, 0.72, tfSplat.g + tfEdge * 0.12);
  tfCol = mix(tfCol, tfCobble * vec3(1.02, 0.98, 0.92), tfCobbleW);

  // wet river bed and shoreline darkening
  float tfWet = smoothstep(-1.05, -1.62, vWPos.y);
  tfCol *= mix(1.0, 0.4, tfWet);
  // subtle shoreline silt band
  float tfShore = smoothstep(-0.85, -1.45, vWPos.y) * (1.0 - tfWet);
  tfCol = mix(tfCol, tfCol * vec3(0.68, 0.64, 0.55), tfShore * 0.7);

  // ambient occlusion-ish darkening in fields' row gaps & micro variation
  tfCol *= 0.93 + tfMicro * 0.12;

  diffuseColor.rgb = tfCol;

  // detail normals blended by material weight
  vec2 tfNg = texture2D(uGrassN, tfW * 0.16).rg * 2.0 - 1.0;
  vec2 tfNd = texture2D(uDirtN, tfW * 0.22).rg * 2.0 - 1.0;
  vec2 tfNc = texture2D(uCobbleN, tfW * 0.3).rg * 2.0 - 1.0;
  vec2 tfNs = texture2D(uSandN, tfW * 0.18).rg * 2.0 - 1.0;
  vec2 tfNr = texture2D(uRockN, tfW * 0.13).rg * 2.0 - 1.0;

  float tfWGrass = clamp(1.0 - tfRockW - tfSandW - tfFieldMask - tfMudW - tfDirtW - tfCobbleW, 0.0, 1.0);
  vec2 tfDN = tfNg * tfWGrass * 0.85
            + tfNr * tfRockW * 1.35
            + tfNs * tfSandW * 0.7
            + tfNd * max(tfMudW, tfDirtW) * 0.85
            + tfNc * tfCobbleW * 1.15
            + tfFieldGrad * tfFieldMask * 0.9;
  // weaken micro normals at distance to avoid sparkle
  float tfCamDist = length(vWPos - cameraPosition);
  tfDN *= 1.0 / (1.0 + tfCamDist * 0.012);
  tfNormalPert = vec3(tfDN.x, 0.0, tfDN.y) * 0.55;

  float tfRough = 0.92;
  tfRough = mix(tfRough, 0.78, tfCobbleW);
  tfRough = mix(tfRough, 0.82, tfRockW);
  tfRough = mix(tfRough, 0.9, tfSandW);
  tfRough = mix(tfRough, 0.94, tfFieldMask);
  tfRough = mix(tfRough, 0.4, tfWet);
  tfRough = mix(tfRough, 0.55, tfShore * 0.6);
  tfRoughness = tfRough;
`

export function buildTerrain(tex: WorldTextures, quality: Quality): TerrainSystem {
  const qs = worldQuality(quality)
  const fields = fieldUniforms()
  const uniforms = {
    uSplat: { value: tex.splat },
    uGrassMap: { value: tex.ground.grass.map },
    uGrassN: { value: tex.ground.grass.normalMap },
    uDirtMap: { value: tex.ground.dirt.map },
    uDirtN: { value: tex.ground.dirt.normalMap },
    uCobbleMap: { value: tex.ground.cobble.map },
    uCobbleN: { value: tex.ground.cobble.normalMap },
    uSandMap: { value: tex.ground.sand.map },
    uSandN: { value: tex.ground.sand.normalMap },
    uRockMap: { value: tex.ground.rock.map },
    uRockN: { value: tex.ground.rock.normalMap },
    uFieldXZ: { value: fields.xz },
    uFieldWD: { value: fields.wd },
  }

  const material = new THREE.MeshStandardMaterial({
    name: 'terrain-splat',
    color: 0xffffff,
    roughness: 0.9,
    metalness: 0.0,
  })
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms)
    shader.vertexShader = terrainVertexHead + shader.vertexShader.replace('#include <begin_vertex>', terrainVertexBody)
    shader.fragmentShader =
      terrainFragmentHead +
      shader.fragmentShader
        .replace(
          '#include <map_fragment>',
          `#include <map_fragment>
  vec3 tfNormalPert = vec3(0.0);
  float tfRoughness = 0.9;
${terrainAlbedoCode}`,
        )
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = tfRoughness;')
        .replace(
          '#include <normal_fragment_maps>',
          `#include <normal_fragment_maps>
  normal = normalize(normal + (viewMatrix * vec4(tfNormalPert, 0.0)).xyz);`,
        )
  }
  material.customProgramCacheKey = () => 'ironfront-terrain-v3'

  const makeGeometry = (res: number): THREE.BufferGeometry => {
    const g = buildTerrainGrid(res)
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(g.positions, 3))
    geo.setAttribute('normal', new THREE.BufferAttribute(g.normals, 3))
    geo.setAttribute('uv', new THREE.BufferAttribute(g.uvs, 2))
    geo.setIndex(new THREE.BufferAttribute(g.indices, 1))
    geo.computeBoundingSphere()
    geo.computeBoundingBox()
    return geo
  }

  let res = qs.terrainRes
  const mesh = new THREE.Mesh(makeGeometry(res), material)
  mesh.name = 'terrain'
  mesh.receiveShadow = true
  mesh.castShadow = false
  mesh.frustumCulled = false

  return {
    mesh,
    setQuality(q) {
      const nq = worldQuality(q)
      if (nq.terrainRes !== res) {
        res = nq.terrainRes
        mesh.geometry.dispose()
        mesh.geometry = makeGeometry(res)
      }
    },
    dispose() {
      mesh.geometry.dispose()
      material.dispose()
    },
  }
}
