import { TUNE } from "../config.js";
import { RNG } from "../core/rng.js";
import { clamp, lerp, smoothstep } from "../core/math.js";
import { OBSTACLES, ZONE_OBSTACLES, POWERUPS, isLow, isTall } from "./obstacles.js";
import { zoneIndexOf } from "./height.js";
import { cruiseSpeed, rampFlightDistance } from "./physics.js";

const LANES = TUNE.road.laneX;
const RAMP_ARC = [
  [2, 1.6], [4.5, 2.25], [7, 2.56], [9.5, 2.46], [12, 1.96], [14.5, 1.1],
];

export const difficultyAt = (s) => clamp(s / 3200, 0, 1);

// 确定性赛道：按“模式”逐段生成，每个模式都保证留有可行路径。
export class Track {
  constructor(seed = 1) {
    this.rng = new RNG(seed);
    this.items = [];
    this.cursor = TUNE.rules.startClear; // 开局先留一段空路
    this.id = 0;
    this.last = "";
    this.cursor += this.intro();
    this.ensure(TUNE.rules.startClear + 120);
    this.items.sort((a, b) => a.s - b.s);
  }

  obstacle(type, x, s, extra = {}) {
    const hw = extra.halfW ?? OBSTACLES[type].halfW;
    const lim = TUNE.road.halfWidth - 0.1 - (hw >= 4 ? 0 : hw);
    if (hw < 4) x = clamp(x, -lim, lim);
    this.items.push({ kind: "obstacle", type, x, s, y: 0, id: ++this.id, ...extra });
  }
  fish(x, s, y = 0.9, type = "fish") {
    this.items.push({ kind: "fish", type, x, s, y, id: ++this.id });
  }
  addPower(type, x, s) {
    this.items.push({ kind: "power", type, x, s, y: 1.05, id: ++this.id });
  }
  addRamp(x, s) {
    this.items.push({ kind: "ramp", type: "ramp", x, s, y: 0, id: ++this.id });
  }
  addTarget(x, s, r = 1.3) {
    this.items.push({ kind: "target", type: "target", x, s, y: 0, r, id: ++this.id });
  }

  ensure(upTo) {
    let guard = 0;
    while (this.cursor < upTo && guard++ < 2000) {
      const s = this.cursor;
      const d = difficultyAt(s);
      const on = (min) => (d >= min ? 1 : 0);
      const again = (name) => (name === this.last ? 0.25 : 1); // 降低连续重复同一模式的概率
      const pick = this.rng.weighted([
        { w: ((1 - d) * 1.1 + 0.16) * again("rest"), fn: "rest" },
        { w: 0.8 * again("fishLine"), fn: "fishLine" },
        { w: 0.55 * again("fishWave"), fn: "fishWave" },
        { w: 0.95 * on(0.03), fn: "lowRow" },
        { w: 0.7 * on(0.12), fn: "jumpWall" },
        { w: 1.0 * on(0.07), fn: "tallWall" },
        { w: 0.8 * on(0.25) * again("slalom"), fn: "slalom" },
        { w: 0.5 * on(0.18), fn: "crab" },
        { w: 0.8 * on(0.1), fn: "rampJump" },
        { w: 0.6 * on(0.45) * again("combo"), fn: "combo" },
        { w: 0.42 * on(0.3) * again("puddles"), fn: "puddles" },
        { w: 0.34, fn: "power" },
      ]);
      this.last = pick.fn;
      const from = this.items.length;
      this.cursor += this[pick.fn](this.cursor, d);
      // 模式内的物件可能交错生成，这里保证整体按距离有序，方便分块装载
      const slice = this.items.slice(from).sort((a, b) => a.s - b.s);
      for (let i = 0; i < slice.length; i++) this.items[from + i] = slice[i];
    }
  }

  // 开局 200 米的引导：吃鱼 → 绕开 → 跳跃 → 坡道
  intro() {
    const s0 = this.cursor;
    for (let i = 0; i < 8; i++) this.fish(0, s0 + 2 + i * 3.4);
    this.obstacle("cone", 0, s0 + 52);
    for (let i = 0; i < 6; i++) this.fish(-3, s0 + 40 + i * 3.4);
    for (let i = 0; i < 4; i++) this.fish(-3, s0 + 62 + i * 3.4);
    this.obstacle("log", 0, s0 + 83, { halfW: 4.4 });
    this.fish(0, s0 + 78, 0.9);
    this.fish(0, s0 + 83, 1.75);
    this.fish(0, s0 + 88, 0.9);
    this.addPower("magnet", 0, s0 + 104);
    const L = TUNE.ramp.length;
    const rs = s0 + 122;
    this.addRamp(0, rs);
    RAMP_ARC.forEach(([dz, y], i) => this.fish(0, rs + L + dz, y, i === 2 ? "gold" : "fish"));
    this.addTarget(0, rs + L + rampFlightDistance(cruiseSpeed(rs)), 2.0);
    return 196;
  }

  // 当前带里可用的障碍类型
  pickType(s, pred) {
    const pool = ZONE_OBSTACLES[zoneIndexOf(s)].filter(pred);
    return this.rng.pick(pool);
  }
  lowType(s) {
    return this.pickType(s, isLow);
  }
  tallType(s) {
    return this.pickType(s, isTall);
  }
  lane() {
    return LANES[this.rng.int(0, 2)] + this.rng.range(-0.3, 0.3);
  }

  rest(s) {
    const len = this.rng.range(16, 26);
    if (this.rng.chance(0.3)) {
      const x = this.lane();
      for (let i = 0; i < 4; i++) this.fish(x, s + 4 + i * 3.4);
    }
    return len;
  }

  fishLine(s) {
    const x = this.lane();
    const n = this.rng.int(7, 9);
    const arc = this.rng.chance(0.35);
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1);
      this.fish(x, s + 2 + i * 3.4, 0.9 + (arc ? Math.sin(t * Math.PI) * 0.9 : 0));
    }
    return n * 3.4 + 4;
  }

  fishWave(s) {
    const a = this.rng.int(0, 2);
    let b = this.rng.int(0, 2);
    if (b === a) b = (a + 1) % 3;
    const n = 13;
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1);
      this.fish(lerp(LANES[a], LANES[b], smoothstep(0, 1, t)), s + 2 + i * 3.2);
    }
    return n * 3.2 + 4;
  }

  lowRow(s) {
    const gap = this.rng.int(0, 2);
    const at = s + 9;
    for (let l = 0; l < 3; l++) if (l !== gap) this.obstacle(this.lowType(at), LANES[l] + this.rng.range(-0.2, 0.2), at);
    for (let i = 0; i < 3; i++) this.fish(LANES[gap], at - 2.6 + i * 2.6);
    return 17;
  }

  jumpWall(s) {
    const at = s + 9;
    const type = this.rng.pick(["log", "cones", "potholes"]);
    if (type === "log") {
      this.obstacle("log", 0, at, { halfW: 4.4 });
    } else if (type === "cones") {
      for (let x = -3.6; x <= 3.61; x += 1.8) this.obstacle("cone", x, at);
    } else {
      for (let x = -3.3; x <= 3.31; x += 2.2) this.obstacle("pothole", x, at + this.rng.range(-0.4, 0.4));
    }
    this.fish(0, at - 4, 0.9);
    this.fish(0, at, 1.75);
    this.fish(0, at + 4, 0.9);
    return 19;
  }

  tallWall(s, d) {
    const at = s + 10;
    const gap = this.rng.int(0, 2);
    const second = d >= 0.5 && this.rng.chance(0.6) ? (gap + 1 + this.rng.int(0, 1)) % 3 : -1;
    for (let l = 0; l < 3; l++) {
      if (l !== gap && l !== second) this.obstacle(this.tallType(at), LANES[l] + this.rng.range(-0.15, 0.15), at);
    }
    for (let i = 0; i < 4; i++) this.fish(LANES[gap], at - 4 + i * 2.6);
    if (second >= 0 && this.rng.chance(0.5)) this.fish(LANES[gap], at, 2.3, "gold");
    return 20;
  }

  slalom(s, d) {
    const gates = 2 + Math.floor(d * 3.2);
    const spacing = lerp(21, 14.5, d);
    let side = this.rng.chance(0.5) ? 1 : -1;
    let prevX = side * 3;
    for (let g = 0; g < gates; g++) {
      const at = s + 9 + g * spacing;
      const pass = side * 3;
      // 封住中路和另一侧，只留 pass 一侧
      this.obstacle(this.tallType(at), 0, at);
      this.obstacle(this.tallType(at), -side * 3, at);
      const from = g === 0 ? s + 1 : at - spacing + 2.6;
      const n = Math.max(1, Math.floor((at - 1.5 - from) / 2.4));
      for (let i = 0; i < n; i++) {
        const t = g === 0 ? 1 : smoothstep(0, 1, i / (n - 1));
        this.fish(lerp(prevX, pass, t), from + i * 2.4);
      }
      prevX = pass;
      side = -side;
    }
    return 9 + gates * spacing + 4;
  }

  crab(s) {
    const dir = this.rng.chance(0.5) ? 1 : -1;
    this.obstacle("crab", -dir * 3.4, s + 10, { dir, speed: this.rng.range(2.0, 2.9), phase: this.rng.range(0, 6) });
    const x = this.lane();
    for (let i = 0; i < 4; i++) this.fish(x, s + 4 + i * 3.4);
    return 22;
  }

  rampJump(s, d) {
    const L = TUNE.ramp.length;
    const x = this.lane();
    const start = s + 7;
    this.addRamp(x, start);
    const gold = this.rng.chance(0.28);
    RAMP_ARC.forEach(([dz, y], i) => {
      this.fish(x, start + L + dz, y, gold && i === 2 ? "gold" : "fish");
    });
    const land = start + L + rampFlightDistance(cruiseSpeed(start));
    this.addTarget(x, land, 2.0);
    if (d > 0.5 && this.rng.chance(0.5)) {
      const side = x < 0 ? 1 : -1;
      this.obstacle(this.tallType(land), side * 2.6, land);
    }
    return 7 + L + 36 + 6;
  }

  combo(s, d) {
    const gapA = this.rng.int(0, 2);
    const at = s + 9;
    for (let l = 0; l < 3; l++) if (l !== gapA) this.obstacle(this.tallType(at), LANES[l], at);
    for (let i = 0; i < 3; i++) this.fish(LANES[gapA], at - 2.4 + i * 2.4);
    const gapDist = lerp(17, 12, d);
    const at2 = at + gapDist;
    for (let x = -3.6; x <= 3.61; x += 1.8) this.obstacle(this.lowType(at2), x, at2);
    this.fish(0, at2 - 4, 0.9);
    this.fish(0, at2, 1.75);
    this.fish(0, at2 + 4, 0.9);
    return 9 + gapDist + 10;
  }

  puddles(s) {
    const n = this.rng.int(2, 3);
    for (let i = 0; i < n; i++) {
      const at = s + 7 + i * 9;
      this.obstacle("puddle", this.lane() * 0.8, at);
      if (this.rng.chance(0.6)) this.obstacle("cone", this.lane(), at + 4.5);
    }
    return 7 + n * 9 + 4;
  }

  power(s) {
    const type = this.rng.chance(0.6) ? POWERUPS[0] : POWERUPS[1];
    this.addPower(type, this.lane(), s + 7);
    return 15;
  }
}
