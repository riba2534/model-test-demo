import * as THREE from "three";
import { MeshBuilder, SMOOTH_LO } from "../render/builder.js";
import { MAT } from "../render/materials.js";

// 鹈鹕配色的中心点（整车坐标系）：躯干中心、脖子根、头部静止位、髋关节
export const RIG = {
  bodyPos: new THREE.Vector3(0, 1.24, 0.27),
  bodyTilt: -0.5,
  neckBase: new THREE.Vector3(0, 0.269, -0.301),
  headRest: new THREE.Vector3(0, 0.55, -0.445),
  hipLocal: [0.1, -0.085, 0.115],
  shoulder: [0.19, 0.1, -0.14],
  neckRings: 12,
};

export const FUR = {
  cream: 0xf7f3e8,
  creamWarm: 0xfbf0dc,
  wing: 0xe9e6df,
  dark: 0x2d3038,
  dark2: 0x3d414c,
  beak: 0xf7b733,
  beakTip: 0xf08a2e,
  hook: 0xe2572b,
  beakDark: 0xd98f1f,
  pouch: 0xf4936a,
  pouchLight: 0xfab08a,
  skin: 0xf5966e,
  leg: 0xf08c4f,
  eye: 0xf6e6a2,
  red: 0xe23b36,
  redDark: 0xb92a28,
};

const halfSphere = (r) => new THREE.SphereGeometry(r, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2);
const _q = new THREE.Quaternion();
const _scale = new THREE.Vector3();

export function buildBody() {
  const b = new MeshBuilder({ seed: 3 });
  const T = RIG.bodyTilt;
  b.ellipsoid(0.22, 0.27, 0.37, { rot: [T, 0, 0], color: FUR.cream }); // 躯干
  b.ellipsoid(0.19, 0.22, 0.2, { pos: [0, 0.02, -0.15], rot: [T, 0, 0], color: FUR.creamWarm }); // 丰满的胸口
  for (const sx of [-1, 1]) {
    b.ellipsoid(0.055, 0.165, 0.3, { pos: [sx * 0.19, 0.05, 0.06], rot: [T - 0.1, 0, 0], color: FUR.wing }); // 收拢的翅膀
    b.ellipsoid(0.034, 0.06, 0.16, { pos: [sx * 0.2, -0.07, 0.25], rot: [T + 0.75, 0, 0], color: FUR.dark }); // 黑色翼尖
    b.ellipsoid(0.078, 0.095, 0.095, { pos: [sx * 0.1, -0.09, 0.09], color: FUR.cream }); // 盖住髋关节的羽毛
  }
  // 尾羽：一片扁扇子朝后上方翘起
  b.add(new THREE.ConeGeometry(1, 1, 5), { pos: [0, 0.1, 0.4], rot: [1.32, 0, 0], scale: [0.13, 0.3, 0.035], color: FUR.wing, flat: true });
  return b.build(MAT.character);
}

export function buildHead() {
  const g = new THREE.Group();
  const h = new MeshBuilder({ seed: 5 });
  h.ellipsoid(0.105, 0.1, 0.125, { color: FUR.cream }); // 头骨
  // 上喙：三段渐细并微微下弯，末端是下钩的尖
  h.ellipsoid(0.06, 0.036, 0.2, { pos: [0, -0.012, -0.16], rot: [0.05, 0, 0], color: FUR.beak });
  h.ellipsoid(0.05, 0.03, 0.2, { pos: [0, -0.032, -0.33], rot: [0.1, 0, 0], color: FUR.beak });
  h.ellipsoid(0.04, 0.027, 0.16, { pos: [0, -0.058, -0.46], rot: [0.17, 0, 0], color: FUR.beakTip });
  h.ball(0.025, { pos: [0, -0.09, -0.552], color: FUR.hook }, 1);
  h.tube([0, 0.016, -0.06], [0, -0.038, -0.5], 0.01, 0.004, { color: FUR.beakDark }); // 喙脊
  // 后脑勺的一撮冠羽
  for (let i = 0; i < 3; i++)
    h.add(new THREE.ConeGeometry(0.018, 0.1 + i * 0.02, 5), { pos: [(i - 1) * 0.03, 0.055, 0.09], rot: [1.0 + i * 0.12, 0, (i - 1) * 0.25], color: FUR.wing });
  // 小红骑行帽：半球帽体 + 前伸的帽檐 + 顶扣
  h.add(halfSphere(1), { pos: [0, 0.04, 0.008], scale: [0.117, 0.088, 0.134], color: FUR.red });
  h.add(new THREE.CircleGeometry(0.125, 12, 0, Math.PI), { pos: [0, 0.052, -0.075], rot: [-Math.PI / 2 + 0.16, 0, 0], color: FUR.redDark });
  h.ball(0.015, { pos: [0, 0.13, 0.008], color: FUR.cream }, 1);
  for (const sx of [-1, 1]) {
    // 眼圈、眼珠、瞳孔
    h.torus(0.035, 0.009, { pos: [sx * 0.09, 0.022, -0.05], rot: [0, Math.PI / 2, 0], color: FUR.skin });
    h.ball(0.03, { pos: [sx * 0.086, 0.022, -0.05], color: FUR.eye }, 2);
    h.ball(0.017, { pos: [sx * 0.105, 0.024, -0.06], color: 0x1a1410 }, 2);
    const glint = new THREE.Mesh(new THREE.SphereGeometry(0.006, 6, 5), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    glint.position.set(sx * 0.115, 0.036, -0.054);
    g.userData.glints = g.userData.glints || [];
    g.userData.glints.push(glint);
  }
  g.add(h.build(MAT.character));
  for (const glint of g.userData.glints) g.add(glint);

  // 喉囊：以颌根为铰链单独成体，方便随吞下的鱼鼓起来
  const pb = new MeshBuilder({ seed: 9 });
  pb.ellipsoid(0.072, 0.08, 0.24, { pos: [0, -0.03, -0.2], color: FUR.pouch });
  pb.ellipsoid(0.052, 0.034, 0.2, { pos: [0, -0.078, -0.19], color: FUR.pouchLight });
  for (const sx of [-1, 1]) pb.tube([sx * 0.052, 0, -0.02], [sx * 0.026, -0.03, -0.47], 0.012, 0.007, { color: FUR.beak });
  const pouch = pb.build(MAT.character);
  pouch.position.set(0, -0.048, -0.075);
  g.add(pouch);

  // 眼皮：半球盖，绕 Z 轴转下来就闭眼
  const lids = [-1, 1].map((sx) => {
    const lid = new MeshBuilder().add(halfSphere(0.036), { color: FUR.cream }).build(MAT.character, { cast: false });
    const pivot = new THREE.Group();
    pivot.position.set(sx * 0.088, 0.022, -0.05);
    pivot.add(lid);
    g.add(pivot);
    return { pivot, sx };
  });

  const anchor = new THREE.Object3D();
  anchor.position.set(0, -0.11, -0.28);
  g.add(anchor);
  return { group: g, pouch, lids, pouchAnchor: anchor };
}

// 一侧翅膀：上臂 + 前臂合成一个网格；初级飞羽单独成网格，在“收拢/展开”两种形态间做顶点变形
export function buildWing(side) {
  const arm = new MeshBuilder({ seed: 11 + side });
  arm.ellipsoid(0.08, 0.042, 0.3, { pos: [0, 0, -0.23], color: FUR.cream });
  arm.ellipsoid(0.095, 0.032, 0.25, { pos: [0.004 * side, -0.006, -0.58], color: FUR.wing });
  arm.ellipsoid(0.098, 0.034, 0.05, { pos: [0, -0.005, -0.45], color: FUR.dark2 }); // 翼上的深色横带
  const armMesh = arm.build(MAT.character);

  const make = (fan) => {
    const b = new MeshBuilder({ seed: 21 });
    for (let k = 0; k < 7; k++) {
      const L = 0.34 - k * 0.018;
      const a = -side * k * 0.125 * fan;
      const rot = new THREE.Matrix4().makeRotationY(a);
      const place = (t, len, rx, ry, color) => {
        const off = new THREE.Vector3(0, -0.004 * k, -L * t).applyMatrix4(rot);
        off.z += -0.6 - k * 0.034;
        const m = new THREE.Matrix4().compose(off, _q.setFromRotationMatrix(rot), _scale.set(rx, ry, len));
        b.add(SMOOTH_LO, { matrix: m, color });
      };
      place(0.36, 0.42, 0.027, 0.009, FUR.cream);
      place(0.8, 0.34, 0.023, 0.008, k % 2 ? FUR.dark : FUR.dark2);
    }
    return b;
  };
  const spread = make(1);
  const fold = make(0.04);
  const featherMesh = spread.build(MAT.character);
  const count = spread.pos.length;
  return {
    group: new THREE.Group(),
    armMesh,
    featherMesh,
    spreadPos: new Float32Array(spread.pos),
    foldPos: new Float32Array(fold.pos),
    spreadNor: new Float32Array(spread.nor),
    foldNor: new Float32Array(fold.nor),
    count,
    morph: -1,
  };
}
