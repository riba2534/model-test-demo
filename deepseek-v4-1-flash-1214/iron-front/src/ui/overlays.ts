import { QUALITY_LABELS, clamp } from '../config.ts'
import type { Quality } from '../config.ts'
import type { UIActions } from '../contracts.ts'
import { VEHICLES } from '../data/tanks.ts'
import type { BattleResult, ScoreRow, Settings } from '../types.ts'
import { createEl, escapeHtml, req } from './dom.ts'
import {
  formatGrouped,
  formatInt,
  normalizeLoadingProgress,
  resultReasonLabel,
  resultTitle,
  resultTitleEn,
  sortScoreRows,
  tankClassLabel,
} from './pure.ts'
import { svgBrand, svgClose, svgTankClass } from './icons.ts'

export type ModalKind = 'settings' | 'help'
export type ToastKind = 'info' | 'kill' | 'warn'

export interface OverlayCallbacks {
  settings: Settings
  commitSettings(): void
  onModalChange(open: boolean): void
  unlock(): void
}

export interface OverlayHandle {
  showLoading(progress: number, label: string): void
  hideLoading(): void
  showPause(show: boolean): void
  showResults(result: BattleResult): void
  hideResults(): void
  toast(text: string, kind?: ToastKind): void
  openModal(kind: ModalKind): void
  closeModal(): void
  isModalOpen(): boolean
  dispose(): void
}

const TIPS = [
  '摆正车体、利用装甲倾角，敌方炮弹更容易跳弹。',
  '停在灌木或草垛中可以降低被发现的距离，开火会暂时暴露自己。',
  'APCR 硬芯穿甲弹穿深更高但伤害略低，面对重装甲目标时再切换。',
  '修理箱可以一次性修复全部受损模块，最多携带 2 次，冷却 40 秒。',
  '进入敌方基地圈且圈内没有敌方坦克，就能推进占领进度。',
  '按住 Tab 可以查看双方实时战绩，F1 显示操作提示。',
  '车轮转向与移动都会增大散布，停稳后再开火命中率更高。',
]

const SETTINGS_KEY_ROWS: Array<[string, string]> = [
  ['W / S 或 ↑ / ↓', '前进 / 倒车'],
  ['A / D 或 ← / →', '车体转向'],
  ['鼠标移动', '瞄准（首次点击画面锁定鼠标）'],
  ['鼠标左键', '开火（未锁定鼠标时先点击锁定）'],
  ['鼠标右键 / Shift', '切换狙击镜'],
  ['滚轮', '狙击镜中调节倍率（1× / 2× / 4× / 8×）'],
  ['空格', '手刹'],
  ['1 / 2 / 3', '切换穿甲弹 / 硬芯穿甲弹 / 高爆弹'],
  ['R', '使用修理箱，修复全部受损模块'],
  ['Tab（按住）', '查看双方 14 人实时战绩'],
  ['F1', '显示 / 隐藏操作提示'],
  ['Esc', '暂停菜单（释放鼠标时自动暂停）'],
]

const HELP_POINTS: Array<{ title: string; body: string }> = [
  {
    title: '装甲与角度',
    body: '入射角越大、等效装甲越厚，AP 与 APCR 在大角度下会跳弹。APCR 穿深更高但伤害略低；HE 高爆弹直接命中伤害有限，却能对 3.6 米内其他敌方坦克造成溅射。',
  },
  {
    title: '点亮与隐蔽',
    body: '灌木、芦苇与草垛会降低被发现的距离；移动与开火都会削弱隐蔽。敌方坦克只有被己方点亮后才会显示在视野、小地图与名册血条中。',
  },
  {
    title: '修理箱',
    body: '按 R 一次性修复发动机、履带、火炮、弹药架与观瞄设备。每局携带 2 次，使用后冷却 40 秒；履带被断后无法移动与转向。',
  },
  {
    title: '部件损伤',
    body: '发动机受损降低速度，履带受损无法移动，火炮受损降低转速并扩大散布，弹药架受损延长装填，观瞄受损缩短视野。',
  },
  {
    title: '基地占领',
    body: '进入敌方基地圈且圈内没有敌方坦克即可推进占领（最多 3 辆坦克加速）。圈内双方都有坦克时进入争夺状态，进度冻结；占领进度满或全歼对方即获胜。',
  },
  {
    title: '7v7 团队战斗',
    body: '我方 7 辆苏军坦克对阵敌方 7 辆德军坦克。时间耗尽时按双方存活坦克总血量比例判定胜负，差距小于 2% 为平局。击毁、伤害、抵挡与协助都会转化为经验与银币。',
  },
]

export function createOverlays(root: HTMLElement, actions: UIActions, cb: OverlayCallbacks): OverlayHandle {
  const disposers: Array<() => void> = []
  const timers = new Set<number>()

  function later(fn: () => void, ms: number): number {
    const id = window.setTimeout(() => {
      timers.delete(id)
      fn()
    }, ms)
    timers.add(id)
    return id
  }

  function addWindowListener<K extends keyof WindowEventMap>(
    type: K,
    handler: (ev: WindowEventMap[K]) => void,
    capture: boolean,
  ): void {
    window.addEventListener(type, handler, capture)
    disposers.push(() => window.removeEventListener(type, handler, capture))
  }

  /* ------------------------------------------------------------------ *
   * Loading screen
   * ------------------------------------------------------------------ */
  const loading = createEl('div', 'ui-loading')
  loading.innerHTML = `
    <div class="loading-backdrop"></div>
    <div class="loading-inner">
      <div class="loading-brand">
        ${svgBrand('loading-brand-svg')}
        <div class="loading-brand-text">
          <div class="loading-title">IRON FRONT</div>
          <div class="loading-sub">钢铁前线</div>
        </div>
      </div>
      <div class="loading-tagline">装甲对决 · 7v7 团队战斗</div>
      <div class="loading-progress">
        <div class="loading-track"><div class="loading-fill"></div><div class="loading-sheen"></div></div>
        <div class="loading-meta"><span class="loading-label">正在启动引擎…</span><span class="loading-pct">0%</span></div>
      </div>
      <div class="loading-tip"><span class="tip-tag">战术提示</span><span class="tip-text">${escapeHtml(TIPS[0])}</span></div>
    </div>
    <div class="loading-foot"><span>马利诺夫卡 · MALINOVKA</span><span>标准战斗 7v7</span></div>
  `
  root.appendChild(loading)
  const loadingFill = req<HTMLElement>(loading, '.loading-fill')
  const loadingLabel = req<HTMLElement>(loading, '.loading-label')
  const loadingPct = req<HTMLElement>(loading, '.loading-pct')
  const tipText = req<HTMLElement>(loading, '.tip-text')
  let tipIndex = 0
  let loadingOpen = false
  let loadingHideTimer = 0
  const tipInterval = window.setInterval(() => {
    if (!loadingOpen) return
    tipIndex = (tipIndex + 1) % TIPS.length
    tipText.textContent = TIPS[tipIndex]
    tipText.classList.remove('is-swap')
    void tipText.offsetWidth
    tipText.classList.add('is-swap')
  }, 4600)
  disposers.push(() => window.clearInterval(tipInterval))

  function showLoading(progress: number, label: string): void {
    if (loadingHideTimer) {
      window.clearTimeout(loadingHideTimer)
      timers.delete(loadingHideTimer)
      loadingHideTimer = 0
    }
    loadingOpen = true
    loading.classList.add('is-open')
    loading.classList.remove('is-gone')
    const pct = normalizeLoadingProgress(progress)
    loadingFill.style.width = `${pct.toFixed(1)}%`
    loadingPct.textContent = `${Math.round(pct)}%`
    loadingLabel.textContent = label
    loading.setAttribute('aria-busy', 'true')
  }

  function hideLoading(): void {
    if (!loadingOpen) return
    loadingOpen = false
    loading.classList.remove('is-open')
    loading.classList.add('is-gone')
    loading.setAttribute('aria-busy', 'false')
    loadingHideTimer = later(() => {
      loadingHideTimer = 0
    }, 500)
  }

  /* ------------------------------------------------------------------ *
   * Toasts
   * ------------------------------------------------------------------ */
  const toastLayer = createEl('div', 'ui-toasts')
  root.appendChild(toastLayer)

  function toast(text: string, kind: ToastKind = 'info'): void {
    const node = createEl('div', `toast toast-${kind}`)
    const mark = createEl('span', 'toast-mark')
    const msg = createEl('span', 'toast-text')
    msg.textContent = text
    node.append(mark, msg)
    toastLayer.appendChild(node)
    while (toastLayer.children.length > 4) {
      toastLayer.firstElementChild?.remove()
    }
    later(() => {
      node.classList.add('is-out')
      later(() => node.remove(), 260)
    }, 3000)
  }

  /* ------------------------------------------------------------------ *
   * Settings + help modal
   * ------------------------------------------------------------------ */
  const modal = createEl('div', 'ui-modal')
  modal.innerHTML = `
    <div class="modal-backdrop" data-close></div>
    <div class="modal-panel cut-panel" role="dialog" aria-modal="true">
      <div class="modal-head">
        <div>
          <div class="modal-kicker" data-modal-kicker>SETTINGS</div>
          <h2 class="modal-title" data-modal-title>设置</h2>
        </div>
        <button type="button" class="icon-btn modal-close" data-close aria-label="关闭">${svgClose()}</button>
      </div>
      <div class="modal-body">
        <div class="modal-pane" data-pane="settings"></div>
        <div class="modal-pane" data-pane="help"></div>
      </div>
      <div class="modal-foot">
        <span class="modal-foot-note" data-foot-note>设置自动保存到本机</span>
        <button type="button" class="btn btn-ghost" data-close>关闭</button>
      </div>
    </div>
  `
  root.appendChild(modal)

  const modalKicker = req<HTMLElement>(modal, '[data-modal-kicker]')
  const modalTitle = req<HTMLElement>(modal, '[data-modal-title]')
  const modalFootNote = req<HTMLElement>(modal, '[data-foot-note]')
  const settingsPane = req<HTMLElement>(modal, '[data-pane="settings"]')
  const helpPane = req<HTMLElement>(modal, '[data-pane="help"]')

  settingsPane.innerHTML = `
    <section class="setting-section">
      <div class="setting-row">
        <div class="setting-info"><span class="setting-name">画质</span><span class="setting-desc">调整阴影、植被密度与后处理效果</span></div>
        <div class="segmented" data-quality>
          ${[0, 1, 2, 3]
            .map(
              (q) =>
                `<button type="button" class="seg-btn" data-q="${q}">${QUALITY_LABELS[q as Quality]}</button>`,
            )
            .join('')}
        </div>
      </div>
    </section>
    <section class="setting-section">
      <div class="setting-row setting-row-slider">
        <div class="setting-info"><span class="setting-name">主音量</span></div>
        <div class="slider-wrap"><input type="range" class="slider" data-slider="master" min="0" max="100" step="1" /><span class="slider-val" data-val="master">80%</span></div>
      </div>
      <div class="setting-row setting-row-slider">
        <div class="setting-info"><span class="setting-name">音乐</span></div>
        <div class="slider-wrap"><input type="range" class="slider" data-slider="music" min="0" max="100" step="1" /><span class="slider-val" data-val="music">55%</span></div>
      </div>
      <div class="setting-row setting-row-slider">
        <div class="setting-info"><span class="setting-name">音效</span></div>
        <div class="slider-wrap"><input type="range" class="slider" data-slider="sfx" min="0" max="100" step="1" /><span class="slider-val" data-val="sfx">85%</span></div>
      </div>
      <div class="setting-row setting-row-slider">
        <div class="setting-info"><span class="setting-name">鼠标灵敏度</span></div>
        <div class="slider-wrap"><input type="range" class="slider" data-slider="sensitivity" min="30" max="300" step="5" /><span class="slider-val" data-val="sensitivity">1.00×</span></div>
      </div>
    </section>
    <section class="setting-section">
      <label class="setting-row setting-row-toggle">
        <div class="setting-info"><span class="setting-name">Y 轴反转</span><span class="setting-desc">鼠标下移时炮口上抬</span></div>
        <input type="checkbox" class="switch-input" data-toggle="invertY" /><span class="switch" aria-hidden="true"></span>
      </label>
      <label class="setting-row setting-row-toggle">
        <div class="setting-info"><span class="setting-name">显示 FPS</span><span class="setting-desc">在战斗界面左上角显示帧率</span></div>
        <input type="checkbox" class="switch-input" data-toggle="showFps" /><span class="switch" aria-hidden="true"></span>
      </label>
    </section>
  `

  helpPane.innerHTML = `
    <div class="help-grid">
      <section class="help-section">
        <div class="help-heading">操作说明</div>
        <div class="key-list">
          ${SETTINGS_KEY_ROWS.map(
            ([key, desc]) =>
              `<div class="key-row"><kbd class="key">${escapeHtml(key)}</kbd><span class="key-desc">${escapeHtml(desc)}</span></div>`,
          ).join('')}
        </div>
      </section>
      <section class="help-section">
        <div class="help-heading">玩法要点</div>
        <div class="help-points">
          ${HELP_POINTS.map(
            (p) => `<div class="help-point"><div class="help-point-title">${escapeHtml(p.title)}</div><div class="help-point-body">${escapeHtml(p.body)}</div></div>`,
          ).join('')}
        </div>
      </section>
    </div>
  `

  const qualityBtns = Array.from(settingsPane.querySelectorAll<HTMLButtonElement>('[data-q]'))
  const sliders = Array.from(settingsPane.querySelectorAll<HTMLInputElement>('[data-slider]'))
  const toggles = Array.from(settingsPane.querySelectorAll<HTMLInputElement>('[data-toggle]'))
  const sliderVals = Array.from(settingsPane.querySelectorAll<HTMLElement>('[data-val]'))

  function syncSettingsForm(): void {
    const s = cb.settings
    for (const btn of qualityBtns) {
      btn.classList.toggle('is-active', Number(btn.dataset.q) === s.quality)
    }
    for (const input of sliders) {
      const key = input.dataset.slider
      if (key === 'sensitivity') input.value = String(Math.round(s.sensitivity * 100))
      else if (key === 'master' || key === 'music' || key === 'sfx') input.value = String(Math.round(s[key] * 100))
    }
    for (const v of sliderVals) {
      const key = v.dataset.val
      if (key === 'sensitivity') v.textContent = `${s.sensitivity.toFixed(2)}×`
      else if (key === 'master' || key === 'music' || key === 'sfx') v.textContent = `${Math.round(s[key] * 100)}%`
    }
    for (const t of toggles) {
      const key = t.dataset.toggle
      if (key === 'invertY') t.checked = s.invertY
      else if (key === 'showFps') t.checked = s.showFps
    }
  }

  function onSettingsInput(e: Event): void {
    const target = e.target
    if (!(target instanceof HTMLInputElement)) return
    const sliderKey = target.dataset.slider
    const toggleKey = target.dataset.toggle
    if (sliderKey) {
      const raw = Number(target.value)
      if (sliderKey === 'sensitivity') {
        cb.settings.sensitivity = clamp(raw / 100, 0.3, 3)
      } else if (sliderKey === 'master' || sliderKey === 'music' || sliderKey === 'sfx') {
        cb.settings[sliderKey] = clamp(raw / 100, 0, 1)
      }
      syncSettingsForm()
      cb.commitSettings()
    } else if (toggleKey === 'invertY') {
      cb.settings.invertY = target.checked
      cb.commitSettings()
    } else if (toggleKey === 'showFps') {
      cb.settings.showFps = target.checked
      cb.commitSettings()
    }
  }

  settingsPane.addEventListener('input', onSettingsInput)
  settingsPane.addEventListener('change', onSettingsInput)
  settingsPane.addEventListener('click', (e) => {
    const target = e.target instanceof Element ? e.target.closest<HTMLButtonElement>('[data-q]') : null
    if (!target) return
    cb.unlock()
    cb.settings.quality = clamp(Number(target.dataset.q), 0, 3) as Quality
    syncSettingsForm()
    cb.commitSettings()
  })

  let modalOpen = false
  function openModal(kind: ModalKind): void {
    modalOpen = true
    modalKicker.textContent = kind === 'settings' ? 'SETTINGS' : 'FIELD MANUAL'
    modalTitle.textContent = kind === 'settings' ? '设置' : '操作说明'
    modalFootNote.textContent = kind === 'settings' ? '设置自动保存到本机' : '点击空白处或按 Esc 关闭'
    settingsPane.classList.toggle('is-active', kind === 'settings')
    helpPane.classList.toggle('is-active', kind === 'help')
    if (kind === 'settings') syncSettingsForm()
    modal.classList.add('is-open')
    cb.onModalChange(true)
  }
  function closeModal(): void {
    if (!modalOpen) return
    modalOpen = false
    modal.classList.remove('is-open')
    cb.onModalChange(false)
  }
  modal.addEventListener('click', (e) => {
    const t = e.target instanceof Element ? e.target : null
    if (t && t.closest('[data-close]')) {
      cb.unlock()
      closeModal()
    }
  })
  const onKeyCapture = (e: KeyboardEvent) => {
    if (modalOpen && e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      closeModal()
    }
  }
  addWindowListener('keydown', onKeyCapture, true)

  /* ------------------------------------------------------------------ *
   * Pause screen
   * ------------------------------------------------------------------ */
  const pause = createEl('div', 'ui-pause')
  pause.innerHTML = `
    <div class="pause-backdrop"></div>
    <div class="pause-panel cut-panel">
      <div class="pause-kicker">MISSION PAUSED</div>
      <h2 class="pause-title">战斗暂停</h2>
      <div class="pause-sub">战场已冻结 · 鼠标视角已释放</div>
      <div class="pause-actions">
        <button type="button" class="btn btn-primary btn-lg" data-act="resume">继续战斗</button>
        <button type="button" class="btn btn-lg" data-act="restart">重新开始</button>
        <button type="button" class="btn btn-lg" data-act="garage">返回车库</button>
        <div class="pause-row">
          <button type="button" class="btn btn-ghost" data-act="settings">设置</button>
          <button type="button" class="btn btn-ghost" data-act="help">操作说明</button>
        </div>
      </div>
      <div class="pause-foot">Esc 继续战斗 · 释放鼠标时自动暂停</div>
    </div>
  `
  root.appendChild(pause)
  pause.addEventListener('click', (e) => {
    const t = e.target instanceof Element ? e.target.closest<HTMLButtonElement>('[data-act]') : null
    if (!t) return
    const act = t.dataset.act
    cb.unlock()
    if (act === 'resume') actions.onResume()
    else if (act === 'restart') actions.onRestart()
    else if (act === 'garage') actions.onQuitToGarage()
    else if (act === 'settings') openModal('settings')
    else if (act === 'help') openModal('help')
  })
  function showPause(show: boolean): void {
    pause.classList.toggle('is-open', show)
    if (show) closeModal()
  }

  /* ------------------------------------------------------------------ *
   * Results screen
   * ------------------------------------------------------------------ */
  const results = createEl('div', 'ui-results')
  root.appendChild(results)
  let resultsRaf = 0
  const countUps: Array<{ el: HTMLElement; target: number; fmt: (n: number) => string }> = []

  function scoreTableHtml(team: 'ally' | 'enemy', rows: ScoreRow[]): string {
    const title = team === 'ally' ? '我方 · 苏军' : '敌方 · 德军'
    const body = rows
      .map((r) => {
        const spec = VEHICLES[r.vehicle]
        const cls = spec?.cls ?? r.cls
        const name = spec?.name ?? r.vehicleName
        return (
          `<tr class="${r.isPlayer ? 'is-player' : ''} ${r.alive ? '' : 'is-dead'}">` +
          `<td class="rt-name"><span class="rt-cls">${svgTankClass(cls)}</span><span class="rt-nm">${escapeHtml(r.name)}</span>${r.isPlayer ? '<em class="rt-you">你</em>' : ''}</td>` +
          `<td class="rt-veh">${escapeHtml(name)}</td>` +
          `<td class="num">${formatInt(r.kills)}</td>` +
          `<td class="num">${formatGrouped(r.damage)}</td>` +
          `<td class="num">${formatGrouped(r.blocked)}</td>` +
          `<td class="num rt-score">${formatGrouped(r.score)}</td>` +
          `<td class="num rt-hp">${r.alive ? `${Math.ceil(r.hp)}` : '阵亡'}</td>` +
          `</tr>`
        )
      })
      .join('')
    return `
      <div class="rt-panel rt-${team}">
        <div class="rt-head">
          <span class="rt-team">${title}</span>
          <span class="rt-team-sub">SCORE BOARD</span>
        </div>
        <table class="rt-table">
          <thead><tr><th>坦克手</th><th>车型</th><th class="num">击毁</th><th class="num">伤害</th><th class="num">阻挡</th><th class="num">得分</th><th class="num">生命</th></tr></thead>
          <tbody>${body}</tbody>
        </table>
      </div>
    `
  }

  function showResults(result: BattleResult): void {
    closeModal()
    if (resultsRaf) {
      cancelAnimationFrame(resultsRaf)
      resultsRaf = 0
    }
    countUps.length = 0
    const p = result.player
    const spec = VEHICLES[p.vehicle]
    const vehicleName = spec?.name ?? p.vehicle
    const accuracy = p.shots > 0 ? Math.round((p.hits / p.shots) * 100) : 0
    const sorted = sortScoreRows(result.rows)
    const allyRows = sorted.filter((r) => r.team === 'ally')
    const enemyRows = sorted.filter((r) => r.team === 'enemy')
    const reason = resultReasonLabel(result.result, result.reason)
    const minutes = Math.floor(result.duration / 60)
    const seconds = Math.floor(result.duration % 60)

    const statItems: Array<{ key: string; label: string; value: number; fmt: (n: number) => string; sub?: string }> = [
      { key: 'damage', label: '造成伤害', value: p.damage, fmt: formatGrouped },
      { key: 'kills', label: '击毁', value: p.kills, fmt: formatInt },
      { key: 'blocked', label: '抵挡伤害', value: p.blocked, fmt: formatGrouped },
      { key: 'assisted', label: '协助伤害', value: p.assisted, fmt: formatGrouped },
      { key: 'accuracy', label: '命中率', value: accuracy, fmt: (n) => `${formatInt(n)}%` },
      { key: 'shots', label: '命中 / 开火', value: p.hits, fmt: formatInt, sub: `/ ${p.shots} · 穿透 ${p.penetrations}` },
    ]

    results.innerHTML = `
      <div class="results-backdrop"></div>
      <div class="results-inner">
        <div class="results-banner is-${result.result}">
          <div class="results-kicker">战斗结算 · BATTLE REPORT</div>
          <div class="results-title">${resultTitle(result.result)}</div>
          <div class="results-title-en">${resultTitleEn(result.result)}</div>
          <div class="results-reason">${escapeHtml(reason)} · 用时 ${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}</div>
        </div>
        <div class="results-player cut-panel">
          <div class="rp-id">
            <div class="rp-tank-cls">${spec ? svgTankClass(spec.cls) : ''}</div>
            <div class="rp-id-text">
              <div class="rp-tank">${escapeHtml(vehicleName)}</div>
              <div class="rp-tank-sub">${spec ? `${spec.tier} 级 · ${tankClassLabel(spec.cls)} · ` : ''}指挥官</div>
            </div>
            <div class="rp-badges">
              <span class="rp-badge ${p.survived ? 'is-ok' : 'is-dead'}">${p.survived ? '幸存' : '已击毁'}</span>
              ${p.survived ? `<span class="rp-badge">剩余生命 ${formatInt(p.hpLeft)} / ${formatInt(p.maxHp)}</span>` : ''}
            </div>
          </div>
          <div class="rp-stats">
            ${statItems
              .map(
                (s) =>
                  `<div class="rp-stat"><div class="rp-stat-label">${s.label}</div><div class="rp-stat-val" data-count="${s.key}">0</div>${s.sub ? `<div class="rp-stat-sub" data-sub="${s.key}">${s.sub}</div>` : ''}</div>`,
              )
              .join('')}
          </div>
          <div class="rp-rewards">
            <div class="rp-reward"><span class="rp-reward-label">经验</span><span class="rp-reward-val" data-count="xp">0</span></div>
            <div class="rp-reward"><span class="rp-reward-label">银币</span><span class="rp-reward-val" data-count="credits">0</span></div>
          </div>
        </div>
        <div class="results-tables">
          ${scoreTableHtml('ally', allyRows)}
          ${scoreTableHtml('enemy', enemyRows)}
        </div>
        <div class="results-actions">
          <button type="button" class="btn btn-primary btn-lg" data-act="restart">再战一局</button>
          <button type="button" class="btn btn-lg" data-act="garage">返回车库</button>
        </div>
      </div>
    `

    const targets: Array<{ key: string; target: number; fmt: (n: number) => string }> = [
      ...statItems.map((s) => ({ key: s.key, target: s.value, fmt: s.fmt })),
      { key: 'xp', target: p.xp, fmt: formatGrouped },
      { key: 'credits', target: p.credits, fmt: formatGrouped },
    ]
    for (const t of targets) {
      const el = results.querySelector<HTMLElement>(`[data-count="${t.key}"]`)
      if (el) countUps.push({ el, target: t.target, fmt: t.fmt })
    }
    results.classList.add('is-open')
    results.classList.remove('is-leaving')

    const start = performance.now()
    const duration = 950
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration)
      const eased = 1 - Math.pow(1 - t, 3)
      for (const c of countUps) {
        c.el.textContent = c.fmt(c.target * eased)
      }
      if (t < 1) {
        resultsRaf = requestAnimationFrame(tick)
      } else {
        resultsRaf = 0
        for (const c of countUps) c.el.textContent = c.fmt(c.target)
      }
    }
    resultsRaf = requestAnimationFrame(tick)
  }

  results.addEventListener('click', (e) => {
    const t = e.target instanceof Element ? e.target.closest<HTMLButtonElement>('[data-act]') : null
    if (!t) return
    cb.unlock()
    if (t.dataset.act === 'restart') actions.onRestart()
    else if (t.dataset.act === 'garage') actions.onQuitToGarage()
  })

  function hideResults(): void {
    if (resultsRaf) {
      cancelAnimationFrame(resultsRaf)
      resultsRaf = 0
    }
    results.classList.remove('is-open')
  }

  function dispose(): void {
    if (resultsRaf) cancelAnimationFrame(resultsRaf)
    for (const id of timers) window.clearTimeout(id)
    timers.clear()
    for (const d of disposers) d()
    loading.remove()
    toastLayer.remove()
    modal.remove()
    pause.remove()
    results.remove()
  }

  return {
    showLoading,
    hideLoading,
    showPause,
    showResults,
    hideResults,
    toast,
    openModal,
    closeModal,
    isModalOpen: () => modalOpen,
    dispose,
  }
}
