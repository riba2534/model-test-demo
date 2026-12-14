import * as THREE from "three";
import { MeshBuilder } from "../render/builder.js";
import { MAT, solid } from "../render/materials.js";
import { spokeBlurTexture } from "../render/textures.js";

// 自行车。原点在两轮接地点中间的地面，-Z 为前进方向，+X 为右侧。
export const BIKE = {
  wheelR: 0.34,
  rearAxle: [0, 0.34, 0.52],
  frontAxle: [0, 0.34, -0.52],
  bb: [0, 0.3, 0.1], // 曲柄中心
  crank: 0.17,
  pedalX: 0.155,
  headTop: [0, 0.98, -0.4],
  saddle: [0, 0.9, 0.31],
  grips: [0.285, 1.075, -0.235],
};

const C = {
  frame: 0x1fb3a3,
  frameDark: 0x148d82,
  cream: 0xf4ecd8,
  tire: 0x2a2c31,
  rim: 0xdfe3e8,
  metal: 0xb8c0c9,
  saddle: 0x8a5a34,
  wicker: 0xcfa672,
  wickerDark: 0x9c7444,
  lens: 0xfff3c4,
  red: 0xe2453a,
  gold: 0xf2c14e,
};
const T = 0.023;

function buildWheel(tex) {
  const R = BIKE.wheelR;
  const b = new MeshBuilder();
  b.torus(R, 0.03, { color: C.tire, rot: [0, Math.PI / 2, 0] });
  b.torus(R - 0.038, 0.012, { color: C.rim, rot: [0, Math.PI / 2, 0] });
  b.cyl(0.03, 0.03, 0.1, { color: C.metal, rot: [0, 0, Math.PI / 2] });
  for (let i = 0; i < 14; i++) {
    const phi = (i / 14) * Math.PI * 2;
    const sx = i % 2 ? 0.04 : -0.04;
    const bend = phi + (i % 2 ? 0.25 : -0.25);
    b.tube([sx, 0, 0], [0, (R - 0.045) * Math.sin(bend), -(R - 0.045) * Math.cos(bend)], 0.0036, 0.0036, { color: C.rim }, 4);
  }
  const wheel = b.build(MAT.glossy, { receive: false });
  const disc = new THREE.Mesh(
    new THREE.CircleGeometry(R - 0.03, 28),
    new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0, depthWrite: false })
  );
  disc.rotation.y = Math.PI / 2;
  disc.position.x = 0.001;
  const disc2 = disc.clone();
  disc2.rotation.y = -Math.PI / 2;
  disc2.position.x = -0.001;
  wheel.add(disc, disc2);
  wheel.userData.discs = [disc, disc2];
  return wheel;
}

export class Bicycle {
  constructor() {
    const root = (this.root = new THREE.Group());
    const blurTex = spokeBlurTexture();
    const f = new MeshBuilder();
    const { bb, headTop, rearAxle } = BIKE;
    const headBot = [0, 0.74, -0.46];
    f.tube(bb, BIKE.saddle, T, T * 0.95, { color: C.frame }); // 立管
    f.tube([0, 0.82, 0.29], [0, 0.955, -0.39], T, T, { color: C.frame }); // 上管
    f.tube(headBot, [0, 0.315, 0.09], T * 1.15, T, { color: C.frame }); // 下管
    f.tube(headBot, headTop, T * 1.3, T * 1.3, { color: C.frameDark }); // 头管
    for (const sx of [-1, 1]) {
      f.tube([sx * 0.03, 0.84, 0.3], [sx * 0.055, 0.34, 0.52], T * 0.6, T * 0.5, { color: C.frame }); // 座撑
      f.tube([sx * 0.04, 0.3, 0.1], [sx * 0.055, 0.34, 0.52], T * 0.7, T * 0.5, { color: C.frame }); // 后下叉
    }
    // 挡泥板：角度从车头方向顺时针量，后轮罩住顶部到后下方
    f.torus(0.4, 0.036, { color: C.cream, pos: rearAxle, rot: [1.66, Math.PI / 2, 0], scale: [1, 0.5, 2.1] }, 2.1);
    // 链罩、链条、飞轮、鞍座
    f.box(0.035, 0.1, 0.44, { pos: [0.085, 0.31, 0.3], color: C.cream });
    f.tube([0.066, 0.4, 0.1], [0.05, 0.385, 0.52], 0.007, 0.007, { color: C.tire }, 5);
    f.tube([0.066, 0.2, 0.1], [0.05, 0.295, 0.52], 0.007, 0.007, { color: C.tire }, 5);
    f.cyl(0.047, 0.047, 0.012, { pos: [0.052, 0.34, 0.52], rot: [0, 0, Math.PI / 2], color: C.metal });
    f.ellipsoid(0.088, 0.036, 0.15, { pos: [0, 0.905, 0.33], color: C.saddle });
    f.ellipsoid(0.05, 0.03, 0.11, { pos: [0, 0.9, 0.2], color: C.saddle });
    f.box(0.05, 0.03, 0.012, { pos: [0, 0.5, 0.9], color: C.red, glow: 1 }); // 尾部反光片
    this.frame = f.build(MAT.glossy);
    root.add(this.frame);

    // 后轮
    this.rearWheel = buildWheel(blurTex);
    this.rearWheel.position.set(...rearAxle);
    root.add(this.rearWheel);

    // 前叉组件：绕倾斜的头管轴转动
    const s = new MeshBuilder();
    const headBotL = [0, 0.74, -0.46];
    const barMid = [0, 1.07, -0.378];
    s.tube(headTop, barMid, 0.018, 0.018, { color: C.metal }); // 立管
    s.tube([0, 1.075, -0.378], [0.13, 1.08, -0.405], 0.014, 0.014, { color: C.rim });
    s.tube([0.13, 1.08, -0.405], [0.24, 1.08, -0.34], 0.014, 0.014, { color: C.rim });
    s.tube([0.24, 1.08, -0.34], BIKE.grips, 0.014, 0.014, { color: C.rim });
    s.tube([-0.13, 1.08, -0.405], [-0.24, 1.08, -0.34], 0.014, 0.014, { color: C.rim });
    s.tube([-0.24, 1.08, -0.34], [-0.285, 1.075, -0.235], 0.014, 0.014, { color: C.rim });
    for (const sx of [-1, 1]) {
      s.tube([sx * 0.26, 1.078, -0.31], [sx * 0.29, 1.075, -0.225], 0.021, 0.021, { color: C.saddle }); // 握把
      s.tube([sx * 0.045, 0.74, -0.46], BIKE.frontAxle.map((v, i) => v + (i === 0 ? sx * 0.055 : 0)), 0.015, 0.012, { color: C.metal }); // 前叉
    }
    s.torus(0.4, 0.036, { color: C.cream, pos: BIKE.frontAxle, rot: [-0.7, Math.PI / 2, 0], scale: [1, 0.5, 2.1] }, 2.1);
    // 车铃
    s.ball(0.03, { pos: [0.165, 1.112, -0.365], scale: [1, 0.7, 1], color: C.gold, flat: true }, 0);
    s.box(0.03, 0.008, 0.012, { pos: [0.165, 1.098, -0.335], color: C.metal });
    // 车灯
    s.cyl(0.046, 0.05, 0.075, { pos: [0, 0.8, -0.575], rot: [Math.PI / 2, 0, 0], color: C.metal });
    s.cyl(0.04, 0.04, 0.008, { pos: [0, 0.8, -0.615], rot: [Math.PI / 2, 0, 0], color: C.lens, glow: 1 });
    // 车篮（藤编）：四块略带斜度的侧板 + 横向藤条
    const basket = (w, h, d, taper) => {
      const a = Math.atan(taper / h);
      s.box(w, h, 0.012, { pos: [0, 0.86 - 0, -0.6 - d / 2 + 0.006], rot: [-a, 0, 0], color: C.wicker });
      s.box(w, h, 0.012, { pos: [0, 0.86, -0.6 + d / 2 - 0.006], rot: [a, 0, 0], color: C.wicker });
      for (const sx of [-1, 1]) s.box(0.012, h, d, { pos: [sx * (w / 2 - 0.006), 0.86, -0.6], rot: [0, 0, sx * a], color: C.wicker });
      for (let i = 0; i < 4; i++) {
        const y = 0.86 - h / 2 + (h * (i + 0.5)) / 4;
        const k = 1 - taper * ((0.86 + h / 2 - y) / h);
        s.box(w * k + 0.012, 0.012, d * k + 0.012, { pos: [0, y, -0.6], color: C.wickerDark });
      }
    };
    basket(0.38, 0.24, 0.28, 0.07);
    s.box(0.37, 0.012, 0.27, { pos: [0, 0.982, -0.6], color: C.wickerDark });
    // 篮子里的法棍和鱼
    s.ellipsoid(0.05, 0.05, 0.2, { pos: [-0.09, 1.0, -0.56], rot: [0.9, 0.2, 0], color: 0xe2b56a });
    s.ellipsoid(0.04, 0.035, 0.13, { pos: [0.1, 0.99, -0.62], rot: [1.1, -0.3, 0.3], color: 0xbfd3e2 });
    const steerMesh = s.build(MAT.glossy);
    const alpha = 0.245; // 头管后倾角
    steerMesh.geometry.applyMatrix4(
      new THREE.Matrix4().makeRotationX(-alpha).multiply(new THREE.Matrix4().makeTranslation(-headTop[0], -headTop[1], -headTop[2]))
    );
    this.steerAxis = new THREE.Group();
    this.steerAxis.position.set(...headTop);
    this.steerAxis.rotation.x = alpha;
    this.steer = new THREE.Group();
    this.steer.add(steerMesh);
    this.steerAxis.add(this.steer);
    root.add(this.steerAxis);
    this.frontWheel = buildWheel(blurTex);
    this.frontWheel.position.copy(
      new THREE.Vector3(...BIKE.frontAxle).sub(new THREE.Vector3(...headTop)).applyAxisAngle(new THREE.Vector3(1, 0, 0), -alpha)
    );
    this.steer.add(this.frontWheel);

    // 曲柄与脚踏
    this.crank = new THREE.Group();
    this.crank.position.set(...bb);
    const c = new MeshBuilder();
    c.cyl(0.1, 0.1, 0.008, { pos: [0.066, 0, 0], rot: [0, 0, Math.PI / 2], color: C.metal });
    c.cyl(0.02, 0.02, 0.24, { rot: [0, 0, Math.PI / 2], color: C.metal });
    c.tube([0.1, 0, 0], [0.135, BIKE.crank, 0], 0.013, 0.011, { color: C.rim });
    c.tube([-0.1, 0, 0], [-0.135, -BIKE.crank, 0], 0.013, 0.011, { color: C.rim });
    c.tube([0.135, BIKE.crank, 0], [BIKE.pedalX + 0.03, BIKE.crank, 0], 0.008, 0.008, { color: C.metal });
    c.tube([-0.135, -BIKE.crank, 0], [-BIKE.pedalX - 0.03, -BIKE.crank, 0], 0.008, 0.008, { color: C.metal });
    this.crank.add(c.build(MAT.glossy, { receive: false }));
    this.pedals = [1, -1].map((sx) => {
      const p = new MeshBuilder().box(0.095, 0.018, 0.075, { color: C.tire }).build(MAT.prop, { receive: false });
      p.position.set(sx * BIKE.pedalX, sx * BIKE.crank, 0);
      this.crank.add(p);
      return p;
    });
    root.add(this.crank);
    this.wheelAngle = 0;
    this.crankAngle = 0;
  }

  // 返回两只脚踏在整车坐标里的位置
  pedalPositions(out) {
    const cy = Math.cos(this.crankAngle) * BIKE.crank;
    const cz = Math.sin(this.crankAngle) * BIKE.crank;
    out[0].set(BIKE.pedalX, BIKE.bb[1] + cy, BIKE.bb[2] + cz);
    out[1].set(-BIKE.pedalX, BIKE.bb[1] - cy, BIKE.bb[2] - cz);
    return out;
  }

  // dt 帧时长，speed 前进速度，steer -1..1，blur 辐条残影强度
  update(dt, speed, steer, blur) {
    this.wheelAngle -= (speed / BIKE.wheelR) * dt;
    this.rearWheel.rotation.x = this.wheelAngle;
    this.frontWheel.rotation.x = this.wheelAngle;
    const cadence = 4.6 + speed * 0.26; // 踏频（弧度/秒）
    this.crankAngle -= cadence * dt;
    this.crank.rotation.x = this.crankAngle;
    this.pedals[0].rotation.x = -this.crankAngle;
    this.pedals[1].rotation.x = -this.crankAngle;
    this.steer.rotation.y = -steer * 0.42;
    for (const w of [this.rearWheel, this.frontWheel])
      for (const d of w.userData.discs) d.material.opacity = blur;
  }
}

export { C as BIKE_COLORS, solid };
