import * as THREE from "three";
import { GLOBAL } from "./materials.js";

const VERT = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const FRAG = /* glsl */ `
uniform vec3 uTop;
uniform vec3 uHorizon;
uniform vec3 uHaze;
uniform vec3 uSunColor;
uniform vec3 uSunDir;
uniform vec3 uMoonDir;
uniform float uMoon;
uniform float uStars;
uniform float uGlow;
uniform float uTime;
varying vec3 vDir;

float hash21(vec2 p) {
  p = fract(p * vec2(234.34, 435.345));
  p += dot(p, p + 34.23);
  return fract(p.x * p.y);
}

void main() {
  vec3 d = normalize(vDir);
  float h = clamp(d.y, 0.0, 1.0);
  vec3 col = mix(uHorizon, uTop, sqrt(h));
  col = mix(uHaze, col, smoothstep(-0.06, 0.03, d.y));

  // 太阳：大范围暖光 + 贴近日轮的光晕 + 日轮本体。
  // 点积钳到 [0,1]、幂用连乘，理由同海面着色器：不让略大于 1 的输入被大指数放大到溢出
  float sd = clamp(dot(d, uSunDir), 0.0, 1.0);
  float s2 = sd * sd;
  float s8 = s2 * s2 * s2;
  float s16 = s8 * s8;
  float s32 = s16 * s16;
  col += uSunColor * s8 * sd * 0.26 * uGlow; // sd^9
  col += uSunColor * s32 * s16 * 0.55 * uGlow; // sd^48
  col += uSunColor * smoothstep(0.99935, 0.99975, sd) * 3.2;

  // 月亮
  float md = clamp(dot(d, uMoonDir), 0.0, 1.0);
  float m2 = md * md;
  float m8 = m2 * m2 * m2;
  float m16 = m8 * m8;
  float m32 = m16 * m16;
  float m64 = m32 * m32;
  col = mix(col, vec3(1.0, 0.98, 0.92) * 1.7, smoothstep(0.99965, 0.99987, md) * uMoon);
  col += vec3(0.55, 0.65, 0.9) * m64 * m16 * m8 * 0.35 * uMoon; // md^88

  // 星空：按经纬度分格，每格随机放一颗并闪烁
  if (uStars > 0.001 && d.y > 0.0) {
    vec2 sp = vec2(atan(d.z, d.x) * 57.29578, asin(clamp(d.y, -1.0, 1.0)) * 114.59156);
    vec2 cell = floor(sp);
    vec2 f = fract(sp) - 0.5;
    float r = hash21(cell);
    vec2 off = vec2(hash21(cell + 7.1), hash21(cell + 3.7)) - 0.5;
    float dist = length(f - off * 0.8);
    float bright = step(0.88, r) * (0.55 + 0.45 * sin(uTime * (1.5 + r * 3.0) + r * 40.0));
    float star = smoothstep(0.05, 0.0, dist) * bright;
    col += vec3(0.9, 0.95, 1.0) * star * uStars * smoothstep(0.0, 0.25, d.y) * (0.6 + r);
  }

  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export class Sky {
  constructor() {
    this.uniforms = {
      uTop: { value: new THREE.Color() },
      uHorizon: { value: new THREE.Color() },
      uHaze: { value: new THREE.Color() },
      uSunColor: { value: new THREE.Color() },
      uSunDir: { value: new THREE.Vector3(0, 1, 0) },
      uMoonDir: { value: new THREE.Vector3(-0.4, 0.64, -0.66).normalize() },
      uMoon: { value: 0 },
      uStars: { value: 0 },
      uGlow: { value: 1 },
      uTime: GLOBAL.uTime,
    };
    const mat = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: VERT,
      fragmentShader: FRAG,
      side: THREE.BackSide,
      depthWrite: false,
      depthTest: false,
      fog: false,
    });
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(1400, 40, 24), mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -1000;
  }

  update(pal, camera) {
    const u = this.uniforms;
    u.uTop.value.copy(pal.skyTop);
    u.uHorizon.value.copy(pal.skyHorizon);
    u.uHaze.value.copy(pal.haze);
    u.uSunColor.value.copy(pal.sun);
    u.uSunDir.value.copy(pal.sunDir);
    u.uMoon.value = pal.moon;
    u.uStars.value = pal.stars;
    u.uGlow.value = pal.skyGlow;
    this.mesh.position.copy(camera.position);
  }
}
