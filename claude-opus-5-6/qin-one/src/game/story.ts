import { Vector3 } from 'three'
import { Gate } from '../sim/types.ts'
import { CPU, DISK, DISPLAY, RAM_U_RIGHT, RAM_V, cellX, cellZ } from '../world/board.ts'
import { SLUICE_Z } from '../world/river.ts'
import type { GateView } from '../ui/ui.ts'
import { count } from '../ui/ui.ts'
import { dolly, drift, shot } from './director.ts'
import type { Scope } from './flow.ts'
import { S, type Game } from './game.ts'
import { SKY } from './world.ts'

type Bit = 0 | 1
const RULES = [
  { name: '与门', rule: '一条渠上前后两道闸。两闸都开，水才到田头。', f: (a: Bit, b: Bit) => (a & b) as Bit, done: '串着的闸，缺一道都不成。' },
  { name: '或门', rule: '两条渠汇到一块田。随便哪道闸开，水都到。', f: (a: Bit, b: Bit) => (a | b) as Bit, done: '并着的闸，有一道就够。' },
  { name: '异或门', rule: '两股水对冲。只开一道，水到田头；同开同闭，都不到。', f: (a: Bit, b: Bit) => (a ^ b) as Bit, done: '记住这一条，做加法时本位全靠它。' },
] as const

// ———— 一　认旗 ————

export async function chapterGates(g: Game, s: Scope): Promise<void> {
  const w = g.world, c = w.court, ui = g.ui, off = new Vector3(0, 2.92, 0), wide = shot(-46, 312, 40, 10, 296, -60, 44)
  g.reset(false)
  w.weather(SKY.dawn); w.setFire(0.12, true); g.music('dawn'); ui.skippable(true)
  const r0 = w.river.sluice(1)
  g.shoot(dolly(shot(r0.x + 260, 70, r0.z + 520, r0.x + 120, 10, r0.z - 200, 44), shot(r0.x + 220, 46, r0.z + 380, r0.x + 60, 10, r0.z - 200, 44)), 12)
  ui.chapter(0)
  await g.fadeIn(s, 1.6)
  await g.line(s, '', '沧国，衍河西岸。上游三条支流都在涨，汛期比往年早了二十天。')
  g.shoot(dolly(wide, shot(-16, 305, 2, 4, 299, -60, 44)), 16)
  await g.line(s, '', '你是望河台的令官。台下站着应召而来的一城人，每人领了两面旗。')
  w.weather({ ...SKY.dawn, el: 0.055, torch: 0.75, stars: 0.12 }, 40)
  await g.line(s, '陆衡', '五座水闸，开早了淹下游，开晚了溃堤。我守了三十年河，这回没把握。', S.warden)
  await g.line(s, '阿筹', '账我会算，就是太长，一个人要算到明年开春。人多就来得及。', S.reckoner)
  await g.line(s, '沧君', '他们大半没进过学堂。', S.ruler)
  await g.line(s, '阿筹', '会看闸就行。水到了举蓝旗，水没到举黄旗，先借我三个人。', S.reckoner)
  g.music('gate'); w.weather({ ...SKY.morning, el: 0.12 }, 50)
  // 竖屏与矮屏下，面板占去下半，人物挪到上半
  const small = innerWidth < innerHeight || innerHeight < 520
  g.shoot(small ? shot(0, 302.2, -16.3, 0, 300.1, -24, 44) : S.trio, 60, 1.6)
  await s.wait(1.2)

  // 认旗
  g.flow.fast = false; ui.skippable(false)
  const names = ['甲闸', '乙闸', '田头'], bits: [Bit, Bit] = [0, 0]
  c.trio.forEach((p, i) => ui.addTag(names[i]!, new Vector3(p.x, p.y, p.z).add(off), () => g.onGateClick?.(i as 0 | 1 | 2)))
  c.show(0, 0); c.show(1, 0)
  let turned = 0
  ui.say('阿筹', '前面两位各管一道闸，后面这位站在田头报水。你先让两道闸开合一次。')
  ui.task('点一点甲闸和乙闸，让他们换旗')
  g.onGateClick = i => { if (i === 2) return; bits[i] = (1 - bits[i]) as Bit; c.show(i, bits[i]); g.sound.flag(i ? 0.3 : -0.3); turned |= 1 << i }
  await s.until(() => turned === 3)
  await s.wait(0.9, false)

  // 三种闸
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
    ui.say('阿筹', n === 0 ? '两闸有四种开合。每一种，田头该举什么旗，你替他定下来。' : n === 1 ? '闸换个修法，人还是这三个。' : '最后一种修法，水会对冲。')
    ui.task(`${r.name}：替田头定好四种情形的旗色，再放水试`)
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
      const a = (bad >> 1) as Bit, b = (bad & 1) as Bit
      ui.say('阿筹', `再想想。甲闸${a ? '开' : '关'}、乙闸${b ? '开' : '关'}，水${r.f(a, b) ? '到得了' : '到不了'}田头，该举${r.f(a, b) ? '蓝' : '黄'}旗。`)
      ui.task(`${r.name}：改正标出的一行，再放水试`)
    }
    g.sound.cheer(0.25)
    ui.say('阿筹', r.done)
    await s.wait(1.9)
  }
  ui.gate(null); ui.clearTags(); g.onGateClick = null; ui.task(null)

  // 三人练熟
  ui.skippable(true); g.music('command')
  ui.say('阿筹', '跟着鼓点，再走几遍。')
  for (let i = 0; i < 16 && !g.flow.fast; i++) {
    const a = ((i * 5) >> 1 & 1) as Bit, b = ((i * 3) >> 1 & 1) as Bit
    c.show(0, a); c.show(1, b); g.sound.flag((i % 3) * 0.3 - 0.3); if (i % 2 === 0) g.sound.drum(0.35 + i * 0.03)
    await s.wait(Math.max(0.2, 0.42 - i * 0.02)); c.show(2, (a ^ b) as Bit); await s.wait(0.12)
  }
  for (const i of [0, 1, 2] as const) c.show(i, null)
  await g.line(s, '沧君', '三个人算一道闸。一条河要多少人？', S.ruler)
  await g.line(s, '阿筹', '六千多道门，连成一片。站得下，我量过了。', S.reckoner)
  await g.line(s, '陆衡', '那就擂鼓。', S.warden)
  ui.hush()
}

// ———— 二　列阵 ————

export async function chapterFormation(g: Game, s: Scope, direct: boolean): Promise<void> {
  const w = g.world, c = w.court, ui = g.ui, f = w.formation.uniforms, chip = w.chip
  if (direct) { g.reset(false); w.weather({ ...SKY.morning, el: 0.12 }); w.setFire(0.12, true) }
  ui.clear(); ui.chapter(1); ui.skippable(true); g.music('command')
  g.shoot(S.wide, 20, direct ? 0 : 1.4)
  if (direct) await g.fadeIn(s, 1)
  await g.line(s, '陆衡', '令官，鼓在你手边。擂满一通，全城动身。')
  g.flow.fast = false; ui.skippable(false)
  const d0 = w.monument.anchors.drums[0]!, dx = Math.sign(d0.x) || 1
  g.shoot(dolly(shot(d0.x - dx * 7, d0.y + 2.4, d0.z - 6, d0.x, d0.y + 1.4, d0.z, 40), shot(d0.x - dx * 5, d0.y + 2, d0.z - 4.6, d0.x, d0.y + 1.5, d0.z, 38)), 40, 0)
  ui.task('长按，擂满一通鼓')
  const h = ui.hold('擂鼓')
  let p = 0, gap = 0
  g.ticker = dt => {
    p = Math.max(0, Math.min(1, p + (h.pressed ? dt / 2.4 : -dt * 0.6))); h.set(p)
    if (h.pressed && (gap -= dt) < 0) { gap = 0.46 - 0.26 * p; g.sound.drum(0.3 + p * 0.6); c.strike() }
  }
  await s.until(() => p >= 1)
  g.ticker = null; ui.hold(null); ui.task(null); g.sound.drum(1); c.strike(); ui.skippable(true)
  await s.wait(0.8)
  w.setFire(1); g.sound.fire(1); g.sound.horn('call'); c.signal(16); c.sing(7)
  const ch = w.monument.anchors.choir[w.monument.anchors.choir.length >> 1]!, side = Math.sign(ch.x) || 1
  g.shoot(dolly(shot(side * 14, ch.y + 8, ch.z - 26, side * 34, ch.y, ch.z, 44), shot(side * 6, ch.y + 12, ch.z - 38, side * 32, ch.y - 3, ch.z, 44)), 6)
  ui.say('传令队', '「各就各位，沿河列阵。」')
  await s.wait(3.6)
  ui.hush(); g.music('run')

  // 成阵：自台前向远处推开
  const wave = g.tween(s, 26, k => { f.fForm.value = k }, true)
  w.weather(SKY.morning, 26)
  g.shoot(dolly(shot(0, 306, -20, 0, 60, -800, 50), shot(0, 420, -120, 0, 0, -1300, 50)), 8)
  await s.wait(6.4)
  g.shoot(dolly(shot(150, 11, -2880, 40, 0, -2990, 44), shot(96, 5.5, -2925, -10, 1, -3030, 44)), 8)
  await s.wait(5.6)
  g.shoot(dolly(shot(-3900, 120, -1700, -1400, 0, -3300, 46), shot(-3700, 260, -2100, -1000, 0, -3400, 46)), 9)
  await s.wait(6.4)
  g.shoot(dolly(shot(0, 1500, -900, 0, 0, -2600, 46), shot(0, 2500, -1500, 0, 0, -3400, 48)), 12)
  await wave
  f.fForm.value = 1
  g.sound.drum(1); g.sound.cheer(1)
  await s.wait(1.6)

  // 巡览五处部件
  const zc = cellZ(CPU.v + CPU.h / 2), ram = 65536 * 225
  ui.hush()
  const tour: [string, string, string, ReturnType<typeof shot>, ReturnType<typeof shot>][] = [
    ['中军', '中央处理器', `${count(chip.gateCount)} 道门，${count(chip.soldiers)}人。控制、寄存、演算、堆栈、总线各占一片，每个站位都由真实的电路排定。`, shot(-560, 620, zc + 760, 80, 0, zc, 42), shot(-260, 700, zc + 620, 80, 0, zc, 42)],
    ['仓营', '内存，六万五千五百三十六个字', `左右八列营盘，${count(ram)}人。每人手里十五色旗，一个人顶得上四面双色旗。`, shot(cellX(RAM_U_RIGHT) - 160, 90, cellZ(RAM_V + 900) + 200, cellX(RAM_U_RIGHT) + 300, 0, cellZ(RAM_V + 1100), 44), shot(cellX(RAM_U_RIGHT) + 40, 130, cellZ(RAM_V + 900) + 160, cellX(RAM_U_RIGHT) + 460, 0, cellZ(RAM_V + 1100), 44)],
    ['驰道', '系统总线', '贯穿全阵的大道。近处看旗，远处靠马：骑手把数从一处营盘带到另一处。', shot(18, 4.4, cellZ(CPU.v) + 170, 0, 6, cellZ(CPU.v) + 700, 48), shot(18, 9, cellZ(CPU.v) + 90, 0, 6, cellZ(CPU.v) + 700, 48)],
    ['书吏', '外存', '阵尾坐着识字的人，把算出来的数一笔一笔抄下来。', shot(-60, 5, cellZ(DISK.v) + 26, 30, 0, cellZ(DISK.v + 50), 44), shot(10, 12, cellZ(DISK.v) + 34, 60, 0, cellZ(DISK.v + 90), 44)],
    ['旗幕', '二百五十六乘九十六', '离台最近的方阵。三十六人合成一个色点，从台上看就是一幅画。', shot(0, 420, 40, 0, 0, cellZ(DISPLAY.v + DISPLAY.h / 2), 50), shot(0, 700, -40, 0, 0, cellZ(DISPLAY.v + DISPLAY.h / 2), 50)],
  ]
  for (const [i, [name, sub, body, a, b]] of tour.entries()) {
    if (g.flow.fast) break
    if (name === '旗幕') { await s.of(g.loadGlyphs('万旗')); g.banner('万旗', 1) }
    ui.caption(name, sub, body); g.sound.bell(i * 2, 0.6)
    g.shoot(drift(a, b), 12)
    await s.wait(7.4)
  }
  ui.caption(null)
}

// ———— 三　试水 ————

export async function chapterTrial(g: Game, s: Scope, direct: boolean): Promise<void> {
  const w = g.world, ui = g.ui, k = g.conductor
  if (direct) { g.reset(true); w.weather(SKY.morning); w.setFire(1, true) }
  ui.clear(); ui.chapter(2); ui.skippable(true)
  await s.of(g.loadGlyphs('停旗可用'))
  g.shoot(S.reckoner, 12, direct ? 0 : 1.6)
  if (direct) await g.fadeIn(s, 1)
  await g.line(s, '阿筹', '先拿知道答案的题试一遍。每道门、每个字都过一次。')
  ui.hush(); g.flow.fast = false
  const job = g.compile('自检')
  if (!job) return
  g.sound.horn('call'); w.court.signal(6); g.music('run')
  await s.wait(1.6)
  k.pace = 'auto'; ui.setView(6); ui.views(true); ui.skippable(false)
  g.begin(job)
  await s.until(() => (k.rushing && g.machine.stats.instructions > job.estimate * 0.45) || k.state !== 'running')
  const spot = faultSpot(g)
  if (spot && k.state === 'running') { await relieve(g, s, spot); g.begin(job); k.pace = 'rush'; k.rushSeconds = 9; ui.setPace('rush') }
  await s.until(() => k.state !== 'running')
  ui.running(false); g.sound.bell(0, 0.9); g.sound.bell(4, 0.8, 0.3); g.sound.cheer(0.8)
  g.shoot(dolly(shot(0, 600, 60, 0, 0, -860, 48), shot(0, 740, -30, 0, 0, -860, 48)), 9, 1.6)
  await s.wait(2.4)
  g.banner('可用', 1)
  ui.say('阿筹', '答案全对上了。可以拿它算没有答案的题了。')
  await s.wait(3.4)
}

interface Spot { gates: [number, number, number]; bad: number; net: number; value: Bit }
const NAME: Partial<Record<Gate, string>> = { [Gate.AND]: '与门', [Gate.OR]: '或门', [Gate.XOR]: '异或门', [Gate.NAND]: '与非门', [Gate.NOR]: '或非门' }
const TRUTH: Partial<Record<Gate, (a: number, b: number) => number>> = { [Gate.AND]: (a, b) => a & b, [Gate.OR]: (a, b) => a | b, [Gate.XOR]: (a, b) => a ^ b, [Gate.NAND]: (a, b) => 1 - (a & b), [Gate.NOR]: (a, b) => 1 - (a | b) }
const HINT: Partial<Record<Gate, string>> = { [Gate.AND]: '两蓝才出蓝', [Gate.OR]: '一蓝就出蓝', [Gate.XOR]: '旗色不同出蓝', [Gate.NAND]: '两蓝才出黄', [Gate.NOR]: '一蓝就出黄' }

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

/** 试算中有人举错了旗，玩家循着旗色找出他 */
async function relieve(g: Game, s: Scope, spot: Spot): Promise<void> {
  const w = g.world, ui = g.ui, k = g.conductor, chip = w.chip
  k.seize(spot.net, spot.value)
  ui.running(false); ui.views(false); g.director.manual = false
  g.sound.horn('alarm'); g.music('night'); g.banner('停旗', 3)
  ui.say('旗官', '算出来的数和答案对不上，已经叫停。')
  g.shoot(dolly(shot(0, 760, -40, 0, 0, -860, 48), shot(0, 680, -90, 0, 0, -860, 46)), 6, 0.6)
  await s.wait(3)
  ui.say('阿筹', '倒着查回来，毛病就在这三道门里。你眼力好，下去看看。')
  const p = spot.gates.map(i => [g.gateAt(i, 0), g.gateAt(i, 1), g.gateAt(i, 2)] as const), mid = new Vector3()
  p.flat().forEach(v => mid.addScaledVector(v, 1 / 9))
  const span = Math.max(...p.flat().map(v => v.distanceTo(mid)))
  g.shoot(dolly(shot(mid.x + 60, 130, mid.z + 150, mid.x, 0, mid.z, 44), shot(mid.x + 1, 6 + span * 1.15, mid.z + 8 + span * 1.25, mid.x, 0.6, mid.z - span * 0.12, 44), t => 1 - Math.pow(1 - t, 3)), 4.4, 0)
  await s.wait(3.6)
  // 三道门的旗，正是此刻电路里的真实取值
  ui.task('三道门里有一人举错了旗。看清他面前两面旗，点出是谁')
  ui.say('', [...new Set(spot.gates.map(i => chip.gateType[i] as Gate))].map(t => `${NAME[t]}：${HINT[t]}`).join('　'))
  let pick = -1
  const words = ['甲', '乙', '丙']
  spot.gates.forEach((gate, i) => {
    for (const v of [p[i]![0], p[i]![1]]) ui.addTag('来旗', v.clone().setY(-0.1), undefined, 'below')
    ui.addTag(`${words[i]} · ${NAME[chip.gateType[gate] as Gate]}`, p[i]![2].clone().setY(2.95), () => { pick = i })
  })
  w.formation.uniforms.fLive.value = 1
  for (;;) {
    pick = -1
    await s.until(() => pick >= 0)
    if (pick === spot.bad) break
    const t = chip.gateType[spot.gates[pick]!] as Gate, v = g.machine.netValue, a = v[chip.gateIn0[spot.gates[pick]!]!]!, b = v[chip.gateIn1[spot.gates[pick]!]!]!
    g.sound.ui('error'); ui.say('阿筹', `他举得对。${NAME[t]}${HINT[t]}，来旗一${a ? '蓝' : '黄'}一${b ? '蓝' : '黄'}，正该举${TRUTH[t]!(a, b) ? '蓝' : '黄'}旗。`)
  }
  ui.clearTags(); ui.task(null); g.sound.bell(2, 0.8)
  await g.line(s, '旗手', '……从昨夜站到现在，胳膊抬不动了，我以为没人看得出来。')
  const ch = ui.choose([{ name: '换岗', note: '全阵每半个时辰轮换一次，让他先去睡一觉' }, { name: '加人复核', note: '要紧的门旁边再站一人，两人旗色不同就喊停' }])
  await s.until(() => ch.picked >= 0)
  ch.box.remove()
  if (ch.picked === 0) {
    await g.line(s, '陆衡', '早该如此。守堤也是这个规矩，人不歇，堤就要出事。', S.warden)
    await g.line(s, '阿筹', '轮换的次序我来排，不耽误算。', S.reckoner)
  } else {
    await g.line(s, '阿筹', '好办法。一个人会累，两个人同时错在一处就难了。', S.reckoner)
    await g.line(s, '沧君', '多出来的人从我的卫队里抽。', S.ruler)
  }
  g.machine.setStuck(null); w.formation.setNets(g.machine.syncGates(), k.clock, 0.8)
  ui.say('阿筹', '从头再试。'); g.sound.drum(0.9); g.music('run'); ui.views(true)
  g.shoot(S.tower, 6, 1)
  await s.wait(1.6)
  ui.hush()
}

// ———— 四　下令 ————

/** 算阵待命，玩家自由写令书 */
export async function ready(g: Game, s: Scope, enter: boolean): Promise<void> {
  const w = g.world, ui = g.ui, first = g.issued === 0
  if (enter && g.conductor.state !== 'done') { g.reset(true); w.setFire(1, true); w.weather(SKY.morning) }
  if (enter) { ui.clear(); ui.chapter(3) }
  ui.running(false); ui.compose(true); ui.views(true); ui.setView(0); g.music('command')
  if (enter || !g.director.manual) g.view(0)
  g.open = true
  if (w.stage.pipeline.fade > 0) await g.fadeIn(s, 1)
  if (first) {
    ui.say('阿筹', '写一道令书，或者挑一支竹简。练熟了，就让它「推演洪峰」。')
    await s.wait(7); ui.hush()
  }
  await s.until(() => false)
}

// ———— 五　洪峰 ————

/** 推演程序输出的最后五个数是开闸次序（闸号 1–5） */
export function sluiceOrder(out: ArrayLike<number>): number[] {
  const last = Array.from(out).slice(-5).map(n => n - 1)
  if (new Set(last).size !== 5 || last.some(n => n < 0 || n > 4)) throw new Error('推演结果里没有完整的开闸次序')
  return last
}

export async function finale(g: Game, s: Scope, order: readonly number[]): Promise<void> {
  const w = g.world, ui = g.ui, f = w.formation.uniforms, river = w.river, u = river.uniforms, word = '一二三四五'
  ui.clear(); ui.chapter(4); ui.skippable(true); g.flow.fast = false
  await g.fadeOut(s, 0.5)
  g.conductor.stop(); g.machine.setStuck(null); g.director.manual = false; river.reset()
  w.weather(SKY.storm); w.setFire(1, true); g.music('night'); u.rLevel.value = 0.55; u.rLamp.value = 1
  const over = (i: number, dx: number, y: number, dz: number, fov = 44) => { const p = river.sluice(i); return shot(p.x + dx, y, p.z + dz, p.x + 20, 6, p.z, fov) }
  g.shoot(dolly(over(1, 330, 60, 620), over(1, 250, 34, 420)), 16)
  await g.fadeIn(s, 1.2)
  // 闪电：先亮后雷，间隔不定
  let bolt = 2.5, glow = 0
  g.ticker = dt => {
    if (w.sky.rain > 0.5 && (bolt -= dt) < 0) { bolt = 5 + Math.random() * 7; glow = 1; g.sound.drum(0.35) }
    glow = Math.max(0, glow - dt * 2.6); w.stage.pipeline.flash = glow * glow * 0.1 * (0.7 + 0.3 * Math.sin(glow * 40))
    g.sound.rumble(0.15 + u.rLevel.value * 0.6)
  }
  // 选闸的机位：横屏从阵上横看，竖屏顺着河道纵看，五座闸都在画面里
  const tall = innerWidth < innerHeight
  const gates5 = () => (tall ? dolly(shot(-3560, 1500, 900, -4330, 0, -2700, 44), shot(-3600, 1420, 760, -4330, 0, -2750, 44)) : dolly(shot(-1600, 1450, -3400, -4300, 0, -3400, 60), shot(-1750, 1370, -3400, -4300, 0, -3400, 60)))
  void g.tween(s, 26, k => { u.rLevel.value = Math.max(u.rLevel.value, 0.55 + 0.35 * k) }, false).catch(() => {})
  await g.line(s, '', '第三日夜里，三条支流的水头前后脚到了。')
  await g.line(s, '陆衡', '水尺一刻钟涨一格，离堤顶还有四尺。', S.warden)
  await g.line(s, '阿筹', `次序算出来了：${order.map(i => word[i]).join('、')}。照着开，一座都不能抢。`, S.reckoner)
  ui.skippable(false); g.flow.fast = false

  // 玩家按次序开闸
  g.shoot(gates5(), 600, 1.2)
  let pick = -1
  for (const [n, want] of order.entries()) {
    ui.clearTags()
    SLUICE_Z.forEach((_, i) => { if (!order.slice(0, n).includes(i)) ui.addTag(`${word[i]}号闸`, river.sluice(i).setY(34), () => { pick = i }) })
    ui.task(`开闸次序 ${order.map((i, k) => (k < n ? `${word[i]}✓` : word[i])).join(' → ')}：点选下一座`)
    for (;;) {
      pick = -1
      await s.until(() => pick >= 0)
      if (pick === want) break
      g.sound.ui('error'); ui.say('阿筹', `现在开${word[pick]}号，两股水头会在下游撞上。先开${word[want]}号。`)
    }
    ui.clearTags(); ui.hush(); river.open(want); g.sound.horn('answer'); g.sound.drum(0.8)
    g.shoot(dolly(over(want, -170, 26, 120, 46), over(want, -120, 15, 62, 46)), 7, 0)
    const from = u.rLevel.value
    void g.tween(s, 5, k => { u.rLevel.value = from - 0.085 * k }, false).catch(() => {})
    await s.wait(4.4, false)
    if (n < 4) g.shoot(gates5(), 600, 0.8)
  }
  ui.task(null); ui.skippable(true)
  g.shoot(dolly(shot(-3300, 420, -900, -4500, 0, -2600, 48), shot(-3400, 300, -1500, -4500, 0, -3200, 48)), 12, 0.8)
  ui.say('', '五座闸全开。洪峰贴着堤顶过去，一尺没有多，一尺没有少。')
  await s.wait(5.4)

  // 天亮，水归槽
  const high = u.rLevel.value
  void g.tween(s, 16, k => { u.rLevel.value = high + (0.34 - high) * k; u.rLamp.value = 1 - k }, false).catch(() => {})
  w.weather({ ...SKY.dawn, el: 0.03, az: 1.02, clouds: 0.6, torch: 0.5 }, 7)
  await s.wait(6)
  w.weather({ ...SKY.morning, el: 0.16 }, 10); g.music('result')
  await g.line(s, '陆衡', '水尺退了两格。下游三县，一户没淹。', S.warden)
  await g.line(s, '沧君', '传令，收旗。都回家吃饭。', S.ruler)
  g.sound.horn('answer'); g.sound.cheer(1); w.court.signal(6)
  void g.tween(s, 5, k => { f.fLive.value = 1 - k }, false).catch(() => {})
  g.shoot(dolly(shot(120, 8, cellZ(CPU.v + 300), 0, 2, cellZ(CPU.v + 420), 46), shot(60, 60, cellZ(CPU.v + 220), 0, 0, cellZ(CPU.v + 520), 46)), 9)
  await s.wait(7)
  await g.line(s, '阿筹', '令官，明年汛期还来吗？我想把阵再排得小一点。', S.reckoner)
  g.shoot(dolly(shot(-900, 700, -300, -2600, 0, -3000, 48), shot(-400, 1700, 400, -1900, 0, -3300, 48)), 24, 1)
  await s.wait(5)
  g.ticker = null; w.stage.pipeline.flash = 0; g.music('end')
  ui.ending(['衍河退回河槽，五座闸依次落下。', '一城的人各自回家，旗插在门口晾着。', '算阵的图纸收在望河台里，等下一个汛期。'], () => g.chapter(0), () => g.chapter(3))
  g.issued = Math.max(g.issued, 1)
  await s.until(() => false)
}
