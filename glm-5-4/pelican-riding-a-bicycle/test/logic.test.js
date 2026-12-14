import { test } from "node:test";
import assert from "node:assert/strict";
import { TUNE } from "../src/config.js";
import { roadHeight, roadSlope, zoneAt, ZONE_LENGTH } from "../src/logic/height.js";
import { Track, difficultyAt } from "../src/logic/track.js";
import { OBSTACLES, isTall } from "../src/logic/obstacles.js";
import { Player, cruiseSpeed } from "../src/logic/physics.js";
import { Score } from "../src/logic/scoring.js";

const DT = 1 / 120;
const IDLE = { steer: 0, jumpHeld: false, jumpPressed: false };

function run(player, seconds, inputFn, ramps = []) {
  const events = [];
  const steps = Math.round(seconds / DT);
  for (let i = 0; i < steps; i++) {
    player.step(inputFn ? inputFn(i) : IDLE, DT, ramps);
    events.push(...player.takeEvents());
  }
  return events;
}

test("路面高度连续且坡度平缓", () => {
  let maxSlope = 0;
  let prev = roadHeight(0);
  for (let s = 1; s < 6000; s += 1) {
    const h = roadHeight(s);
    assert.ok(Math.abs(h - prev) < 0.2, `高度在 s=${s} 处跳变`);
    maxSlope = Math.max(maxSlope, Math.abs(roadSlope(s)));
    prev = h;
  }
  assert.ok(maxSlope < 0.12, `最大坡度 ${maxSlope.toFixed(3)} 过陡`);
  for (const z of ["beach", "boardwalk", "cliffs", "pier"]) assert.ok(zoneAt(ZONE_LENGTH * ["beach", "boardwalk", "cliffs", "pier"].indexOf(z) + 10) === z);
});

test("赛道生成确定、有序、且开局留有安全距离", () => {
  const a = new Track(42);
  const b = new Track(42);
  a.ensure(3000);
  b.ensure(3000);
  assert.deepEqual(a.items.slice(0, 200), b.items.slice(0, 200));
  assert.ok(a.items.length > 150, "应有足量物件");
  for (let i = 1; i < a.items.length; i++) assert.ok(a.items[i].s >= a.items[i - 1].s, "物件应按距离有序");
  assert.ok(a.items[0].s >= TUNE.rules.startClear, "开局不应立刻出现物件");
  assert.equal(difficultyAt(-5), 0);
  assert.equal(difficultyAt(99999), 1);
});

test("障碍不越界，高障碍每一排都留有可通过的缺口", () => {
  const t = new Track(7);
  t.ensure(6000);
  const limit = TUNE.road.halfWidth;
  for (const it of t.items) {
    assert.ok(Number.isFinite(it.x) && Number.isFinite(it.s));
    if (it.kind === "obstacle") {
      const hw = it.halfW ?? OBSTACLES[it.type].halfW;
      assert.ok(it.x - hw >= -limit - 0.01 && it.x + hw <= limit + 0.01, `${it.type} 越出路面`);
    }
  }
  // 按距离聚类高障碍，检查每排的缺口
  const talls = t.items.filter((it) => it.kind === "obstacle" && isTall(it.type));
  let row = [];
  const checkRow = (r) => {
    if (r.length === 0) return;
    const spans = r.map((it) => [it.x - OBSTACLES[it.type].halfW, it.x + OBSTACLES[it.type].halfW]).sort((p, q) => p[0] - q[0]);
    let cursor = -limit + TUNE.physics.playerHalfW + 0.1;
    let gap = 0;
    for (const [a, b] of spans) {
      gap = Math.max(gap, a - cursor);
      cursor = Math.max(cursor, b);
    }
    gap = Math.max(gap, limit - TUNE.physics.playerHalfW - 0.1 - cursor);
    assert.ok(gap >= 0.8, `s=${r[0].s.toFixed(1)} 处的高障碍排缺口仅 ${gap.toFixed(2)}m`);
  };
  for (const it of talls) {
    if (row.length && Math.abs(it.s - row[0].s) > 0.6) {
      checkRow(row);
      row = [];
    }
    row.push(it);
  }
  checkRow(row);
});

test("坡道后的飞行路径上没有拦路障碍，落点有目标圈", () => {
  const t = new Track(3);
  t.ensure(6000);
  const ramps = t.items.filter((it) => it.kind === "ramp");
  const targets = t.items.filter((it) => it.kind === "target");
  assert.ok(ramps.length > 8);
  assert.equal(ramps.length, targets.length);
  for (const r of ramps) {
    const blockers = t.items.filter(
      (it) => it.kind === "obstacle" && Math.abs(it.x - r.x) < 1.3 && it.s > r.s && it.s < r.s + TUNE.ramp.length + 12
    );
    assert.equal(blockers.length, 0, `坡道 s=${r.s.toFixed(1)} 后方被 ${blockers[0]?.type} 挡住`);
  }
});

test("速度随距离平滑逼近上限", () => {
  assert.equal(cruiseSpeed(0), TUNE.speed.base);
  assert.ok(cruiseSpeed(500) > cruiseSpeed(100));
  assert.ok(cruiseSpeed(20000) < TUNE.speed.max);
  assert.ok(TUNE.speed.max - cruiseSpeed(20000) < 0.05);
});

test("跳跃弧线、滑翔与振翅", () => {
  const base = roadHeight(0);
  const p = new Player();
  let apex = 0;
  let landed = null;
  const ev = run(p, 2, (i) => ({ ...IDLE, jumpPressed: i === 0 }));
  for (const e of ev) if (e.type === "land") landed = e;
  assert.equal(ev[0].type, "jump");
  assert.ok(p.grounded && p.y === roadHeight(p.s));
  assert.ok(landed.airTime > 0.55 && landed.airTime < 0.75, `滞空 ${landed.airTime}`);

  const p2 = new Player();
  const ev2 = run(p2, 3, (i) => ({ ...IDLE, jumpPressed: i === 0, jumpHeld: true }));
  const l2 = ev2.find((e) => e.type === "land");
  assert.ok(l2.airTime > landed.airTime * 1.4, "按住跳跃应显著延长滞空");
  assert.ok(l2.glideTime > 0.2);

  const p3 = new Player();
  const ev3 = run(p3, 3, (i) => ({ ...IDLE, jumpPressed: i === 0 || i === 30 }));
  assert.ok(ev3.some((e) => e.type === "flap"), "空中再按一次应振翅");
  const l3 = ev3.find((e) => e.type === "land");
  assert.ok(l3.airTime > landed.airTime);

  // 顶点高度
  const p4 = new Player();
  let maxH = 0;
  for (let i = 0; i < 240; i++) {
    p4.step({ ...IDLE, jumpPressed: i === 0 }, DT, []);
    maxH = Math.max(maxH, p4.heightAboveGround);
  }
  assert.ok(maxH > 1.35 && maxH < 1.7, `跳跃顶点 ${maxH.toFixed(2)}m`);
  assert.ok(Math.abs(base - roadHeight(0)) < 1e-9);
});

test("坡道起跳与横向边界", () => {
  const ramp = { x: 0, s: 20, length: TUNE.ramp.length, height: TUNE.ramp.height, halfWidth: TUNE.ramp.halfWidth };
  const p = new Player();
  const ev = run(p, 3, null, [ramp]);
  assert.ok(ev.some((e) => e.type === "rampOn"));
  const launch = ev.find((e) => e.type === "launch");
  assert.ok(launch && launch.vy > 6, "坡道应提供起跳速度");
  const land = ev.find((e) => e.type === "land");
  assert.ok(land.airTime > 0.6);

  const p2 = new Player();
  run(p2, 2, () => ({ ...IDLE, steer: 1 }));
  assert.ok(Math.abs(p2.x - TUNE.road.lateralLimit) < 1e-6, "应停在路面边界");
  assert.ok(p2.x <= TUNE.road.halfWidth);
});

test("受击、护盾与死亡", () => {
  const p = new Player();
  p.shield = true;
  assert.equal(p.hit(), "shield");
  assert.equal(p.hearts, 3);
  assert.equal(p.hit(), "hit");
  assert.equal(p.hit(), "hit");
  assert.equal(p.hit(), "death");
  assert.equal(p.alive, false);
});

test("计分：喉囊档位与倍率", () => {
  const s = new Score();
  assert.equal(s.multiplier, 1);
  for (let i = 0; i < 15; i++) s.addFish("fish");
  assert.equal(s.multiplier, 2);
  assert.equal(s.points, 14 * TUNE.rules.fishValue + TUNE.rules.fishValue * 2, "第 15 条鱼起按 ×2 计");
  const r = s.addFish("fish");
  assert.equal(r.points, TUNE.rules.fishValue * 2);
  s.hit();
  assert.equal(s.combo, 0);
  assert.equal(s.multiplier, 1);
  s.addFish("gold");
  assert.equal(s.gold, 1);
  const g = new Score().landed(0.7, 0.5);
  assert.ok(g.points > 0 && g.label === "glide");
  assert.equal(s.pouchFill >= 0 && s.pouchFill <= 1, true);
});
