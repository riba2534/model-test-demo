import { Vector3, type PerspectiveCamera } from 'three'
import type { Tier } from '../game/world.ts'
import type { Pace } from '../game/conductor.ts'
import { hex } from '../sim/isa.ts'
import type { InstrInfo, Job, Stats } from '../sim/types.ts'

type Kid = Node | string | null | false
function h<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', ...kids: Kid[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag)
  if (cls) e.className = cls
  for (const k of kids) if (k) e.append(k)
  return e
}
const button = (cls: string, label: string, ...kids: Kid[]) => { const b = h('button', cls, ...kids); b.type = 'button'; b.setAttribute('aria-label', label); return b }

/** 大数按万、亿读 */
export function count(n: number): string {
  if (n < 1e5) return Math.round(n).toLocaleString('en-US')
  if (n < 1e8) return `${+(n / 1e4).toFixed(n < 1e6 ? 1 : 0)} 万`
  if (n < 1e12) return `${+(n / 1e8).toFixed(n < 1e10 ? 2 : 0)} 亿`
  if (n < 1e16) return `${+(n / 1e12).toFixed(2)} 万亿`
  return `${+(n / 1e16).toFixed(1)} 亿亿`
}
function span(s: number): string {
  if (s < 90) return `${Math.round(s)} 秒`
  if (s < 5400) return `${Math.round(s / 60)} 分钟`
  if (s < 129600) return `${+(s / 3600).toFixed(1)} 小时`
  if (s < 86400 * 700) return `${Math.round(s / 86400)} 天`
  return `${count(s / 31557600)} 年`
}

interface Tag { el: HTMLElement; at: Vector3 }
export interface GateView { name: string; rule: string; /** 出的取值，null 为待定 */ out: (0 | 1 | null)[]; active: number; wrong: number; locked: boolean }
export interface Report { title: string; edict: string; answer: string; about: string; stats: Stats; seconds: number }
export interface Handlers {
  show(i: number, tour: boolean): void
  home(): void
  chapter(n: number): void
  issue(text: string): void
  view(id: number): void
  pace(p: Pace): void
  pause(): void
  abort(): void
  skip(): void
  volume(master: number, music: number): void
  tier(t: Tier | 'auto'): void
  close(): void
  tap(kind: 'hover' | 'click' | 'confirm' | 'error' | 'type'): void
}
/** 场面的名目与一句说明 */
type Scene = { name: string; line: string }
const NUM = '一二三四五六'
const CHAPTERS = ['三人成门', '计算机队列', '自检', '下诏', '三体'] as const
const VIEWS = ['塔顶', '木鸢', '中军', '驰道', '阵中', '显示', '随军'] as const
const PACES: [Pace, string][] = [['auto', '由缓入急'], ['beat', '逐拍'], ['steady', '徐行'], ['quick', '疾行'], ['rush', '全速']]
const PHASES = ['取令', '译令', '取数', '演算', '访存', '归档']

export class UI {
  readonly root: HTMLElement
  private readonly shows: readonly Scene[]
  on!: Handlers
  private readonly say_ = { box: h('div', 'say'), who: h('span', 'who'), text: h('p') }
  private readonly task_ = h('div', 'task')
  private readonly cap = h('div', 'caption')
  private readonly tagsBox = h('div', 'tags')
  private readonly table = h('div', 'gate')
  private readonly hold_ = button('hold', '长按举剑')
  private readonly composer = h('div', 'composer')
  private readonly input = h('input')
  private readonly samples = h('div', 'samples')
  private readonly runbar = h('div', 'runbar')
  private readonly paceBox = h('div', 'paces')
  private readonly pauseBtn = button('txt', '暂停', '暂停')
  private readonly run = h('aside', 'run')
  private readonly drums = PHASES.map(p => h('li', '', h('i'), h('span', '', p)))
  private readonly instr = { code: h('code'), gloss: h('p') }
  private readonly nums = { a: h('b'), b: h('b'), c: h('b') }
  /** 场面里的计数，只留两行 */
  private readonly tally = h('dl', 'tally', h('div', '', h('dt', '', '军令'), h('dd')), h('div', '', h('dt', '', '旗语'), h('dd')))
  private readonly viewsBox = h('nav', 'views')
  private readonly scroll = h('section', 'scroll')
  private readonly menu = h('section', 'menu')
  private readonly menuShows = h('div')
  private readonly head = h('header', 'head')
  private readonly headName = h('span', 'head-name')
  private readonly skipBtn = button('skip txt', '跳过', '跳过')
  private readonly note = h('div', 'note')
  private readonly listing = h('div', 'listing')
  private tags: Tag[] = []
  private readonly v = new Vector3()
  private noteTimer = 0
  /** 军令全文里的机器码行，下标即地址 */
  private lines: HTMLElement[] = []
  private pc = -1
  /** 眼下在第几章，未开始为 -1 */
  at = -1
  private volumes = { master: 0.85, music: 0.7 }
  private muted = false

  constructor(root: HTMLElement, shows: readonly Scene[]) {
    this.root = root; this.shows = shows
    root.insertAdjacentHTML('beforeend', '<svg width="0" height="0" aria-hidden="true" style="position:absolute"><filter id="stamp" x="-5%" y="-5%" width="110%" height="110%"><feTurbulence type="fractalNoise" baseFrequency=".09" numOctaves="3" seed="7" result="n"/><feDisplacementMap in="SourceGraphic" in2="n" scale="3.2" result="d"/><feTurbulence type="fractalNoise" baseFrequency=".55" numOctaves="2" seed="3"/><feColorMatrix values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 -7 4.6"/><feComposite in="d" operator="in"/></filter></svg>')
    this.say_.box.append(this.say_.who, this.say_.text)
    this.say_.box.setAttribute('role', 'status')
    this.skipBtn.onclick = () => { this.on.tap('click'); this.on.skip() }
    this.buildHead(); this.buildViews(); this.buildComposer(); this.buildRun()
    for (const e of [this.tagsBox, this.cap, this.head, this.viewsBox, this.tally, this.run, this.listing, this.task_, this.table, this.hold_, this.say_.box, this.composer, this.runbar, this.skipBtn, this.scroll, this.note, this.menu]) { root.append(e) }
    for (const e of [this.cap, this.task_, this.table, this.hold_, this.say_.box, this.composer, this.runbar, this.run, this.tally, this.viewsBox, this.skipBtn, this.scroll, this.menu, this.head, this.note, this.listing]) e.hidden = true
    root.addEventListener('pointerover', e => { if ((e.target as HTMLElement).closest?.('button') && e.pointerType === 'mouse' && !(e.target as HTMLElement).closest('button')!.contains(e.relatedTarget as Node)) this.on.tap('hover') })
  }

  // ———— 片头 ————

  /** 开场的部署进度：一排旗由白翻红。画面写在 index.html 里，脚本到之前就已看得见；字体到了再调用 ink 显出名字 */
  loading(): { set(p: number, label: string): void; ink(): void; fail(text: string): void; done(): Promise<void> } {
    this.root.inert = true
    const box = this.root.querySelector<HTMLElement>('.boot')!, flags = box.querySelectorAll('i'), label = box.querySelector('p')!
    return {
      set: (p, t) => { flags.forEach((f, i) => f.classList.toggle('on', i < p * flags.length)); label.textContent = t },
      ink: () => box.querySelector('.boot-name')!.classList.add('inked'),
      fail: t => { box.classList.add('bad'); label.textContent = t },
      done: () => new Promise(ok => { this.root.inert = false; box.classList.add('out'); setTimeout(() => { box.remove(); ok() }, 900) }),
    }
  }

  /** 六支竹简对应六个场面，点一支就开演 */
  private scenes(cls: string, now: number, before: () => void): HTMLElement {
    return h('div', cls, ...this.shows.map((w, i) => {
      const b = button(cls === 'title-go' ? 'slip big' : 'slip', `开演：${w.name}，${w.line}`, h('b', '', w.name), cls === 'title-go' ? h('span', '', w.line) : null)
      b.title = w.line; if (i === now) b.setAttribute('aria-pressed', 'true')
      b.onclick = () => { this.on.tap('confirm'); before(); this.on.show(i, false) }
      return b
    }))
  }
  /** 其余去处：连演、剧情、下诏 */
  private others(before: () => void, home = false): HTMLElement {
    const go = (name: string, tip: string, run: () => void) => { const b = button('txt', tip, name); b.title = tip; b.onclick = () => { this.on.tap('confirm'); before(); run() }; return b }
    return h('div', 'others', go('连演六场', '六个场面一场接一场，循环播放', () => this.on.show(0, true)), go('从头讲起', '从三名士兵讲到整台机器', () => this.on.chapter(0)), go('自己下诏', '写一道诏令让它算', () => this.on.chapter(3)), home ? go('回到片头', '回到片头', () => this.on.home()) : null)
  }

  title(): void {
    this.head.hidden = true
    const out = () => { box.classList.add('out'); setTimeout(() => box.remove(), 900) }, box: HTMLElement = h('section', 'title')
    box.append(h('h1', '', '秦一号'),
      h('div', 'title-lines', h('p', '', '始皇帝的大军，排成一台计算机。'), h('p', '', '每一面旗，是一个比特。')),
      h('div', 'title-menu', this.scenes('title-go', -1, out), this.others(out)),
      h('footer', '', '取材自刘慈欣《三体》，非官方同人作品。戴上耳机更好。'))
    this.root.append(box)
  }

  /** 场面开演：只留名目、字幕与计数 */
  stage(i: number, it: Scene): void {
    this.at = -1; this.root.classList.add('is-show'); this.head.hidden = false; this.headName.textContent = it.name
    this.root.querySelector('.curtain')?.remove()
    this.card(NUM[i]!, it.name, it.line)
  }
  /** 场面落幕：一句结果，底下排开六支竹简 */
  curtain(i: number, result: string): void {
    this.hush(); this.root.querySelector('.curtain')?.remove()
    const out = () => box.remove(), box: HTMLElement = h('section', 'curtain')
    box.append(h('p', '', result), this.scenes('samples', i, out), this.others(out, true))
    this.root.append(box)
  }

  /** 章首 */
  chapter(n: number): void {
    this.at = n; this.head.hidden = false
    this.headName.textContent = CHAPTERS[n]!
    this.card(NUM[n]!, CHAPTERS[n]!)
  }
  private card(mark: string, name: string, line = ''): void {
    this.root.querySelector('.chapter')?.remove()
    const box = h('div', 'chapter', h('span', '', mark), h('h2', '', name), line ? h('p', '', line) : null)
    this.root.append(box)
    setTimeout(() => box.classList.add('out'), 3200); setTimeout(() => box.remove(), 4400)
  }

  // ———— 叙述 ————

  say(who: string, text: string): void {
    const s = this.say_
    s.who.textContent = who; s.who.hidden = !who; s.text.textContent = text; s.box.hidden = false
    s.box.classList.remove('in'); void s.box.offsetWidth; s.box.classList.add('in')
  }
  hush(): void { this.say_.box.hidden = true }
  skippable(on: boolean): void { this.skipBtn.hidden = !on }
  task(text: string | null): void { this.task_.hidden = !text; if (text) this.task_.textContent = text }
  caption(title: string | null, sub = '', body = ''): void {
    this.cap.hidden = !title
    if (title) { this.cap.replaceChildren(h('h3', '', title), h('small', '', sub), h('p', '', body)); this.cap.classList.remove('in'); void this.cap.offsetWidth; this.cap.classList.add('in') }
  }
  toast(text: string, seconds = 3): void {
    this.note.textContent = text; this.note.hidden = false
    clearTimeout(this.noteTimer); this.noteTimer = window.setTimeout(() => { this.note.hidden = true }, seconds * 1000)
  }

  // ———— 三人成门 ————

  gate(v: GateView | null, act?: { cell(row: number): void; row(row: number): void; drill(): void }): void {
    this.table.hidden = !v
    if (!v || !act) return
    const flag = (b: 0 | 1 | null) => h('i', `flag ${b === null ? 'none' : b ? 'black' : 'white'}`)
    const rows = v.out.map((o, i) => {
      const a = (i >> 1) as 0 | 1, b = (i & 1) as 0 | 1
      const cell = button('cell', `第 ${i + 1} 行，出举${o === null ? '未定' : o ? '黑旗' : '白旗'}，点按更换`, flag(o), h('em', '', o === null ? '待定' : o ? '黑' : '白'))
      cell.disabled = v.locked
      cell.onclick = e => { e.stopPropagation(); act.cell(i) }
      const r = h('div', `row${i === v.active ? ' active' : ''}${i === v.wrong ? ' wrong' : ''}`, h('span', '', flag(a), h('em', '', a ? '黑' : '白')), h('span', '', flag(b), h('em', '', b ? '黑' : '白')), cell)
      r.onclick = () => { if (!v.locked) act.row(i) }
      return r
    })
    const go = button('seal wide', '操演', '操演')
    go.disabled = v.locked || v.out.includes(null)
    go.onclick = () => act.drill()
    this.table.replaceChildren(h('div', 'gate-name', h('h3', '', v.name), h('p', '', v.rule)), h('div', 'gate-table', h('div', 'row headrow', h('span', '', '入一'), h('span', '', '入二'), h('span', '', '出')), ...rows), go)
  }

  /** 长按。调用方每帧读 pressed 并用 set 回填进度 */
  hold(label: string | null): { pressed: boolean; set(p: number): void } {
    const b = this.hold_, st = { pressed: false, set: (p: number) => b.style.setProperty('--p', String(p)) }
    b.hidden = !label
    if (!label) return st
    b.replaceChildren(h('span', '', label), h('small', '', '按住')); st.set(0)
    b.onpointerdown = e => { b.setPointerCapture(e.pointerId); st.pressed = true }
    b.onpointerup = b.onpointercancel = () => { st.pressed = false }
    b.oncontextmenu = e => e.preventDefault()
    b.onkeydown = e => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); st.pressed = true } }
    b.onkeyup = () => { st.pressed = false }
    b.focus({ preventScroll: true })
    return st
  }

  /** 几个并列的抉择，返回所选序号 */
  choose(items: { name: string; note: string; danger?: boolean }[]): { box: HTMLElement; picked: number } {
    const st = { box: h('div', 'choices'), picked: -1 }
    items.forEach((it, i) => { const b = button(`choice${it.danger ? ' danger' : ''}`, it.name, h('b', '', it.name), h('span', '', it.note)); b.onclick = () => { this.on.tap('confirm'); st.picked = i }; st.box.append(b) })
    this.root.append(st.box)
    return st
  }

  /** 悬在人物头顶的名牌 */
  addTag(text: string, at: Vector3, onClick?: () => void, cls = ''): Tag {
    const el = onClick ? button(`tag live ${cls}`, text, text) : h('span', `tag ${cls}`, text)
    if (onClick) el.onclick = e => { e.stopPropagation(); onClick() }
    this.tagsBox.append(el)
    const t = { el, at }
    this.tags.push(t)
    return t
  }
  clearTags(): void { this.tags = []; this.tagsBox.replaceChildren() }
  project(camera: PerspectiveCamera): void {
    if (!this.tags.length) return
    camera.getWorldDirection(FWD)
    for (const t of this.tags) {
      const behind = this.v.copy(t.at).sub(camera.position).dot(FWD) < 0, p = this.v.copy(t.at).project(camera), off = behind || p.x < -1.05 || p.x > 1.05 || p.y < -1.05 || p.y > 1.05
      t.el.style.display = off ? 'none' : ''
      if (!off) t.el.style.transform = `translate(-50%,${t.el.classList.contains('below') ? 0 : -100}%) translate(${((p.x + 1) / 2) * innerWidth}px,${((1 - p.y) / 2) * innerHeight}px)`
    }
  }

  // ———— 下诏 ————

  private buildComposer(): void {
    const form = h('form', 'edict'), seal = h('button', 'seal', '颁')
    seal.type = 'submit'; seal.setAttribute('aria-label', '颁诏')
    this.input.maxLength = 48; this.input.placeholder = '写下诏令，例如：算 365×24'; this.input.setAttribute('aria-label', '诏令'); this.input.autocomplete = 'off'; this.input.spellcheck = false; this.input.enterKeyHint = 'send'
    this.input.oninput = () => this.on.tap('type')
    form.append(h('i', 'roller'), h('span', 'zhao', '诏'), this.input, seal, h('i', 'roller'))
    form.onsubmit = e => { e.preventDefault(); const t = this.input.value.trim(); if (t) { this.input.blur(); this.on.issue(t) } else this.input.focus() }
    this.composer.append(this.samples, form)
    for (const [p, name] of PACES) { const b = button('', name, name); b.dataset.p = p; b.onclick = () => { this.on.tap('click'); this.setPace(p); this.on.pace(p) }; this.paceBox.append(b) }
    this.setPace('auto')
    const stop = button('txt', '收兵', '收兵'), list = button('txt', '军令全文', '军令')
    this.pauseBtn.onclick = () => { this.on.tap('click'); this.on.pause() }
    stop.onclick = () => { this.on.tap('click'); this.on.abort() }
    list.onclick = () => { this.on.tap('click'); this.listing.hidden = !this.listing.hidden; this.reveal() }
    this.runbar.append(this.paceBox, h('div', 'runops', this.pauseBtn, list, stop))
  }
  setSamples(items: readonly { name: string; text: string }[]): void {
    this.samples.replaceChildren(...items.map(s => { const b = button('slip', s.text, h('b', '', s.name)); b.title = s.text; b.onclick = () => { this.on.tap('click'); this.input.value = s.text; this.on.issue(s.text) }; return b }))
  }
  compose(on: boolean): void { this.composer.hidden = !on }
  /** 诏令有误：抖动并保留原文 */
  reject(text: string, hint?: string): void {
    this.on.tap('error'); this.toast(hint ? `${text}　${hint}` : text, 6)
    this.composer.classList.remove('shake'); void this.composer.offsetWidth; this.composer.classList.add('shake')
  }
  focusEdict(): void { if (!this.composer.hidden) { this.input.focus(); this.input.select() } }
  /** 诏令已受理：清空输入，收起上一次的报错 */
  accepted(): void { this.input.value = ''; clearTimeout(this.noteTimer); this.note.hidden = true }
  setPace(p: Pace): void { for (const b of this.paceBox.children as HTMLCollectionOf<HTMLElement>) b.setAttribute('aria-pressed', String(b.dataset.p === p)) }

  // ———— 执行 ————

  private buildRun(): void {
    const list = h('ol', 'drums', ...this.drums)
    this.run.append(list, h('div', 'instr', this.instr.code, this.instr.gloss), h('dl', '', h('div', '', h('dt', '', '军令'), h('dd', '', this.nums.a, '条')), h('div', '', h('dt', '', '旗语'), h('dd', '', this.nums.b, '人次')), h('div', '', h('dt', '', '驰道'), h('dd', '', this.nums.c, '公里'))))
  }
  running(on: boolean): void { this.runbar.hidden = this.run.hidden = this.tally.hidden = !on; if (!on) this.listing.hidden = true; this.phase(-1); this.paused(false) }
  paused(on: boolean): void { this.pauseBtn.textContent = on ? '继续' : '暂停'; this.root.classList.toggle('is-paused', on) }
  phase(p: number): void { this.drums.forEach((d, i) => d.classList.toggle('on', i === p)) }
  instruction(i: InstrInfo | 'ready' | 'rush'): void {
    const [code, gloss, pc] = i === 'ready' ? ['待令', '诏令已译成军令，填入内存各营', -1] : i === 'rush' ? ['万旗齐动', '人眼已跟不上单条军令，旗面显示的是真实的瞬时状态', -1] : [i.text, i.gloss, i.pc]
    this.instr.code.textContent = code; this.instr.gloss.textContent = gloss
    this.lines[this.pc]?.classList.remove('on'); this.pc = pc; this.lines[pc]?.classList.add('on'); this.reveal()
  }
  stats(s: Stats): void {
    const [a, b] = this.tally.querySelectorAll('dd'); a!.textContent = `${count(s.instructions)}条`; b!.textContent = `${count(s.flags)}人次`
    this.nums.a.textContent = count(s.instructions); this.nums.b.textContent = count(s.flags); this.nums.c.textContent = count(s.meters / 1000)
  }
  setListing(job: Pick<Job, 'title' | 'listing' | 'code'>): void {
    const line = (l: string, tip = '') => { const e = h('code', '', l || ' '); e.title = tip; return e }
    this.pc = -1; this.lines = job.code.map(i => line(`${hex(i.pc)}  ${i.text}`, i.gloss))
    const x = button('txt', '合上', '合上'); x.onclick = () => { this.listing.hidden = true }
    this.listing.replaceChildren(h('div', 'listing-head', h('h3', '', job.title), x), h('div', 'listing-body',
      h('small', '', '诏令写成的程序'), ...job.listing.split('\n').map(l => line(l)), h('small', '', `译成 ${count(job.code.length)} 条军令`), ...this.lines))
  }
  /** 军令全文打开时，让正在执行的一条留在视野里 */
  private reveal(): void { if (!this.listing.hidden) this.lines[this.pc]?.scrollIntoView({ block: 'center' }) }

  /** 捷报：一幅立轴自上而下展开 */
  report(r: Report | null, again?: { name: string; run(): void }): void {
    this.scroll.hidden = !r
    if (!r) return
    const s = r.stats, x = button('seal', '收起', '阅'), next = again ? button('txt ink', again.name, again.name) : null
    x.onclick = () => { this.on.tap('confirm'); this.on.close() }
    if (next) next.onclick = () => { this.on.tap('confirm'); again!.run() }
    const row = (k: string, v: string, n = '') => h('div', '', h('dt', '', k), h('dd', '', v, n ? h('small', '', n) : null))
    this.scroll.replaceChildren(h('i', 'rod'), h('div', 'paper',
      h('small', 'edict-src', r.edict), h('h3', '', r.title), h('p', 'answer', r.answer), h('p', 'about', r.about),
      h('dl', '', row('军令', `${count(s.instructions)}条`), row('旗语', `${count(s.flags)}人次`), row('传骑', `${count(s.trips)}趟`, `合计 ${count(s.meters / 1000)} 公里`), row('若是真人', span(s.humanSeconds), '逐条照做：反应 0.25 秒，轻骑每秒 12 米'), row('今日所见', span(r.seconds), '节奏经过快进')),
      h('div', 'paper-foot', next, x)), h('i', 'rod'))
  }

  // ———— 视角 ————

  private buildViews(): void {
    VIEWS.forEach((v, i) => { const b = button('slip', `视角：${v}`, h('b', '', v), h('small', '', String(i + 1))); b.onclick = () => { this.on.tap('click'); this.on.view(i) }; this.viewsBox.append(b) })
  }
  views(on: boolean): void { this.viewsBox.hidden = !on }
  setView(i: number): void { [...this.viewsBox.children].forEach((b, k) => b.setAttribute('aria-pressed', String(k === i))) }

  // ———— 菜单 ————

  private buildHead(): void {
    const mark = button('mark', '菜单', h('span', '', '秦一'), h('span', '', '号')), mute = button('txt', '静音', '有声')
    mark.onclick = () => { this.on.tap('click'); this.toggleMenu() }
    mute.onclick = () => { this.muted = !this.muted; mute.textContent = this.muted ? '无声' : '有声'; this.pushVolume() }
    this.head.append(mark, this.headName, mute)
    const slide = (name: string, k: 'master' | 'music') => { const r = h('input'); r.type = 'range'; r.min = '0'; r.max = '1'; r.step = '.01'; r.value = String(this.volumes[k]); r.oninput = () => { this.volumes[k] = Number(r.value); this.pushVolume() }; return h('label', '', name, r) }
    const tiers: [Tier | 'auto', string][] = [['auto', '自动'], ['low', '省'], ['medium', '中'], ['high', '高'], ['ultra', '极']]
    const seg = h('div', 'paces', ...tiers.map(([t, n]) => { const b = button('', n, n); b.setAttribute('aria-pressed', String(t === 'auto')); b.onclick = () => { this.on.tap('click'); for (const c of seg.children) c.setAttribute('aria-pressed', String(c === b)); this.on.tier(t) }; return b }))
    const x = button('seal', '关闭菜单', '回'); x.onclick = () => this.toggleMenu(false)
    this.menu.append(h('div', 'paper',
      h('h3', '', '场面'), this.menuShows, h('h3', '', '章节'), h('div', 'chaps', ...CHAPTERS.map((c, i) => { const b = button('slip', c, h('small', '', NUM[i]!), h('b', '', c)); b.onclick = () => { this.on.tap('confirm'); this.toggleMenu(false); this.on.chapter(i) }; return b })),
      h('h3', '', '画质'), seg, h('h3', '', '声音'), slide('总音量', 'master'), slide('配乐', 'music'),
      h('h3', '', '操作'), h('ul', '', ...['拖动转动视角，滚轮或双指缩放', 'W A S D 或右键拖动平移', '场面里 1–6 点场，左右键换场，空格暂停', '下诏后 1–7 换视角，回车写诏令', '空格跳过对白，P 暂停，H 隐藏界面'].map(t => h('li', '', t))), x))
    this.menu.onclick = e => { if (e.target === this.menu) this.toggleMenu(false) }
  }
  toggleMenu(on = this.menu.hidden): void {
    this.menu.hidden = !on
    const shut = () => this.toggleMenu(false)
    if (on) this.menuShows.replaceChildren(this.scenes('chaps', -1, shut), this.others(shut, true))
  }
  pushVolume(): void { this.on.volume(this.muted ? 0 : this.volumes.master, this.volumes.music) }

  /** 回到干净的画面 */
  clear(): void {
    this.hush(); this.task(null); this.caption(null); this.gate(null); this.hold(null); this.clearTags(); this.compose(false); this.running(false); this.report(null); this.skippable(false); this.views(false)
    this.root.classList.remove('is-show')
    for (const e of this.root.querySelectorAll('.choices,.ending,.curtain,.title:not(.out)')) e.remove()
  }

  ending(lines: string[], again: () => void, free: () => void): void {
    const a = button('slip big', '再入', h('b', '', '再入'), h('span', '', '回到长夜将尽时')), b = button('slip big', '下诏', h('b', '', '下诏'), h('span', '', '继续使唤这台机器'))
    const box = h('section', 'ending', ...lines.map((l, i) => { const p = h('p', '', l); p.style.animationDelay = `${0.6 + i * 2.6}s`; return p }), h('div', 'title-go', a, b))
    ;(box.lastElementChild as HTMLElement).style.animationDelay = `${1 + lines.length * 2.6}s`
    a.onclick = () => { this.on.tap('confirm'); box.remove(); again() }; b.onclick = () => { this.on.tap('confirm'); box.remove(); free() }
    this.root.append(box)
  }
}
const FWD = new Vector3()
