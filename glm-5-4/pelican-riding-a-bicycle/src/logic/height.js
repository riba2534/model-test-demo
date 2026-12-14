import { TUNE } from "../config.js";
import { clamp } from "../core/math.js";

// 四个海岸带循环：日落海滩 → 海滨木栈道 → 灯塔悬崖 → 清晨码头
export const ZONES = ["beach", "boardwalk", "cliffs", "pier"];
export const ZONE_LENGTH = TUNE.zoneLength;

export function zoneIndexOf(s) {
  const i = Math.floor(s / ZONE_LENGTH);
  return ((i % ZONES.length) + ZONES.length) % ZONES.length;
}
export function zoneAt(s) {
  return ZONES[zoneIndexOf(s)];
}
// 在当前带内的进度 0..1
export function zoneProgress(s) {
  return ((s % ZONE_LENGTH) + ZONE_LENGTH) % ZONE_LENGTH / ZONE_LENGTH;
}
// 进入下一个带的过渡量（0 = 还在当前带，1 = 已完全进入下一条带）
export function zoneBlendOut(s) {
  const p = zoneProgress(s);
  return clamp((p - 0.82) / 0.18, 0, 1);
}

const smooth = (a, b, v) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

// 悬崖带整体抬升 7 米，两端用平滑坡道衔接
function cliffBase(s) {
  const p = ((s % (ZONE_LENGTH * 4)) + ZONE_LENGTH * 4) % (ZONE_LENGTH * 4);
  const start = ZONE_LENGTH * 2 - 90;
  const end = ZONE_LENGTH * 3 + 90;
  const rise = smooth(start, start + 230, p) * (1 - smooth(end - 230, end, p));
  return rise * 7;
}

// 路面左侧（陆地一侧）的地形：一排横截面控制点，高度 = 路面高度 + 起伏。装饰物据此落地。
export const LAND_COLS = [
  { x: -4.5, dy: 0 },
  { x: -5.6, dy: -0.05 },
  { x: -9, dy: 0.1 },
  { x: -16, k: 0.9 },
  { x: -28, k: 3.2 },
  { x: -46, k: 7.5 },
  { x: -74, k: 14 },
];
export const hillAt = (s, k) => k * (0.55 + 0.45 * Math.sin(s * 0.011 + k) * Math.sin(s * 0.0037 + k * 1.3));

export function landHeight(s, x) {
  const h = roadHeight(s);
  if (x >= LAND_COLS[0].x) return h;
  let i = 0;
  while (i < LAND_COLS.length - 2 && LAND_COLS[i + 1].x > x) i++;
  const a = LAND_COLS[i];
  const b = LAND_COLS[i + 1];
  const da = a.dy ?? hillAt(s, a.k);
  const db = b.dy ?? hillAt(s, b.k);
  const t = Math.min(1, (a.x - x) / (a.x - b.x));
  return h + da + (db - da) * t;
}

// 路面高度（米）。由低频正弦叠加，保证连续、坡度平缓。
export function roadHeight(s) {
  return (
    cliffBase(s) +
    0.85 * Math.sin(s * 0.021 + 0.6) +
    0.55 * Math.sin(s * 0.047 + 2.1) +
    1.25 * Math.sin(s * 0.0089 + 4.2)
  );
}

export function roadSlope(s) {
  const e = 0.5;
  return (roadHeight(s + e) - roadHeight(s - e)) / (2 * e);
}
