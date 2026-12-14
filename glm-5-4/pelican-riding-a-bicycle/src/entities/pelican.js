import * as THREE from "three";
import { RIG, FUR, buildBody, buildHead, buildWing } from "./pelicanModel.js";
import { MeshBuilder } from "../render/builder.js";
import { MAT } from "../render/materials.js";
import { DynamicTube, DynamicRibbon } from "../render/tube.js";
import { Spring, clamp, lerp } from "../core/math.js";

const _v = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();
const AXIS_Y = new THREE.Vector3(0, 1, 0);
const AXIS_X = new THREE.Vector3(1, 0, 0);
const AXIS_Z = new THREE.Vector3(0, 0, 1);
const FORWARD = new THREE.Vector3(0, 0, -1);
const SCARF_SEG = 9;
const SCARF_LEN = 0.056;

export class Pelican {
  constructor() {
    const g = (this.group = new THREE.Group());
    g.position.copy(RIG.bodyPos);
    this.body = buildBody();
    const head = buildHead();
    this.head = head.group;
    this.pouch = head.pouch;
    this.lids = head.lids;
    this.pouchAnchor = head.pouchAnchor;
    g.add(this.body, this.head);

    // 脖子
    this.curve = new THREE.CatmullRomCurve3([new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]);
    this.neckPts = Array.from({ length: RIG.neckRings }, () => new THREE.Vector3());
    const warm = new THREE.Color(FUR.creamWarm);
    this.neck = new DynamicTube(RIG.neckRings, 10, MAT.character, (c, t) => c.setHex(FUR.cream).lerp(warm, (1 - t) * 0.7));
    g.add(this.neck.mesh);

    // 围巾：脖根一圈 + 两条飘带
    this.scarfRing = new MeshBuilder().torus(0.1, 0.03, { color: FUR.red, rot: [Math.PI / 2, 0, 0] }).build(MAT.character);
    this.knot = new MeshBuilder().ball(0.045, { color: FUR.redDark }, 2).build(MAT.character);
    g.add(this.scarfRing, this.knot);
    this.tails = [0, 1].map((i) => {
      const nodes = Array.from({ length: SCARF_SEG + 1 }, () => new THREE.Vector3());
      const prev = nodes.map((n) => n.clone());
      const ribbon = new DynamicRibbon(SCARF_SEG, MAT.character, (c, t) => {
        const stripe = t > 0.78 || (t > 0.42 && t < 0.5);
        c.setHex(stripe ? 0xfff4e2 : i ? FUR.redDark : FUR.red);
      });
      g.add(ribbon.mesh);
      return { nodes, prev, ribbon, phase: i * 1.7 };
    });
    this.scarfInit = false;

    // 翅膀
    this.wings = [buildWing(1), buildWing(-1)];
    this.grips = [new THREE.Vector3(0.27, -0.17, -0.5), new THREE.Vector3(-0.27, -0.17, -0.5)];
    this.foldDir = [new THREE.Vector3(), new THREE.Vector3()];
    this.wings.forEach((w, i) => {
      const sh = RIG.shoulder;
      w.group.position.set(sh[0] * (i ? -1 : 1), sh[1], sh[2]);
      w.group.add(w.armMesh, w.featherMesh);
      g.add(w.group);
      w.qFold = new THREE.Quaternion();
      this.foldDir[i].subVectors(this.grips[i], w.group.position).normalize();
    });

    // 各种弹簧与计时器
    this.spread = new Spring(0, 70, 10);
    this.pouchSpring = new Spring(0, 210, 11);
    this.peck = 0;
    this.flapT = 9;
    this.blinkTimer = 2.5;
    this.blinkT = 0;
    this.headPos = RIG.headRest.clone();
    this.hips = [new THREE.Vector3(), new THREE.Vector3()];
  }

  // 吞下一条鱼：喉囊弹一下，同时做一个啄食动作
  feed(big = false) {
    this.pouchSpring.impulse(big ? 7 : 4.2);
    this.peck = 1;
  }
  flap() {
    this.flapT = 0;
  }

  update(st, dt, time) {
    const g = this.group;
    const k = clamp(this.spread.value, 0, 1);
    const speedK = clamp(st.speed / 26, 0, 1.25);
    const bobPhase = st.cadence * 2;

    // ---- 躯干的次级运动 ----
    const wobble = st.crash * Math.sin(time * 34) * 0.16 + st.slip * Math.sin(time * 26) * 0.12;
    g.rotation.set(
      0.3 * k - clamp(st.vy, -6, 9) * 0.012 * (st.grounded ? 0 : 1) - 0.12 * st.boost - 0.18 * st.crash,
      -st.lean * 0.18,
      -st.lean * 0.85 + wobble
    );
    g.position.set(
      RIG.bodyPos.x + st.lean * 0.03,
      RIG.bodyPos.y + (st.grounded ? Math.sin(bobPhase) * 0.012 * speedK : 0.015 * k) + st.crash * Math.sin(time * 20) * 0.02,
      RIG.bodyPos.z + 0.03 * k + 0.025 * st.boost
    );
    g.updateMatrix();
    for (let i = 0; i < 2; i++) this.hips[i].set(RIG.hipLocal[0] * (i ? -1 : 1), RIG.hipLocal[1], RIG.hipLocal[2]).applyMatrix4(g.matrix);

    // ---- 翅膀 ----
    this.spread.target = !st.grounded && st.airTime > 0.1 ? 1 : 0;
    this.spread.step(dt);
    this.flapT += dt;
    let flapA = 0;
    if (this.flapT < 0.7) flapA += Math.sin(this.flapT * 24) * 0.55 * Math.exp(-this.flapT * 3.2);
    if (st.gliding) flapA += Math.sin(time * 5.5) * 0.07 - 0.04;
    if (st.crash > 0.5) flapA += Math.sin(time * 40) * 0.5;
    for (let i = 0; i < 2; i++) {
      const w = this.wings[i];
      const side = i ? -1 : 1;
      w.qFold.setFromUnitVectors(FORWARD, this.foldDir[i]);
      _q.setFromAxisAngle(AXIS_Y, -side * 1.42);
      _q2.setFromAxisAngle(AXIS_X, side * 0.28);
      _q.premultiply(_q2);
      _q2.setFromAxisAngle(AXIS_Z, side * (flapA - 0.1));
      _q.premultiply(_q2);
      w.group.quaternion.slerpQuaternions(w.qFold, _q, k);
      const len = lerp(0.5, 0.98, k);
      w.group.scale.set(1, 1, len);
      if (Math.abs(k - w.morph) > 0.004) {
        w.morph = k;
        const pos = w.featherMesh.geometry.attributes.position.array;
        const nor = w.featherMesh.geometry.attributes.normal.array;
        for (let n = 0; n < w.count; n++) {
          pos[n] = w.foldPos[n] + (w.spreadPos[n] - w.foldPos[n]) * k;
          nor[n] = w.foldNor[n] + (w.spreadNor[n] - w.foldNor[n]) * k;
        }
        w.featherMesh.geometry.attributes.position.needsUpdate = true;
        w.featherMesh.geometry.attributes.normal.needsUpdate = true;
      }
    }

    // ---- 头和脖子 ----
    this.peck = Math.max(0, this.peck - dt * 3.2);
    const peckA = Math.sin(this.peck * Math.PI);
    _v.set(
      -st.lean * 0.05,
      (st.grounded ? Math.sin(bobPhase - 0.5) * 0.014 * speedK : 0) + 0.035 * k - 0.05 * st.boost - 0.07 * peckA,
      -0.075 * k - 0.035 * st.boost - 0.05 * peckA
    );
    _v2.copy(RIG.headRest).add(_v);
    _v2.x += st.crash * Math.sin(time * 31) * 0.03;
    const lam = 1 - Math.exp(-16 * dt);
    this.headPos.lerp(_v2, lam);
    this.head.position.copy(this.headPos);
    this.head.rotation.set(0.1 - 0.14 * k + 0.1 * st.boost + 0.42 * peckA, -st.lean * 0.22 + st.crash * Math.sin(time * 27) * 0.2, st.lean * 0.4);

    const p = this.curve.points;
    p[0].copy(RIG.neckBase);
    p[1].set(0, RIG.neckBase.y + 0.055, RIG.neckBase.z - 0.095);
    p[2].set(this.headPos.x * 0.5, this.headPos.y - 0.1, this.headPos.z + 0.05);
    p[3].set(this.headPos.x, this.headPos.y - 0.062, this.headPos.z + 0.05);
    for (let i = 0; i < RIG.neckRings; i++) this.curve.getPoint(i / (RIG.neckRings - 1), this.neckPts[i]);
    this.neck.update(this.neckPts, (t) => 0.092 - 0.02 * t + 0.025 * Math.pow(1 - t, 3));

    // 眨眼
    this.blinkTimer -= dt;
    if (this.blinkTimer <= 0) {
      this.blinkTimer = 1.6 + Math.random() * 3.8;
      this.blinkT = 0.16;
    }
    this.blinkT = Math.max(0, this.blinkT - dt);
    const blink = Math.sin(clamp(1 - this.blinkT / 0.16, 0, 1) * Math.PI);
    for (const lid of this.lids) lid.pivot.rotation.z = lid.sx * lerp(0.55, -1.5, blink);

    // 喉囊：连击越高越鼓，带弹簧回弹
    this.pouchSpring.target = st.pouch;
    this.pouchSpring.step(dt);
    const load = clamp(this.pouchSpring.value, -0.1, 1.35);
    const jiggle = st.grounded ? Math.sin(time * 15) * 0.035 * speedK * (0.3 + load) : 0;
    this.pouch.scale.set(1 + 0.14 * load, 0.46 + 0.78 * load + jiggle + peckA * 0.25, 0.93 + 0.1 * load);

    // ---- 围巾 ----
    _v.subVectors(p[1], p[0]).normalize();
    this.scarfRing.position.copy(RIG.neckBase).addScaledVector(_v, 0.035);
    this.scarfRing.quaternion.setFromUnitVectors(AXIS_Y, _v);
    this.stepScarf(dt, st.speed, time, st.lean);
  }

  // 围巾飘带：Verlet 链，风吹向身后，速度越快飘得越平
  stepScarf(dt, speed, time, lean) {
    const windZ = 3.5 + speed * 1.05;
    const windY = 1.2 + speed * 0.12;
    if (!this.scarfInit) {
      this.scarfInit = true;
      for (const t of this.tails)
        t.nodes.forEach((n, i) => {
          n.set((t.phase ? 0.035 : -0.03), RIG.neckBase.y + 0.02 + i * 0.012, RIG.neckBase.z + 0.07 + i * SCARF_LEN);
          t.prev[i].copy(n);
        });
    }
    const step = Math.min(dt, 1 / 30);
    const h2 = step * step;
    for (const t of this.tails) {
      const { nodes, prev } = t;
      nodes[0].set((t.phase ? 0.04 : -0.035) - lean * 0.02, RIG.neckBase.y + 0.015, RIG.neckBase.z + 0.075);
      prev[0].copy(nodes[0]);
      for (let i = 1; i <= SCARF_SEG; i++) {
        const n = nodes[i];
        const o = prev[i];
        const vx = (n.x - o.x) * 0.9;
        const vy = (n.y - o.y) * 0.9;
        const vz = (n.z - o.z) * 0.9;
        o.copy(n);
        const flut = Math.sin(time * (6 + speed * 0.16) + i * 0.85 + t.phase * 2) * (1.2 + speed * 0.1);
        n.x += vx + (flut - lean * 9) * h2;
        n.y += vy + (-7.5 + windY) * h2 + Math.cos(time * 9 + i * 0.6 + t.phase) * 2.5 * h2;
        n.z += vz + windZ * h2;
      }
      for (let iter = 0; iter < 3; iter++)
        for (let i = 1; i <= SCARF_SEG; i++) {
          _v.subVectors(nodes[i], nodes[i - 1]);
          const d = _v.length() || 1e-5;
          nodes[i].addScaledVector(_v, (SCARF_LEN - d) / d);
        }
      t.ribbon.update(nodes, (u) => 0.05 + 0.04 * u, (u) => Math.sin(u * 5 + time * 4 + t.phase) * 0.7);
    }
    this.knot.position.copy(this.scarfRing.position).add(_v.set(0.045, -0.01, 0.075));
  }
}
