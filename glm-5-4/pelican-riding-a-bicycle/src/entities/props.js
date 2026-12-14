import * as THREE from "three";
import { MeshBuilder } from "../render/builder.js";
import { MAT, solid } from "../render/materials.js";

// 道具库：每种道具的几何体只建一次，之后所有实例共用。
// 约定：原点在道具底部中心（贴地），-Z 为朝向玩家的方向。

let LIB = null;

// 坡道截面：上表面严格按 y = H·(s/L)² 抬升，和物理层使用同一条曲线
function wedgeGeometry(length, height, width) {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  for (let i = 1; i <= 12; i++) {
    const t = i / 12;
    shape.lineTo(length * t, height * t * t);
  }
  shape.lineTo(length, 0);
  shape.closePath();
  const g = new THREE.ExtrudeGeometry(shape, { depth: width, bevelEnabled: false });
  g.rotateY(Math.PI / 2); // 形状的 X 轴 → -Z（上坡方向），挤出方向 → X（宽度）
  g.translate(width / 2, 0, 0);
  return g;
}

function buildLibrary() {
  const lib = {};
  const mk = (fn, opts) => fn().build(opts?.mat ?? MAT.prop, opts);

  lib.cone = mk(() => {
    const b = new MeshBuilder();
    b.box(0.42, 0.045, 0.42, { pos: [0, 0.022, 0], color: 0xe8642a });
    b.cone(0.19, 0.56, { pos: [0, 0.31, 0], color: 0xf26a2c, flat: true });
    b.cyl(0.125, 0.142, 0.1, { pos: [0, 0.33, 0], color: 0xfff6e8 });
    return b;
  });
  const logGeo = (half) => {
    const b = new MeshBuilder({ seed: 91 });
    b.cyl(0.19, 0.2, half * 2, { pos: [0, 0.19, 0], rot: [0, 0, Math.PI / 2], color: 0x8d7358, flat: true }, 9);
    for (let i = 0; i < Math.floor(half); i++)
      b.ball(0.06 + (i % 3) * 0.015, { pos: [(i / Math.max(1, half - 1) - 0.5) * half * 1.7, 0.33 - (i % 2) * 0.1, (i % 2 ? 0.1 : -0.12)], color: 0x6f5943 }, 0);
    b.cyl(0.2, 0.2, 0.02, { pos: [half + 0.005, 0.19, 0], rot: [0, 0, Math.PI / 2], color: 0xc9b28c }, 9);
    return b.build(MAT.prop);
  };
  lib.log = logGeo(1.5);
  lib.logWide = logGeo(4.4);
  lib.crate = mk(() => {
    const b = new MeshBuilder();
    const W = 0xc99a5b, D = 0x9c7038;
    b.box(1.2, 1.1, 1.1, { pos: [0, 0.55, 0], color: W, jitter: 0.08 });
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.box(0.1, 1.12, 0.1, { pos: [sx * 0.56, 0.56, sz * 0.52], color: D });
    b.box(1.24, 0.1, 1.14, { pos: [0, 0.06, 0], color: D });
    b.box(1.24, 0.1, 1.14, { pos: [0, 1.06, 0], color: D });
    for (const sz of [-1, 1]) {
      b.box(1.5, 0.12, 0.05, { pos: [0, 0.56, sz * 0.57], rot: [0, 0, 0.72], color: D });
      b.box(1.5, 0.12, 0.05, { pos: [0, 0.56, sz * 0.57], rot: [0, 0, -0.72], color: D });
    }
    b.box(0.62, 0.5, 0.6, { pos: [0.18, 1.36, 0.12], rot: [0, 0.3, 0], color: 0xd7a967 });
    return b;
  });
  lib.rock = mk(() => {
    const b = new MeshBuilder({ seed: 17, jitter: 0.14 });
    b.add(new THREE.IcosahedronGeometry(1, 1), { pos: [0, 0.52, 0], scale: [0.78, 0.66, 0.7], rot: [0.3, 0.8, 0.1], color: 0x8b8f96, flat: true });
    b.add(new THREE.IcosahedronGeometry(1, 0), { pos: [0.3, 0.25, 0.32], scale: [0.4, 0.28, 0.36], rot: [0.1, 0.5, 0], color: 0x7c8088, flat: true });
    b.add(new THREE.IcosahedronGeometry(1, 0), { pos: [-0.42, 0.2, -0.2], scale: [0.3, 0.22, 0.3], color: 0x9a9ea5, flat: true });
    return b;
  });
  lib.barrel = mk(() => {
    const b = new MeshBuilder();
    const pts = [];
    for (let i = 0; i <= 8; i++) {
      const t = i / 8;
      pts.push(new THREE.Vector2(0.36 + Math.sin(t * Math.PI) * 0.11, t * 1.28));
    }
    b.add(new THREE.LatheGeometry(pts, 12), { color: 0xa97844, jitter: 0.1 });
    for (const y of [0.1, 0.64, 1.18]) b.torus(y === 0.64 ? 0.472 : 0.385, 0.025, { pos: [0, y, 0], rot: [Math.PI / 2, 0, 0], color: 0x5b6068 });
    b.disc(0.36, { pos: [0, 1.281, 0], rot: [-Math.PI / 2, 0, 0], color: 0x8a5f33 });
    return b;
  });
  lib.barrier = mk(() => {
    const b = new MeshBuilder();
    for (const sx of [-1, 1]) {
      b.tube([sx * 0.95, 0, -0.32], [sx * 0.95, 1.1, 0], 0.035, 0.035, { color: 0x6b7078 });
      b.tube([sx * 0.95, 0, 0.32], [sx * 0.95, 1.1, 0], 0.035, 0.035, { color: 0x6b7078 });
    }
    for (let i = 0; i < 6; i++) {
      const x = -0.95 + (i + 0.5) * (1.9 / 6);
      b.box(1.9 / 6 + 0.004, 0.3, 0.07, { pos: [x, 0.98, 0], color: i % 2 ? 0xf3f1ea : 0xe0453a });
    }
    b.box(1.9, 0.07, 0.05, { pos: [0, 0.5, 0], color: 0x6b7078 });
    b.disc(0.27, { pos: [0, 1.62, -0.02], color: 0xf5c518 });
    b.add(new THREE.RingGeometry(0.22, 0.27, 20), { pos: [0, 1.62, -0.025], color: 0x2a2622 });
    b.box(0.05, 0.26, 0.01, { pos: [0, 1.62, -0.03], color: 0x2a2622 });
    b.tube([0, 1.1, 0], [0, 1.86, 0], 0.03, 0.03, { color: 0x6b7078 });
    return b;
  });
  lib.cart = mk(() => {
    const b = new MeshBuilder();
    b.box(1.9, 0.95, 1.5, { pos: [0, 0.78, 0], color: 0xf6d9e2 });
    b.box(1.94, 0.16, 1.54, { pos: [0, 1.3, 0], color: 0xe8657a });
    b.box(1.94, 0.12, 1.54, { pos: [0, 0.34, 0], color: 0x7fd0c4 });
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.tube([sx * 0.85, 1.3, sz * 0.66], [sx * 0.85, 2.08, sz * 0.66], 0.025, 0.025, { color: 0xffffff });
    for (let i = 0; i < 6; i++) b.box(2.1 / 6 + 0.004, 0.06, 1.8, { pos: [-1.05 + (i + 0.5) * 0.35, 2.12, 0], rot: [0, 0, 0], color: i % 2 ? 0xffffff : 0xe8657a });
    b.box(2.12, 0.2, 1.82, { pos: [0, 2.0, 0], color: 0xd9536a });
    for (const sx of [-1, 1]) b.cyl(0.3, 0.3, 0.1, { pos: [sx * 0.8, 0.3, 0.1], rot: [0, 0, Math.PI / 2], color: 0x4a4f57 }, 12);
    b.add(new THREE.ConeGeometry(0.2, 0.5, 10), { pos: [0.45, 1.63, -0.2], rot: [Math.PI, 0, 0], color: 0xd9a765 });
    b.ball(0.2, { pos: [0.45, 1.82, -0.2], color: 0xfff1d6 }, 2);
    b.ball(0.17, { pos: [0.45, 1.98, -0.2], color: 0xf49cb8 }, 2);
    b.disc(0.16, { pos: [0, 1.0, -0.756], color: 0x7fd0c4 });
    return b;
  });
  lib.crab = mk(() => {
    const b = new MeshBuilder();
    const R = 0xe2503a, R2 = 0xc43f2c;
    b.ellipsoid(0.3, 0.14, 0.22, { pos: [0, 0.2, 0], color: R });
    for (const sx of [-1, 1]) {
      for (let i = 0; i < 3; i++) b.tube([sx * 0.2, 0.17, -0.1 + i * 0.1], [sx * 0.42, 0.01, -0.18 + i * 0.17], 0.022, 0.014, { color: R2 });
      b.tube([sx * 0.2, 0.22, -0.14], [sx * 0.36, 0.3, -0.22], 0.03, 0.025, { color: R });
      b.ellipsoid(0.09, 0.065, 0.12, { pos: [sx * 0.42, 0.31, -0.26], rot: [0, sx * 0.5, 0], color: R });
      b.tube([sx * 0.08, 0.3, -0.13], [sx * 0.09, 0.4, -0.16], 0.014, 0.014, { color: R2 });
      b.ball(0.03, { pos: [sx * 0.09, 0.42, -0.17], color: 0x1c1512 }, 1);
    }
    return b;
  });

  const fish = (gold) =>
    mk(() => {
      const b = new MeshBuilder();
      const body = gold ? 0xffc63a : 0xb9d4ea;
      const back = gold ? 0xf08a1e : 0x4a7fb5;
      const fin = gold ? 0xffe38a : 0x86b4dc;
      const glow = gold ? 0.55 : 0;
      b.ellipsoid(0.062, 0.115, 0.25, { pos: [0, 0, 0], color: body, glow });
      b.ellipsoid(0.056, 0.075, 0.21, { pos: [0, 0.045, -0.01], color: back, glow });
      b.add(new THREE.ConeGeometry(0.12, 0.17, 3), { pos: [0, 0, -0.31], rot: [Math.PI / 2, 0, 0], scale: [1, 1, 0.14], color: fin, glow });
      b.add(new THREE.ConeGeometry(0.07, 0.09, 3), { pos: [0, 0.14, -0.03], rot: [0.35, 0, 0], scale: [0.16, 1, 1], color: fin, glow });
      for (const sx of [-1, 1]) {
        b.add(new THREE.ConeGeometry(0.05, 0.1, 3), { pos: [sx * 0.07, -0.03, 0.03], rot: [0.4, 0, sx * 1.9], scale: [0.16, 1, 1], color: fin, glow });
        b.ball(0.022, { pos: [sx * 0.052, 0.035, 0.17], color: 0x14161c }, 1);
      }
      return b;
    }, { mat: MAT.glossy, receive: false, cast: false });
  lib.fish = fish(false);
  lib.gold = fish(true);

  lib.magnet = mk(() => {
    const b = new MeshBuilder();
    b.torus(0.22, 0.075, { pos: [0, 0.5, 0], color: 0xe0362c, glow: 0.12 }, Math.PI);
    for (const sx of [-1, 1]) b.cyl(0.078, 0.078, 0.14, { pos: [sx * 0.22, 0.43, 0], color: 0xeef1f5 });
    return b;
  }, { receive: false, cast: false });
  lib.shield = mk(() => {
    const b = new MeshBuilder();
    b.torus(0.3, 0.1, { pos: [0, 0.5, 0], rot: [Math.PI / 2, 0, 0], color: 0xf7f4ec });
    for (let i = 0; i < 4; i++) b.torus(0.3, 0.104, { pos: [0, 0.5, 0], rot: [Math.PI / 2, 0, 0.4 + (i * Math.PI) / 2], color: 0xe0362c }, Math.PI / 4);
    return b;
  }, { receive: false, cast: false });

  // 贴地装饰：坑洞、水洼
  const decal = (fn, order) => {
    const m = fn().build(solid({ phong: true, shininess: 120 }), { cast: false, receive: false });
    m.renderOrder = order;
    m.position.y = 0.014;
    return m;
  };
  lib.pothole = decal(() => {
    const b = new MeshBuilder();
    b.add(new THREE.CircleGeometry(0.78, 14), { rot: [-Math.PI / 2, 0, 0], scale: [1, 1.28, 1], color: 0x3a3d45 });
    b.add(new THREE.RingGeometry(0.74, 0.84, 14), { rot: [-Math.PI / 2, 0, 0], scale: [1, 1.28, 1], color: 0x5c6068 });
    return b;
  }, 1);
  lib.puddle = decal(() => {
    const b = new MeshBuilder();
    b.add(new THREE.CircleGeometry(1.06, 16), { rot: [-Math.PI / 2, 0, 0], scale: [1, 1.62, 1], color: 0x9fd0e8 });
    b.add(new THREE.CircleGeometry(0.7, 12), { pos: [-0.2, 0.002, 0.2], rot: [-Math.PI / 2, 0, 0], scale: [1, 1.5, 1], color: 0xc9e8f5 });
    return b;
  }, 1);

  // 坡道：曲面木楔 + 侧板 + 起跳边的警示条纹
  const L = 3.4, H = 0.8, W = 2.5;
  lib.ramp = mk(() => {
    const b = new MeshBuilder();
    b.add(wedgeGeometry(L, H, W), { color: 0xd2a666, jitter: 0.07 });
    for (const sx of [-1, 1]) b.add(wedgeGeometry(L * 0.99, H * 0.95, 0.07), { pos: [sx > 0 ? W / 2 : -W / 2 - 0.07, 0, 0], color: 0x8c6239 });
    for (let i = 0; i < 4; i++) {
      const t = (i + 0.8) / 5;
      b.box(W + 0.16, 0.02, 0.14, { pos: [0, H * t * t + 0.015, -L * t], rot: [Math.atan((2 * H * t) / L), 0, 0], color: 0xf1e2c0 });
    }
    for (let i = 0; i < 6; i++) b.box(W / 6, 0.03, 0.3, { pos: [-W / 2 + (i + 0.5) * (W / 6), H + 0.012, -L + 0.15], color: i % 2 ? 0xf5c518 : 0x2a2a2e });
    b.box(W, H * 0.5, 0.08, { pos: [0, H * 0.25, -0.05], color: 0x8c6239 });
    return b;
  });

  // 落点目标圈：半透明的靶环
  const ringMat = new THREE.MeshBasicMaterial({ color: 0xffe680, transparent: true, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide });
  const ringMat2 = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.8, depthWrite: false, side: THREE.DoubleSide });
  lib.target = new THREE.Group();
  const outer = new THREE.Mesh(new THREE.RingGeometry(1.7, 2.0, 32), ringMat);
  const mid = new THREE.Mesh(new THREE.RingGeometry(0.85, 1.05, 28), ringMat);
  const inner = new THREE.Mesh(new THREE.CircleGeometry(0.42, 20), ringMat2);
  for (const m of [outer, mid, inner]) {
    m.rotation.x = -Math.PI / 2;
    m.renderOrder = 3;
    lib.target.add(m);
  }
  return lib;
}

export function props() {
  return (LIB ??= buildLibrary());
}

// 创建一个道具实例（共用几何体）
export function makeProp(type) {
  const lib = props();
  const src = lib[type];
  if (!src) throw new Error("unknown prop " + type);
  const m = src.isGroup ? src.clone(true) : new THREE.Mesh(src.geometry, src.material);
  if (!src.isGroup) {
    m.castShadow = src.castShadow;
    m.receiveShadow = src.receiveShadow;
  }
  m.position.y = src.position.y;
  return m;
}

// 障碍类型 → 实际模型名
export function obstacleModel(type, item) {
  if (type === "log") return item.halfW > 2 ? "logWide" : "log";
  return type;
}
