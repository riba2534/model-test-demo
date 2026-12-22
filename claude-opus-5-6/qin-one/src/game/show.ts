import { MathUtils, Vector3 } from 'three'
import { FB_ADDR } from '../sim/types.ts'
import { BANK_PITCH, DISK, DISPLAY, FB_H, FB_W, PIXEL_CELLS, RAM_U_LEFT, RAM_V, cellX, cellZ } from '../world/board.ts'
import type { Column } from '../world/cavalry.ts'
import { OVERTURE } from './conductor.ts'
import { dolly, drift, fly, shot, type ShotFn } from './director.ts'
import type { Scope } from './flow.ts'
import type { Game } from './game.ts'
import { march, syzygy } from './story.ts'
import { SKY } from './world.ts'

/** 一个场面：点了就演，镜头全程编排好，计算照样是真算 */
export interface Show { name: string; line: string; play(g: Game, s: Scope): Promise<string> }

const ZD = cellZ(DISPLAY.v + DISPLAY.h / 2)
/** 切到一个镜头，停 seconds 秒。note 为随镜头换上的字幕 */
async function cut(g: Game, s: Scope, fn: ShotFn, seconds: number, note = ''): Promise<void> { g.film(fn, seconds + 0.6); if (note) g.ui.say('', note); await s.wait(seconds) }
/** 同一个镜头一直拍到条件满足，最短 least 秒 */
async function hold(g: Game, s: Scope, fn: ShotFn, seconds: number, least: number, ready: () => boolean, note = ''): Promise<void> { g.film(fn, seconds); if (note) g.ui.say('', note); await s.wait(least, false); await s.until(ready) }

/** 迎着马队退行：先见烟尘，再见人马从两侧掠过 */
function charge(c: Column, side: number): ShotFn {
  return (t, k, o) => {
    const ahead = 25 - 52 * k, z = c.z + c.dir * ahead
    o.pos.set(side * (13 + 9 * k), 1.5 + 4.2 * k + 0.12 * Math.sin(t * 7), z); o.look.set(side * -2 * (1 - k), 3.6 - 1.4 * k, z - c.dir * (30 - 4 * k)); o.fov = 40 + 8 * k
  }
}

/** 显示阵列正在落笔的那一行离塔多远。自上而下绘制的画面里，它由远及近推进 */
function pen(g: Game): () => number {
  let row = 0
  return () => {
    const ram = g.machine.ram
    for (let r = Math.min(FB_H - 1, row + 6); r > row; r--) { let hit = false; for (let i = 0; i < 32 && !hit; i++) hit = ram[FB_ADDR + r * 32 + i] !== 0; if (hit) { row = r; break } }
    return cellZ(DISPLAY.v + (FB_H - row) * PIXEL_CELLS)
  }
}

/** 旗阵上此刻亮格最密的一处 */
function busiest(g: Game): Vector3 {
  const ram = g.machine.ram, W = 4, H = 16
  let best = -1, bx = 0, by = 0
  for (let y = 8; y + H <= FB_H - 8; y += 4) for (let x = 2; x + W <= FB_W / 8 - 2; x++) {
    let n = 0
    for (let r = y; r < y + H; r++) for (let i = x; i < x + W; i++) { let w = ram[FB_ADDR + r * (FB_W / 8) + i]!; for (; w; w >>>= 4) if (w & 15) n++ }
    if (n > best) { best = n; bx = x + W / 2; by = y + H / 2 }
  }
  return new Vector3(cellX(DISPLAY.u + bx * 8 * PIXEL_CELLS), 0, cellZ(DISPLAY.v + (FB_H - by) * PIXEL_CELLS))
}

/** 塔后高处：鼎火与仪仗在前，整幅旗阵在下。画面越窄退得越高，保证旗阵左右都在画内 */
const high = fly([[26, 380, 90], [6, 460, 160], [0, 520, 230]], [[0, 0, ZD + 40], [0, 0, ZD], [0, 0, ZD]], 50)
export const crown: ShotFn = (t, k, o) => {
  high(t, k, o)
  const f = 1.6 * innerHeight / innerWidth
  if (f > 1) { o.pos.y *= 1 + (f - 1) * 1.3; o.pos.z += (f - 1) * 180; o.fov = Math.min(62, 50 * f) }
}

function start(g: Game, edict: string, seconds: number, overture: readonly number[]): () => boolean {
  const job = g.compile(edict)
  if (!job) throw new Error(`场面里的诏令「${edict}」没有通过`)
  g.conductor.overture = overture; g.begin(job); g.conductor.rushSeconds = seconds
  return () => g.conductor.state !== 'running'
}
const answer = (g: Game): string => g.conductor.job!.readout(g.machine.output)

export const SHOWS: readonly Show[] = [
  {
    name: '列阵', line: '大军列成计算机',
    async play(g, s) {
      const w = g.world, c = w.court
      g.reset(false); w.weather({ ...SKY.dawn, el: 0.05, torch: 0.5, stars: 0, haze: 1.1 }); w.setFire(1, true)
      const font = g.loadGlyphs('秦一号')
      c.pose(c.emperor, { raiseR: 1.05 }, 9); g.sound.sword(); g.music('command'); g.ui.say('始皇', '「成计算机队列！」')
      await cut(g, s, dolly(shot(3.4, 301.5, -15.8, 0, 302.5, -8.5, 34), shot(2.2, 301.1, -13.2, 0, 303, -8.5, 38)), 2.4)
      const a = w.monument.anchors, ch = a.choir[a.choir.length >> 1]!, side = Math.sign(ch.x) || 1
      c.signal(20); c.sing(7); g.sound.horn('call'); g.sound.chorus(['cheng', 'ji', 'suan', 'ji', 'dui', 'lie'], { size: 1 })
      g.ui.say('合唱', '「成——计算机——队列——」')
      await cut(g, s, dolly(shot(side * 14, ch.y + 8, ch.z - 26, side * 34, ch.y, ch.z, 44), shot(side * 4, ch.y + 13, ch.z - 42, side * 32, ch.y - 3, ch.z, 44)), 3.6)
      g.ui.hush(); g.music('run')
      await march(g, s, ['千军万马一齐移步。', '三名兵卒站成一道门。', '六千多道门，按图纸各就各位。', '中军五色，是控制、寄存、演算、堆栈与总线。', '两翼为内存，近塔处的旗阵用来显示。'])
      await s.of(font); g.banner('秦一号', 3); g.sound.bell(0, 0.9); g.sound.cheer(1)
      g.film(crown, 9); await s.wait(5)
      return '全军就位。这台计算机，叫「秦一号」。'
    },
  },
  {
    name: '万旗', line: '六千道门算圆周率',
    async play(g, s) {
      const w = g.world
      g.reset(true); w.weather({ ...SKY.morning, el: 0.13, haze: 0.85 }); w.setFire(1, true); g.music('run')
      const done = start(g, '求圆周率', 25, [4.2, 1.2, 1.2])
      g.sound.horn('call')
      // 从一名兵卒的肩头升起，直到看见整座中军
      await cut(g, s, fly([[330, 2.3, -3560], [322, 2.5, -3568], [312, 3.2, -3580]], [[318, 1.9, -3580], [306, 2, -3592], [290, 2, -3606]], 44), 3.2, '每名兵卒只看两面旗，举一面旗。')
      await cut(g, s, fly([[312, 3.2, -3580], [330, 14, -3540], [380, 58, -3440], [430, 128, -3300]], [[290, 2, -3606], [270, 1, -3620], [200, 0, -3640], [90, 0, -3620]], 46, 50), 7.4, '中军的演算军，旗语一浪推着一浪。')
      await cut(g, s, fly([[-60, 13, -4060], [-40, 17, -3760], [-10, 15, -3420], [0, 20, -3080]], [[-30, 5, -3900], [0, 6, -3560], [0, 12, -3150], [0, 34, -2600]], 54), 6.6, '旗号沿总线，从一个军团传到下一个军团。')
      const col = w.cavalry.charge(-2360, 1, 9); g.sound.horn('answer')
      await cut(g, s, charge(col, 1), 5.4, '轻骑往来驰道，把数从内存取来，再送回去。')
      await cut(g, s, fly([[-560, 7, -2900], [-470, 9, -2990], [-380, 24, -3100]], [[-420, 1, -3020], [-330, 1, -3110], [-200, 0, -3260]], 48), 4.6, '左翼虎贲军是寄存器，记着正在用的数。')
      await hold(g, s, fly([[-520, 26, -470], [-260, 90, -400], [0, 330, -60], [0, 520, 230]], [[-120, 0, -820], [-60, 0, -840], [0, 0, ZD], [0, 0, ZD]], 50), 9, 7, done, '每算出一位，近塔的旗阵就举出一位。')
      return answer(g)
    },
  },
  {
    name: '分形', line: '举旗拼出曼德博集',
    async play(g, s) {
      const w = g.world, at = pen(g)
      g.reset(true); w.weather({ ...SKY.day, el: 0.34, az: 0.75, haze: 0.75 }); w.setFire(1, true); g.music('run')
      const done = start(g, '曼德博', 27, OVERTURE.none)
      const c = w.court, m = c.officer
      c.signal(3); g.sound.horn('call'); g.sound.drum(0.7)
      await cut(g, s, dolly(shot(m.x - 2.6, m.y + 1.9, m.z - 4.6, m.x, m.y + 1.75, m.z, 38), shot(m.x - 1.5, m.y + 2.1, m.z - 4.2, m.x, m.y + 1.8, m.z, 38)), 1.8, '诏令：描出曼德博集。')
      await cut(g, s, fly([[0, 250, -330], [60, 150, -560], [160, 60, -900]], [[0, 0, -900], [60, 0, -1080], [180, 0, -1130]], 50), 4, '近塔这片旗阵，八十八万人，专管出图。')
      // 贴着正在落笔的那一行走，两段路线都沿着彩带，避开大片黑旗
      let z = at(), last = 0
      const follow = (x0: number, x1: number, y0: number, y1: number, back: number): ShotFn => (t, k, o) => {
        z += (at() - z) * (1 - Math.exp(-Math.max(0, t - last) * 3)); last = t
        const x = x0 + (x1 - x0) * k, y = y0 + (y1 - y0) * k
        o.pos.set(x, y, z + back); o.look.set(x + (x1 - x0) * 0.09, 0, z - 20 - y * 0.6); o.fov = 50
      }
      await cut(g, s, follow(328, 140, 5, 13, 7), 6.4, '三十六人举同一色旗，拼成图上一个点。')
      await cut(g, s, fly([[420, 34, -3950], [330, 26, -3700], [180, 30, -3400]], [[260, 0, -3700], [160, 0, -3440], [40, 0, -3100]], 50), 4.4, '每个点的颜色，都由中军一遍遍迭代算出。')
      last = 0
      await cut(g, s, follow(-562, -300, 14, 40, 16), 5.6)
      await hold(g, s, crown, 12, 5, done, '从塔顶看下去，图才成形。')
      return answer(g)
    },
  },
  {
    name: '生灭', line: '长夜里的生命游戏',
    async play(g, s) {
      const w = g.world
      g.reset(true); w.weather({ ...SKY.night, el: -0.16, stars: 0.9, haze: 0.8, torch: 1 }); w.setFire(1, true); g.music('night')
      const done = start(g, '生命', 30, OVERTURE.none)
      await cut(g, s, fly([[19, 303.6, 6], [14, 306, 2], [4, 318, -8]], [[-4, 301, -30], [-6, 290, -90], [0, 120, -520]], 46), 4.6, '夜里不收兵。旗阵脚下点灯，灯光透过旗面。')
      let q = busiest(g)
      await cut(g, s, fly([[q.x - 210, 130, q.z + 230], [q.x - 90, 84, q.z + 150], [q.x + 40, 58, q.z + 96]], [[q.x - 60, 0, q.z - 20], [q.x - 20, 0, q.z - 20], [q.x + 10, 0, q.z - 16]], 48), 6, '一格亮着是活，一格暗着是死。')
      q = busiest(g)
      await cut(g, s, fly([[q.x + 74, 20, q.z + 50], [q.x + 48, 30, q.z + 62], [q.x + 14, 52, q.z + 84]], [[q.x + 10, 0, q.z - 12], [q.x, 0, q.z - 16], [q.x - 10, 0, q.z - 24]], 52), 4.8, '生死只看周围八格，由中军逐格数出来。')
      await cut(g, s, fly([[-150, 26, -1190], [-90, 34, -1176], [-30, 52, -1160]], [[-20, 44, -400], [-10, 50, -400], [0, 60, -400]], 50), 5.8)
      await hold(g, s, crown, 12, 6, done, '塔上的人，看它一代代演化。')
      return answer(g)
    },
  },
  {
    name: '三日', line: '推演三颗太阳',
    async play(g, s) {
      const w = g.world, xl = cellX(RAM_U_LEFT + 3 * BANK_PITCH + 200), z0 = cellZ(RAM_V), zk = cellZ(DISK.v)
      g.reset(true); w.weather(SKY.dusk); w.setFire(1, true); g.music('night')
      await s.of(g.loadGlyphs('推演三日'))
      const done = start(g, '推演三日', 40, OVERTURE.none)
      const col = w.cavalry.charge(-1880, -1, 10)
      await cut(g, s, charge(col, -1), 5.2, '诏令：推演三颗太阳今后的轨道。')
      await cut(g, s, fly([[-600, 40, -2840], [-430, 34, -3040], [-180, 40, -3300]], [[-380, 0, -3080], [-160, 0, -3300], [100, 0, -3600]], 50), 6.6, '中军按引力，一步一步往前推。')
      await cut(g, s, fly([[0, 5.2, -700], [0, 6, -760], [0, 9, -840]], [[0, 60, 0], [0, 74, 0], [0, 86, 0]], 58, 54), 5.6, '昼夜更替，风雪来去，计算不停。')
      await cut(g, s, fly([[xl - 60, 9, z0 + 26], [xl, 13, z0 - 60], [xl + 90, 30, z0 - 190]], [[xl + 10, 0, z0 - 40], [xl + 80, 0, z0 - 140], [xl + 190, 0, z0 - 330]], 50), 6, '内存各营记着太阳的位置与速度。')
      await cut(g, s, fly([[-150, 2.3, zk + 7], [-138, 2.7, zk + 6], [-126, 3.6, zk + 6]], [[-143, 0.9, zk - 4], [-130, 0.9, zk - 5], [-114, 0.8, zk - 8]], 44), 4.4, '文吏落笔，把结果刻上竹简。')
      await hold(g, s, crown, 16, 7, done, '旗阵上，三颗太阳的轨道一笔笔画出来。')
      w.weather({ ...SKY.dawn, el: 0.03 }, 3); g.sound.cheer(0.6)
      return answer(g)
    },
  },
  {
    name: '升空', line: '引力提起大军',
    async play(g, s) {
      const w = g.world
      g.reset(true); w.weather({ ...SKY.morning, el: 0.4, az: 0.12 }); w.setFire(1, true)
      await syzygy(g, s, true)
      return '三颗太阳连成一线，大地上只留下一台计算机的印子。'
    },
  },
]

/** 落幕后仍缓缓环绕，不让画面停死 */
export function orbit(g: Game): void {
  const c = g.world.stage.camera, p = c.position.clone(), d = c.getWorldDirection(new Vector3()), t = p.y / Math.max(0.05, -d.y), l = p.clone().addScaledVector(d, MathUtils.clamp(t, 40, 6000)), fov = c.fov
  g.film(drift({ pos: p, look: l, fov }, { pos: p.clone().add(new Vector3(p.y * 0.35, p.y * 0.12, 0)), look: l, fov }), 90)
}
