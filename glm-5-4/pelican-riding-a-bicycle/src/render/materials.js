import * as THREE from "three";

// 所有材质共用的一组全局 uniform：时间、风力、灯光自发光强度
export const GLOBAL = {
  uTime: { value: 0 },
  uWind: { value: 1 },
  uGlow: { value: 0 }, // 0 白天 → 1 夜晚，控制灯泡、车灯这类顶点自发光
  uRimColor: { value: new THREE.Color(1, 0.78, 0.55) },
};

const cache = new Map();

function vertexPatch(shader, sway) {
  if (!sway) return;
  shader.uniforms.uTime = GLOBAL.uTime;
  shader.uniforms.uWind = GLOBAL.uWind;
  shader.vertexShader = shader.vertexShader
    .replace("#include <common>", "#include <common>\nattribute vec2 aSway;\nuniform float uTime;\nuniform float uWind;")
    .replace(
      "#include <begin_vertex>",
      `#include <begin_vertex>
      float swayPhase = aSway.y;
      float swayK = aSway.x * uWind;
      transformed.x += sin(uTime * 1.7 + swayPhase + transformed.y * 0.5) * swayK;
      transformed.z += cos(uTime * 1.25 + swayPhase * 1.3) * swayK * 0.6;`
    );
}

function fragmentPatch(shader, { glow, rim, sparkle }) {
  let head = "";
  if (glow) {
    shader.uniforms.uGlow = GLOBAL.uGlow;
    head += "\nvarying float vGlow;\nuniform float uGlow;";
  }
  if (rim) {
    shader.uniforms.uRimColor = GLOBAL.uRimColor;
    shader.uniforms.uRimStrength = { value: rim };
    head += "\nuniform vec3 uRimColor;\nuniform float uRimStrength;";
  }
  let emissive = "";
  if (glow) emissive += "\ntotalEmissiveRadiance += vColor.rgb * vGlow * uGlow * 2.2;";
  if (rim)
    emissive +=
      "\n{ float ndv = clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0); totalEmissiveRadiance += uRimColor * pow(1.0 - ndv, 3.2) * uRimStrength; }";
  let vert = shader.vertexShader;
  if (glow) vert = vert.replace("#include <common>", "#include <common>\nattribute float aGlow;\nvarying float vGlow;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvGlow = aGlow;");
  if (!head) return;
  shader.fragmentShader = shader.fragmentShader
    .replace("#include <common>", "#include <common>" + head)
    .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>" + emissive);
  if (vert) shader.vertexShader = vert;
}

// 顶点色材质。opts: { flat, sway, glow, rim, phong, side, transparent, opacity, shininess }
export function solid(opts = {}) {
  const key = JSON.stringify(opts);
  if (cache.has(key)) return cache.get(key);
  const base = {
    vertexColors: true,
    flatShading: !!opts.flat,
    side: opts.side ?? THREE.FrontSide,
    transparent: !!opts.transparent,
    opacity: opts.opacity ?? 1,
  };
  const mat = opts.phong
    ? new THREE.MeshPhongMaterial({ ...base, shininess: opts.shininess ?? 40, specular: new THREE.Color(0x555555) })
    : new THREE.MeshLambertMaterial(base);
  const flags = { glow: !!opts.glow, rim: opts.rim ?? 0, sway: !!opts.sway };
  if (flags.glow || flags.rim || flags.sway) {
    mat.onBeforeCompile = (shader) => {
      vertexPatch(shader, flags.sway);
      fragmentPatch(shader, flags);
    };
    mat.customProgramCacheKey = () => key;
  }
  cache.set(key, mat);
  return mat;
}

// 常用材质实例
export const MAT = {
  decor: solid({}), // 静态装饰
  decorSway: solid({ sway: true, glow: true }), // 会随风摆、带灯泡的装饰
  character: solid({ rim: 0.22 }), // 角色：带一点逆光轮廓
  glossy: solid({ phong: true, shininess: 70, rim: 0.25 }), // 车架、车漆
  glow: solid({ glow: true, rim: 0.1 }),
  flat: solid({ flat: true }),
  prop: solid({ rim: 0.12 }),
};
