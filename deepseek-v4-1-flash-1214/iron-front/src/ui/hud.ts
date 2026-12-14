import { clamp } from '../config.ts'
import type { Team } from '../config.ts'
import { SHELL_ORDER, shellSpec } from '../data/tanks.ts'
import type {
  ArmorEvent,
  HudFrame,
  ModuleId,
  Settings,
  ShellType,
  TankDestroyedEvent,
  TankState,
} from '../types.ts'
import { Last, createEl, escapeHtml, req } from './dom.ts'
import { svgKill, svgModule, svgTankClass } from './icons.ts'
import { createMinimap } from './minimap.ts'
import type { MinimapHandle } from './minimap.ts'
import {
  MODULE_LABEL,
  MODULE_ORDER,
  PEN_CHANCE_LABEL,
  armorPartLabel,
  clampMarkerPosition,
  computeDispersionRadiusPx,
  formatClock,
  formatGrouped,
  formatInt,
  formatReload,
  formatSpeed,
  hitArcAngle,
  outcomeLabel,
  resultTitle,
  scoreOfTank,
  summarizeTeams,
} from './pure.ts'

export interface HudHandle {
  show(player: TankState, tanks: TankState[]): void
  hide(): void
  update(frame: HudFrame): void
  setBlocked(blocked: boolean): void
  dispose(): void
}

interface RosterRowRef {
  id: number
  team: Team
  el: HTMLElement
  hpFill: HTMLElement
  killsEl: HTMLElement
  state: string
  hpW: number
  kills: number
}

interface MarkerRef {
  id: number
  team: Team
  el: HTMLElement
  hpFill: HTMLElement
  distEl: HTMLElement
  edgeEl: HTMLElement
  visible: boolean
  x: number
  y: number
  edge: boolean
  ang: number
  w: number
  dist: string
  hpHidden: boolean
}

interface ShellSlotRef {
  type: ShellType
  el: HTMLElement
  countEl: HTMLElement
  state: string
  count: number
}

interface ModuleRef {
  id: ModuleId
  el: HTMLElement
  damaged: boolean
}

const RELOAD_RING_R = 30
const RELOAD_RING_C = 2 * Math.PI * RELOAD_RING_R
const F1_HINT =
  '<div class="f1-title">操作提示 <span>CONTROLS</span></div>' +
  '<div class="f1-keys">' +
  '<span><kbd>WASD</kbd> 移动</span><span><kbd>空格</kbd> 手刹</span><span><kbd>左键</kbd> 开火</span>' +
  '<span><kbd>右键</kbd>/<kbd>Shift</kbd> 狙击镜</span><span><kbd>滚轮</kbd> 倍率</span><span><kbd>1</kbd><kbd>2</kbd><kbd>3</kbd> 弹种</span>' +
  '<span><kbd>R</kbd> 修理箱</span><span><kbd>Tab</kbd> 战绩</span><span><kbd>Esc</kbd> 暂停</span>' +
  '</div>'

export function createHud(root: HTMLElement, getSettings: () => Settings): HudHandle {
  const hud = createEl('div', 'ui-battle')
  hud.innerHTML = `
    <div class="hud-vignette"></div>
    <div class="hud-damage-flash" data-damage-flash></div>

    <div class="hud-top">
      <div class="team-bar team-ally">
        <div class="tb-head"><span class="tb-name">苏军 · 近卫坦克旅</span><span class="tb-alive">存活 <b data-ally-alive>7</b><span class="tb-total">/7</span></span></div>
        <div class="tb-track"><i data-ally-hp></i><span class="tb-hp-num" data-ally-hp-num>0</span></div>
      </div>
      <div class="hud-top-center">
        <div class="hud-timer"><span data-timer>10:00</span></div>
        <div class="hud-cap">
          <div class="cap-row cap-ally"><span class="cap-label">敌方基地</span><div class="cap-track"><i data-cap-ally></i></div><span class="cap-pct" data-cap-ally-pct>0%</span></div>
          <div class="cap-row cap-enemy"><span class="cap-label">我方基地</span><div class="cap-track"><i data-cap-enemy></i></div><span class="cap-pct" data-cap-enemy-pct>0%</span></div>
        </div>
      </div>
      <div class="team-bar team-enemy">
        <div class="tb-head"><span class="tb-alive">存活 <b data-enemy-alive>7</b><span class="tb-total">/7</span></span><span class="tb-name">德军 · 第7装甲师</span></div>
        <div class="tb-track"><i data-enemy-hp></i><span class="tb-hp-num" data-enemy-hp-num>0</span></div>
      </div>
    </div>

    <div class="hud-fps" data-fps-wrap><span>FPS</span><b data-fps>60</b></div>
    <div class="hud-alert" data-alert><span class="alert-mark"></span><span class="alert-text" data-alert-text></span><span class="alert-pct" data-alert-pct></span></div>
    <div class="hud-notices" data-notices></div>

    <aside class="hud-roster roster-ally">
      <div class="roster-head"><span>我方 · 苏军</span><span class="roster-en">ALLIES</span></div>
      <div class="roster-rows" data-ally-rows></div>
    </aside>
    <aside class="hud-roster roster-enemy">
      <div class="roster-head"><span>敌方 · 德军</span><span class="roster-en">ENEMY</span></div>
      <div class="roster-rows" data-enemy-rows></div>
    </aside>

    <div class="hud-markers" data-markers></div>
    <div class="hud-arcs" data-arcs></div>
    <div class="hud-hitfloat" data-hitfloat></div>
    <div class="hud-killfeed" data-killfeed></div>
    <div class="hud-combatlog" data-combatlog></div>

    <div class="hud-reticle" data-reticle>
      <div class="rt-scope">
        <div class="scope-lens"></div>
        <svg class="scope-svg" viewBox="0 0 1000 1000" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <path class="scope-line" d="M60 500H445M555 500H940M500 60V445M500 555V940"/>
          <path class="scope-ticks" d="M380 500v-12M320 500v-16M260 500v-10M200 500v-22M140 500v-10M620 500v-12M680 500v-16M740 500v-10M800 500v-22M860 500v-10M500 380h12M500 320h16M500 260h10M500 200h22M500 140h10M500 620h12M500 680h16M500 740h10M500 800h22M500 860h10"/>
          <circle class="scope-ring" cx="500" cy="500" r="228"/>
          <circle class="scope-center" cx="500" cy="500" r="9"/>
        </svg>
        <div class="scope-zoom"><span>倍率</span><b data-scope-zoom>2×</b></div>
        <div class="scope-label scope-label-bottom" data-scope-fov>FOV 19°</div>
      </div>
      <div class="rt-dispersion" data-dispersion></div>
      <svg class="rt-reload" viewBox="0 0 80 80" aria-hidden="true">
        <circle class="rtr-bg" cx="40" cy="40" r="${RELOAD_RING_R}"/>
        <circle class="rtr-fg" data-reload-ring cx="40" cy="40" r="${RELOAD_RING_R}"/>
      </svg>
      <div class="rt-center">
        <span class="rt-tick tt-t"></span>
        <span class="rt-tick tt-r"></span>
        <span class="rt-tick tt-b"></span>
        <span class="rt-tick tt-l"></span>
        <span class="rt-dot"></span>
      </div>
      <div class="rt-reload-text" data-reload-text>就绪</div>
    </div>

    <div class="rt-target" data-target>
      <div class="rt-target-head">
        <span class="rtt-cls" data-target-cls></span>
        <span class="rtt-name" data-target-name></span>
        <span class="rtt-dist" data-target-dist></span>
      </div>
      <div class="rtt-veh" data-target-veh></div>
      <div class="rtt-hp"><i data-target-hp></i></div>
      <div class="rtt-info"><span class="rtt-hp-text" data-target-hp-text></span><span class="rtt-armor" data-target-armor></span></div>
      <div class="rtt-pen" data-target-pen><span class="pen-dot"></span><span data-target-pen-text>可击穿</span></div>
    </div>

    <div class="hud-countdown" data-countdown>
      <div class="cd-kicker">标准战斗 7v7 · 马利诺夫卡</div>
      <div class="cd-num" data-countdown-num>4</div>
      <div class="cd-label">准备战斗</div>
      <div class="cd-hint">WASD 移动 · 鼠标瞄准 · 左键开火 · Shift / 右键 狙击镜 · Tab 战绩</div>
    </div>

    <div class="hud-dead" data-dead>
      <div class="dead-kicker">VEHICLE DESTROYED</div>
      <div class="dead-title">你已被击毁</div>
      <div class="dead-obs"><span class="dead-obs-label">正在观察</span><span class="dead-obs-name" data-observed>—</span></div>
      <div class="dead-hint">等待战斗结束 · 按住 Tab 查看战绩</div>
    </div>

    <section class="hud-status cut-panel">
      <div class="hs-head">
        <div class="hs-tank"><span class="hs-cls" data-status-cls></span><span class="hs-name" data-status-name>—</span><span class="hs-veh" data-status-veh></span></div>
        <div class="hs-state"><span class="state-badge" data-spot-badge>未被点亮</span></div>
      </div>
      <div class="hs-hp-row">
        <span class="hs-hp-label">装甲</span>
        <div class="hs-hp-track"><i data-player-hp></i></div>
        <span class="hs-hp-text" data-player-hp-text>0 / 0</span>
      </div>
      <div class="hs-row">
        <div class="hs-speed"><b data-speed>0</b><span>km/h</span></div>
        <div class="hs-modules">
          ${MODULE_ORDER.map(
            (id) =>
              `<div class="mod-item" data-module="${id}" title="${MODULE_LABEL[id]}">${svgModule(id)}<span>${MODULE_LABEL[id]}</span></div>`,
          ).join('')}
        </div>
      </div>
      <div class="hs-repair" data-repair data-state="ready">
        <span class="hs-repair-key">R</span>
        <span class="hs-repair-name">修理箱</span>
        <span class="hs-repair-charges" data-repair-charges>×2</span>
        <span class="hs-repair-state" data-repair-state>就绪</span>
        <i class="hs-repair-fill" data-repair-fill></i>
      </div>
    </section>

    <section class="hud-shells cut-panel">
      <div class="hud-shell-slots" data-shell-slots></div>
      <div class="hud-shell-hint"><kbd>1</kbd><kbd>2</kbd><kbd>3</kbd> 切换弹种 <span class="hsh-sep"></span> <kbd>R</kbd> 修理箱</div>
    </section>

    <div class="hud-minimap-holder" data-minimap></div>
    <div class="hud-f1" data-f1>${F1_HINT}</div>

    <div class="hud-tab" data-tab>
      <div class="tab-panel cut-panel">
        <div class="tab-head">
          <div><div class="tab-kicker">BATTLE STATS</div><h2 class="tab-title">实时战绩</h2></div>
          <div class="tab-meta" data-tab-meta></div>
        </div>
        <div class="tab-tables" data-tab-tables></div>
      </div>
    </div>
  `
  root.appendChild(hud)

  /* --------------------------- element refs --------------------------- */
  const elDamageFlash = req<HTMLElement>(hud, '[data-damage-flash]')
  const elAllyHp = req<HTMLElement>(hud, '[data-ally-hp]')
  const elAllyHpNum = req<HTMLElement>(hud, '[data-ally-hp-num]')
  const elAllyAlive = req<HTMLElement>(hud, '[data-ally-alive]')
  const elEnemyHp = req<HTMLElement>(hud, '[data-enemy-hp]')
  const elEnemyHpNum = req<HTMLElement>(hud, '[data-enemy-hp-num]')
  const elEnemyAlive = req<HTMLElement>(hud, '[data-enemy-alive]')
  const elTimer = req<HTMLElement>(hud, '[data-timer]')
  const elTimerWrap = req<HTMLElement>(hud, '.hud-timer')
  const elCapAlly = req<HTMLElement>(hud, '[data-cap-ally]')
  const elCapEnemy = req<HTMLElement>(hud, '[data-cap-enemy]')
  const elCapAllyPct = req<HTMLElement>(hud, '[data-cap-ally-pct]')
  const elCapEnemyPct = req<HTMLElement>(hud, '[data-cap-enemy-pct]')
  const elCapRowAlly = req<HTMLElement>(hud, '.cap-row.cap-ally')
  const elCapRowEnemy = req<HTMLElement>(hud, '.cap-row.cap-enemy')
  const elFpsWrap = req<HTMLElement>(hud, '[data-fps-wrap]')
  const elFps = req<HTMLElement>(hud, '[data-fps]')
  const elAlert = req<HTMLElement>(hud, '[data-alert]')
  const elAlertText = req<HTMLElement>(hud, '[data-alert-text]')
  const elAlertPct = req<HTMLElement>(hud, '[data-alert-pct]')
  const elNotices = req<HTMLElement>(hud, '[data-notices]')
  const elAllyRows = req<HTMLElement>(hud, '[data-ally-rows]')
  const elEnemyRows = req<HTMLElement>(hud, '[data-enemy-rows]')
  const elMarkers = req<HTMLElement>(hud, '[data-markers]')
  const elArcs = req<HTMLElement>(hud, '[data-arcs]')
  const elHitFloat = req<HTMLElement>(hud, '[data-hitfloat]')
  const elKillFeed = req<HTMLElement>(hud, '[data-killfeed]')
  const elCombatLog = req<HTMLElement>(hud, '[data-combatlog]')
  const elReticle = req<HTMLElement>(hud, '[data-reticle]')
  const elDispersion = req<HTMLElement>(hud, '[data-dispersion]')
  const elReloadRing = req<SVGCircleElement>(hud, '[data-reload-ring]')
  const elReloadText = req<HTMLElement>(hud, '[data-reload-text]')
  const elScopeZoom = req<HTMLElement>(hud, '[data-scope-zoom]')
  const elScopeFov = req<HTMLElement>(hud, '[data-scope-fov]')
  const elTarget = req<HTMLElement>(hud, '[data-target]')
  const elTargetCls = req<HTMLElement>(hud, '[data-target-cls]')
  const elTargetName = req<HTMLElement>(hud, '[data-target-name]')
  const elTargetDist = req<HTMLElement>(hud, '[data-target-dist]')
  const elTargetVeh = req<HTMLElement>(hud, '[data-target-veh]')
  const elTargetHp = req<HTMLElement>(hud, '[data-target-hp]')
  const elTargetHpText = req<HTMLElement>(hud, '[data-target-hp-text]')
  const elTargetArmor = req<HTMLElement>(hud, '[data-target-armor]')
  const elTargetPen = req<HTMLElement>(hud, '[data-target-pen]')
  const elTargetPenText = req<HTMLElement>(hud, '[data-target-pen-text]')
  const elCountdown = req<HTMLElement>(hud, '[data-countdown]')
  const elCountdownNum = req<HTMLElement>(hud, '[data-countdown-num]')
  const elDead = req<HTMLElement>(hud, '[data-dead]')
  const elObserved = req<HTMLElement>(hud, '[data-observed]')
  const elStatusCls = req<HTMLElement>(hud, '[data-status-cls]')
  const elStatusName = req<HTMLElement>(hud, '[data-status-name]')
  const elStatusVeh = req<HTMLElement>(hud, '[data-status-veh]')
  const elSpotBadge = req<HTMLElement>(hud, '[data-spot-badge]')
  const elPlayerHp = req<HTMLElement>(hud, '[data-player-hp]')
  const elPlayerHpText = req<HTMLElement>(hud, '[data-player-hp-text]')
  const elSpeed = req<HTMLElement>(hud, '[data-speed]')
  const elRepair = req<HTMLElement>(hud, '[data-repair]')
  const elRepairCharges = req<HTMLElement>(hud, '[data-repair-charges]')
  const elRepairState = req<HTMLElement>(hud, '[data-repair-state]')
  const elRepairFill = req<HTMLElement>(hud, '[data-repair-fill]')
  const elShellSlots = req<HTMLElement>(hud, '[data-shell-slots]')
  const elMinimapHolder = req<HTMLElement>(hud, '[data-minimap]')
  const elF1 = req<HTMLElement>(hud, '[data-f1]')
  const elTab = req<HTMLElement>(hud, '[data-tab]')
  const elTabMeta = req<HTMLElement>(hud, '[data-tab-meta]')
  const elTabTables = req<HTMLElement>(hud, '[data-tab-tables]')
  const elStatusPanel = req<HTMLElement>(hud, '.hud-status')

  /* --------------------------- state --------------------------- */
  const minimap: MinimapHandle = createMinimap(156)
  elMinimapHolder.appendChild(minimap.element)

  const moduleRefs: ModuleRef[] = MODULE_ORDER.map((id) => ({
    id,
    el: req<HTMLElement>(hud, `[data-module="${id}"]`),
    damaged: false,
  }))

  let visible = false
  let blocked = false
  const tankById = new Map<number, TankState>()
  let lastTanksRef: TankState[] | null = null
  let rosterRows: RosterRowRef[] = []
  const markerRefs = new Map<number, MarkerRef>()
  let shellRefs: ShellSlotRef[] = []
  let seenEnemies = new Set<number>()
  const captureDisputed = { ally: false, enemy: false }
  let lastFrame: HudFrame | null = null
  let tabOpen = false
  let f1Open = false
  let lastSpotNotice = -10000
  let lastTabRender = -1000
  let flashUntil = 0
  let flashPeak = 0
  let lastFlashOpacity = -1
  const timers = new Set<number>()

  /* --------------------------- caches --------------------------- */
  const lastAllyHpW = new Last(-1)
  const lastAllyHpNum = new Last(-1)
  const lastAllyAlive = new Last(-1)
  const lastEnemyHpW = new Last(-1)
  const lastEnemyHpNum = new Last(-1)
  const lastEnemyAlive = new Last(-1)
  const lastTimerText = new Last('')
  const lastTimerLow = new Last(false)
  const lastCapAllyW = new Last(-1)
  const lastCapEnemyW = new Last(-1)
  const lastCapAllyPct = new Last(-1)
  const lastCapEnemyPct = new Last(-1)
  const lastCapAllyOn = new Last(false)
  const lastCapEnemyOn = new Last(false)
  const lastAlertKey = new Last('')
  const lastFpsVisible = new Last(false)
  const lastFps = new Last(-1)
  const lastHpW = new Last(-1)
  const lastHpText = new Last('')
  const lastLowHp = new Last(false)
  const lastSpeed = new Last('')
  const lastSpotKey = new Last('')
  const lastRepairKey = new Last('')
  const lastPlayerHpLow = new Last(false)
  const lastReticleMode = new Last('')
  const lastPenClass = new Last('')
  const lastDispSize = new Last(-1)
  const lastReloadOffset = new Last(-1)
  const lastReloadText = new Last('')
  const lastReloadReady = new Last(false)
  const lastZoom = new Last('')
  const lastFovText = new Last('')
  const lastTargetKey = new Last('')
  const lastTargetVisible = new Last(false)
  const lastDeadVisible = new Last(false)
  const lastDeadObs = new Last('')
  const lastCountdownText = new Last('')
  const lastCountdownVisible = new Last(false)

  function later(fn: () => void, ms: number): void {
    const id = window.setTimeout(() => {
      timers.delete(id)
      fn()
    }, ms)
    timers.add(id)
  }

  function clearTransient(): void {
    for (const id of timers) window.clearTimeout(id)
    timers.clear()
    elNotices.innerHTML = ''
    elKillFeed.innerHTML = ''
    elCombatLog.innerHTML = ''
    elHitFloat.innerHTML = ''
    elArcs.innerHTML = ''
  }

  /* --------------------------- transient nodes --------------------------- */
  function addNotice(text: string, kind: 'info' | 'good' | 'bad' | 'start' = 'info', ms = 2200): void {
    const node = createEl('div', `notice notice-${kind}`)
    node.textContent = text
    elNotices.appendChild(node)
    while (elNotices.children.length > 4) elNotices.firstElementChild?.remove()
    later(() => {
      node.classList.add('is-out')
      later(() => node.remove(), 240)
    }, ms)
  }

  function addKillFeed(ev: TankDestroyedEvent): void {
    const node = createEl('div', `kill-item team-${ev.team}${ev.byPlayer ? ' by-player' : ''}`)
    const killerText = ev.byPlayer ? '指挥官' : ev.attackerName || ''
    const vehicleName = tankById.get(ev.tankId)?.spec.name ?? ''
    node.innerHTML =
      `<span class="ki-mark">${svgKill()}</span>` +
      `<div class="ki-text">${killerText ? `<b class="ki-killer">${escapeHtml(killerText)}</b><span class="ki-verb">击毁</span>` : '<span class="ki-verb">被击毁</span>'}<b class="ki-victim">${escapeHtml(ev.name)}</b></div>` +
      `<span class="ki-veh">${escapeHtml(vehicleName)}</span>`
    elKillFeed.appendChild(node)
    while (elKillFeed.children.length > 3) elKillFeed.firstElementChild?.remove()
    later(() => {
      node.classList.add('is-out')
      later(() => node.remove(), 280)
    }, 6200)
  }

  function addCombatLog(text: string, tone: 'good' | 'mid' | 'bad'): void {
    const node = createEl('div', `log-line tone-${tone}`)
    node.textContent = text
    elCombatLog.appendChild(node)
    while (elCombatLog.children.length > 5) elCombatLog.firstElementChild?.remove()
    later(() => {
      node.classList.add('is-out')
      later(() => node.remove(), 260)
    }, 4400)
  }

  function addFloat(main: string, tone: 'good' | 'mid' | 'bad' | 'kill' | 'big', sub?: string): void {
    const node = createEl('div', `float-item tone-${tone}`)
    const mainEl = createEl('div', 'fi-main')
    mainEl.textContent = main
    node.appendChild(mainEl)
    if (sub) {
      const subEl = createEl('div', 'fi-sub')
      subEl.textContent = sub
      node.appendChild(subEl)
    }
    node.style.setProperty('--fx', `${Math.round((Math.random() - 0.5) * 34)}px`)
    elHitFloat.appendChild(node)
    while (elHitFloat.children.length > 5) elHitFloat.firstElementChild?.remove()
    later(() => node.remove(), 1850)
  }

  function addHitArc(angle: number, damaging: boolean): void {
    const node = createEl('div', `arc-item ${damaging ? 'is-hit' : 'is-block'}`)
    node.innerHTML =
      `<div class="arc-rot" style="transform: rotate(${angle.toFixed(3)}rad)">` +
      '<svg viewBox="0 0 300 300" aria-hidden="true"><path d="M100.6 27.6 A132 132 0 0 1 199.4 27.6"/></svg>' +
      '</div>'
    elArcs.appendChild(node)
    later(() => node.remove(), 950)
  }

  function triggerDamageFlash(damage: number, maxHp: number): void {
    const now = performance.now()
    const frac = maxHp > 0 ? damage / maxHp : 0.1
    flashPeak = clamp(0.35 + frac * 1.9, 0.35, 0.85)
    flashUntil = now + 430
  }

  /* --------------------------- show / hide --------------------------- */
  function buildRosterRow(t: TankState): { el: HTMLElement; hpFill: HTMLElement; killsEl: HTMLElement } {
    const row = createEl('div', 'roster-row')
    row.dataset.tid = String(t.id)
    row.innerHTML =
      `<span class="rr-cls">${svgTankClass(t.spec.cls)}</span>` +
      `<div class="rr-main">` +
      `<div class="rr-top"><span class="rr-name">${escapeHtml(t.name)}</span><span class="rr-veh">${escapeHtml(t.spec.name)}</span></div>` +
      `<div class="rr-hp"><i></i><span class="rr-q">?</span></div>` +
      `</div>` +
      `<span class="rr-kills"><b>0</b></span>`
    const hpFill = req<HTMLElement>(row, '.rr-hp i')
    const killsEl = req<HTMLElement>(row, '.rr-kills b')
    return { el: row, hpFill, killsEl }
  }

  function buildMarker(t: TankState): MarkerRef {
    const el = createEl('div', `marker team-${t.team}`)
    const enemy = t.team === 'enemy'
    el.innerHTML =
      `<div class="marker-card">` +
      `<div class="mk-line"><span class="mk-cls">${svgTankClass(t.spec.cls)}</span><span class="mk-name">${escapeHtml(t.name)}</span>${enemy ? '<span class="mk-dist"></span>' : ''}</div>` +
      `${enemy ? `<div class="mk-sub">${escapeHtml(t.spec.name)}</div>` : ''}` +
      `<div class="mk-hp"><i></i></div>` +
      `</div>` +
      `<div class="mk-pointer"></div>` +
      `<div class="mk-edge"><span></span></div>`
    elMarkers.appendChild(el)
    return {
      id: t.id,
      team: t.team,
      el,
      hpFill: req<HTMLElement>(el, '.mk-hp i'),
      distEl: enemy ? req<HTMLElement>(el, '.mk-dist') : createEl('span'),
      edgeEl: req<HTMLElement>(el, '.mk-edge'),
      visible: true,
      x: -9999,
      y: -9999,
      edge: false,
      ang: 99,
      w: -1,
      dist: '',
      hpHidden: false,
    }
  }

  function show(player: TankState, tanks: TankState[]): void {
    visible = true
    blocked = false
    tabOpen = false
    f1Open = false
    elTab.classList.remove('is-open')
    elF1.classList.remove('is-open')
    clearTransient()

    tankById.clear()
    for (const t of tanks) tankById.set(t.id, t)
    lastTanksRef = tanks
    seenEnemies = new Set<number>()
    captureDisputed.ally = false
    captureDisputed.enemy = false
    lastFrame = null
    flashUntil = 0
    flashPeak = 0
    lastFlashOpacity = -1
    lastSpotNotice = -10000

    // rosters
    elAllyRows.innerHTML = ''
    elEnemyRows.innerHTML = ''
    rosterRows = []
    const ordered = [...tanks].sort((a, b) => a.team.localeCompare(b.team) || a.slot - b.slot || a.id - b.id)
    for (const t of ordered) {
      const built = buildRosterRow(t)
      ;(t.team === 'ally' ? elAllyRows : elEnemyRows).appendChild(built.el)
      rosterRows.push({
        id: t.id,
        team: t.team,
        el: built.el,
        hpFill: built.hpFill,
        killsEl: built.killsEl,
        state: '',
        hpW: -1,
        kills: -1,
      })
    }

    // markers
    elMarkers.innerHTML = ''
    markerRefs.clear()
    for (const t of tanks) {
      if (t.isPlayer) continue
      markerRefs.set(t.id, buildMarker(t))
    }

    // shells
    const spec = player.spec
    elShellSlots.innerHTML = SHELL_ORDER.map((type, i) => {
      const s = shellSpec(spec, type)
      return (
        `<div class="shell-slot" data-shell="${type}">` +
        `<span class="ss-key">${i + 1}</span>` +
        `<span class="ss-short">${s.short}</span>` +
        `<span class="ss-name">${s.name}</span>` +
        `<span class="ss-count">0</span>` +
        `</div>`
      )
    }).join('')
    shellRefs = SHELL_ORDER.map((type) => ({
      type,
      el: req<HTMLElement>(elShellSlots, `[data-shell="${type}"]`),
      countEl: req<HTMLElement>(elShellSlots, `[data-shell="${type}"] .ss-count`),
      state: '',
      count: -1,
    }))

    // static player identity
    elStatusCls.innerHTML = svgTankClass(spec.cls)
    elStatusName.textContent = '指挥官'
    elStatusVeh.textContent = spec.name

    // reset caches
    lastAllyHpW.value = -1
    lastAllyHpNum.value = -1
    lastAllyAlive.value = -1
    lastEnemyHpW.value = -1
    lastEnemyHpNum.value = -1
    lastEnemyAlive.value = -1
    lastTimerText.value = ''
    lastTimerLow.value = false
    lastCapAllyW.value = -1
    lastCapEnemyW.value = -1
    lastCapAllyPct.value = -1
    lastCapEnemyPct.value = -1
    lastCapAllyOn.value = false
    lastCapEnemyOn.value = false
    lastAlertKey.value = ''
    lastFpsVisible.value = false
    lastFps.value = -1
    lastHpW.value = -1
    lastHpText.value = ''
    lastLowHp.value = false
    lastSpeed.value = ''
    lastSpotKey.value = ''
    lastRepairKey.value = ''
    lastPlayerHpLow.value = false
    lastReticleMode.value = ''
    lastPenClass.value = ''
    lastDispSize.value = -1
    lastReloadOffset.value = -1
    lastReloadText.value = ''
    lastReloadReady.value = false
    lastZoom.value = ''
    lastFovText.value = ''
    lastTargetKey.value = ''
    lastTargetVisible.value = false
    lastDeadVisible.value = false
    lastDeadObs.value = ''
    lastCountdownText.value = ''
    lastCountdownVisible.value = false
    for (const m of moduleRefs) m.damaged = false
    for (const ref of markerRefs.values()) {
      ref.visible = false
      ref.el.classList.add('is-hidden')
    }
    for (const row of rosterRows) row.state = ''
    for (const sh of shellRefs) sh.state = ''
    for (const mod of moduleRefs) mod.el.classList.remove('is-damaged')

    elStatusPanel.classList.remove('is-lowhp')
    hud.classList.remove('is-lowhp', 'is-sniper')
    elDamageFlash.style.opacity = '0'
    elFpsWrap.classList.remove('is-visible')
    elTimerWrap.classList.remove('is-low')
    elCapRowAlly.classList.remove('is-active')
    elCapRowEnemy.classList.remove('is-active')
    elAlert.classList.remove('is-visible')
    elReticle.classList.remove('is-sniper', 'is-hidden')
    elTarget.classList.remove('is-visible')
    elDead.classList.remove('is-visible')
    elCountdown.classList.remove('is-visible')
    elReloadRing.classList.remove('is-ready')
    elReloadText.classList.remove('is-ready')
    elPlayerHp.classList.remove('is-low')
    lastTabRender = -1000
    hud.classList.add('is-open')
  }

  function hide(): void {
    if (!visible) return
    visible = false
    closeTabBoard()
    elF1.classList.remove('is-open')
    f1Open = false
    clearTransient()
    hud.classList.remove('is-open', 'is-lowhp')
    elDamageFlash.style.opacity = '0'
    lastFlashOpacity = -1
  }

  function closeTabBoard(): void {
    if (!tabOpen) return
    tabOpen = false
    elTab.classList.remove('is-open')
  }

  function setBlocked(next: boolean): void {
    blocked = next
    if (blocked) closeTabBoard()
  }

  /* --------------------------- event processing --------------------------- */
  function handleArmor(ev: ArmorEvent, frame: HudFrame): void {
    const player = frame.player
    const part = armorPartLabel(ev.armorPart)
    const label = outcomeLabel(ev.outcome)
    const dmg = ev.damage > 0 ? `−${formatInt(ev.damage)}` : ''
    if (ev.attackerIsPlayer) {
      let main = label
      if (ev.outcome === 'penetrated') main = `击穿 ${dmg}`
      else if (ev.outcome === 'heSplash') main = ev.damage > 0 ? `溅射 ${dmg}` : '未击穿'
      else if (ev.outcome === 'tracked') main = '命中履带'
      else if (ev.outcome === 'ricochet') main = '跳弹'
      else if (ev.outcome === 'nonPenetrated') main = '未击穿'
      const tone = ev.outcome === 'penetrated' ? 'good' : 'mid'
      if (!ev.destroyed) addFloat(main, tone, ev.targetName)
      addCombatLog(`${label} ${ev.targetName} · ${part}${ev.damage > 0 ? ` ${dmg}` : ''}`, ev.outcome === 'penetrated' ? 'good' : 'mid')
    } else if (ev.targetIsPlayer) {
      const attacker = tankById.get(ev.attackerId)
      const angle = attacker ? hitArcAngle(attacker.x, attacker.z, player.x, player.z, frame.camYaw) : 0
      addHitArc(angle, ev.damage > 0)
      triggerDamageFlash(ev.damage, player.maxHp)
      const main = ev.damage > 0 ? `−${formatInt(ev.damage)}` : label
      addFloat(main, 'bad', ev.attackerName)
      addCombatLog(`${ev.attackerName} ${label} · ${part}${ev.damage > 0 ? ` ${dmg}` : ''}`, 'bad')
    }
  }

  function processEvents(frame: HudFrame, now: number): void {
    const player = frame.player
    const repaired: string[] = []
    for (const ev of frame.events) {
      switch (ev.type) {
        case 'battleStart':
          addNotice('战斗开始', 'start', 1800)
          break
        case 'battleEnd':
          addNotice(`战斗结束 · ${resultTitle(ev.result)}`, ev.result === 'victory' ? 'good' : ev.result === 'defeat' ? 'bad' : 'info', 2600)
          break
        case 'tankDestroyed':
          addKillFeed(ev)
          if (ev.team === 'enemy') seenEnemies.add(ev.tankId)
          addNotice(ev.team === 'enemy' ? '敌方坦克被击毁' : '我方坦克被击毁', ev.team === 'enemy' ? 'good' : 'bad', 2300)
          if (ev.byPlayer) addFloat('击毁', 'kill', ev.name)
          break
        case 'armor':
          handleArmor(ev, frame)
          break
        case 'spot':
          if (ev.team === 'ally' && ev.spotted) {
            if (now - lastSpotNotice > 2600) {
              lastSpotNotice = now
              addNotice('发现敌方坦克', 'info', 1900)
            }
          }
          break
        case 'module':
          if (ev.tankId === player.id) {
            if (ev.damaged) addNotice(`模块受损：${MODULE_LABEL[ev.module]}`, 'bad', 2200)
            else repaired.push(MODULE_LABEL[ev.module])
          }
          break
        case 'capture':
          if (ev.team === 'ally') captureDisputed.ally = ev.disputed
          else captureDisputed.enemy = ev.disputed
          break
        default:
          break
      }
    }
    if (repaired.length > 0) addNotice(`已修复：${repaired.join('、')}`, 'good', 1900)
  }

  /* --------------------------- per-frame update --------------------------- */
  function update(frame: HudFrame): void {
    if (!visible) return
    lastFrame = frame
    const player = frame.player
    const now = performance.now()

    if (frame.tanks !== lastTanksRef) {
      lastTanksRef = frame.tanks
      tankById.clear()
      for (const t of frame.tanks) tankById.set(t.id, t)
    }

    // ---- top bar: team HP / alive ----
    const tally = summarizeTeams(frame.tanks)
    const allyW = tally.ally.maxHp > 0 ? Math.round((tally.ally.hp / tally.ally.maxHp) * 1000) / 10 : 0
    const enemyW = tally.enemy.maxHp > 0 ? Math.round((tally.enemy.hp / tally.enemy.maxHp) * 1000) / 10 : 0
    if (lastAllyHpW.set(allyW)) elAllyHp.style.width = `${allyW}%`
    if (lastEnemyHpW.set(enemyW)) elEnemyHp.style.width = `${enemyW}%`
    const allyHpInt = Math.round(tally.ally.hp)
    const enemyHpInt = Math.round(tally.enemy.hp)
    if (lastAllyHpNum.set(allyHpInt)) elAllyHpNum.textContent = formatGrouped(allyHpInt)
    if (lastEnemyHpNum.set(enemyHpInt)) elEnemyHpNum.textContent = formatGrouped(enemyHpInt)
    if (lastAllyAlive.set(tally.ally.alive)) elAllyAlive.textContent = String(tally.ally.alive)
    if (lastEnemyAlive.set(tally.enemy.alive)) elEnemyAlive.textContent = String(tally.enemy.alive)

    // ---- timer ----
    const remaining = frame.phase === 'countdown' ? frame.timeLimit : Math.max(0, frame.timeLimit - frame.time)
    const timerText = formatClock(remaining)
    if (lastTimerText.set(timerText)) elTimer.textContent = timerText
    if (lastTimerLow.set(remaining <= 60 && frame.phase === 'running')) elTimerWrap.classList.toggle('is-low', remaining <= 60 && frame.phase === 'running')

    // ---- capture bars & alert ----
    const capAlly = clamp(frame.capture.ally, 0, 1)
    const capEnemy = clamp(frame.capture.enemy, 0, 1)
    if (lastCapAllyW.set(Math.round(capAlly * 1000) / 10)) elCapAlly.style.width = `${(Math.round(capAlly * 1000) / 10).toFixed(1)}%`
    if (lastCapEnemyW.set(Math.round(capEnemy * 1000) / 10)) elCapEnemy.style.width = `${(Math.round(capEnemy * 1000) / 10).toFixed(1)}%`
    const capAllyPct = Math.round(capAlly * 100)
    const capEnemyPct = Math.round(capEnemy * 100)
    if (lastCapAllyPct.set(capAllyPct)) elCapAllyPct.textContent = `${capAllyPct}%`
    if (lastCapEnemyPct.set(capEnemyPct)) elCapEnemyPct.textContent = `${capEnemyPct}%`
    const allyCapturing = capAlly > 0.001 || captureDisputed.ally
    const enemyCapturing = capEnemy > 0.001 || captureDisputed.enemy
    if (lastCapAllyOn.set(allyCapturing)) elCapRowAlly.classList.toggle('is-active', allyCapturing)
    if (lastCapEnemyOn.set(enemyCapturing)) elCapRowEnemy.classList.toggle('is-active', enemyCapturing)

    let alertText = ''
    let alertPct = ''
    let alertTone = 'good'
    if (enemyCapturing) {
      alertText = captureDisputed.enemy ? '我方基地争夺中' : '基地正在被占领'
      alertPct = `${Math.round(capEnemy * 100)}%`
      alertTone = 'danger'
    } else if (allyCapturing) {
      alertText = captureDisputed.ally ? '敌方基地争夺中' : '正在占领敌方基地'
      alertPct = `${Math.round(capAlly * 100)}%`
      alertTone = captureDisputed.ally ? 'warn' : 'good'
    }
    const alertKey = alertText ? `${alertTone}|${alertText}|${alertPct}` : ''
    if (lastAlertKey.set(alertKey)) {
      elAlert.classList.toggle('is-visible', !!alertText)
      if (alertText) {
        elAlert.dataset.tone = alertTone
        elAlertText.textContent = alertText
        elAlertPct.textContent = alertPct
      }
    }

    // ---- FPS ----
    const showFps = getSettings().showFps
    if (lastFpsVisible.set(showFps)) elFpsWrap.classList.toggle('is-visible', showFps)
    if (showFps && lastFps.set(frame.fps)) elFps.textContent = String(Math.round(frame.fps))

    // ---- events ----
    if (frame.events.length > 0) processEvents(frame, now)

    // ---- rosters ----
    for (const row of rosterRows) {
      const t = tankById.get(row.id)
      if (!t) continue
      const unspotted = row.team === 'enemy' && t.alive && !t.spottedByPlayer
      const stateKey = `${t.alive ? 1 : 0}${unspotted ? 'u' : ''}${t.isPlayer ? 'p' : ''}`
      if (stateKey !== row.state) {
        row.state = stateKey
        row.el.classList.toggle('is-dead', !t.alive)
        row.el.classList.toggle('is-unspotted', unspotted)
        row.el.classList.toggle('is-player', t.isPlayer)
      }
      const frac = t.alive && t.maxHp > 0 ? clamp(t.hp / t.maxHp, 0, 1) : 0
      const w = unspotted ? 0 : Math.round(frac * 1000) / 10
      if (w !== row.hpW) {
        row.hpW = w
        row.hpFill.style.width = `${w}%`
      }
      if (t.kills !== row.kills) {
        row.kills = t.kills
        row.killsEl.textContent = String(t.kills)
      }
    }

    // ---- player status ----
    const hpFrac = player.maxHp > 0 ? clamp(player.hp / player.maxHp, 0, 1) : 0
    const hpW = Math.round(hpFrac * 1000) / 10
    if (lastHpW.set(hpW)) elPlayerHp.style.width = `${hpW}%`
    const hpText = `${Math.max(0, Math.ceil(player.hp))} / ${player.maxHp}`
    if (lastHpText.set(hpText)) elPlayerHpText.textContent = hpText
    const lowHp = player.alive && hpFrac < 0.25
    if (lastLowHp.set(lowHp)) {
      hud.classList.toggle('is-lowhp', lowHp)
      elStatusPanel.classList.toggle('is-lowhp', lowHp)
    }
    if (lastPlayerHpLow.set(hpFrac < 0.25)) elPlayerHp.classList.toggle('is-low', hpFrac < 0.25)
    const speedText = formatSpeed(player.speed)
    if (lastSpeed.set(speedText)) elSpeed.textContent = speedText

    for (const mod of moduleRefs) {
      const damaged = !!player.modules[mod.id]
      if (damaged !== mod.damaged) {
        mod.damaged = damaged
        mod.el.classList.toggle('is-damaged', damaged)
      }
    }

    const spotted = frame.playerSpotted || player.isSpotted
    const spotKey = !player.alive ? 'dead' : spotted ? 'spotted' : player.inBush ? 'bush' : 'hidden'
    if (lastSpotKey.set(spotKey)) {
      elSpotBadge.classList.toggle('is-spotted', spotKey === 'spotted')
      elSpotBadge.classList.toggle('is-bush', spotKey === 'bush')
      elSpotBadge.textContent =
        spotKey === 'dead' ? '已击毁' : spotKey === 'spotted' ? '已被点亮' : spotKey === 'bush' ? '隐蔽中' : '未被点亮'
    }

    const charges = player.repairCharges
    const cooldown = player.repairCooldown
    const repairReady = charges > 0 && cooldown <= 0
    const repairState = charges <= 0 ? 'empty' : cooldown > 0 ? 'cooling' : 'ready'
    const repairKey = `${charges}|${Math.ceil(cooldown)}|${repairState}`
    if (lastRepairKey.set(repairKey)) {
      elRepair.dataset.state = repairState
      elRepairCharges.textContent = `×${charges}`
      elRepairState.textContent = charges <= 0 ? '已耗尽' : cooldown > 0 ? `冷却 ${Math.ceil(cooldown)}s` : '就绪'
      const fillPct = repairReady ? 100 : cooldown > 0 ? clamp((1 - cooldown / 40) * 100, 0, 100) : 0
      elRepairFill.style.width = `${fillPct.toFixed(1)}%`
    }

    // ---- shells ----
    for (const slot of shellRefs) {
      const selected = player.shell === slot.type
      const count = player.ammo[slot.type] ?? 0
      const key = `${selected ? 1 : 0}|${count}`
      if (key !== slot.state) {
        slot.state = key
        slot.el.classList.toggle('is-selected', selected)
        slot.el.classList.toggle('is-empty', count <= 0)
      }
      if (count !== slot.count) {
        slot.count = count
        slot.countEl.textContent = String(count)
      }
    }

    // ---- reticle / target ----
    const showReticle = player.alive && frame.phase === 'running'
    const reticleMode = !showReticle ? 'hidden' : frame.sniper ? 'sniper' : 'third'
    if (lastReticleMode.set(reticleMode)) {
      elReticle.classList.toggle('is-hidden', !showReticle)
      elReticle.classList.toggle('is-sniper', reticleMode === 'sniper')
      hud.classList.toggle('is-sniper', reticleMode === 'sniper')
    }
    if (showReticle) {
      const target = frame.aim?.targetId != null ? tankById.get(frame.aim.targetId) : undefined
      const penClass = target && frame.aim?.penChance ? `pen-${frame.aim.penChance}` : 'pen-idle'
      if (lastPenClass.set(penClass)) {
        elReticle.classList.remove('pen-idle', 'pen-high', 'pen-medium', 'pen-low', 'pen-none')
        elReticle.classList.add(penClass)
      }

      const h = window.innerHeight
      const radius = computeDispersionRadiusPx(player.dispersion, frame.fov, h)
      const size = Math.round(radius * 2)
      if (lastDispSize.set(size)) {
        elDispersion.style.width = `${size}px`
        elDispersion.style.height = `${size}px`
      }

      const reloading = player.reload > 0 && player.reloadTotal > 0
      const progress = reloading ? 1 - clamp(player.reload / player.reloadTotal, 0, 1) : 1
      const offset = Math.round(RELOAD_RING_C * (1 - progress) * 10) / 10
      if (lastReloadOffset.set(offset)) elReloadRing.style.strokeDashoffset = String(offset)
      if (lastReloadReady.set(!reloading)) {
        elReloadRing.classList.toggle('is-ready', !reloading)
      }
      const reloadText = reloading ? formatReload(player.reload) : '就绪'
      if (lastReloadText.set(reloadText)) {
        elReloadText.textContent = reloadText
        elReloadText.classList.toggle('is-ready', !reloading)
      }

      if (frame.sniper) {
        const zoomText = `${Number.isInteger(frame.zoom) ? frame.zoom : frame.zoom.toFixed(1)}×`
        if (lastZoom.set(zoomText)) elScopeZoom.textContent = zoomText
        const fovText = `FOV ${frame.fov.toFixed(1)}°`
        if (lastFovText.set(fovText)) elScopeFov.textContent = fovText
      }

      // target info
      const targetVisible = !!target && !!frame.aim
      if (lastTargetVisible.set(targetVisible)) elTarget.classList.toggle('is-visible', targetVisible)
      if (target && frame.aim) {
        const aim = frame.aim
        const chance = aim.penChance ?? 'none'
        const tKey = `${target.id}|${Math.round(aim.distance)}|${Math.ceil(target.hp)}|${aim.effectiveArmor != null ? Math.round(aim.effectiveArmor) : -1}|${chance}|${target.spec.name}`
        if (lastTargetKey.set(tKey)) {
          elTargetCls.innerHTML = svgTankClass(target.spec.cls)
          elTargetName.textContent = target.name
          elTargetDist.textContent = `${Math.round(aim.distance)} m`
          elTargetVeh.textContent = target.spec.name
          const tf = target.maxHp > 0 ? clamp(target.hp / target.maxHp, 0, 1) : 0
          elTargetHp.style.width = `${(tf * 100).toFixed(1)}%`
          elTargetHpText.textContent = `${Math.max(0, Math.ceil(target.hp))} / ${target.maxHp}`
          elTargetArmor.textContent = aim.effectiveArmor != null ? `等效 ${Math.round(aim.effectiveArmor)} mm` : ''
          elTargetPen.className = `rtt-pen pen-${chance}`
          elTargetPenText.textContent = PEN_CHANCE_LABEL[chance]
        }
      }
    } else {
      if (lastTargetVisible.set(false)) elTarget.classList.remove('is-visible')
    }

    // ---- countdown ----
    const cdVisible = frame.phase === 'countdown'
    if (lastCountdownVisible.set(cdVisible)) elCountdown.classList.toggle('is-visible', cdVisible)
    if (cdVisible) {
      const cdText = String(Math.max(1, Math.ceil(frame.countdown)))
      if (lastCountdownText.set(cdText)) {
        elCountdownNum.textContent = cdText
        elCountdownNum.classList.remove('is-tick')
        void elCountdownNum.offsetWidth
        elCountdownNum.classList.add('is-tick')
      }
    }

    // ---- dead overlay ----
    const deadVisible = !player.alive
    if (lastDeadVisible.set(deadVisible)) elDead.classList.toggle('is-visible', deadVisible)
    if (deadVisible) {
      const obs = frame.observedTankId != null ? tankById.get(frame.observedTankId) : undefined
      const obsText = !obs || obs.isPlayer ? '观战中 · 你' : `${obs.name} · ${obs.spec.name}${obs.alive ? '' : '（残骸）'}`
      if (lastDeadObs.set(obsText)) elObserved.textContent = obsText
    }

    updateMarkers(frame)
    minimap.update(frame, seenEnemies)

    // ---- damage flash decay ----
    let flashOpacity = 0
    if (now < flashUntil) {
      flashOpacity = Math.round(((flashUntil - now) / 430) * flashPeak * 100) / 100
    }
    if (flashOpacity !== lastFlashOpacity) {
      lastFlashOpacity = flashOpacity
      elDamageFlash.style.opacity = String(flashOpacity)
    }

    // ---- tab board live refresh (throttled) ----
    if (tabOpen && now - lastTabRender > 260) {
      lastTabRender = now
      renderTabBoard(frame)
    }

  }

  function updateMarkers(frame: HudFrame): void {
    const w = window.innerWidth
    const h = window.innerHeight
    const feedWidth = w <= 820 ? 176 : w <= 1120 ? 250 : 292
    const sideInset = Math.min(w * 0.3, feedWidth + 24)
    const posInsets = {
      top: w <= 820 ? 96 : 104,
      bottom: h <= 700 ? 138 : 154,
      left: sideInset,
      right: sideInset,
    }
    const seen = new Set<number>()
    for (const m of frame.markers) {
      if (m.isPlayer) continue
      const ref = markerRefs.get(m.tankId)
      if (!ref) continue
      if (!m.alive) continue
      seen.add(m.tankId)
      if (!ref.visible) {
        ref.visible = true
        ref.el.classList.remove('is-hidden')
      }
      const pos = clampMarkerPosition(m.x, m.y, w, h, 0, posInsets)
      const px = Math.round(pos.x)
      const py = Math.round(pos.y)
      if (px !== ref.x || py !== ref.y) {
        ref.x = px
        ref.y = py
        ref.el.style.transform = `translate3d(${px}px, ${py}px, 0) translate(-50%, -100%)`
      }
      if (pos.clamped !== ref.edge) {
        ref.edge = pos.clamped
        ref.el.classList.toggle('is-edge', pos.clamped)
      }
      if (pos.clamped) {
        const ang = Math.round(pos.angle * 100) / 100
        if (ang !== ref.ang) {
          ref.ang = ang
          ref.edgeEl.style.transform = `rotate(${ang}rad)`
        }
      }
      const hpW = Math.round(clamp(m.hpFrac, 0, 1) * 1000) / 10
      if (hpW !== ref.w) {
        ref.w = hpW
        ref.hpFill.style.width = `${hpW}%`
      }
      const hpHidden = m.team === 'enemy' && !m.onScreen
      if (hpHidden !== ref.hpHidden) {
        ref.hpHidden = hpHidden
        ref.el.classList.toggle('is-compact', hpHidden)
      }
      if (ref.team === 'enemy') {
        const dist = `${Math.round(m.distance)}m`
        if (dist !== ref.dist) {
          ref.dist = dist
          ref.distEl.textContent = dist
        }
      }
    }
    for (const ref of markerRefs.values()) {
      if (ref.visible && !seen.has(ref.id)) {
        ref.visible = false
        ref.el.classList.add('is-hidden')
      }
    }
  }

  function renderTabBoard(frame: HudFrame): void {
    const aliveAllies = frame.tanks.filter((t) => t.team === 'ally' && t.alive).length
    const aliveEnemies = frame.tanks.filter((t) => t.team === 'enemy' && t.alive).length
    const remaining = frame.phase === 'countdown' ? frame.timeLimit : Math.max(0, frame.timeLimit - frame.time)
    elTabMeta.textContent = `剩余 ${formatClock(remaining)} · 我方存活 ${aliveAllies} · 敌方存活 ${aliveEnemies}`
    const tableHtml = (team: Team): string => {
      const list = frame.tanks
        .filter((t) => t.team === team)
        .sort((a, b) => scoreOfTank(b) - scoreOfTank(a) || b.damageDealt - a.damageDealt || a.id - b.id)
      const rows = list
        .map((t) => {
          return (
            `<tr class="${t.isPlayer ? 'is-player' : ''} ${t.alive ? '' : 'is-dead'}">` +
            `<td class="tb-name"><span class="tb-ic">${svgTankClass(t.spec.cls)}</span><span>${escapeHtml(t.name)}</span>${t.isPlayer ? '<em>你</em>' : ''}</td>` +
            `<td class="tb-veh">${escapeHtml(t.spec.name)}</td>` +
            `<td class="num">${formatInt(t.kills)}</td>` +
            `<td class="num">${formatGrouped(t.damageDealt)}</td>` +
            `<td class="num">${formatGrouped(t.damageBlocked)}</td>` +
            `<td class="num">${formatGrouped(t.assisted)}</td>` +
            `<td class="num tb-score">${formatGrouped(scoreOfTank(t))}</td>` +
            `<td class="num tb-hp">${t.alive ? `${Math.ceil(t.hp)}` : '阵亡'}</td>` +
            `</tr>`
          )
        })
        .join('')
      const dmg = list.reduce((s, t) => s + t.damageDealt, 0)
      return (
        `<div class="tab-panel-team team-${team}">` +
        `<div class="tab-team-head"><span>${team === 'ally' ? '我方 · 苏军' : '敌方 · 德军'}</span><span class="tab-team-sum">总伤害 ${formatGrouped(dmg)}</span></div>` +
        `<table class="tab-table"><thead><tr><th>坦克手</th><th>车型</th><th class="num">击毁</th><th class="num">伤害</th><th class="num">阻挡</th><th class="num">协助</th><th class="num">得分</th><th class="num">生命</th></tr></thead>` +
        `<tbody>${rows}</tbody></table></div>`
      )
    }
    elTabTables.innerHTML = tableHtml('ally') + tableHtml('enemy')
  }

  /* --------------------------- keyboard: Tab / F1 --------------------------- */
  const onKeyDown = (e: KeyboardEvent) => {
    if (!visible || blocked) return
    if (e.key === 'Tab') {
      e.preventDefault()
      if (!tabOpen) {
        tabOpen = true
        lastTabRender = performance.now()
        if (lastFrame) renderTabBoard(lastFrame)
        elTab.classList.add('is-open')
      }
    } else if (e.key === 'F1') {
      e.preventDefault()
      f1Open = !f1Open
      elF1.classList.toggle('is-open', f1Open)
    }
  }
  const onKeyUp = (e: KeyboardEvent) => {
    if (e.key === 'Tab' && tabOpen) {
      e.preventDefault()
      closeTabBoard()
    }
  }
  const onBlur = () => closeTabBoard()
  window.addEventListener('keydown', onKeyDown)
  window.addEventListener('keyup', onKeyUp)
  window.addEventListener('blur', onBlur)

  function dispose(): void {
    window.removeEventListener('keydown', onKeyDown)
    window.removeEventListener('keyup', onKeyUp)
    window.removeEventListener('blur', onBlur)
    clearTransient()
    minimap.dispose()
    hud.remove()
  }

  return { show, hide, update, setBlocked, dispose }
}
