import * as THREE from "three";
import { MeshBuilder, CONE_LO } from "../render/builder.js";
import { MAT } from "../render/materials.js";
import { SEA_LEVEL } from "../render/sea.js";

// 装饰零件库。每个函数往传入的 MeshBuilder 里加几何体，坐标是分块内的局部坐标：
// x 横向（右为海），y 高度，z 沿赛道（前方为负）。
const Y = new THREE.Vector3(0, 1, 0);
const ICO1 = new THREE.IcosahedronGeometry(1, 1);
const CONE = new THREE.ConeGeometry(1, 1, 10, 1);
const CONE4 = new THREE.ConeGeometry(1, 1, 4, 1);
const _dir = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _m = new THREE.Matrix4();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();

export const C = {
  trunk: 0x8a6a48, trunkDark: 0x6e5238, leaf: 0x3fae5a, leafDark: 0x2f8f4a,
  pole: 0x2f5d55, cream: 0xf4ecd8, wood: 0xb08858, woodDark: 0x7d5c3a,
  rock: 0x8b8f96, lamp: 0xfff0c0, sand: 0xe6d3a3,
};
export const UMBRELLA = [
  [0xe85d4a, 0xfff4e0],
  [0x2bb3a6, 0xfff4e0],
  [0xf5c518, 0xe85d4a],
  [0x4a7fd0, 0xfff4e0],
];
export const FLAG_COLORS = [0xe85d4a, 0xffffff, 0x2bb3a6, 0xffffff, 0xf5c518, 0xffffff];
export const FLAGS = [0xe85d4a, 0xf5c518, 0x2bb3a6, 0x4a7fd0, 0xffffff];

// 把几何体的 +Y 轴对齐 dir，从 from 起延伸 len；scale = [横向, 厚度]
function along(b, geo, from, dir, len, scale, o) {
  _dir.set(dir[0], dir[1], dir[2]).normalize();
  _q.setFromUnitVectors(Y, _dir);
  _p.set(from[0], from[1], from[2]).addScaledVector(_dir, len / 2);
  b.add(geo, { ...o, matrix: _m.compose(_p, _q, _s.set(scale[0], len, scale[1])) });
}

export function palm(b, x, y, z, rng, size = 1) {
  const h = rng.range(4.5, 7.5) * size;
  const leanX = rng.range(-0.09, 0.09) * h;
  const leanZ = rng.range(-0.09, 0.09) * h;
  const sway = { base: y, k: 0.014 };
  const segs = 7;
  let px = x, py = y, pz = z;
  for (let i = 0; i < segs; i++) {
    const t = (i + 1) / segs;
    const nx = x + leanX * t * t, nz = z + leanZ * t * t, ny = y + h * t;
    b.tube([px, py, pz], [nx, ny, nz], 0.18 - t * 0.085, 0.17 - t * 0.085, { color: i % 2 ? C.trunk : C.trunkDark, sway }, 6);
    px = nx; py = ny; pz = nz;
  }
  // 树冠：每片叶子由三段渐细的叶片首尾相接，越往外越下垂
  const n = rng.int(8, 10);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + rng.range(-0.18, 0.18);
    const tilt0 = i % 2 ? rng.range(0.38, 0.62) : rng.range(0.72, 1.0);
    const sizeK = (i % 2 ? 1 : 0.86) * size;
    let tilt = tilt0;
    let x0 = px, y0 = py, z0 = pz;
    for (let k = 0; k < 3; k++) {
      const len = (1.15 - k * 0.24) * sizeK;
      const w = (0.4 - k * 0.11) * sizeK;
      along(b, CONE_LO, [x0, y0, z0], [Math.sin(tilt) * Math.sin(a), Math.cos(tilt), Math.sin(tilt) * Math.cos(a)], len, [w, 0.06], { color: k === 2 ? (i % 2 ? C.leaf : C.leafDark) : i % 2 ? C.leaf : C.leafDark, sway, flat: true });
      x0 += Math.sin(tilt) * Math.sin(a) * len * 0.9;
      y0 += Math.cos(tilt) * len * 0.9;
      z0 += Math.sin(tilt) * Math.cos(a) * len * 0.9;
      tilt += k === 0 ? 0.42 : 0.6;
    }
  }
  for (let i = 0; i < 3; i++)
    b.ball(0.13, { pos: [px + rng.range(-0.16, 0.16), py - 0.17, pz + rng.range(-0.16, 0.16)], color: 0x6b4a2a }, 0);
}

export function bush(b, x, y, z, rng, flowers = true) {
  for (let i = 0; i < 4; i++)
    b.ball(rng.range(0.25, 0.5), { pos: [x + rng.range(-0.4, 0.4), y + 0.22, z + rng.range(-0.4, 0.4)], color: rng.chance(0.5) ? C.leaf : C.leafDark, flat: true }, 0);
  if (flowers)
    for (let i = 0; i < 5; i++)
      b.ball(0.05, { pos: [x + rng.range(-0.5, 0.5), y + rng.range(0.3, 0.6), z + rng.range(-0.5, 0.5)], color: rng.pick([0xf2789a, 0xf5c518, 0xffffff, 0xff8a5c]) }, 0);
}

export function umbrella(b, x, y, z, rng) {
  const pal = rng.pick(UMBRELLA);
  const yaw = rng.range(0, 6.28);
  const h = rng.range(2.0, 2.4);
  b.tube([x, y - 0.1, z], [x, y + h, z], 0.035, 0.028, { color: C.cream }, 6);
  b.add(CONE, {
    pos: [x, y + h - 0.12, z], rot: [rng.range(-0.16, 0.16), yaw, rng.range(-0.16, 0.16)], flat: true,
    faceColor: (cx, cy, cz, i, c) => c.setHex(i < 20 ? (Math.floor(i / 2) % 2 ? pal[0] : pal[1]) : 0xd8cdb8),
  });
  b.ball(0.05, { pos: [x, y + h + 0.17, z], color: pal[0] }, 1);
  // 沙滩巾
  b.box(0.9, 0.02, 1.8, {
    pos: [x + rng.range(-1.2, 1.2), y + 0.01, z + rng.range(0.8, 1.6)], rot: [0, rng.range(-0.5, 0.5), 0],
    faceColor: (cx, cy, cz, i, c) => c.setHex(Math.floor((cz + 0.9) * 3.4) % 2 ? pal[1] : pal[0]),
  });
}

export function beachBall(b, x, y, z, rng) {
  b.add(new THREE.SphereGeometry(0.3, 12, 8), {
    pos: [x, y + 0.3, z], rot: [rng.range(0, 3), rng.range(0, 3), 0],
    faceColor: (cx, cy, cz, i, c) => c.setHex(FLAG_COLORS[Math.floor(((Math.atan2(cz, cx) / Math.PI) * 3 + 6.5)) % 3]),
  });
}

export function sandcastle(b, x, y, z, rng) {
  b.box(1.3, 0.3, 1.3, { pos: [x, y + 0.15, z], color: C.sand });
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) {
      b.cyl(0.2, 0.24, 0.65, { pos: [x + sx * 0.5, y + 0.5, z + sz * 0.5], color: C.sand }, 8);
      b.cone(0.24, 0.3, { pos: [x + sx * 0.5, y + 0.97, z + sz * 0.5], color: 0xd8c18c });
    }
  b.box(0.6, 0.75, 0.6, { pos: [x, y + 0.65, z], rot: [0, rng.range(0, 1), 0], color: 0xdfca97 });
}

export function deckchair(b, x, y, z, yaw, color) {
  const cs = Math.cos(yaw), sn = Math.sin(yaw);
  const P = (dx, dy, dz) => [x + dx * cs - dz * sn, y + dy, z + dx * sn + dz * cs];
  for (const sx of [-0.35, 0.35]) {
    b.tube(P(sx, 0, 0.55), P(sx, 0.42, -0.25), 0.025, 0.025, { color: C.cream }, 5);
    b.tube(P(sx, 0.42, -0.25), P(sx, 0.95, -0.62), 0.025, 0.025, { color: C.cream }, 5);
    b.tube(P(sx, 0, -0.62), P(sx, 0.42, -0.25), 0.025, 0.025, { color: C.cream }, 5);
  }
  const seat = P(0, 0.23, 0.15), back = P(0, 0.69, -0.44);
  b.box(0.66, 0.03, 0.86, { pos: seat, rot: [-0.51, yaw, 0], color });
  b.box(0.66, 0.03, 0.7, { pos: back, rot: [0.65, yaw, 0], color });
}

export function surfboard(b, x, y, z, rng) {
  b.ellipsoid(0.28, 1.1, 0.06, { pos: [x, y + 0.95, z], rot: [rng.range(-0.2, 0.2), rng.range(0, 3), rng.range(-0.2, 0.2)], color: rng.pick([0x2bb3a6, 0xf5c518, 0xe85d4a]) });
  b.ellipsoid(0.07, 1.05, 0.065, { pos: [x, y + 0.95, z], color: 0xfaf7ef });
}

export function sailboat(b, x, z, rng) {
  const y = SEA_LEVEL;
  const yaw = rng.range(0, 6.28);
  const hull = rng.pick([0xfaf7ef, 0x2b4a7a, 0xe85d4a]);
  b.ellipsoid(1.4, 0.5, 3.8, { pos: [x, y + 0.15, z], rot: [0, yaw, 0], color: hull });
  b.ellipsoid(1.0, 0.25, 2.4, { pos: [x, y + 0.5, z], rot: [0, yaw, 0], color: C.cream });
  b.tube([x, y + 0.5, z], [x, y + 7.5, z], 0.07, 0.05, { color: 0xf1e6d0 }, 5);
  along(b, CONE4, [x + 0.1, y + 1.2, z], [0, 1, -0.12], 5.8, [2.3, 0.06], { color: 0xfffdf6, flat: true });
  along(b, CONE4, [x, y + 1.4, z], [0, 1, 0.1], 4.6, [1.6, 0.06], { color: rng.pick([0xffe2b0, 0xf6c9d6, 0xd6ecff]), flat: true });
}

export function rowboat(b, x, z, rng, yaw = 0) {
  const hull = rng.pick([0x2bb3a6, 0xe85d4a, 0xf5c518, 0x4a7fd0, 0xfaf7ef]);
  b.ellipsoid(0.85, 0.36, 2.1, { pos: [x, SEA_LEVEL + 0.05, z], rot: [0, yaw, 0], color: hull });
  b.ellipsoid(0.62, 0.2, 1.7, { pos: [x, SEA_LEVEL + 0.3, z], rot: [0, yaw, 0], color: 0x3d3126 });
  b.box(0.9, 0.04, 0.2, { pos: [x, SEA_LEVEL + 0.33, z], rot: [0, yaw, 0], color: C.wood });
}

export function lamppost(b, x, y, z) {
  b.cyl(0.13, 0.17, 0.3, { pos: [x, y + 0.15, z], color: C.pole }, 8);
  b.tube([x, y, z], [x, y + 4.3, z], 0.055, 0.04, { color: C.pole }, 6);
  b.tube([x, y + 4.3, z], [x - 0.55, y + 4.66, z], 0.04, 0.035, { color: C.pole }, 6);
  b.tube([x - 0.55, y + 4.66, z], [x - 1.15, y + 4.62, z], 0.035, 0.03, { color: C.pole }, 6);
  b.ball(0.2, { pos: [x - 1.25, y + 4.46, z], scale: [1, 1.25, 1], color: C.lamp, glow: 1 }, 1);
  b.cone(0.3, 0.18, { pos: [x - 1.25, y + 4.75, z], color: C.pole });
}

// 从当前灯柱往身后（+z）拉到下一根灯柱
export function stringLights(b, x, y, z, span) {
  const lx = x - 1.25;
  for (let i = 0; i <= 18; i++) {
    const t = i / 18;
    b.ball(0.065, { pos: [lx, y + 4.46 - Math.sin(t * Math.PI) * 0.6 - t * 0.004, z + span * t], color: i % 2 ? 0xfff0c0 : 0xffd27a, glow: 1 }, 0);
  }
  for (let i = 0; i < 6; i++) {
    const t0 = i / 6, t1 = (i + 1) / 6;
    b.tube([lx, y + 4.46 - Math.sin(t0 * Math.PI) * 0.6, z + span * t0], [lx, y + 4.46 - Math.sin(t1 * Math.PI) * 0.6, z + span * t1], 0.009, 0.009, { color: 0x2c2c2c }, 4);
  }
}

export function bunting(b, x, y, z, span) {
  const n = 9;
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n;
    const sag = Math.sin(t * Math.PI) * 0.45;
    along(b, CONE4, [x, y - sag, z + span * t], [0, -1, 0], 0.36, [0.24, 0.02], { color: FLAGS[i % FLAGS.length], flat: true });
  }
  for (let i = 0; i < 6; i++) {
    const t0 = i / 6, t1 = (i + 1) / 6;
    b.tube([x, y - Math.sin(t0 * Math.PI) * 0.45, z + span * t0], [x, y - Math.sin(t1 * Math.PI) * 0.45, z + span * t1], 0.01, 0.01, { color: 0x3a3a3a }, 4);
  }
}

export function bench(b, x, y, z, yaw) {
  b.box(1.6, 0.06, 0.46, { pos: [x, y + 0.43, z], rot: [0, yaw, 0], color: C.wood });
  b.box(1.6, 0.4, 0.05, { pos: [x - Math.sin(yaw) * 0.2, y + 0.68, z - Math.cos(yaw) * 0.2], rot: [-0.18, yaw, 0], color: C.wood });
  for (const sx of [-0.68, 0.68]) {
    const px = x + Math.cos(yaw) * sx, pz = z - Math.sin(yaw) * sx;
    b.box(0.06, 0.43, 0.42, { pos: [px, y + 0.215, pz], rot: [0, yaw, 0], color: 0x3a3f45 });
  }
}

export function planter(b, x, y, z, rng) {
  b.box(0.85, 0.5, 0.85, { pos: [x, y + 0.25, z], color: 0xc9774f });
  bush(b, x, y + 0.42, z, rng);
}

export function stall(b, x, y, z, rng) {
  const pal = rng.pick(UMBRELLA);
  for (const sx of [-1.3, 1.3]) for (const dz of [0.8, -0.2]) b.tube([x + sx, y, z + dz], [x + sx, y + 2.45, z + dz - 0.25], 0.05, 0.045, { color: C.woodDark }, 6);
  b.box(2.7, 0.85, 1.2, { pos: [x, y + 0.43, z + 0.3], color: C.cream });
  b.box(2.8, 0.07, 1.3, { pos: [x, y + 0.88, z + 0.3], color: C.wood });
  for (let i = 0; i < 7; i++)
    b.box(0.42, 0.05, 1.75, { pos: [x - 1.26 + i * 0.42, y + 2.52 - (i % 2) * 0.01, z + 0.2], rot: [0.22, 0, 0], color: i % 2 ? pal[0] : pal[1] });
  for (let i = 0; i < 9; i++)
    b.ball(0.1, { pos: [x + rng.range(-1.1, 1.1), y + 1.0, z + 0.3 + rng.range(-0.4, 0.4)], color: rng.pick([0xf5c518, 0xe85d4a, 0xff8a5c, 0x9ad06a]) }, 1);
  b.box(0.9, 0.5, 0.04, { pos: [x + 0.6, y + 1.75, z - 0.32], color: 0x2b3a44 });
}

export function crateStack(b, x, y, z, rng) {
  const count = rng.int(2, 4);
  for (let i = 0; i < count; i++) {
    const s = rng.range(0.6, 0.95);
    const top = i > 1 ? 0.85 : 0;
    b.box(s, s, s, { pos: [x + (i % 2) * 0.75 - 0.37 + rng.range(-0.1, 0.1), y + s / 2 + top, z + rng.range(-0.25, 0.25)], rot: [0, rng.range(-0.3, 0.3), 0], color: i % 2 ? 0xc99a5b : 0x9c7038, jitter: 0.08 });
  }
}

export function barrel(b, x, y, z) {
  b.cyl(0.32, 0.36, 0.95, { pos: [x, y + 0.47, z], color: 0xa97844 }, 10);
  for (const yy of [0.12, 0.47, 0.82]) b.torus(yy === 0.47 ? 0.36 : 0.335, 0.022, { pos: [x, y + yy, z], rot: [Math.PI / 2, 0, 0], color: 0x5b6068 });
}

export function rock(b, x, y, z, r, rng, color = C.rock) {
  const tint = new THREE.Color(color).multiplyScalar(rng.range(0.86, 1.08));
  b.add(ICO1, { pos: [x, y + r * 0.4, z], scale: [r, r * rng.range(0.6, 0.95), r * rng.range(0.75, 1.15)], rot: [rng.range(0, 3), rng.range(0, 3), 0], color: tint, flat: true, jitter: 0.14 });
  if (r > 2) b.add(ICO1, { pos: [x + r * 0.5, y + r * 0.2, z + r * 0.3], scale: [r * 0.5, r * 0.4, r * 0.5], rot: [0.4, 1.1, 0], color: tint.clone().multiplyScalar(0.9), flat: true, jitter: 0.14 });
}

export function pine(b, x, y, z, rng) {
  const h = rng.range(3.5, 6.2);
  const bend = rng.range(0.2, 0.7);
  b.tube([x, y, z], [x + bend, y + h * 0.75, z], 0.17, 0.1, { color: C.trunkDark }, 6);
  for (let i = 0; i < 4; i++) {
    const t = i / 3;
    along(b, CONE, [x + bend * t, y + h * (0.3 + 0.5 * t), z], [0.12, 1, 0], h * (0.42 - 0.14 * t), [2.1 - 1.2 * t, 2.1 - 1.2 * t], { color: i % 2 ? 0x2f6b46 : 0x3c7d52, flat: true, sway: { base: y, k: 0.004 } });
  }
}

export function piling(b, x, z, rng) {
  const n = rng.int(3, 5);
  for (let i = 0; i < n; i++) {
    const px = x + rng.range(-1.2, 1.2), pz = z + rng.range(-1.2, 1.2);
    const top = SEA_LEVEL + rng.range(1.1, 2.6);
    b.tube([px, SEA_LEVEL - 0.4, pz], [px, top, pz], 0.15, 0.13, { color: C.woodDark }, 6);
    b.cyl(0.14, 0.14, 0.03, { pos: [px, top + 0.01, pz], color: 0xc9b28c }, 6);
    if (rng.chance(0.2)) b.ball(0.11, { pos: [px, top + 0.16, pz], scale: [1, 0.9, 1.3], color: 0xfaf7ef }, 1);
  }
}

export function netRack(b, x, y, z, rng) {
  const yaw = rng.range(0, 0.6);
  const dx = Math.cos(yaw) * 1.1, dz = Math.sin(yaw) * 1.1;
  b.tube([x - dx, y, z - dz], [x + dx * 0.6, y + 2.6, z + dz * 0.6], 0.045, 0.035, { color: C.woodDark }, 5);
  b.tube([x + dx, y, z + dz], [x - dx * 0.6, y + 2.6, z - dz * 0.6], 0.045, 0.035, { color: C.woodDark }, 5);
  b.box(2.0, 1.3, 0.02, { pos: [x, y + 1.75, z], rot: [0.1, -yaw + Math.PI / 2, 0], color: 0x35424c });
  for (let i = 0; i < 4; i++) b.ball(0.08, { pos: [x - 0.8 + i * 0.55, y + 2.3 - Math.abs(i - 1.5) * 0.12, z + 0.1], color: 0xff8a3c }, 1);
}

export function balloon(b, x, y, z, rng) {
  const a = rng.pick(UMBRELLA);
  b.add(new THREE.SphereGeometry(2.4, 14, 10), { pos: [x, y, z], scale: [1, 1.22, 1], faceColor: (cx, cy, cz, i, c) => c.setHex(Math.floor(((Math.atan2(cz, cx) / Math.PI) * 7 + 70)) % 2 ? a[0] : a[1]) });
  for (const sx of [-0.35, 0.35]) b.tube([x + sx, y - 2.5, z], [x + sx * 1.6, y - 3.5, z], 0.02, 0.02, { color: 0x3d3126 }, 4);
  b.box(0.9, 0.7, 0.9, { pos: [x, y - 3.8, z], color: C.wood });
}

// 地标一：礁石上的灯塔。返回需要每帧旋转的光束网格
// 灯塔光束：离灯越远越淡（锥体的 uv.y 在灯尖处为 1）。
// 放在模块级共享，启动时就能把它的着色器编译好，不用等玩家骑到灯塔跟前才现编。
export const BEAM_MAT = new THREE.ShaderMaterial({
  uniforms: { uColor: { value: new THREE.Color(0xfff3c0) }, uAlpha: { value: 0.34 } },
  vertexShader: "varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
  fragmentShader:
    "uniform vec3 uColor; uniform float uAlpha; varying vec2 vUv; void main() { gl_FragColor = vec4(uColor, pow(vUv.y, 2.2) * uAlpha); }",
  transparent: true,
  depthWrite: false,
  blending: THREE.AdditiveBlending,
  side: THREE.DoubleSide,
  fog: false,
});

export function lighthouse(b, x, z, group) {
  const y = SEA_LEVEL;
  b.add(ICO1, { pos: [x, y + 2, z], scale: [11, 7, 9], color: 0x747982, flat: true, jitter: 0.16 });
  b.add(ICO1, { pos: [x + 6, y + 0.5, z + 5], scale: [5, 3, 5.5], color: 0x80858e, flat: true, jitter: 0.16 });
  let ty = y + 7.5;
  for (let i = 0; i < 6; i++) {
    const r0 = 2.5 - i * 0.14;
    b.cyl(r0 - 0.14, r0, 3, { pos: [x, ty + 1.5, z], color: i % 2 ? 0xe0453a : 0xfaf7ef }, 14);
    ty += 3;
  }
  b.cyl(3.0, 2.2, 0.4, { pos: [x, ty + 0.2, z], color: 0x2c3038 }, 14);
  b.cyl(1.45, 1.45, 1.9, { pos: [x, ty + 1.35, z], color: C.lamp, glow: 1 }, 12);
  for (let i = 0; i < 6; i++) b.tube([x + Math.sin(i) * 1.5, ty + 0.4, z + Math.cos(i) * 1.5], [x + Math.sin(i) * 1.5, ty + 2.3, z + Math.cos(i) * 1.5], 0.05, 0.05, { color: 0x2c3038 }, 4);
  b.cone(1.9, 1.5, { pos: [x, ty + 3.05, z], color: 0xe0453a }, 12);
  b.ball(0.18, { pos: [x, ty + 3.9, z], color: 0x2c3038 }, 1);

  const beamMat = BEAM_MAT;
  const beam = new THREE.Group();
  for (const sign of [1, -1]) {
    const cone = new THREE.Mesh(new THREE.ConeGeometry(9, 90, 16, 1, true), beamMat);
    cone.rotation.z = sign * (Math.PI / 2);
    cone.position.x = sign * 45;
    beam.add(cone);
  }
  beam.position.set(x, ty + 1.35, z);
  group.add(beam);
  return beam;
}

// 地标二：清晨码头游乐园的摩天轮。返回需要旋转的转轮
export function ferrisWheel(b, x, y, z, group) {
  const R = 13;
  for (const sz of [-2.2, 2.2])
    for (const sx of [-1, 1]) b.tube([x + sx * 7, y, z + sz], [x, y + R + 2, z], 0.32, 0.22, { color: 0xe0453a }, 6);
  b.tube([x, y + R + 2, z - 2.6], [x, y + R + 2, z + 2.6], 0.5, 0.5, { color: 0x2c3038 }, 8);
  b.box(16, 0.6, 6, { pos: [x, y + 0.3, z], color: 0xcfc7b8 });

  const wheel = new THREE.Group();
  wheel.position.set(x, y + R + 2, z);
  const rim = new MeshBuilder();
  rim.torus(R, 0.22, { rot: [0, 0, 0], color: 0xfaf7ef });
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    rim.tube([0, 0, 0], [Math.cos(a) * R, Math.sin(a) * R, 0], 0.07, 0.07, { color: 0xfaf7ef }, 4);
  }
  const rimMesh = rim.build(MAT.prop);
  wheel.add(rimMesh);
  const cabins = [];
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const cab = new MeshBuilder().box(1.9, 1.7, 1.8, { pos: [0, -0.85, 0], color: FLAGS[i % FLAGS.length] }).build(MAT.prop);
    cab.position.set(Math.cos(a) * R, Math.sin(a) * R, 0);
    wheel.add(cab);
    cabins.push(cab);
  }
  wheel.userData.cabins = cabins;
  group.add(wheel);
  return wheel;
}

