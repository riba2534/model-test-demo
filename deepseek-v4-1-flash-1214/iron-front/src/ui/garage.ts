import { GAME_VERSION, MAP_NAME, MAP_NAME_EN, TEAM_SIZE } from '../config.ts'
import type { UIActions } from '../contracts.ts'
import { PLAYABLE_VEHICLES, SHELL_ORDER, VEHICLES, shellSpec } from '../data/tanks.ts'
import type { VehicleId } from '../types.ts'
import { createEl, req } from './dom.ts'
import { svgBrand, svgGear, svgHelp, svgRotate, svgTankClass, svgTankSilhouette } from './icons.ts'
import { nationLabel } from './pure.ts'

export interface GarageCallbacks {
  openSettings(): void
  openHelp(): void
  unlock(): void
}

export interface GarageHandle {
  readonly element: HTMLElement
  show(selected: VehicleId): void
  updateSelection(selected: VehicleId): void
  hide(): void
  dispose(): void
}

const TAGS: Record<VehicleId, string> = {
  t34_85: '均衡机动 · 游走支援',
  is2: '重装突破 · 单发威慑',
  su100: '精准伏击 · 二线火力',
  panther: '精准穿深 · 侧翼突袭',
  tiger1: '均衡重甲 · 正面压制',
  jagdpanther: '远程狙击 · 重甲歼击',
}

const BAR_ROWS: Array<{ key: 'firepower' | 'armor' | 'mobility' | 'view'; label: string; en: string }> = [
  { key: 'firepower', label: '火力', en: 'FIREPOWER' },
  { key: 'armor', label: '防护', en: 'ARMOR' },
  { key: 'mobility', label: '机动', en: 'MOBILITY' },
  { key: 'view', label: '视野', en: 'VIEW' },
]

export function createGarage(root: HTMLElement, actions: UIActions, cb: GarageCallbacks): GarageHandle {
  const garage = createEl('div', 'ui-garage')
  garage.innerHTML = `
    <header class="garage-top">
      <div class="garage-brand">
        ${svgBrand('garage-brand-svg')}
        <div class="garage-brand-text">
          <div class="gb-title">IRON FRONT</div>
          <div class="gb-sub">钢铁前线 <span>ARMORED WARFARE</span></div>
        </div>
      </div>
      <div class="garage-map">
        <div class="gm-main"><span class="gm-cn">${MAP_NAME}</span><span class="gm-dot">·</span><span class="gm-en">${MAP_NAME_EN}</span></div>
        <div class="gm-sub">标准战斗 ${TEAM_SIZE}v${TEAM_SIZE} <span class="gm-sep">/</span> 东线 · 午后</div>
      </div>
      <div class="garage-top-actions">
        <button type="button" class="btn btn-ghost gb-btn" data-open="settings">${svgGear()}<span>设置</span></button>
        <button type="button" class="btn btn-ghost gb-btn" data-open="help">${svgHelp()}<span>帮助</span></button>
      </div>
    </header>
    <main class="garage-main">
      <aside class="garage-left cut-panel">
        <div class="panel-caption"><span>选择载具</span><span class="panel-caption-en">SELECT VEHICLE</span></div>
        <div class="vehicle-cards" data-cards></div>
        <div class="garage-left-foot">
          <span class="glf-dot"></span>
          <span>苏联 · 第 VII 级 · 可选载具 ${PLAYABLE_VEHICLES.length} 辆</span>
        </div>
      </aside>
      <section class="garage-center">
        <div class="garage-drag" data-drag aria-label="拖动旋转坦克展示"></div>
        <div class="garage-showcase-label">
          <div class="gsl-kicker">SHOWROOM</div>
          <div class="gsl-name" data-center-name>T-34-85</div>
          <div class="gsl-hint">${svgRotate()}<span>按住拖动旋转</span></div>
        </div>
      </section>
      <aside class="garage-right cut-panel" data-detail></aside>
    </main>
    <footer class="garage-bottom">
      <div class="garage-bottom-meta">
        <span class="gbm-main">${MAP_NAME} · 标准战斗 ${TEAM_SIZE}v${TEAM_SIZE}</span>
        <span class="gbm-sub">全歼敌军或占领基地 · 时间耗尽按血量判定</span>
      </div>
      <button type="button" class="btn btn-primary btn-battle" data-start>
        <span class="bb-main">加入战斗</span>
        <span class="bb-sub">TO BATTLE · <b data-start-tank>T-34-85</b></span>
      </button>
      <div class="garage-bottom-ver">
        <span>v${GAME_VERSION}</span>
        <span>程序化战场 · 7v7</span>
      </div>
    </footer>
  `
  root.appendChild(garage)

  const cardsEl = req<HTMLElement>(garage, '[data-cards]')
  const detailEl = req<HTMLElement>(garage, '[data-detail]')
  const centerName = req<HTMLElement>(garage, '[data-center-name]')
  const startTank = req<HTMLElement>(garage, '[data-start-tank]')
  const dragZone = req<HTMLElement>(garage, '[data-drag]')

  let selected: VehicleId = PLAYABLE_VEHICLES[0]
  let visible = false
  let starting = false
  let startResetTimer = 0

  cardsEl.innerHTML = PLAYABLE_VEHICLES.map((id) => {
    const spec = VEHICLES[id]
    return `
      <button type="button" class="v-card" data-veh="${id}">
        <span class="v-card-accent"></span>
        <div class="v-card-top">
          <span class="v-tier">${spec.tier}</span>
          <span class="v-cls">${spec.clsName}</span>
          <span class="v-nation">${nationLabel(spec.nation)}</span>
        </div>
        <div class="v-card-sil">${svgTankSilhouette(spec.cls)}</div>
        <div class="v-card-name">${spec.name}</div>
        <div class="v-card-tag">${TAGS[id]}</div>
        <div class="v-card-foot">
          <span>生命 <b>${spec.hp}</b></span>
          <span>极速 <b>${spec.mobility.maxSpeed}</b></span>
          <span>主炮 <b>${spec.gun.caliber}</b></span>
        </div>
        <span class="v-card-pick">${svgTankClass(spec.cls)}<em>已选择</em></span>
      </button>
    `
  }).join('')

  function renderDetail(id: VehicleId): void {
    const spec = VEHICLES[id]
    const shells = SHELL_ORDER.map((type) => ({ type, spec: shellSpec(spec, type), count: spec.ammo[type] }))
    const specRows: Array<[string, string]> = [
      ['生命值', `${spec.hp}`],
      ['主炮口径', `${spec.gun.caliber} mm`],
      ['单发伤害', `${spec.gun.damage}`],
      ['穿深', `${spec.gun.penetration} mm`],
      ['装填时间', `${spec.gun.reload.toFixed(1)} 秒`],
      ['瞄准时间', `${spec.gun.aimTime.toFixed(1)} 秒`],
      ['极速', `${spec.mobility.maxSpeed} km/h`],
      ['倒车极速', `${spec.mobility.reverseSpeed} km/h`],
      ['炮塔转速', `${spec.gun.traverse} °/s`],
      ['视野', `${spec.viewRange} 米`],
      ['车体装甲', `${spec.armor.hull.front} / ${spec.armor.hull.side} / ${spec.armor.hull.rear} mm`],
      ['炮塔装甲', `${spec.armor.turret.front} / ${spec.armor.turret.side} / ${spec.armor.turret.rear} mm`],
    ]
    detailEl.innerHTML = `
      <div class="detail-head">
        <div class="detail-cls-icon">${svgTankClass(spec.cls)}</div>
        <div class="detail-title">
          <div class="detail-name">${spec.name}</div>
          <div class="detail-meta">${spec.tier} 级 · ${spec.clsName} · ${nationLabel(spec.nation)} <span class="detail-en">${spec.nameEn}</span></div>
        </div>
        <div class="detail-tier"><span>TIER</span><b>${spec.tier}</b></div>
      </div>
      <p class="detail-desc">${spec.description}</p>
      <div class="detail-section">
        <div class="section-head"><span>性能评估</span><span class="section-en">PERFORMANCE</span></div>
        <div class="bar-grid">
          ${BAR_ROWS.map(
            (b) => `
              <div class="stat-bar">
                <div class="sb-top"><span class="sb-label">${b.label}</span><span class="sb-en">${b.en}</span><b class="sb-val">${spec.bars[b.key]}</b></div>
                <div class="sb-track"><i style="width:${Math.max(2, Math.min(100, spec.bars[b.key]))}%"></i></div>
              </div>`,
          ).join('')}
        </div>
      </div>
      <div class="detail-section">
        <div class="section-head"><span>技术参数</span><span class="section-en">SPECIFICATIONS</span></div>
        <div class="spec-grid">
          ${specRows
            .map(
              ([k, v]) =>
                `<div class="spec-item"><span class="sp-k">${k}</span><span class="sp-v">${v}</span></div>`,
            )
            .join('')}
        </div>
      </div>
      <div class="detail-section">
        <div class="section-head"><span>弹药配置</span><span class="section-en">AMMUNITION</span></div>
        <table class="shell-table">
          <thead><tr><th>弹种</th><th class="num">伤害</th><th class="num">穿深</th><th class="num">备弹</th></tr></thead>
          <tbody>
            ${shells
              .map(
                ({ type, spec: s, count }) =>
                  `<tr class="sh-row-${type.toLowerCase()}"><td><span class="sh-short">${s.short}</span><span class="sh-name">${s.name}</span></td><td class="num">${s.damage}</td><td class="num">${s.penetration} mm</td><td class="num">${count}</td></tr>`,
              )
              .join('')}
          </tbody>
        </table>
      </div>
    `
  }

  function updateSelection(id: VehicleId): void {
    if (!VEHICLES[id] || !PLAYABLE_VEHICLES.includes(id)) return
    const unchanged = selected === id && detailEl.dataset.vehicle === id
    selected = id
    for (const btn of cardsEl.querySelectorAll<HTMLButtonElement>('.v-card')) {
      btn.classList.toggle('is-selected', btn.dataset.veh === id)
    }
    const spec = VEHICLES[id]
    centerName.textContent = spec.name
    startTank.textContent = spec.name
    if (!unchanged) {
      detailEl.dataset.vehicle = id
      renderDetail(id)
    }
  }

  function show(id: VehicleId): void {
    visible = true
    starting = false
    if (startResetTimer) {
      window.clearTimeout(startResetTimer)
      startResetTimer = 0
    }
    garage.classList.add('is-open')
    garage.scrollTop = 0
    detailEl.dataset.vehicle = ''
    updateSelection(id)
  }

  function hide(): void {
    visible = false
    garage.classList.remove('is-open')
  }

  cardsEl.addEventListener('click', (e) => {
    const btn = e.target instanceof Element ? e.target.closest<HTMLButtonElement>('.v-card') : null
    if (!btn) return
    const id = btn.dataset.veh as VehicleId
    if (!VEHICLES[id]) return
    cb.unlock()
    updateSelection(id)
    actions.onSelectVehicle(id)
  })

  garage.addEventListener('click', (e) => {
    const t = e.target instanceof Element ? e.target : null
    const open = t ? t.closest<HTMLButtonElement>('[data-open]') : null
    if (open) {
      cb.unlock()
      if (open.dataset.open === 'settings') cb.openSettings()
      else cb.openHelp()
      return
    }
    if (t && t.closest('[data-start]')) {
      if (!visible || starting) return
      starting = true
      cb.unlock()
      actions.onStartBattle(selected)
      startResetTimer = window.setTimeout(() => {
        starting = false
        startResetTimer = 0
      }, 1200)
      return
    }
  })

  // Drag-to-rotate on the central transparent area
  let dragging = false
  let lastX = 0
  let pointerId = -1
  dragZone.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return
    dragging = true
    lastX = e.clientX
    pointerId = e.pointerId
    cb.unlock()
    dragZone.classList.add('is-dragging')
    try {
      dragZone.setPointerCapture(e.pointerId)
    } catch {
      /* ignore */
    }
    e.preventDefault()
  })
  dragZone.addEventListener('pointermove', (e) => {
    if (!dragging || e.pointerId !== pointerId) return
    const dx = e.clientX - lastX
    lastX = e.clientX
    if (dx !== 0) actions.onGarageRotate(dx)
  })
  const endDrag = (e: PointerEvent) => {
    if (!dragging || (pointerId !== -1 && e.pointerId !== pointerId)) return
    dragging = false
    pointerId = -1
    dragZone.classList.remove('is-dragging')
    try {
      if (dragZone.hasPointerCapture(e.pointerId)) dragZone.releasePointerCapture(e.pointerId)
    } catch {
      /* ignore */
    }
  }
  dragZone.addEventListener('pointerup', endDrag)
  dragZone.addEventListener('pointercancel', endDrag)
  dragZone.addEventListener('lostpointercapture', () => {
    dragging = false
    pointerId = -1
    dragZone.classList.remove('is-dragging')
  })

  function dispose(): void {
    if (startResetTimer) window.clearTimeout(startResetTimer)
    garage.remove()
  }

  return { element: garage, show, updateSelection, hide, dispose }
}
