import * as THREE from "three";
import { Bicycle } from "./bicycle.js";
import { Pelican } from "./pelican.js";
import { FUR } from "./pelicanModel.js";
import { MeshBuilder } from "../render/builder.js";
import { MAT } from "../render/materials.js";
import { Spring, clamp, lerp } from "../core/math.js";

const AXIS_Y = new THREE.Vector3(0, 1, 0);
const THIGH = 0.56;
const SHANK = 0.54;
const _d = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _perp = new THREE.Vector3();
const _knee = new THREE.Vector3();
const _ankle = new THREE.Vector3();

function boneMesh(rTop, rBottom, color) {
  const g = new THREE.CylinderGeometry(rTop, rBottom, 1, 8);
  g.translate(0, 0.5, 0);
  const n = g.attributes.position.count;
  const col = new Float32Array(n * 3);
  const c = new THREE.Color(color);
  for (let i = 0; i < n; i++) {
    col[i * 3] = c.r;
    col[i * 3 + 1] = c.g;
    col[i * 3 + 2] = c.b;
  }
  g.setAttribute("color", new THREE.BufferAttribute(col, 3));
  const m = new THREE.Mesh(g, MAT.prop);
  m.castShadow = true;
  m.frustumCulled = false;
  return m;
}

// 双骨 IK：给定髋和踝，求膝盖位置，膝盖朝前弯
function solveKnee(hip, ankle, out) {
  _d.subVectors(ankle, hip);
  const d = Math.min(_d.length(), THIGH + SHANK - 0.012);
  _dir.copy(_d).normalize();
  const a = (THIGH * THIGH - SHANK * SHANK + d * d) / (2 * d);
  const h = Math.sqrt(Math.max(0, THIGH * THIGH - a * a));
  _perp.set(0, 0, -1).addScaledVector(_dir, _dir.z).normalize();
  out.copy(hip).addScaledVector(_dir, a).addScaledVector(_perp, h);
}

function placeBone(mesh, a, b) {
  mesh.position.copy(a);
  _d.subVectors(b, a);
  const len = _d.length();
  mesh.scale.set(1, len, 1);
  mesh.quaternion.setFromUnitVectors(AXIS_Y, _d.normalize());
}

// 骑手 = 自行车 + 鹈鹕 + 两条踩踏板的腿，负责整车的姿态（侧倾、俯仰、落地压缩）
export class Rider {
  constructor() {
    this.root = new THREE.Group();
    this.bike = new Bicycle();
    this.pelican = new Pelican();
    this.root.add(this.bike.root, this.pelican.group);
    this.legs = [0, 1].map(() => ({
      thigh: boneMesh(0.034, 0.046, FUR.leg),
      shank: boneMesh(0.026, 0.033, FUR.leg),
    }));
    for (const l of this.legs) this.root.add(l.thigh, l.shank);
    this.bike.pedals.forEach((p) => {
      // 蹼足：脚掌 + 三根张开的脚趾
      const f = new MeshBuilder();
      f.box(0.072, 0.014, 0.1, { pos: [0, 0.016, -0.045], color: FUR.leg });
      for (const a of [-0.45, 0, 0.45])
        f.box(0.024, 0.012, 0.12, { pos: [Math.sin(a) * 0.055, 0.02, -0.135 * Math.cos(a) - 0.02], rot: [0, a, 0], color: FUR.leg });
      p.add(f.build(MAT.prop, { cast: false, receive: false }));
    });
    this.pedals = [new THREE.Vector3(), new THREE.Vector3()];
    this.lean = 0;
    this.leanVel = 0;
    this.squash = new Spring(0, 260, 14);
  }

  land(impact) {
    this.squash.impulse(-clamp(impact, 0, 16) * 0.026);
  }

  // st: { x, y, speed, steer, grounded, vy, airTime, gliding, pouch, boost, crash, slip, slope, fall }
  update(st, dt, time) {
    const steer = clamp(st.steer, -1, 1);
    const crash = st.crash || 0;
    // 侧倾：带一点惯性的弹簧，转向时车身先压进去再回正
    const leanTarget = -steer * (st.grounded ? 0.3 : 0.1);
    const accel = (leanTarget - this.lean) * 70 - this.leanVel * 12.5;
    this.leanVel += accel * dt;
    this.lean += this.leanVel * dt;

    const slopePitch = Math.atan(st.slope || 0);
    const airPitch = clamp(st.vy, -6, 10) * 0.03;
    const pitch = (st.grounded ? slopePitch : airPitch + slopePitch * 0.3) - 0.12 * crash + 0.05 * (st.boost || 0);
    this.root.rotation.set(
      pitch,
      -steer * 0.09 + Math.sin(time * 19) * 0.28 * crash,
      this.lean + Math.sin(time * 28) * 0.15 * crash + (st.slip || 0) * Math.sin(time * 31) * 0.13 - (st.fall || 0) * 1.15
    );
    this.squash.step(dt);
    const sq = this.squash.value;
    this.root.scale.set(1 - sq * 0.5, 1 + sq, 1 - sq * 0.5);
    this.root.position.set(st.x, st.y, 0);

    const blur = clamp((st.speed - 6) / 30, 0, 1) * 0.55;
    this.bike.update(dt, st.speed, steer + Math.sin(time * 23) * 0.5 * crash, blur);
    this.pelican.update({ ...st, steer, lean: -this.lean / 0.3, cadence: this.bike.crankAngle }, dt, time);

    this.bike.pedalPositions(this.pedals);
    for (let i = 0; i < 2; i++) {
      _ankle.copy(this.pedals[i]);
      _ankle.y += 0.03;
      solveKnee(this.pelican.hips[i], _ankle, _knee);
      placeBone(this.legs[i].thigh, this.pelican.hips[i], _knee);
      placeBone(this.legs[i].shank, _knee, _ankle);
    }
  }
}

export { lerp };
