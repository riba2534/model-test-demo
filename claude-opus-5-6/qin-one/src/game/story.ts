import { Color, Vector3 } from 'three'
import { Gate } from '../sim/types.ts'
import { CPU, DISK, DISPLAY, RAM_U_RIGHT, RAM_V, cellX, cellZ } from '../world/board.ts'
import { count, type GateView } from '../ui/ui.ts'
import { dolly, drift, shot } from './director.ts'
import type { Scope } from './flow.ts'
import { S, type Game } from './game.ts'
import { SKY } from './world.ts'

type Bit = 0 | 1
const RULES = [
  { name: '与门', rule: '两名「入」都举黑旗，「出」才举黑旗；其余一律举白旗。', f: (a: Bit, b: Bit) => (a & b) as Bit, done: '黑旗与黑旗，才得黑旗。' },
  { name: '或门', rule: '两名「入」里只要有一人举黑旗，「出」就举黑旗。', f: (a: Bit, b: Bit) => (a | b) as Bit, done: '有一面黑旗就够了。' },
  { name: '异或门', rule: '两名「入」旗色不同，「出」举黑旗；旗色相同，举白旗。', f: (a: Bit, b: Bit) => (a ^ b) as Bit, done: '这一条最要紧：一加一，本位得零，进一位。' },
] as const

// ———— 一　三人成门 ————

export async function chapterGates(g: Game, s: Scope): Promise<void> {
  const w = g.world, c = w.court, ui = g.ui, off = new Vector3(0, 2.92, 0)
  g.reset(false)
  w.weather(SKY.dawn); w.setFire(0.12, true); g.music('dawn'); ui.skippable(true)
  g.shoot(dolly(shot(-46, 312, 40, 10, 296, -60, 44), shot(-16, 305, 2, 4, 299, -60, 44)), 16)
  ui.chapter(0)
  await g.fadeIn(s, 1.6)
  await g.line(s, '', '乱纪元。长夜将尽，塔下的大军列成方阵，等一道命令。')
  await g.line(s, '', '你是始皇帝的传令官。')
  w.weather({ ...SKY.dawn, el: 0.055, torch: 0.75, stars: 0.12 }, 40)
  await g.line(s, '牛顿', '陛下，三颗太阳怎么走，算得出来。只是算到终了，我和他已经死了几十回。', S.newton)
  await g.line(s, '冯·诺伊曼', '所以要造一台机器。没有齿轮，没有电，就用人。', S.neumann)
  await g.line(s, '始皇', '朕的兵，不识数。', S.emperor)
  await g.line(s, '冯·诺伊曼', '不必识数，认得黑白两面旗就够。黑旗为一，白旗为零。请陛下派三名士兵。', S.neumann)
  g.music('gate'); w.weather({ ...SKY.morning, el: 0.12 }, 50)
  // 竖屏与矮屏下，面板占去下半，人物挪到上半
  const small = innerWidth < innerHeight || innerHeight < 520
  g.shoot(small ? shot(0, 302.2, -16.3, 0, 300.1, -24, 44) : S.trio, 60, 1.6)
  await s.wait(1.2)

  // 认旗
  g.flow.fast = false; ui.skippable(false)
  const names = ['入一', '入二', '出'], bits: [Bit, Bit] = [0, 0]
  c.trio.forEach((p, i) => ui.addTag(names[i]!, new Vector3(p.x, p.y, p.z).add(off), () => g.onGateClick?.(i as 0 | 1 | 2)))
  c.show(0, 0); c.show(1, 0)
  let turned = 0
  ui.say('冯·诺伊曼', '前面两人叫「入」，后面这人叫「出」。先让两名「入」换换旗。')
  ui.task('点一点两名「入」，让他们换旗')
  const flip = (i: 0 | 1 | 2) => { if (i === 2) return; bits[i] = (1 - bits[i]) as Bit; c.show(i, bits[i]); g.sound.flag(i ? 0.3 : -0.3); turned |= 1 << i }
  g.onGateClick = flip
  await s.until(() => turned === 3)
  await s.wait(0.9, false)

  // 三条规矩
  for (const [n, r] of RULES.entries()) {
    const v: GateView = { name: r.name, rule: r.rule, out: [null, null, null, null], active: 0, wrong: -1, locked: false }
    const redraw = () => ui.gate(v, act)
    const pick = (row: number) => { v.active = row; v.wrong = -1; c.show(0, (row >> 1) as Bit); c.show(1, (row & 1) as Bit); c.show(2, v.out[row]!); redraw() }
    let drill = false
    const act = {
      row: (i: number) => { g.sound.flag(); pick(i) },
      cell: (i: number) => { if (v.locked) return; v.out[i] = v.out[i] === 1 ? 0 : 1; g.sound.flag(0); pick(i); const next = v.out.indexOf(null); if (next >= 0) setTimeout(() => { if (!s.dead && !v.locked && v.active === i && v.out[next] === null) pick(next) }, 620) },
      drill: () => { drill = true },
    }
    ui.say('冯·诺伊曼', n === 0 ? '现在教「出」一条规矩。四种局面，他各该举什么旗，由你来定。' : n === 1 ? '换一条规矩，还是这三个人。' : '最后一条。')
    ui.task(`${r.name}：替「出」定好四种局面下的旗色，再下令操演`)
    g.onGateClick = i => { if (v.locked) return; if (i === 2) act.cell(v.active); else act.row(v.active ^ (i === 0 ? 2 : 1)) }
    pick(0)
    for (;;) {
      drill = false
      await s.until(() => drill)
      v.locked = true; v.wrong = -1; ui.task(null); ui.hush()
      g.sound.drum(0.7); c.strike()
      let bad = -1
      for (let i = 0; i < 4; i++) {
        v.active = i; redraw()
        const a = (i >> 1) as Bit, b = (i & 1) as Bit
        c.show(0, a); c.show(1, b); g.sound.flag(-0.2)
        await s.wait(0.38, false)
        c.show(2, v.out[i]!); g.sound.flag(0.1)
        await s.wait(0.5, false)
        if (v.out[i] !== r.f(a, b)) { bad = i; break }
        g.sound.bell(i * 2, 0.45)
      }
      if (bad < 0) break
      v.wrong = bad; v.locked = false; redraw(); g.sound.ui('error')
      const a = (bad >> 1) ? '黑' : '白', b = (bad & 1) ? '黑' : '白'
      ui.say('冯·诺伊曼', `不对。入一举${a}、入二举${b}时，照规矩「出」该举${r.f((bad >> 1) as Bit, (bad & 1) as Bit) ? '黑' : '白'}旗。`)
      ui.task(`${r.name}：改正标红的一行，再操演`)
    }
    g.sound.cheer(0.25)
    ui.say('冯·诺伊曼', r.done)
    await s.wait(1.9)
  }
  ui.gate(null); ui.clearTags(); g.onGateClick = null; ui.task(null)

  // 越练越快
  ui.skippable(true); g.music('command')
  ui.say('始皇', '再快些。')
  for (let i = 0; i < 16 && !g.flow.fast; i++) {
    const a = ((i * 5) >> 1 & 1) as Bit, b = ((i * 3) >> 1 & 1) as Bit
    c.show(0, a); c.show(1, b); g.sound.flag((i % 3) * 0.3 - 0.3); if (i % 2 === 0) g.sound.drum(0.35 + i * 0.03)
    await s.wait(Math.max(0.2, 0.42 - i * 0.02)); c.show(2, (a ^ b) as Bit); await s.wait(0.12)
  }
  for (const i of [0, 1, 2] as const) c.show(i, null)
  await g.line(s, '始皇', '他们三个，可知道自己在算什么？', S.emperor)
  await g.line(s, '冯·诺伊曼', '不知道，也不必知道。各守各的规矩，连起来，就会算。', S.neumann)
  await g.line(s, '牛顿', '加、减、乘、除，乃至三颗太阳，都从这几条规矩里长出来。', S.newton)
  ui.hush()
}

// ———— 二　计算机队列 ————

export async function chapterFormation(g: Game, s: Scope, direct: boolean): Promise<void> {
  const w = g.world, c = w.court, ui = g.ui, chip = w.chip
  if (direct) { g.reset(false); w.weather({ ...SKY.morning, el: 0.12 }); w.setFire(0.12, true) }
  ui.clear(); ui.chapter(1); ui.skippable(true); g.music('command')
  g.shoot(S.wide, 20, direct ? 0 : 1.4)
  if (direct) await g.fadeIn(s, 1)
  await g.line(s, '始皇', '传令全军。')
  g.flow.fast = false; ui.skippable(false)
  g.shoot(dolly(shot(3.2, 301.6, -15.2, 0, 302.6, -8.5, 34), shot(2.4, 301.2, -13.6, 0, 303, -8.5, 36)), 40, 0)
  ui.task('长按，举起长剑')
  const h = ui.hold('举剑')
  let p = 0, hum = 0
  g.ticker = dt => {
    p = Math.max(0, Math.min(1, p + (h.pressed ? dt / 1.7 : -dt * 0.9)))
    h.set(p); c.pose(c.emperor, { raiseR: p }, 14)
    if (h.pressed && (hum -= dt) < 0) { hum = 0.42; g.sound.drum(0.25 + p * 0.5) }
  }
  await s.until(() => p >= 1)
  g.ticker = null; ui.hold(null); ui.task(null); c.pose(c.emperor, { raiseR: 1.05 }, 12)
  g.sound.sword(); ui.skippable(true)
  ui.say('始皇', '「成计算机队列！」')
  await s.wait(1.5)
  w.setFire(1); g.sound.fire(1); g.sound.horn('call')
  g.shoot(dolly(shot(15, 303.4, -12, 28, 305, -30, 40), shot(19, 304.6, -17, 28, 305.4, -30, 40)), 5)
  await s.wait(2)
  c.sing(7); c.signal(16)
  const len = g.sound.chorus(['cheng', 'ji', 'suan', 'ji', 'dui', 'lie'], { size: 1 })
  const ch = w.monument.anchors.choir[w.monument.anchors.choir.length >> 1]!, side = Math.sign(ch.x) || 1
  g.shoot(dolly(shot(side * 14, ch.y + 8, ch.z - 26, side * 34, ch.y, ch.z, 44), shot(side * 6, ch.y + 12, ch.z - 38, side * 32, ch.y - 3, ch.z, 44)), 6)
  ui.say('合唱', '「成——计算机——队列——」')
  await s.wait(Math.min(5, Math.max(3.2, len)))
  ui.hush(); g.music('run')

  await march(g, s)

  // 巡览五处部件
  const zc = cellZ(CPU.v + CPU.h / 2), ram = 65536 * 225
  ui.hush()
  const tour: [string, string, string, ReturnType<typeof shot>, ReturnType<typeof shot>][] = [
    ['中军', '中央处理器', `${count(chip.gateCount)} 道门，${count(chip.soldiers)}精锐。五个军团分守控制、寄存、演算、堆栈与总线，每个站位都由真实的电路排定。`, shot(-560, 620, zc + 760, 80, 0, zc, 42), shot(-260, 700, zc + 620, 80, 0, zc, 42)],
    ['内存', '六万五千五百三十六个字', `左右八列营房，${count(ram)}人。每人手里十五色旗，一个人顶四面黑白旗用。`, shot(cellX(RAM_U_RIGHT) - 160, 90, cellZ(RAM_V + 900) + 200, cellX(RAM_U_RIGHT) + 300, 0, cellZ(RAM_V + 1100), 44), shot(cellX(RAM_U_RIGHT) + 40, 130, cellZ(RAM_V + 900) + 160, cellX(RAM_U_RIGHT) + 460, 0, cellZ(RAM_V + 1100), 44)],
    ['驰道', '系统总线', '贯穿全阵的大道。近处靠旗，远处靠马：轻骑兵把数从一处营盘带到另一处。', shot(18, 4.4, cellZ(CPU.v) + 170, 0, 6, cellZ(CPU.v) + 700, 48), shot(18, 9, cellZ(CPU.v) + 90, 0, 6, cellZ(CPU.v) + 700, 48)],
    ['文吏', '外存', `阵尾坐着识字的人，人手一卷竹简一支笔，把结果写下来。`, shot(-60, 5, cellZ(DISK.v) + 26, 30, 0, cellZ(DISK.v + 50), 44), shot(10, 12, cellZ(DISK.v) + 34, 60, 0, cellZ(DISK.v + 90), 44)],
    ['显示阵列', '二百五十六乘九十六', `离塔最近的方阵。每个像素三十六人，举同色大旗，从塔上看就是一幅画。`, shot(0, 420, 40, 0, 0, cellZ(DISPLAY.v + DISPLAY.h / 2), 50), shot(0, 700, -40, 0, 0, cellZ(DISPLAY.v + DISPLAY.h / 2), 50)],
  ]
  for (const [name, sub, body, a, b] of tour) {
    if (g.flow.fast) break
    if (name === '显示阵列') { await s.of(g.loadGlyphs('秦一号')); g.banner('秦一号', 3) }
    ui.caption(name, sub, body); g.sound.bell(tour.findIndex(t => t[0] === name) * 2, 0.6)
    g.shoot(drift(a, b), 12)
    await s.wait(7.4)
  }
  ui.caption(null)
}

/** 成阵：自塔前向远处推开 */
export async function march(g: Game, s: Scope, notes: readonly string[] = []): Promise<void> {
  const w = g.world, f = w.formation.uniforms, say = (i: number) => { if (notes[i]) g.ui.say('', notes[i]!) }
  const wave = g.tween(s, 22, k => { f.fForm.value = k }, true)
  w.weather({ ...SKY.morning, el: 0.15 }, 22)
  g.film(dolly(shot(0, 306, -20, 0, 60, -800, 50), shot(0, 420, -120, 0, 0, -1300, 50)), 7); say(0)
  await s.wait(3.6)
  g.film(dolly(shot(-30, 2.6, -905, -4, 2, -960, 42), shot(-16, 3.4, -925, 14, 2, -985, 44)), 6); say(1)
  await s.wait(4.2)
  g.film(dolly(shot(150, 11, -2880, 40, 0, -2990, 46), shot(80, 30, -2910, -30, 0, -3060, 48)), 6.4); say(2)
  await s.wait(4.8)
  g.film(dolly(shot(-460, 130, -2500, 40, 0, -3160, 46), shot(-200, 300, -2520, 60, 0, -3400, 46)), 7); say(3)
  await s.wait(5.2)
  g.film(dolly(shot(0, 1100, -1100, 0, 0, -2700, 46), shot(0, 2500, -1500, 0, 0, -3400, 48)), 9); say(4)
  await wave
  f.fForm.value = 1
  g.sound.drum(1); g.sound.cheer(1)
  await s.wait(1.8)
}

// ———— 三　自检 ————

export async function chapterSelftest(g: Game, s: Scope, direct: boolean): Promise<void> {
  const w = g.world, c = w.court, ui = g.ui, k = g.conductor
  if (direct) { g.reset(true); w.weather(SKY.morning); w.setFire(1, true) }
  ui.clear(); c.pose(c.emperor, { raiseR: 0 }, 2); ui.chapter(2); ui.skippable(true)
  await s.of(g.loadGlyphs('自检锁死启动秦一号'))
  g.shoot(S.neumann, 12, direct ? 0 : 1.6)
  if (direct) await g.fadeIn(s, 1)
  await g.line(s, '冯·诺伊曼', '机器成了。先自检。')
  ui.hush(); g.flow.fast = false
  const job = g.compile('自检')
  if (!job) return
  g.sound.horn('call'); c.signal(6); g.sound.chorus(['zi', 'jian']); g.music('run')
  await s.wait(1.6)
  g.pace('auto'); ui.setView(6); ui.views(true); ui.skippable(false)
  g.begin(job)
  // 逐拍看过几条军令之后，阵中一名士兵出了错
  await s.until(() => (k.rushing && g.machine.stats.instructions > job.estimate * 0.45) || k.state !== 'running')
  const spot = faultSpot(g)
  if (spot && k.state === 'running') { await repair(g, s, spot); g.begin(job); g.pace('rush'); k.rushSeconds = 9 }
  await s.until(() => k.state !== 'running')
  ui.running(false); g.pace('auto'); g.sound.bell(0, 0.9); g.sound.bell(4, 0.8, 0.3); g.sound.cheer(0.8)
  g.shoot(dolly(shot(0, 600, 60, 0, 0, -860, 48), shot(0, 740, -30, 0, 0, -860, 48)), 9, 1.6)
  await s.wait(2.4)
  g.banner('秦一号', 3)
  ui.say('信号官', '自检完成。秦一号，启动。')
  await s.wait(3.4)
}

interface Spot { gates: [number, number, number]; bad: number; net: number; value: Bit }
const NAME: Partial<Record<Gate, string>> = { [Gate.AND]: '与门', [Gate.OR]: '或门', [Gate.XOR]: '异或门', [Gate.NAND]: '与非门', [Gate.NOR]: '或非门' }
const TRUTH: Partial<Record<Gate, (a: number, b: number) => number>> = { [Gate.AND]: (a, b) => a & b, [Gate.OR]: (a, b) => a | b, [Gate.XOR]: (a, b) => a ^ b, [Gate.NAND]: (a, b) => 1 - (a & b), [Gate.NOR]: (a, b) => 1 - (a | b) }
const HINT: Partial<Record<Gate, string>> = { [Gate.AND]: '两黑才出黑', [Gate.OR]: '一黑就出黑', [Gate.XOR]: '旗色不同出黑', [Gate.NAND]: '两黑才出白', [Gate.NOR]: '一黑就出白' }

/** 在中军里挑相邻的三道双入门，其中一道的「出」将举错旗 */
function faultSpot(g: Game): Spot | null {
  const c = g.world.chip, v = g.machine.syncGates(), known = (t: number) => t === Gate.AND || t === Gate.OR || t === Gate.XOR
  const spread = (i: number) => Math.max(Math.abs(c.gateX[i]! - c.gateInX[i * 2]!), Math.abs(c.gateY[i]! - c.gateInY[i * 2]!), Math.abs(c.gateX[i]! - c.gateInX[i * 2 + 1]!), Math.abs(c.gateY[i]! - c.gateInY[i * 2 + 1]!))
  const list: number[] = []
  for (let i = 0; i < c.gateCount; i++) if (known(c.gateType[i]!) && c.gateIn1[i] !== 0xffff && spread(i) <= 5) list.push(i)
  let best: Spot | null = null, score = 1e9
  for (let n = 0; n < 260 && list.length > 3; n++) {
    const a = list[Math.floor(((n * 0.618034 + 0.13) % 1) * list.length)]!
    const near = list.filter(i => i !== a && Math.abs(c.gateX[i]! - c.gateX[a]!) < 30 && Math.abs(c.gateY[i]! - c.gateY[a]!) < 24).map(i => ({ i, d: Math.hypot(c.gateX[i]! - c.gateX[a]!, c.gateY[i]! - c.gateY[a]!) })).filter(o => o.d > 5).sort((p, q) => p.d - q.d)
    const b = near[0], d = near.find(o => b && Math.hypot(c.gateX[o.i]! - c.gateX[b.i]!, c.gateY[o.i]! - c.gateY[b.i]!) > 5)
    if (!b || !d) continue
    const gates = [a, b.i, d.i] as [number, number, number], types = new Set(gates.map(i => c.gateType[i])).size, on = gates.some(i => v[c.gateIn0[i]!] || v[c.gateIn1[i]!]) ? 0 : 6
    const q = b.d + d.d - types * 9 + on
    if (q < score) { score = q; const bad = n % 3, net = c.gateOut[gates[bad]!]!; best = { gates, bad, net, value: (1 - v[net]!) as Bit } }
  }
  return best
}

async function repair(g: Game, s: Scope, spot: Spot): Promise<void> {
  const w = g.world, ui = g.ui, k = g.conductor, chip = w.chip
  k.seize(spot.net, spot.value)
  ui.running(false); ui.views(false); g.director.manual = false
  g.sound.horn('alarm'); g.music('night'); g.banner('锁死', 3)
  ui.say('信号官', '系统锁死！')
  g.shoot(dolly(shot(0, 760, -40, 0, 0, -860, 48), shot(0, 680, -90, 0, 0, -860, 46)), 6, 0.6)
  await s.wait(3)
  ui.say('冯·诺伊曼', '有人举错了旗，后面的人照着错的往下传，全阵都停了。去中军里找出他。')
  const p = spot.gates.map(i => [g.gateAt(i, 0), g.gateAt(i, 1), g.gateAt(i, 2)] as const), mid = new Vector3()
  p.flat().forEach(v => mid.addScaledVector(v, 1 / 9))
  const span = Math.max(...p.flat().map(v => v.distanceTo(mid)))
  g.shoot(dolly(shot(mid.x + 60, 130, mid.z + 150, mid.x, 0, mid.z, 44), shot(mid.x + 1, 6 + span * 1.15, mid.z + 8 + span * 1.25, mid.x, 0.6, mid.z - span * 0.12, 44), t => 1 - Math.pow(1 - t, 3)), 4.4, 0)
  await s.wait(3.6)
  // 三道门的旗，正是此刻电路里的真实取值
  ui.task('三道门里有一名「出」举错了旗。看清他面前两名「入」，点出是谁')
  ui.say('', [...new Set(spot.gates.map(i => chip.gateType[i] as Gate))].map(t => `${NAME[t]}：${HINT[t]}`).join('　'))
  let pick = -1
  const words = ['甲', '乙', '丙']
  spot.gates.forEach((gate, i) => {
    for (const v of [p[i]![0], p[i]![1]]) ui.addTag('入', v.clone().setY(-0.1), undefined, 'below')
    ui.addTag(`${words[i]} · ${NAME[chip.gateType[gate] as Gate]} · 出`, p[i]![2].clone().setY(2.95), () => { pick = i })
  })
  w.formation.uniforms.fLive.value = 1
  for (;;) {
    pick = -1
    await s.until(() => pick >= 0)
    if (pick === spot.bad) break
    const t = chip.gateType[spot.gates[pick]!] as Gate, v = g.machine.netValue, a = v[chip.gateIn0[spot.gates[pick]!]!]!, b = v[chip.gateIn1[spot.gates[pick]!]!]!
    g.sound.ui('error'); ui.say('冯·诺伊曼', `他没有错。${NAME[t]}${HINT[t]}，面前是${a ? '黑' : '白'}与${b ? '黑' : '白'}，举${TRUTH[t]!(a, b) ? '黑' : '白'}正合规矩。`)
  }
  ui.clearTags(); ui.task(null); g.sound.bell(2, 0.8)
  ui.say('牛顿', '陛下，出错的部件，该修理。')
  const ch = ui.choose([{ name: '斩', note: '更换部件，这道门的三名兵卒一并处置', danger: true }, { name: '换下重练', note: '换三个人上来，让他们从头学规矩' }])
  await s.until(() => ch.picked >= 0)
  ch.box.remove()
  if (ch.picked === 0) {
    g.sound.sword(); await g.fadeOut(s, 0.25); ui.hush(); await s.wait(0.9, false)
    g.shoot(S.neumann, 9); await g.fadeIn(s, 0.6)
    await g.line(s, '冯·诺伊曼', '……他只是举错了一面旗。')
    await g.line(s, '始皇', '机器不出错，靠的就是这个。', S.emperor)
  } else {
    await g.line(s, '始皇', '准。再错，军法从事。', S.emperor)
    await g.line(s, '冯·诺伊曼', '谢陛下。换人比修齿轮快得多。', S.neumann)
  }
  g.machine.setStuck(null); w.formation.setNets(g.machine.syncGates(), k.clock, 0.8)
  ui.say('冯·诺伊曼', '热启动。'); g.sound.drum(0.9); g.music('run'); ui.views(true)
  g.shoot(S.tower, 6, 1)
  await s.wait(1.6)
  ui.hush()
}

// ———— 四　下诏 ————

/** 机器待命，玩家自由下诏 */
export async function ready(g: Game, s: Scope, enter: boolean): Promise<void> {
  const w = g.world, ui = g.ui
  if (enter && g.conductor.state !== 'done') { g.reset(true); w.setFire(1, true); w.weather(SKY.morning) }
  w.court.pose(w.court.emperor, { raiseR: 0 }, 2)
  if (enter) ui.clear()
  if (enter || ui.at !== 3) ui.chapter(3)
  ui.running(false); ui.compose(true); ui.views(true); ui.setView(0); g.music('command')
  if (enter || !g.director.manual) g.view(0)
  g.open = true
  if (w.stage.pipeline.fade > 0) await g.fadeIn(s, 1)
  if (enter || g.lesson) { ui.say('冯·诺伊曼', '机器听你的了。写一道诏令，或挑一支竹简。'); await s.wait(6); ui.hush() }
  await s.until(() => false)
}

// ———— 五　三体 ————

export async function finale(g: Game, s: Scope): Promise<void> {
  const w = g.world, c = w.court, ui = g.ui
  ui.clear(); if (ui.at !== 4) ui.chapter(4)
  ui.skippable(true); g.flow.fast = false
  await g.fadeOut(s, 0.5)
  g.conductor.stop(); g.machine.setStuck(null); g.director.manual = false
  w.weather({ ...SKY.night, torch: 1 }); w.setFire(1, true); g.music('night'); w.extra = []
  g.shoot(S.wide, 24)
  await g.fadeIn(s, 1.2)
  await g.line(s, '', '机器不分昼夜地算完了。按它给出的轨道，此刻该天亮了。')
  await g.line(s, '牛顿', '陛下，请看东方。', S.newton)
  // 日出
  w.weather({ ...SKY.dawn, el: 0.02, az: 0.3, torch: 0.8 }, 5)
  g.shoot(dolly(shot(0, 302.2, -30, 60, 300, -900, 40), shot(0, 303, -33, 160, 330, -900, 38)), 14)
  await s.wait(4)
  w.weather({ ...SKY.morning, el: 0.2, az: 0.25 }, 9); g.music('result'); g.sound.cheer(1); g.sound.horn('answer')
  ui.say('', '太阳准时升起。塔下爆发出海潮一样的欢呼。')
  await s.wait(5)
  await g.line(s, '始皇', '记下：自今日起，恒纪元。', S.emperor)
  await g.line(s, '信号官', '报！天文台来报，不是一颗。另外两颗，在它后面。', dolly(shot(c.officer.x - 2, c.officer.y + 1.9, c.officer.z - 4.4, c.officer.x, c.officer.y + 1.75, c.officer.z, 34), shot(c.officer.x - 1.4, c.officer.y + 1.9, c.officer.z - 3.6, c.officer.x, c.officer.y + 1.75, c.officer.z, 32)))

  await syzygy(g, s)
  ui.ending(['三颗太阳连成一线，这一轮文明到此为止。', '大地上留着一台计算机的印子：门、走线、营房，一处不缺。', '很久以后，会有人从这些印子里，重新读出加法。'], () => g.chapter(0), () => g.chapter(3))
  await s.until(() => false)
}

/** 三日连珠，引力把人与塔一起提起来。brief 时略去塔上的对白 */
export async function syzygy(g: Game, s: Scope, brief = false): Promise<void> {
  const w = g.world, c = w.court, ui = g.ui, f = w.formation.uniforms, p = w.stage.pipeline
  // 三日连珠
  g.music('syzygy'); ui.say('', '三日连珠。')
  w.extra = [{ dx: 0, dy: 0, angular: 0.0095, power: 0.02, tint: new Color(1, 0.72, 0.5) }, { dx: 0, dy: 0, angular: 0.0075, power: 0.02, tint: new Color(1, 0.55, 0.38) }]
  w.weather({ ...SKY.day, el: 0.62, az: 0.12, haze: 0.8, clouds: 0.5, power: 1.1 }, 7)
  // 镜头推近日面：三颗太阳叠成一只眼睛
  const eye = (k: number) => new Vector3(Math.sin(w.sky.az) * Math.cos(w.sky.el), Math.sin(w.sky.el), -Math.cos(w.sky.az) * Math.cos(w.sky.el)).multiplyScalar(1000).add(new Vector3(-40 * k, -70 * (1 - k), 0))
  g.film((_t, k, o) => { const e = Math.min(1, k * 1.25), q = e * e * (3 - 2 * e); o.pos.set(-3, 301.4, -10); o.look.copy(o.pos).add(eye(q)); o.fov = 46 - 30 * q }, 9.5)
  void g.tween(s, 14, k => {
    const [a, b] = w.extra as [typeof w.extra[0], typeof w.extra[0]], q = Math.min(1, k * 1.9)
    w.sunSize = 0.012 + 0.016 * q
    a!.angular = 0.0095 + 0.0125 * q; a!.dx = 0.021 * q; a!.dy = 0.009 * q; a!.power = 0.05 + 0.6 * k
    b!.angular = 0.0075 + 0.0095 * q; b!.dx = -0.022 * q; b!.dy = -0.007 * q; b!.power = 0.05 + 0.45 * k
    g.director.shake = k * 0.9; g.sound.rumble(k * 0.8)
  }, false).catch(() => {})
  await s.wait(8.4)
  if (brief) ui.hush()
  else {
    await g.line(s, '牛顿', '四者连成一线……我们在这条线的顶端。', S.newton)
    await g.line(s, '冯·诺伊曼', '陛下，您有没有觉得，身子变轻了？', S.neumann)
  }

  // 上升
  ui.hush(); g.flow.fast = false; ui.skippable(false)
  let up = 0, strength = 0
  g.ticker = dt => {
    strength = Math.min(1, strength + dt * 0.08); up += dt
    f.fLift.value.set(up, 0.6 + strength * 0.8); w.crack = Math.min(1, up / 16); if (up > 4) c.lift(dt, strength * 2.4)
    g.director.shake = 1.2; g.sound.rumble(up > 15 && up < 26 ? 1 : 0.62 + 0.06 * Math.sin(up))
    w.sky.haze = Math.max(0.12, 1 - up * 0.05); w.sky.stars = Math.min(0.9, Math.max(0, up - 7) * 0.09); w.sky.clouds = Math.max(0, 0.5 - up * 0.04)
  }
  const cu = cellX(CPU.u + 420), cv = cellZ(CPU.v + 300)
  g.shoot(dolly(shot(cu, 2.2, cv, cu + 6, 4, cv - 40, 46), shot(cu + 2, 3.4, cv - 4, cu + 6, 26, cv - 44, 50)), 9)
  ui.say('', '先是旗，然后是人。')
  await s.wait(7.5, false)
  g.shoot(dolly(shot(cu - 60, 9, cv - 120, cu - 40, 26, cv - 240, 56), shot(cu - 60, 74, cv - 130, cu - 36, 112, cv - 330, 60)), 9)
  ui.say('', '几千万人离开地面，像倒流的雨。')
  await s.wait(8, false)
  g.shoot(dolly(shot(-640, 250, -900, 0, 190, -60, 44), shot(-520, 420, -860, 0, 330, -60, 44)), 10)
  g.sound.drum(1)
  ui.say('冯·诺伊曼', '……陛下，我想到了，用电！用电做门，那样的机器只要一幢小楼……')
  await s.wait(7.6, false)
  ui.hush()
  g.shoot(dolly(shot(0, 1400, -1500, 0, 0, -3000, 48), shot(0, 5600, -3420, 0, 0, -3460, 46)), 15)
  void g.tween(s, 9, k => { w.ground.uniforms.gImprint.value = k }, false).catch(() => {})
  await s.wait(9.5, false)
  g.music('end')
  await g.tween(s, 2.6, k => { p.saturation = 1 - 0.75 * k }, false)
}
