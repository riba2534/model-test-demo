import assert from 'node:assert/strict'
import { test } from 'node:test'
import { BeatClock, SYNC_WINDOW } from '../src/game/beat.ts'
import { CARS } from '../src/game/cars.ts'
import { formatTime, mod, wrapAngle } from '../src/game/math.ts'
import { COUNT_BEATS, puddleAt, Race } from '../src/game/race.ts'
import { newFrame, RAMP_UP, Track, type Projection } from '../src/game/track.ts'
import { TRACKS } from '../src/game/tracks.ts'
import { collideCars, gateCharged, newControls, Vehicle } from '../src/game/vehicle.ts'

const tracks = TRACKS.map((d) => new Track(d))

function clock() {
  const c = { t: 0 }
  return { c, beat: new BeatClock(() => c.t) }
}

for (const tr of tracks) {
  test(`${tr.def.name}：路面标架正交、净空与坡度合格`, () => {
    const f = newFrame()
    for (let i = 0; i < tr.n; i += 7) {
      tr.frame(i * tr.ds, f)
      assert.ok(Math.abs(f.tx * f.rx + f.ty * f.ry + f.tz * f.rz) < 0.02)
      assert.ok(Math.abs(f.ux * f.rx + f.uy * f.ry + f.uz * f.rz) < 0.02)
      assert.ok(f.uy > 0.9)
      const nearJump = tr.def.jumps?.some((j) => { const d = tr.delta(j.u * tr.length, i * tr.ds); return d > -RAMP_UP - 3 && d < 16 })
      assert.ok(Math.abs(f.ty) < (nearJump ? 0.36 : 0.12))
      assert.ok(1 / Math.max(1e-6, Math.abs(f.curv)) > f.half + 25, `弯道过急 s=${i}`)
    }
    for (let i = 0; i < tr.n; i += 5) for (let j = i + 80; j < tr.n; j += 5) {
      if (tr.n - j + i < 80) continue
      const gap = Math.hypot(tr.px[i] - tr.px[j], tr.pz[i] - tr.pz[j]) - tr.half[i] - tr.half[j]
      if (gap < 12) assert.ok(Math.abs(tr.py[i] - tr.py[j]) > 9, `交叠净空不足 ${i}/${j}`)
    }
  })

  test(`${tr.def.name}：投影与标架互逆，上下层不串线`, () => {
    const f = newFrame(), p: Projection = { s: 0, t: 0, ground: 0 }
    for (let s = 0; s < tr.length; s += 13) for (const t of [-7, 0, 6]) {
      tr.frame(s, f)
      tr.project(f.x + f.rx * t, f.z + f.rz * t, s - 4, p)
      assert.ok(Math.abs(tr.delta(p.s, s)) < 0.5, `s 误差 ${tr.delta(p.s, s)} @${s},${t}`)
      assert.ok(Math.abs(p.t - t) < 0.15)
      assert.ok(Math.abs(p.ground - (f.y + f.ry * t)) < 0.15)
    }
  })

  test(`${tr.def.name}：八车完整比赛可跑完，车始终在路面内`, () => {
    const { c, beat } = clock()
    beat.start(tr.def.music.bpm)
    const race = new Race(tr, beat, { mode: 'race', difficulty: 'normal', spec: 0, paint: 0 })
    race.autopilot = true
    const idle = newControls()
    let walls = 0, pulses = 0, syncs = 0, clocks = 0, air = 0
    while (race.phase !== 'done' && clocks < 400) {
      c.t += 1 / 60; clocks += 1 / 60
      race.update(1 / 60, idle)
      for (const e of race.entrants) {
        assert.ok(Number.isFinite(e.car.x + e.car.speed + e.car.yaw))
        assert.ok(Math.abs(e.car.t) <= tr.at(tr.half, e.car.s) + 0.6, `${e.name} 出界 t=${e.car.t}`)
        if (e.car.airborne) air++
        for (const ev of e.car.events) {
          if (ev.type === 'wall' && ev.force > 9) walls++
          if (ev.type === 'pulse') { pulses++; if (ev.sync) syncs++ }
        }
        e.car.events.length = 0
      }
    }
    assert.equal(race.phase, 'done')
    const best = Math.min(...race.player.lapTimes)
    console.log(`  ${tr.def.id}: 总时 ${formatTime(race.time)} 最快圈 ${formatTime(best)} 名次 ${race.player.rank} 重撞墙 ${walls} 脉冲 ${pulses}(踩拍 ${syncs}) 腾空 ${(air / 60).toFixed(1)}s`)
    assert.ok(best > 32 && best < 75)
    assert.ok(walls < 30, `重撞墙 ${walls} 次`)
    assert.ok(pulses > 20)
    assert.deepEqual(race.standings().map((e) => e.rank), [1, 2, 3, 4, 5, 6, 7, 8])
  })
}

test('转向符号：steer 为正时车向路面右侧移动，漂移同向', () => {
  for (const drift of [false, true]) {
    const v = new Vehicle(tracks[0], CARS[0])
    v.place(60, 0); v.speed = 45
    for (let i = 0; i < 40; i++) v.step(1 / 120, { ...newControls(), throttle: 1, steer: 0.8, drift }, false)
    assert.ok(v.t > 0.5, `drift=${drift} t=${v.t}`)
  }
})

test('踩拍松开漂移的推力大于没踩拍', () => {
  const run = (sync: boolean) => {
    const v = new Vehicle(tracks[0], CARS[0])
    v.place(10, -6)
    v.speed = 50
    const c = { ...newControls(), throttle: 1, steer: 0.4, drift: true }
    let level = 0
    for (let i = 0; i < 130; i++) { v.step(1 / 120, c, false); c.steer = -0.7; level = v.level }
    assert.ok(level >= 1)
    const before = v.speed
    v.step(1 / 120, { ...c, drift: false }, sync)
    return { gain: v.speed - before, combo: v.combo, energy: v.energy }
  }
  const on = run(true), off = run(false)
  assert.ok(on.gain > off.gain * 1.2)
  assert.equal(on.combo, 1)
  assert.equal(off.combo, 0)
  assert.ok(on.energy > off.energy)
})

test('能量不足时超频不生效，足够时扣一格', () => {
  const v = new Vehicle(tracks[0], CARS[0])
  v.place(10, 0); v.speed = 40; v.energy = 0.5
  v.step(1 / 120, { ...newControls(), boost: true }, false)
  assert.equal(v.boostTime, 0)
  assert.ok(v.events.some((e) => e.type === 'noEnergy'))
  v.energy = 2
  v.step(1 / 120, { ...newControls(), boost: true }, false)
  assert.ok(v.boostTime > 1.5)
  assert.ok(Math.abs(v.energy - 1) < 0.01)
})

test('倒退过线不会刷圈数', () => {
  const { c, beat } = clock()
  beat.start(120)
  const race = new Race(tracks[0], beat, { mode: 'trial', difficulty: 'normal', spec: 0, paint: 0 })
  const input = newControls()
  for (let i = 0; i < 60 * 3; i++) { c.t += 1 / 60; race.update(1 / 60, input) }
  const car = race.player.car
  for (let k = 0; k < 4; k++) {
    car.place(tracks[0].wrap(4), 0, car.progress + tracks[0].delta(car.s, 4))
    race.update(1 / 60, input)
    car.place(tracks[0].wrap(-4), 0, car.progress + tracks[0].delta(car.s, -4))
    race.update(1 / 60, input)
  }
  assert.equal(race.player.lapTimes.length, 0)
})

test('倒计时按拍推进，最后半拍踩油门得到完美起步', () => {
  for (const [press, expected] of [[COUNT_BEATS - 0.4, true], [1, false]] as const) {
    const { c, beat } = clock()
    beat.start(120)
    const race = new Race(tracks[0], beat, { mode: 'trial', difficulty: 'normal', spec: 0, paint: 0 })
    const counts: number[] = []
    let perfect: boolean | null = null
    for (let i = 0; i < 60 * 3; i++) {
      c.t += 1 / 60
      race.update(1 / 60, { ...newControls(), throttle: beat.position() >= press ? 1 : 0 })
      for (const e of race.events) { if (e.type === 'count') counts.push(e.n); if (e.type === 'go') perfect = e.perfect }
      race.events.length = 0
    }
    assert.deepEqual(counts, [4, 3, 2, 1])
    assert.equal(perfect, expected)
  }
})

test('按键沿不会因高刷新率丢失', () => {
  const { c, beat } = clock()
  beat.start(120)
  const race = new Race(tracks[0], beat, { mode: 'trial', difficulty: 'normal', spec: 0, paint: 0 })
  for (let i = 0; i < 180; i++) { c.t += 1 / 60; race.update(1 / 60, newControls()) }
  race.player.car.speed = 30
  race.player.car.energy = 1.5
  // 300Hz：第一帧累计不足一个物理步
  race.update(1 / 300, { ...newControls(), boost: true })
  for (let i = 0; i < 6; i++) race.update(1 / 300, newControls())
  assert.ok(race.player.car.overclocked)
  assert.ok(race.player.car.energy < 1)
})

test('撞墙后速度方向朝内且不会加速', () => {
  const v = new Vehicle(tracks[0], CARS[0])
  v.place(40, 6)
  v.speed = 50
  v.yaw = v.course = v.yaw - 0.6
  const c = newControls()
  let hit = false
  for (let i = 0; i < 120; i++) { v.step(1 / 120, c, false); if (v.events.some((e) => e.type === 'wall')) hit = true }
  assert.ok(hit)
  assert.ok(v.speed < 50)
  assert.ok(Math.abs(v.t) < 9)
})

test('车辆碰撞会分开重叠的两车', () => {
  const a = new Vehicle(tracks[0], CARS[0]), b = new Vehicle(tracks[0], CARS[1])
  a.place(50, 0); b.place(51.5, 0.3)
  a.speed = 50; b.speed = 30
  for (let i = 0; i < 8; i++) collideCars(a, b)
  assert.ok(Math.hypot(a.x - b.x, a.z - b.z) > 1.9)
  assert.ok(a.speed < 50 && b.speed > 30)
})

test('节拍钟：切换时间源不跳拍，判定窗口对称', () => {
  let t = 5
  const b = new BeatClock(() => t)
  b.start(120)
  t += 1.3
  const before = b.position()
  b.setSource(() => t + 100)
  assert.ok(Math.abs(b.position() - before) < 1e-9)
  b.setSource(() => t)
  t = b.origin + 0.5 * 4 - SYNC_WINDOW * 0.9
  assert.ok(b.onBeat())
  t = b.origin + 0.5 * 4 + SYNC_WINDOW * 0.9
  assert.ok(b.onBeat())
  t = b.origin + 0.5 * 4 + 0.25
  assert.ok(!b.onBeat())
})

test('工具函数与风暴门、积水边界', () => {
  assert.equal(formatTime(61.2345), '1:01.235')
  assert.equal(formatTime(59.9996), '1:00.000')
  assert.ok(Math.abs(wrapAngle(3 * Math.PI) + Math.PI) < 1e-9 || Math.abs(wrapAngle(3 * Math.PI) - Math.PI) < 1e-9)
  assert.equal(mod(-1, 5), 4)
  assert.ok(gateCharged(0) && gateCharged(5.5) && !gateCharged(2.5))
  const tr = tracks[0]
  let wet = 0, total = 0
  for (let i = 0; i < tr.n; i += 3) { total++; if (puddleAt(tr, tr.px[i], tr.pz[i], i * tr.ds) > 0.5) wet++ }
  assert.ok(wet / total > 0.04 && wet / total < 0.4, `积水占比 ${(wet / total).toFixed(2)}`)
})

/** 开一场比赛并跳过倒计时；perFrame 为每个显示帧的时长，事件按帧清空，和真实主循环一致 */
function running(tr: Track) {
  const { c, beat } = clock()
  beat.start(120)
  const race = new Race(tr, beat, { mode: 'race', difficulty: 'normal', spec: 0, paint: 0 })
  const idle = newControls()
  const frame = (dt: number, input = idle) => { c.t += dt; race.update(dt, input) }
  while (race.phase === 'grid') frame(1 / 60)
  return { race, beat, c, frame }
}

for (const fps of [30, 60, 144]) test(`带电的风暴门在 ${fps} 帧下都只给一格`, () => {
  const tr = tracks[0], { race, beat, c, frame } = running(tr), car = race.player.car
  while (((beat.position() % 4) + 4) % 4 > 0.5) c.t += 0.05
  car.place(tr.def.gates[0] * tr.length - 1.5, 0)
  car.speed = 50; car.energy = 0
  frame(1 / fps)
  for (let i = 0; i < 12; i++) frame(1 / fps)
  assert.ok(car.energy >= 1 && car.energy < 1.1, `得到 ${car.energy}`)
})

test('玩家先冲线后，对手继续跑完', () => {
  const { race, frame } = running(tracks[0])
  race.autopilot = true
  race.player.car.progress += tracks[0].length * 2.5
  for (let i = 0; i < 60 * 90 && race.phase !== 'done'; i++) { frame(1 / 60); for (const e of race.entrants) e.car.events.length = 0 }
  assert.equal(race.phase, 'done')
  for (let i = 0; i < 60 * 5; i++) { frame(1 / 60); for (const e of race.entrants) e.car.events.length = 0 }
  for (const e of race.entrants) if (!e.isPlayer) assert.ok(e.car.speed > 20, `${e.name} 停了：${e.car.speed}`)
})

test('天穹螺旋的跃台能腾空并平稳落地', () => {
  const tr = tracks[1], jump = tr.def.jumps![0], c = { ...newControls(), throttle: 1 }
  for (const spec of CARS) for (const v of [45, 62, 80]) {
    const car = new Vehicle(tr, spec)
    car.place(jump.u * tr.length - RAMP_UP - 4, 0)
    car.speed = v
    let air = 0
    for (let i = 0; i < 120 * 3; i++) { car.step(1 / 120, c, false); if (car.airborne) air++ }
    assert.ok(air / 120 > 0.3 && air / 120 < 1.6, `${spec.name} ${v}：${air / 120} 秒`)
    assert.ok(!car.airborne && car.speed > 25)
  }
})

test('低空车流与穿环都避开所有路面的行车空间', () => {
  for (const tr of tracks) {
    const roof = tr.roof(26)
    for (let i = 0; i < tr.n; i += 3) for (let j = 0; j < tr.n; j += 3) {
      if (Math.hypot(tr.px[i] - tr.px[j], tr.pz[i] - tr.pz[j]) < 20) assert.ok(roof[i] + 16.5 - tr.py[j] > 8, `${tr.def.name} ${i} ${j}`)
    }
  }
  assert.ok(tracks[1].ringBlocked(0.335, 25, 7), '匝道上方的环应被判为碰撞')
  assert.ok([0.395, 0.425, 0.455, 0.485].filter((u) => !tracks[1].ringBlocked(u, 25, 7)).length >= 3)
})
