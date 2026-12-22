import { IS_MAC } from '../input.ts'
import { CARS, PAINTS } from '../game/cars.ts'
import { formatTime } from '../game/math.ts'
import type { Difficulty, Mode, Race } from '../game/race.ts'
import type { Track } from '../game/track.ts'
import { TRACKS } from '../game/tracks.ts'
import { LEVELS, MAX_ENERGY, type Vehicle } from '../game/vehicle.ts'
import { QUALITY, type Quality } from '../render/pipeline.ts'

export interface Profile {
  spec: number
  paint: number
  track: number
  mode: Mode
  difficulty: Difficulty
  quality: Quality['id'] | null
  music: number
  sfx: number
  shake: boolean
  /** 赛道 id → 最快单圈 / 最好总时间 */
  best: Record<string, { lap?: number; total?: number }>
  seenHelp: boolean
}

export interface UiHandlers {
  start(): void
  resume(): void
  restart(): void
  quit(): void
  pause(): void
  change(key: 'spec' | 'paint' | 'track' | 'mode' | 'difficulty' | 'quality' | 'volume' | 'shake'): void
  sound(kind: 'click' | 'hover'): void
}

const LEVEL_CSS = ['#fff', '#38e1ff', '#ff3fa4', '#ffc93a']
const ARC = (r: number, a0: number, a1: number, cx = 126, cy = 106) => {
  const p = (a: number) => `${(cx + Math.cos(a) * r).toFixed(1)} ${(cy + Math.sin(a) * r).toFixed(1)}`
  return `M${p(a0)}A${r} ${r} 0 ${a1 - a0 > Math.PI ? 1 : 0} 1 ${p(a1)}`
}

export class Ui {
  readonly root: HTMLElement
  private readonly profile: Profile
  private readonly on: UiHandlers
  private readonly maps: { path: string; box: string }[]
  private readonly el: Record<string, HTMLElement> = {}
  private dots: SVGCircleElement[] = []
  private boardAt = 0
  private msgPriority = 0
  private msgUntil = 0

  constructor(root: HTMLElement, profile: Profile, tracks: Track[], on: UiHandlers) {
    this.root = root; this.profile = profile; this.on = on
    this.maps = tracks.map((t) => {
      let d = '', x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9
      for (let i = 0; i < t.n; i += 14) { d += `${i ? 'L' : 'M'}${t.px[i].toFixed(0)} ${t.pz[i].toFixed(0)}`; x0 = Math.min(x0, t.px[i]); x1 = Math.max(x1, t.px[i]); z0 = Math.min(z0, t.pz[i]); z1 = Math.max(z1, t.pz[i]) }
      return { path: `${d}Z`, box: `${x0 - 40} ${z0 - 40} ${x1 - x0 + 80} ${z1 - z0 + 80}` }
    })
    root.innerHTML = this.html()
    for (const e of root.querySelectorAll<HTMLElement>('[id]')) this.el[e.id] = e
    this.wire()
    this.refresh()
  }

  private html() {
    const cells = [0, 1, 2].map((i) => { const a = 2.55 + i * 1.02; return `<path class="cell-bg" d="${ARC(100, a, a + 0.94)}" stroke-width="9"/><path class="cell" id="cell${i}" d="${ARC(100, a, a + 0.94)}" stroke-width="9" pathLength="1" stroke-dasharray="0 2"/>` }).join('')
    return `
<section id="load" class="screen on"><h1>霓虹季风</h1><div class="track"><div class="bar" id="bar"></div></div><p id="loadmsg">正在给城市通电</p></section>
<section id="menu" class="screen">
  <div class="col left">
    <h1 class="logo">霓虹季风<small>NEON MONSOON</small></h1>
    <div class="seg" id="modes"><button data-mode="race">街头赛</button><button data-mode="trial">计时赛</button></div>
    <div class="tracks">${TRACKS.map((t, i) => `<button class="tcard" data-track="${i}" style="--c:${t.theme.accent}"><svg viewBox="${this.maps[i].box}" aria-hidden="true"><path d="${this.maps[i].path}"/></svg><div><b>${t.name}</b><span>${t.laps} 圈</span></div><div class="rec"><i aria-label="难度 ${t.stars} 星">${'◆'.repeat(t.stars)}</i><span data-rec="${t.id}"></span></div></button>`).join('')}</div>
    <p class="tdesc" id="tdesc"></p>
    <div class="seg sm" id="diffs"><button data-diff="easy">轻松</button><button data-diff="normal">标准</button><button data-diff="hard">硬核</button></div>
    <button class="go" id="go"><span>发车</span><kbd>Enter</kbd></button>
  </div>
  <div class="mid"></div>
  <div class="col right">
    <div class="top"><button id="bhelp">玩法</button><button id="bset">设置</button></div>
    <div class="carbox">
      <div class="name"><button class="arrow" id="prev" aria-label="上一台车"><svg viewBox="0 0 20 20"><path d="M13 3L6 10l7 7"/></svg></button><h2 id="cname"></h2><button class="arrow" id="next" aria-label="下一台车"><svg viewBox="0 0 20 20"><path d="M7 3l7 7-7 7"/></svg></button></div>
      <p id="cdesc"></p>
      ${[['极速', 'speed'], ['加速', 'accel'], ['漂移', 'drift'], ['超频', 'boost']].map(([n, k]) => `<div class="stat">${n}<i data-stat="${k}"></i></div>`).join('')}
      <div class="paints">${PAINTS.map((p, i) => `<button data-paint="${i}" style="--b:${p.base};--f:${p.flake}" aria-label="${p.name}" title="${p.name}"></button>`).join('')}</div>
    </div>
  </div>
</section>
<section id="hud" class="screen">
  <div class="pos"><span id="pos">1</span><small id="posn">/8</small></div>
  <div class="lapbox"><div id="lap"></div><span id="best"></span></div>
  <div class="board" id="board"></div>
  <div class="clock" id="clock"></div>
  <svg class="map" id="map"><path class="o"/><path class="i"/><g></g></svg>
  <button class="pbtn" id="pbtn" aria-label="暂停"></button>
  <div class="gauge"><svg viewBox="0 0 236 190" fill="none"><path class="arc-bg" d="${ARC(84, 2.55, 5.55)}" stroke-width="13"/><path class="arc" id="arc" d="${ARC(84, 2.55, 5.55)}" stroke-width="13" pathLength="1" stroke-dasharray="0 2"/>${cells}</svg><div class="spd" id="spd">0</div><div class="unit">KM/H</div></div>
  <div class="sync" id="sync"><svg viewBox="0 0 120 120"><circle class="win" id="win" cx="60" cy="60" r="34"/><circle class="chg" id="chg" cx="60" cy="60" r="34" pathLength="1" stroke-dasharray="0 2"/><circle class="ring" id="ring" cx="60" cy="60" r="34"/></svg><b id="lv"></b></div>
  <div class="tip" id="tip"></div>
  <div class="msg" id="msg"></div><div class="count" id="count"></div><div class="wrong" id="wrong">逆行</div>
  <div class="touch" id="touch"><div class="l" data-act="left"><svg viewBox="0 0 20 20"><path d="M13 3L6 10l7 7"/></svg></div><div class="r" data-act="right"><svg viewBox="0 0 20 20"><path d="M7 3l7 7-7 7"/></svg></div><div class="d" data-act="drift">漂移</div><div class="b" data-act="boost">超频</div><div class="s" data-act="down">刹车</div></div>
</section>
<section id="pause" class="screen sheet"><div class="hit"><h2>暂停</h2><div class="acts"><button class="pri" id="presume">继续</button><button id="prestart">重新开始</button><button id="pset">设置</button><button id="pquit">返回</button></div></div></section>
<section id="result" class="screen sheet"><div class="hit"><div class="rank"><strong id="rtitle"></strong><p id="rtime"></p></div><div class="res" id="rlist"></div><div class="acts"><button class="pri" id="again">再来一局</button><button id="rquit">返回</button></div></div></section>
<section id="settings" class="screen sheet"><div class="hit"><h2>设置</h2>
  <div class="row"><span>画质</span><div class="seg sm" id="quals" style="margin:0">${Object.values(QUALITY).map((q) => `<button data-q="${q.id}">${q.label}</button>`).join('')}</div></div>
  <div class="row"><label for="vmusic">音乐</label><input id="vmusic" type="range" min="0" max="1" step="0.05"></div>
  <div class="row"><label for="vsfx">音效</label><input id="vsfx" type="range" min="0" max="1" step="0.05"></div>
  <div class="row"><span>镜头震动</span><div class="seg sm" id="shakes" style="margin:0"><button data-shake="1">开</button><button data-shake="0">关</button></div></div>
  <div class="acts"><button class="pri" data-close>完成</button></div></div></section>
<section id="help" class="screen sheet"><div class="hit"><h2>玩法</h2>
  <ul class="how"><li><b>漂移蓄电</b>　过弯时按住漂移并打方向，底盘灯会从青、品红变到金，共三档。</li><li><b>踩拍松手</b>　屏幕下方的白环缩到圆圈上就是鼓点。踩着鼓点松开漂移，推力更大，还能连击。</li><li><b>超频</b>　漂移、尾流、腾空都会充能，满一格就能超频冲刺，最多存三格。</li><li><b>雨夜路面</b>　压过积水会更滑，但蓄电快六成。风暴门带电时穿过，直接得一格。</li></ul>
  <div class="keys"><span><kbd>↑</kbd><kbd>↓</kbd></span><span>油门、刹车</span><span><kbd>←</kbd><kbd>→</kbd></span><span>转向</span><span><kbd>Shift</kbd> 加方向</span><span>漂移</span><span>${IS_MAC ? '<kbd>空格</kbd>' : '<kbd>Ctrl</kbd> 或 <kbd>空格</kbd>'}</span><span>超频</span><span><kbd>R</kbd> <kbd>F9</kbd></span><span>复位、后视</span><span><kbd>C</kbd> <kbd>F7</kbd> <kbd>Esc</kbd></span><span>切换视角、全屏、暂停</span><p>${IS_MAC ? '也可以用 <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> 驾驶。Mac 上 <kbd>Ctrl</kbd> 加方向键会切换桌面，所以超频用空格。' : '也可以用 <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> 驾驶，这时请按空格超频：<kbd>Ctrl</kbd><kbd>W</kbd> 会被浏览器当成关闭标签页。'}</p></div>
  <div class="acts"><button class="pri" data-close>知道了</button></div></div></section>`
  }

  private wire() {
    const { profile: p, on, el, root } = this
    // 鼠标点完就释放焦点，否则接着按回车会再次触发这个按钮而不是发车；键盘触发时 detail 为 0，焦点保留
    const click = (e: Element | null, f: () => void) => e?.addEventListener('click', (ev) => {
      if ((ev as MouseEvent).detail > 0) (e as HTMLElement).blur()
      on.sound('click'); f()
    })
    const pick = (sel: string, attr: string, f: (v: string) => void) => { for (const b of root.querySelectorAll<HTMLElement>(sel)) click(b, () => { f(b.dataset[attr]!); this.refresh() }) }
    pick('[data-mode]', 'mode', (v) => { p.mode = v as Mode; on.change('mode') })
    pick('[data-track]', 'track', (v) => { if (p.track !== Number(v)) { p.track = Number(v); on.change('track') } })
    pick('[data-diff]', 'diff', (v) => { p.difficulty = v as Difficulty; on.change('difficulty') })
    pick('[data-paint]', 'paint', (v) => { p.paint = Number(v); on.change('paint') })
    pick('[data-q]', 'q', (v) => { p.quality = v as Quality['id']; on.change('quality') })
    pick('[data-shake]', 'shake', (v) => { p.shake = v === '1'; on.change('shake') })
    const car = (d: number) => { p.spec = (p.spec + d + CARS.length) % CARS.length; on.change('spec'); this.refresh() }
    click(el.prev, () => car(-1)); click(el.next, () => car(1))
    click(el.go, () => on.start())
    click(el.bhelp, () => this.open('help')); click(el.bset, () => this.open('settings')); click(el.pset, () => this.open('settings'))
    click(el.presume, () => on.resume()); click(el.prestart, () => on.restart()); click(el.pquit, () => on.quit())
    click(el.again, () => on.restart()); click(el.rquit, () => on.quit()); click(el.pbtn, () => on.pause())
    for (const b of root.querySelectorAll('[data-close]')) click(b, () => this.closeSheets())
    for (const k of ['music', 'sfx'] as const) {
      const i = el[`v${k}`] as HTMLInputElement
      i.value = String(p[k])
      i.addEventListener('input', () => { p[k] = Number(i.value); on.change('volume') })
    }
    root.addEventListener('pointerover', (e) => { if ((e.target as Element).closest?.('button')) on.sound('hover') })
  }

  open(id: string) { this.el[id].classList.add('on'); this.el[id].querySelector<HTMLElement>('.pri')?.focus({ preventScroll: true }) }
  closeSheets() {
    for (const e of [this.el.settings, this.el.help]) {
      if (e.contains(document.activeElement)) (document.activeElement as HTMLElement).blur()
      e.classList.remove('on')
    }
  }
  get sheetOpen() { return this.el.settings.classList.contains('on') || this.el.help.classList.contains('on') }

  show(...ids: string[]) {
    for (const s of this.root.querySelectorAll('.screen')) s.classList.toggle('on', ids.includes(s.id))
    if (ids.includes('menu')) this.refresh()
    const first = ids.at(-1)
    if (first === 'pause' || first === 'result') this.el[first].querySelector<HTMLElement>('.pri')?.focus({ preventScroll: true })
    else (document.activeElement as HTMLElement | null)?.blur?.()
  }

  loading(k: number, text?: string) { this.el.bar.style.width = `${Math.round(k * 100)}%`; if (text) this.el.loadmsg.textContent = text }

  refresh() {
    const { profile: p, el, root } = this
    const mark = (sel: string, attr: string, v: string) => { for (const b of root.querySelectorAll<HTMLElement>(sel)) b.setAttribute('aria-pressed', String(b.dataset[attr] === v)) }
    mark('[data-mode]', 'mode', p.mode); mark('[data-track]', 'track', String(p.track)); mark('[data-diff]', 'diff', p.difficulty)
    mark('[data-paint]', 'paint', String(p.paint)); mark('[data-q]', 'q', p.quality ?? ''); mark('[data-shake]', 'shake', p.shake ? '1' : '0')
    el.diffs.style.visibility = p.mode === 'race' ? '' : 'hidden'
    const c = CARS[p.spec], t = TRACKS[p.track]
    el.cname.innerHTML = `${c.name}<small>${c.en}</small>`
    el.cdesc.textContent = c.desc
    el.tdesc.textContent = t.desc
    for (const i of root.querySelectorAll<HTMLElement>('[data-stat]')) i.style.setProperty('--v', `${c[i.dataset.stat as 'speed'] * 100}%`)
    for (const r of root.querySelectorAll<HTMLElement>('[data-rec]')) { const b = p.best[r.dataset.rec!]?.lap; r.textContent = b ? formatTime(b) : '暂无纪录' }
    document.documentElement.style.setProperty('--accent', t.theme.accent)
  }

  // —— 比赛 ——
  setupRace(race: Race, trackIndex: number) {
    const m = this.el.map as unknown as SVGSVGElement
    m.setAttribute('viewBox', this.maps[trackIndex].box)
    for (const p of m.querySelectorAll('path')) p.setAttribute('d', this.maps[trackIndex].path)
    const g = m.querySelector('g')!
    g.innerHTML = race.entrants.map((e) => `<circle r="${e.isPlayer ? 24 : 15}" fill="${e.isPlayer ? '#fff' : PAINTS[e.paint].glow}" stroke="${e.isPlayer ? 'var(--accent)' : '#07060d'}" stroke-width="${e.isPlayer ? 10 : 4}"/>`).join('')
    this.dots = [...g.querySelectorAll('circle')]
    g.append(this.dots[race.entrants.indexOf(race.player)])
    this.el.hud.classList.toggle('solo', race.entrants.length === 1)
    this.el.posn.textContent = `/${race.entrants.length}`
    this.el.msg.className = 'msg'; this.el.count.className = 'count'
    this.msgPriority = 0; this.boardAt = 0
    this.tip(null)
  }

  update(race: Race, car: Vehicle, beatOffset: number, period: number, time: number) {
    const { el } = this
    const text = (e: HTMLElement, s: string) => { if (e.textContent !== s) e.textContent = s }
    text(el.pos, String(race.player.rank))
    text(el.lap, `第 ${race.lapOf(race.player)} 圈，共 ${race.laps} 圈`)
    text(el.best, race.player.lapTimes.length ? `最快 ${formatTime(Math.min(...race.player.lapTimes))}` : '')
    text(el.clock, formatTime(race.time))
    const kmh = Math.abs(car.speed) * 3.6
    text(el.spd, String(Math.round(kmh)))
    el.arc.setAttribute('stroke-dasharray', `${Math.min(1, kmh / 330).toFixed(3)} 2`)
    el.arc.style.stroke = car.boostTime > 0 ? 'var(--amber)' : ''
    for (let i = 0; i < MAX_ENERGY; i++) {
      const k = Math.max(0, Math.min(1, car.energy - i)), c = el[`cell${i}`]
      c.setAttribute('stroke-dasharray', `${k.toFixed(3)} 2`)
      c.classList.toggle('full', k >= 1)
    }
    // 白环从外向内收，正好在拍点压到圆圈上
    const until = beatOffset > 0 ? period - beatOffset : -beatOffset
    el.ring.setAttribute('r', (34 + (until / period) * 24).toFixed(1))
    el.ring.style.opacity = String(0.95 - (until / period) * 0.75)
    el.win.classList.toggle('hot', Math.abs(beatOffset) < 0.105)
    el.sync.style.opacity = car.drifting ? '1' : '.5'
    el.sync.style.setProperty('--lv', LEVEL_CSS[car.level])
    const lo = car.level === 0 ? 0 : LEVELS[car.level - 1], hi = LEVELS[Math.min(2, car.level)]
    el.chg.setAttribute('stroke-dasharray', `${(!car.drifting ? 0 : car.level === 3 ? 1 : Math.min(1, (car.charge - lo) / (hi - lo))).toFixed(3)} 2`)
    text(el.lv, car.drifting && car.level ? ['', '一档', '二档', '三档'][car.level] : car.combo > 1 ? `×${car.combo}` : '')
    race.entrants.forEach((e, i) => { this.dots[i].setAttribute('cx', e.car.x.toFixed(0)); this.dots[i].setAttribute('cy', e.car.z.toFixed(0)) })
    el.wrong.classList.toggle('on', race.wrongWay > 0.8)
    if (time > this.boardAt && race.entrants.length > 1) {
      this.boardAt = time + 0.35
      el.board.replaceChildren(...[...race.entrants].sort((a, b) => a.rank - b.rank).map((e) => {
        const d = document.createElement('div'), b = document.createElement('b')
        b.textContent = String(e.rank)
        d.append(b, e.name)
        if (e.isPlayer) d.className = 'me'
        return d
      }))
    }
  }

  /** 中央提示；优先级低的不会盖掉正在显示的高优先级提示 */
  message(text: string, sub = '', color = '', priority = 1) {
    const now = performance.now()
    if (now < this.msgUntil && priority < this.msgPriority) return
    this.msgPriority = priority; this.msgUntil = now + 1000
    const m = this.el.msg
    m.replaceChildren(text)
    if (sub) { const s = document.createElement('small'); s.textContent = sub; m.append(s) }
    m.style.setProperty('--mc', color || 'var(--accent)')
    m.classList.remove('show'); void m.offsetWidth; m.classList.add('show')
  }

  count(n: number) { const c = this.el.count; c.textContent = String(n); c.classList.remove('show'); void c.offsetWidth; c.classList.add('show') }
  tip(html: string | null) { if (html) this.el.tip.innerHTML = html; this.el.tip.classList.toggle('on', !!html) }

  result(race: Race, records: { lap: boolean; total: boolean }) {
    const { el } = this
    const solo = race.entrants.length === 1, r = race.player.rank
    el.rtitle.textContent = solo ? '完成' : r === 1 ? '夺冠' : `第 ${r} 名`
    const best = Math.min(...race.player.lapTimes)
    el.rtime.innerHTML = `<b>${formatTime(race.player.finish ?? race.time)}</b>最快圈 ${formatTime(best)}${records.lap ? ' <span class="badge">新纪录</span>' : ''}`
    el.rlist.replaceChildren(...(solo
      ? race.player.lapTimes.map((t, i) => [String(i + 1), `第 ${i + 1} 圈`, formatTime(t), t === best] as const)
      : race.standings().map((e) => [String(e.rank), e.name, e.estimated ? '未完赛' : formatTime(e.time), e.isPlayer] as const)
    ).map(([a, b, c, me]) => {
      const d = document.createElement('div')
      if (me) d.className = 'me'
      for (const [i, s] of [a, b, c].entries()) { const q = document.createElement('span'); if (i !== 1) q.className = 'num'; q.textContent = s; d.append(q) }
      return d
    }))
  }
}
