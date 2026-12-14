import * as THREE from "three";
import { GLOBAL } from "./materials.js";
import { TUNE } from "../config.js";

// 海面：静态大平面（玩家不动、世界后移），波浪相位用“赛道距离”驱动，
// 波长都取 1000 的约数，这样距离取模后图案无缝循环，跑多远都不会抖。
export const SEA_LEVEL = -0.16;
export const SHORE_X = 33.5;

const VERT = /* glsl */ `
uniform float uTime;
uniform float uDist;
varying vec3 vWorld;
varying vec3 vN;
varying float vWave;
varying float vFogDepth;
const float TAU = 6.28318530718;

float waveH(float x, float d) {
  float h = 0.0;
  h += sin(TAU * (d / 25.0 + x / 40.0) + uTime * 1.1) * 0.16;
  h += sin(TAU * (d / 20.0 - x / 52.0) + uTime * 1.7) * 0.10;
  h += sin(TAU * (d / 12.5 + x / 31.0) + uTime * 2.4) * 0.05;
  return h;
}

void main() {
  vec3 p = position;
  float d = mod(uDist - p.z, 1000.0);
  float shoreFade = smoothstep(${SHORE_X.toFixed(1)}, ${(SHORE_X + 22).toFixed(1)}, p.x);
  float h = waveH(p.x, d) * shoreFade;
  p.y += h;
  float e = 0.6;
  float hx = (waveH(p.x + e, d) - waveH(p.x - e, d)) / (2.0 * e) * shoreFade;
  float hd = (waveH(p.x, d + e) - waveH(p.x, d - e)) / (2.0 * e) * shoreFade;
  vN = normalize(vec3(-hx, 1.0, -hd));
  vWave = h / 0.31;
  vec4 world = modelMatrix * vec4(p, 1.0);
  vWorld = world.xyz;
  vec4 mvPosition = viewMatrix * world;
  vFogDepth = length(mvPosition.xyz);
  gl_Position = projectionMatrix * mvPosition;
}
`;

const FRAG = /* glsl */ `
uniform vec3 uNear;
uniform vec3 uFar;
uniform vec3 uSky;
uniform vec3 uSpec;
uniform vec3 uLightDir;
uniform float uSpecI;
uniform float uTime;
uniform float uDist;
uniform vec3 fogColor;
uniform float fogNear;
uniform float fogFar;
varying vec3 vWorld;
varying vec3 vN;
varying float vWave;
varying float vFogDepth;
const float SHORE = ${SHORE_X.toFixed(1)};

float hash21(vec2 p) {
  p = fract(p * vec2(234.34, 435.345));
  p += dot(p, p + 34.23);
  return fract(p.x * p.y);
}

void main() {
  float d = mod(uDist - vWorld.z, 1000.0);
  float depthT = smoothstep(SHORE, SHORE + 90.0, vWorld.x);
  vec3 col = mix(uNear, uFar, depthT);
  col += vec3(0.05, 0.09, 0.08) * max(vWave, 0.0);

  vec3 V = normalize(cameraPosition - vWorld);
  vec3 N = normalize(vN);
  float fres = 1.0 - clamp(dot(V, N), 0.0, 1.0);
  fres = fres * fres * fres;
  col = mix(col, uSky, fres * 0.5);

  // 太阳在水面拉出的高光带，叠上随波闪烁的碎金。
  // 这里的点积一律钳到 [0,1]，幂一律用连乘：显卡的快速数学会让点积偶尔略大于 1，
  // pow(x, 220) 会把它放大成几千甚至无穷大，溢出后经泛光扩散成大片黑块。
  vec3 H = normalize(uLightDir + V);
  float sd = clamp(dot(N, H), 0.0, 1.0);
  float s2 = sd * sd;
  float s4 = s2 * s2;
  float s8 = s4 * s4;
  float s16 = s8 * s8;
  float s32 = s16 * s16;
  float s64 = s32 * s32;
  float spec = s64 * s64 * s32 * s16 * s8; // sd^216
  float glitter = step(0.86, hash21(floor(vec2(vWorld.x * 2.2, d * 2.2) + vec2(uTime * 0.7, -uTime * 1.3))));
  vec3 flatV = vec3(V.x, 0.0, V.z);
  float flatL = length(flatV);
  flatV = flatL > 1e-4 ? flatV / flatL : vec3(1.0, 0.0, 0.0);
  vec3 flatD = vec3(uLightDir.x, 0.0, uLightDir.z);
  float bandD = clamp(dot(flatV, normalize(flatD)), 0.0, 1.0);
  float b2 = bandD * bandD;
  float band = b2 * b2 * b2; // bandD^6
  float glint = spec * 2.2 + glitter * band * 0.1 * (0.5 + 0.5 * vWave);
  col += uSpec * clamp(glint, 0.0, 4.0) * uSpecI;

  // 近岸泡沫：一层层往沙滩推的浪花
  float shoreD = vWorld.x - SHORE;
  float phase = shoreD * 1.25 - uTime * 1.5 + sin(d * 0.05 + uTime * 0.4) * 2.2 + sin(d * 0.013) * 3.0;
  float bands = sin(phase) * 0.5 + 0.5;
  float foam = smoothstep(0.72, 1.0, bands) * smoothstep(11.0, 0.5, shoreD) * smoothstep(-0.2, 1.2, shoreD);
  foam += smoothstep(1.6, 0.0, abs(shoreD - 0.6));
  col = mix(col, vec3(0.97, 0.98, 1.0), clamp(foam, 0.0, 1.0) * 0.88);

  gl_FragColor = vec4(col, 1.0);
  float fogFactor = smoothstep(fogNear, fogFar, vFogDepth);
  gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, fogFactor);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export class Sea {
  constructor() {
    this.uniforms = {
      uNear: { value: new THREE.Color() },
      uFar: { value: new THREE.Color() },
      uSky: { value: new THREE.Color() },
      uSpec: { value: new THREE.Color() },
      uLightDir: { value: new THREE.Vector3(0, 1, 0) },
      uSpecI: { value: 1 },
      uTime: GLOBAL.uTime,
      uDist: { value: 0 },
      fogColor: { value: new THREE.Color() },
      fogNear: { value: TUNE.view.fogNear },
      fogFar: { value: TUNE.view.fogFar },
    };
    const mat = new THREE.ShaderMaterial({ uniforms: this.uniforms, vertexShader: VERT, fragmentShader: FRAG, fog: false });
    const geo = new THREE.PlaneGeometry(1300, 1500, 150, 90);
    geo.rotateX(-Math.PI / 2);
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.position.set(SHORE_X - 12 + 650, SEA_LEVEL, -250);
    this.mesh.frustumCulled = false;
    this.mesh.receiveShadow = false;
  }

  update(pal, dist) {
    const u = this.uniforms;
    u.uNear.value.copy(pal.seaNear);
    u.uFar.value.copy(pal.seaFar);
    u.uSky.value.copy(pal.skyHorizon);
    u.uSpec.value.copy(pal.waterSpec);
    u.uLightDir.value.copy(pal.lightDir);
    u.uDist.value = dist;
    u.fogColor.value.copy(pal.fog);
  }
}
