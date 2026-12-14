import * as THREE from "three";
import { clamp } from "../core/math.js";

// 一天八档关键帧，沿赛道循环（一圈 = 四个海岸带）。
// u 由行进距离决定：0 日落海滩 → 0.28 黄昏栈道 → 0.5 夜晚悬崖 → 0.78 清晨码头 → 回到日落。
const COLOR_KEYS = [
  "skyTop", "skyHorizon", "haze", "sun", "fog", "hemiSky", "hemiGround",
  "seaNear", "seaFar", "cloud", "rim", "waterSpec",
];
const SCALAR_KEYS = ["sunI", "hemiI", "stars", "lamp", "moon", "sunElev", "exposure", "skyGlow"];

const F = (u, c, s) => {
  const o = { u };
  COLOR_KEYS.forEach((k, i) => (o[k] = c[i]));
  SCALAR_KEYS.forEach((k, i) => (o[k] = s[i]));
  return o;
};

//                                   skyTop   horizon haze     sun      fog      hemiSky  ground   seaNear  seaFar   cloud    rim      spec
const FRAMES = [
  F(0.0, [0x3f7fc0, 0xffcf99, 0xf3c79b, 0xffd9a0, 0xf2c497, 0xbcd6ff, 0xd9a878, 0x2fa4b8, 0x1b5f8f, 0xfff0dc, 0xffc890, 0xffe0b0],
       [3.3, 0.95, 0, 0, 0, 19, 1.0, 0.9]),
  F(0.22, [0x5b5f9e, 0xff9a5c, 0xe98a74, 0xffb070, 0xe7906f, 0x9aa0d8, 0xb07a66, 0x3a7fa0, 0x27406e, 0xffc7a0, 0xffa070, 0xffc090],
       [2.4, 0.85, 0, 0.55, 0, 4, 1.0, 1.0]),
  F(0.28, [0x2c2f63, 0xd9708a, 0xa7607a, 0xff9a80, 0x9c5f7c, 0x5f66a8, 0x5a4a66, 0x2f5f88, 0x1b2a52, 0xc98aa0, 0xff9fb0, 0xffa0b0],
       [1.0, 0.7, 0.15, 1, 0.2, -3, 1.06, 0.7]),
  F(0.5, [0x070b22, 0x1b2a52, 0x141d3a, 0xa9c4ff, 0x131c38, 0x27335e, 0x141a2e, 0x12304f, 0x070f24, 0x3a4670, 0x9fb8ff, 0xcfe0ff],
       [1.3, 0.88, 1, 1, 1, -30, 1.16, 0.1]),
  F(0.7, [0x141a3f, 0x3b3a6e, 0x2a2a52, 0xa9c4ff, 0x272a4c, 0x3a4272, 0x1c1e34, 0x17365a, 0x0a1530, 0x4a5280, 0xa8bcff, 0xc0d0ff],
       [0.85, 0.82, 0.75, 1, 0.6, -30, 1.12, 0.1]),
  F(0.78, [0x5a7fc0, 0xffb199, 0xf0a8a0, 0xffc6a0, 0xe9a49c, 0xaebfe8, 0xc08f88, 0x3a86b0, 0x23508a, 0xffd6cc, 0xffb8a8, 0xffd0c0],
       [2.4, 0.88, 0.1, 0.5, 0, 5, 1.04, 1.0]),
  F(0.9, [0x2f7fd6, 0xbfe4f7, 0xcfe9f5, 0xfff4dc, 0xc6e3f2, 0xbfe0ff, 0xcfd8c8, 0x2fc0cf, 0x1a6fb0, 0xffffff, 0xffffff, 0xffffff],
       [3.5, 1.05, 0, 0, 0, 46, 0.98, 0.6]),
];
FRAMES.push({ ...FRAMES[0], u: 1.0 });
for (const f of FRAMES) for (const k of COLOR_KEYS) f[k] = new THREE.Color(f[k]);

export function makePalette() {
  const p = {};
  for (const k of COLOR_KEYS) p[k] = new THREE.Color();
  for (const k of SCALAR_KEYS) p[k] = 0;
  p.sunDir = new THREE.Vector3(0, 1, 0);
  p.moonDir = new THREE.Vector3(-0.4, 0.64, -0.66).normalize();
  p.lightDir = new THREE.Vector3(0, 1, 0);
  p.isNight = false;
  return p;
}

const smooth = (t) => t * t * (3 - 2 * t);

// u ∈ [0,1) → 插值到 out
export function samplePalette(u, out) {
  u = ((u % 1) + 1) % 1;
  let i = 0;
  while (i < FRAMES.length - 2 && FRAMES[i + 1].u <= u) i++;
  const a = FRAMES[i];
  const b = FRAMES[i + 1];
  const t = smooth(clamp((u - a.u) / (b.u - a.u), 0, 1));
  for (const k of COLOR_KEYS) out[k].copy(a[k]).lerp(b[k], t);
  for (const k of SCALAR_KEYS) out[k] = a[k] + (b[k] - a[k]) * t;

  // 太阳挂在海面上空的右前方；入夜后光源平滑换成左前方的月亮
  const e = (out.sunElev * Math.PI) / 180;
  out.sunDir.set(Math.cos(e) * 0.574, Math.sin(e), -Math.cos(e) * 0.819).normalize();
  const m = smooth(clamp((-out.sunElev - 4) / 10, 0, 1));
  out.lightDir.copy(out.sunDir).lerp(out.moonDir, m).normalize();
  out.isNight = m > 0.5;
  return out;
}

// 一圈的长度（米）
export const DAY_LENGTH = 2800;
export const dayPhase = (s) => s / DAY_LENGTH;
