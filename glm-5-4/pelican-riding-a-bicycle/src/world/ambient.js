import * as THREE from "three";
import { MeshBuilder } from "../render/builder.js";
import { MAT } from "../render/materials.js";
import { SEA_LEVEL } from "../render/sea.js";
import { RNG } from "../core/rng.js";

// 环境生物与天空：海鸥、海豚、云。它们不属于任何分块，直接在世界坐标里更新。
const rnd = (a, b) => a + Math.random() * (b - a);

function makeGull() {
  const g = new THREE.Group();
  const b = new MeshBuilder();
  b.ellipsoid(0.09, 0.09, 0.3, { color: 0xfaf7ef });
  b.ball(0.075, { pos: [0, 0.04, -0.26], color: 0xfaf7ef }, 1);
  b.add(new THREE.ConeGeometry(0.03, 0.12, 5), { pos: [0, 0.035, -0.38], rot: [-Math.PI / 2, 0, 0], color: 0xf5a623 });
  b.add(new THREE.ConeGeometry(0.1, 0.2, 3), { pos: [0, 0, 0.32], rot: [Math.PI / 2, 0, 0], scale: [1, 1, 0.2], color: 0xe9e6df });
  g.add(b.build(MAT.prop, { cast: false, receive: false }));
  const wings = [1, -1].map((sx) => {
    const pivot = new THREE.Group();
    pivot.position.set(sx * 0.06, 0.03, 0);
    const w = new MeshBuilder().box(0.62, 0.015, 0.2, { pos: [sx * 0.31, 0, 0.02], color: 0xe9e6df }).build(MAT.prop, { cast: false, receive: false });
    const tip = new MeshBuilder().box(0.2, 0.016, 0.17, { pos: [sx * 0.66, -0.01, 0.03], color: 0x3a3d45 }).build(MAT.prop, { cast: false, receive: false });
    pivot.add(w, tip);
    g.add(pivot);
    return { pivot, sx };
  });
  g.userData.wings = wings;
  return g;
}

function makeDolphin() {
  const b = new MeshBuilder();
  b.ellipsoid(0.2, 0.22, 0.95, { color: 0x6f8fb5 });
  b.ellipsoid(0.15, 0.1, 0.7, { pos: [0, -0.1, 0.05], color: 0xdfe8f2 });
  b.add(new THREE.ConeGeometry(0.16, 0.32, 4), { pos: [0, 0.28, 0.1], rot: [-0.35, 0, 0], scale: [0.25, 1, 1], color: 0x5c7ba1 });
  b.add(new THREE.ConeGeometry(0.3, 0.36, 3), { pos: [0, 0, 0.98], rot: [-Math.PI / 2 - 0.2, 0, 0], scale: [1, 1, 0.14], color: 0x5c7ba1 });
  b.ball(0.035, { pos: [0.14, 0.06, -0.5], color: 0x14161c }, 1);
  b.ball(0.035, { pos: [-0.14, 0.06, -0.5], color: 0x14161c }, 1);
  return b.build(MAT.glossy, { cast: false, receive: false });
}

const CLOUD_MAT = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, emissive: 0xffffff, emissiveIntensity: 0.42 });

function makeCloud(rng) {
  const b = new MeshBuilder({ seed: rng.int(1, 9999), jitter: 0.05 });
  const n = rng.int(3, 6);
  for (let i = 0; i < n; i++) {
    const r = rng.range(7, 15) * (1 - i / (n + 2));
    b.add(new THREE.IcosahedronGeometry(r, 1), { pos: [(i - n / 2) * rng.range(7, 11), rng.range(-2, 4) + (i === 0 ? 4 : 0), rng.range(-5, 5)], scale: [1.5, 0.62, 1], color: 0xffffff, flat: true });
  }
  // 云自带一点自发光，逆光时也不会发灰发脏
  const m = b.build(CLOUD_MAT, { cast: false, receive: false });
  return m;
}

export class Ambient {
  constructor(scene) {
    this.group = new THREE.Group();
    scene.add(this.group);
    const rng = new RNG(99);
    this.clouds = [];
    for (let i = 0; i < 14; i++) {
      const c = makeCloud(rng);
      c.position.set(rng.range(-360, 380), rng.range(55, 140), rng.range(-950, -80));
      c.scale.setScalar(rng.range(1, 2.2));
      this.group.add(c);
      this.clouds.push(c);
    }
    this.gulls = [];
    for (let i = 0; i < 6; i++) {
      const g = makeGull();
      g.userData.orbit = { cx: rnd(-30, 70), cy: rnd(5, 22), cz: rnd(-150, -35), r: rnd(12, 38), w: rnd(0.18, 0.4) * (Math.random() < 0.5 ? -1 : 1), a: rnd(0, 6.28), flap: rnd(5, 9), off: rnd(0, 6) };
      g.scale.setScalar(rnd(1, 1.5));
      this.group.add(g);
      this.gulls.push(g);
    }
    this.dolphins = [];
    for (let i = 0; i < 2; i++) {
      const d = makeDolphin();
      d.visible = false;
      this.group.add(d);
      this.dolphins.push({ mesh: d, timer: rnd(1, 6), t: 0, active: false, x: 0, z: 0, dx: 0, dz: 0, dur: 1.5, splashed: 0 });
    }
    this.onSplash = null;
  }

  update(dt, time, dist, player, world) {
    // 云：远处视差移动，飘出视野后从前面重新进入
    for (const c of this.clouds) {
      c.position.z += dt * (2.5 + dist * 0);
      if (c.position.z > 120) {
        c.position.z = -980;
        c.position.x = rnd(-360, 380);
        c.position.y = rnd(55, 140);
      }
    }
    // 海鸥：绕着海面上空盘旋
    for (const g of this.gulls) {
      const o = g.userData.orbit;
      o.a += o.w * dt;
      o.cz += Math.sin(time * 0.11 + o.off) * dt * 6;
      const x = o.cx + Math.cos(o.a) * o.r;
      const z = o.cz + Math.sin(o.a) * o.r * 1.7;
      const y = o.cy + Math.sin(o.a * 2 + o.off) * 2.2;
      const vx = -Math.sin(o.a) * o.w * o.r;
      const vz = Math.cos(o.a) * o.w * o.r * 1.7;
      g.position.set(x, y, z);
      g.rotation.set(0.12, Math.atan2(-vx, -vz), -0.35 * Math.sign(o.w));
      const flap = Math.sin(time * o.flap + o.off);
      for (const w of g.userData.wings) w.pivot.rotation.z = w.sx * (0.15 + flap * 0.55);
    }
    // 海豚：隔一会儿跃出水面
    for (const d of this.dolphins) {
      if (!d.active) {
        d.timer -= dt;
        if (d.timer <= 0) {
          d.active = true;
          d.t = 0;
          d.splashed = 0;
          d.dur = rnd(1.3, 1.7);
          d.x = rnd(42, 110);
          d.z = rnd(-130, -30);
          const along = rnd(8, 16), across = rnd(-7, 7);
          d.dx = across;
          d.dz = along;
          d.h = rnd(2.6, 4.6);
        }
        continue;
      }
      d.t += dt;
      const t = d.t / d.dur;
      if (t >= 1) {
        d.active = false;
        d.mesh.visible = false;
        d.timer = rnd(4, 9);
        continue;
      }
      d.mesh.visible = true;
      const arc = Math.sin(t * Math.PI);
      const vy = Math.cos(t * Math.PI) * (Math.PI * d.h / d.dur);
      d.mesh.position.set(d.x + d.dx * t, SEA_LEVEL - 0.9 + arc * d.h, d.z + d.dz * t);
      d.mesh.rotation.set(-Math.atan2(vy, Math.hypot(d.dx, d.dz)), Math.atan2(-d.dx, -d.dz), 0);
      if (t > 0.08 && d.splashed === 0) {
        d.splashed = 1;
        this.onSplash?.(d.x, d.z);
      }
      if (t > 0.92 && d.splashed === 1) {
        d.splashed = 2;
        this.onSplash?.(d.x + d.dx, d.z + d.dz);
      }
    }
    void player;
    void world;
  }
}
