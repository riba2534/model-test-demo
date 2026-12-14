import * as THREE from "three";
import { MeshBuilder } from "../render/builder.js";
import { MAT } from "../render/materials.js";
import { RNG } from "../core/rng.js";
import { roadHeight, zoneIndexOf, zoneBlendOut, landHeight } from "../logic/height.js";
import { sandY } from "../render/terrain.js";
import { SEA_LEVEL } from "../render/sea.js";
import { DAY_LENGTH } from "./palette.js";
import * as P from "./decorParts.js";

// 每个海岸带的灯柱间距（米）；悬崖带不设灯柱，改用护栏
const LAMP_SPACING = [36, 18, 0, 20];
const LIGHTHOUSE_AT = 1750; // 悬崖带中段
const FERRIS_AT = 2470; // 码头带后段

// 装配一个分块的装饰。返回 { group, dyn }：group 里是合并后的静态网格，
// dyn 是需要每帧动一动的地标部件（灯塔光束、摩天轮转轮）。
export function buildChunkDecor(start, length, index, seed) {
  const rng = new RNG((seed ^ Math.imul(index + 17, 2654435761)) >>> 0);
  const b = new MeshBuilder({ seed: index + 3 });
  const group = new THREE.Group();
  const dyn = [];
  const zAt = (s) => start - s; // 局部 z，前方为负
  const end = start + length;

  // ---- 地标 ----
  for (let cyc = Math.floor(start / DAY_LENGTH) - 1; cyc <= Math.floor(end / DAY_LENGTH) + 1; cyc++) {
    const lh = cyc * DAY_LENGTH + LIGHTHOUSE_AT;
    if (lh >= start && lh < end) {
      dyn.push({ obj: P.lighthouse(b, 86, zAt(lh), group), kind: "beam" });
    }
    const fw = cyc * DAY_LENGTH + FERRIS_AT;
    if (fw >= start && fw < end) {
      const x = -66;
      dyn.push({ obj: P.ferrisWheel(b, x, landHeight(fw, x) - 0.4, zAt(fw), group), kind: "wheel" });
    }
  }

  // ---- 灯柱、串灯、彩旗、护栏：对齐全局网格，跨分块也连续 ----
  for (let s = Math.ceil(start / 2) * 2; s < end; s += 2) {
    const zone = zoneIndexOf(s);
    const spacing = LAMP_SPACING[zone];
    const h = roadHeight(s);
    const z = zAt(s);
    if (spacing && s % spacing === 0) {
      const x = 6.05;
      P.lamppost(b, x, h + 0.13, z);
      if (zone === 1 && zoneIndexOf(s - spacing) === 1) P.stringLights(b, x, h + 0.13, z, spacing);
      if (zone === 3) P.bunting(b, x - 1.25, h + 4.5, z, spacing);
    }
    if (zone === 2 && s % 3 === 0) {
      const x = 6.32;
      b.box(0.12, 0.9, 0.12, { pos: [x, h + 0.58, z], color: 0xf4ecd8 });
      b.ball(0.07, { pos: [x, h + 1.05, z], color: 0xf4ecd8 }, 1);
      if (zoneIndexOf(s + 3) === 2 && s + 3 < end) {
        const h2 = roadHeight(s + 3);
        b.tube([x, h + 0.98, z], [x, h2 + 1.11, z - 3], 0.04, 0.04, { color: 0xe9e2d2 }, 6);
      }
    }
  }

  // ---- 散景 ----
  for (let s = start; s < end; s += rng.range(3, 5.5)) {
    const zone = zoneIndexOf(s);
    const zi = rng.chance(zoneBlendOut(s)) ? (zone + 1) % 4 : zone; // 靠近下一段时逐渐混入新装饰
    const h = roadHeight(s);
    const z = zAt(s);
    const range = (a, c) => rng.range(a, c);

    // 陆地一侧
    if (zi === 0) {
      if (rng.chance(0.8)) {
        const x = -range(7.5, 22);
        P.palm(b, x, landHeight(s, x) - 0.1, z, rng);
      }
      if (rng.chance(0.3)) P.palm(b, -range(24, 46), landHeight(s, -30), z, rng, 1.25);
      if (rng.chance(0.3)) P.bush(b, -range(5.5, 7.6), landHeight(s, -6), z, rng);
    } else if (zi === 1) {
      if (rng.chance(0.17)) P.stall(b, -10.8, landHeight(s, -10.8), z, rng);
      if (rng.chance(0.2)) P.bench(b, -6.1, landHeight(s, -6.1), z, Math.PI / 2);
      if (rng.chance(0.22)) P.planter(b, -6.0, landHeight(s, -6.0), z, rng);
      if (rng.chance(0.2)) P.palm(b, -range(13, 27), landHeight(s, -18), z, rng);
    } else if (zi === 2) {
      if (rng.chance(0.72)) P.rock(b, -range(7, 30), landHeight(s, -16), z, range(0.8, 3.4), rng);
      if (rng.chance(0.45)) P.pine(b, -range(9, 34), landHeight(s, -20), z, rng);
    } else {
      if (rng.chance(0.18)) P.crateStack(b, -range(6.6, 9), landHeight(s, -7.5), z, rng);
      if (rng.chance(0.18)) P.barrel(b, -range(6.5, 9), landHeight(s, -7.5), z);
      if (rng.chance(0.2)) P.palm(b, -range(12, 28), landHeight(s, -18), z, rng);
      if (rng.chance(0.16)) P.planter(b, -6.0, landHeight(s, -6.0), z, rng);
    }

    // 海一侧
    if (zi === 0) {
      if (rng.chance(0.5)) {
        const x = range(11, 29);
        P.umbrella(b, x, sandY(x) + 0.12, z, rng);
      }
      if (rng.chance(0.11)) P.sandcastle(b, range(10, 26), sandY(16) + 0.1, z, rng);
      if (rng.chance(0.22)) P.deckchair(b, range(11, 28), sandY(18) + 0.1, z, Math.PI + range(-0.6, 0.6), rng.pick(P.UMBRELLA)[0]);
      if (rng.chance(0.12)) P.surfboard(b, range(10, 24), sandY(14), z, rng);
      if (rng.chance(0.05)) P.beachBall(b, range(10, 26), sandY(16) + 0.1, z, rng);
      if (rng.chance(0.07)) P.sailboat(b, range(80, 240), z + range(-10, 10), rng);
    } else if (zi === 1) {
      if (rng.chance(0.13)) P.rowboat(b, range(44, 62), z, rng, range(0, 3));
      if (rng.chance(0.1)) P.piling(b, range(44, 70), z, rng);
      if (rng.chance(0.16)) P.bench(b, 5.75, h + 0.13, z, -Math.PI / 2);
      if (rng.chance(0.14)) P.planter(b, 5.75, h + 0.13, z, rng);
    } else if (zi === 2) {
      if (rng.chance(0.15)) P.rock(b, range(30, 80), SEA_LEVEL - 1.5, z, range(3, 8.5), rng, 0x777c85);
    } else {
      if (rng.chance(0.28)) P.piling(b, range(40, 62), z, rng);
      if (rng.chance(0.1)) P.netRack(b, range(38, 42), SEA_LEVEL + 0.5, z, rng);
      if (rng.chance(0.14)) P.rowboat(b, range(46, 64), z, rng, range(0, 3));
      if (rng.chance(0.06)) P.balloon(b, range(50, 130), range(26, 50), z, rng);
    }
  }

  if (!b.empty) {
    group.add(b.build(b.sway.length ? MAT.decorSway : MAT.decor, { receive: true }));
  }
  return { group, dyn };
}

// 每帧驱动地标部件
export function updateDecorDyn(dyn, time) {
  for (const d of dyn) {
    if (d.kind === "beam") d.obj.rotation.y = time * 0.9;
    else if (d.kind === "wheel") {
      d.obj.rotation.z = -time * 0.14;
      for (const cab of d.obj.userData.cabins) cab.rotation.z = time * 0.14;
    }
  }
}
