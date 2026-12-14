// 障碍物数据表。kind 决定碰撞后的反馈：
//   soft   撞飞，只掉一点速度，不掉心、不断连击
//   hard   摔车，掉一颗心，连击清空
//   ground 只有贴地骑行时才会触发（跳跃可越过）
//   slip   打滑：短暂失控，不掉心
export const OBSTACLES = {
  cone:    { kind: "soft",   halfW: 0.34, halfL: 0.34, height: 0.62, label: "路锥" },
  log:     { kind: "hard",   halfW: 1.5,  halfL: 0.24, height: 0.38, label: "浮木" },
  crate:   { kind: "hard",   halfW: 0.62, halfL: 0.62, height: 1.45, label: "木箱" },
  rock:    { kind: "hard",   halfW: 0.72, halfL: 0.62, height: 1.1,  label: "礁石" },
  barrel:  { kind: "hard",   halfW: 0.46, halfL: 0.46, height: 1.3,  label: "木桶" },
  barrier: { kind: "hard",   halfW: 1.15, halfL: 0.16, height: 1.9,  label: "路障" },
  cart:    { kind: "hard",   halfW: 1.05, halfL: 0.85, height: 2.1,  label: "冰淇淋车" },
  crab:    { kind: "hard",   halfW: 0.42, halfL: 0.36, height: 0.4,  label: "螃蟹" },
  pothole: { kind: "ground", halfW: 0.75, halfL: 0.95, height: 0,    label: "坑洞" },
  puddle:  { kind: "slip",   halfW: 1.05, halfL: 1.7,  height: 0,    label: "水洼" },
};

export const ZONE_OBSTACLES = [
  ["cone", "log", "crate", "cart", "pothole"],
  ["crate", "barrier", "cone", "puddle", "log"],
  ["rock", "pothole", "barrier", "rock"],
  ["barrel", "crate", "barrier", "puddle", "cone"],
];

const LOW = new Set(["cone", "log", "pothole", "puddle", "crab"]);
const TALL = new Set(["crate", "barrier", "cart", "rock", "barrel"]);

export function isLow(type) {
  return LOW.has(type);
}
export function isTall(type) {
  return TALL.has(type);
}
export const POWERUPS = ["magnet", "shield"];
