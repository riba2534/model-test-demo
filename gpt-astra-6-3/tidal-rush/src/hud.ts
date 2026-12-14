import { icon, flag } from './graphics'
import { laps, prefs, timeText } from './data'
import type { Controls, Race, Track } from './types'

export function controls() {
  const keys = new Set<string>()
  const fingers = new Map<number, string>()
  let reset = false,
    fire = false
  function clear() {
    keys.clear()
    fingers.clear()
    reset = fire = false
  }
  function set(code: string, down: boolean) {
    if (down) {
      if (!keys.has(code) && ['Space', 'ControlLeft', 'ControlRight'].includes(code)) fire = true
      if (code === 'KeyR') reset = true
      keys.add(code)
    } else keys.delete(code)
  }
  function bind() {
    document.querySelectorAll<HTMLElement>('[data-key]').forEach((btn) => {
      btn.onpointerdown = (ev) => {
        ev.preventDefault()
        btn.setPointerCapture(ev.pointerId)
        const key = btn.dataset.key!
        fingers.set(ev.pointerId, key)
        set(key, true)
        btn.classList.add('down')
      }
      btn.onlostpointercapture = (ev) => {
        const key = fingers.get(ev.pointerId)
        fingers.delete(ev.pointerId)
        if (key && ![...fingers.values()].includes(key)) set(key, false)
        btn.classList.remove('down')
      }
      btn.oncontextmenu = (ev) => ev.preventDefault()
    })
  }
  const pressed = (...names: string[]) => names.some((n) => keys.has(n))
  function input(): Controls {
    const brake = pressed('KeyS', 'ArrowDown')
    const c = {
      throttle: !brake && (prefs.auto || pressed('KeyW', 'ArrowUp')),
      brake,
      steer: +pressed('KeyD', 'ArrowRight') - +pressed('KeyA', 'ArrowLeft'),
      drift: pressed('ShiftLeft', 'ShiftRight', 'KeyZ'),
      nitro: fire || pressed('Space', 'ControlLeft', 'ControlRight'),
      reset,
    }
    reset = fire = false
    return c
  }
  return { set, input, clear, bind }
}
export function createHUD(host: HTMLElement, track: Track, race: Race, touch: boolean, hasGhost: boolean) {
  const count = race.drivers.length
  const streaks = Array.from({ length: 42 }, (_, i) => {
    const angle = i * 2.4
    const start = 0.65 + (i % 5) * 0.048
    const dx = Math.cos(angle) * 73,
      dy = Math.sin(angle) * 73
    return `<line x1="${50 + start * dx}" y1="${43 + start * dy}" x2="${50 + dx}" y2="${43 + dy}" stroke="${i % 3 ? 'white' : '#60ebff'}" stroke-width="${0.08 + (i % 4) * 0.04}" style="animation-delay:-${i * 0.036}s" />`
  }).join('')
  const layout = document.createElement('div')
  layout.className = 'hud' + (touch ? ' mobile' : '')
  const path = Array.from({ length: 220 }, (_, i) => track.at((track.length * i) / 220).point)
  const outline = 'M' + path.map((p) => p.x.toFixed(1) + ' ' + p.z.toFixed(1)).join('L') + 'Z'
  const dots = race.drivers
    .map(
      (_, i) =>
        `<circle id="pos${i}" r="${i ? 20 : 28}" fill="${i ? 'white' : '#ffdf07'}" stroke="#071737" stroke-width="8"/>`,
    )
    .reverse()
  layout.innerHTML = `<svg class="rush" viewBox="0 0 100 100" preserveAspectRatio="none">${streaks}</svg><div class="ribbon">${prefs.solo ? `<div class="solo">${icon('Timer')}${hasGhost ? '挑战影子' : '计时赛'}</div>` : `<div class="place"><b id="rank">${count}</b><span>/ ${count}</span></div>`}
  <div class="lap">${flag}<b id="lap">1</b> / ${laps} 圈</div></div>
  <div class="chrono">${icon('Timer')}<b id="clock">00:00.000</b></div>
  <div class="race-tools"><button data-do="reset" class="icon-btn" title="复位 R" aria-label="复位">${icon('RotateCcw')}</button>
  <button data-do="camera" class="icon-btn" title="换视角 C" aria-label="切换视角">${icon('Camera')}</button>
  <button data-do="pause" class="icon-btn" title="暂停 Esc" aria-label="暂停">${icon('Pause')}</button></div>
  <svg class="map" viewBox="-390 -355 780 710" aria-label="赛道地图">
   <path id="road-line" d="${outline}" stroke="#041331bb" fill="none" stroke-width="43"/>
   <path d="${outline}" stroke="#d6faff" fill="none" stroke-width="19"/>
   <path d="M${path[0].x - 30} ${path[0].z}h60" stroke="#ffdd0b" stroke-width="21"/>${dots.join('')}
  </svg>
  <div id="count"></div><div id="flash"></div>
  <div class="dial"><strong id="speed">0</strong><span>KM/H</span><div class="gauge"><div id="rpm"></div></div></div>
  <div class="energy"><div class="bottles"><i>${icon('Zap')}</i><i>${icon('Zap')}</i><b>N₂O</b>${touch ? '' : '<kbd>Space</kbd>'}</div>
  <div class="bar"><div id="charge"></div></div></div>
  ${
    touch
      ? `<div class="steer"><button data-key="ArrowLeft" aria-label="左转">${icon('ChevronLeft')}</button><button data-key="ArrowRight" aria-label="右转">${icon('ChevronRight')}</button></div>
    <div class="pedals"><button data-key="KeyS" class="brake">刹车</button><button data-key="ArrowUp" class="gas">油门</button><button data-key="ShiftLeft" class="drift">漂移</button><button data-key="Space" id="boost">${icon('Zap')}氮气</button></div>`
      : ''
  }
  <div class="race-hint">${touch ? '转向时按住漂移，松开小喷' : `${prefs.auto ? '自动油门' : 'W / ↑ 加速'}　 A D / ← → 转向　 Shift 漂移　 空格 氮气`}</div>`
  host.append(layout)
  const pedal = layout.querySelector<HTMLElement>('.gas')
  const get = (id: string) => layout.querySelector<HTMLElement>('#' + id)!
  const speed = get('speed'),
    clock = get('clock'),
    lap = get('lap'),
    rank = get('rank'),
    flash = get('flash'),
    counter = get('count')
  const charge = get('charge'),
    boost = get('boost'),
    bar = get('rpm')
  const hint = layout.querySelector<HTMLElement>('.race-hint')!
  const slots = layout.querySelectorAll('.bottles i')
  const circles = race.drivers.map((_, i) => get('pos' + i))
  let last = ''
  let lapTime = 0
  return (secs: number) => {
    const d = race.drivers[0]
    const label = secs > 0 ? String(Math.ceil(secs)) : race.time < 0.75 ? 'GO' : ''
    if (label !== last) {
      counter.textContent = last = label
      counter.animate(
        [
          { scale: '1.4', opacity: 0.1 },
          { scale: '1', opacity: 1 },
        ],
        { duration: 200 },
      )
    }
    const km = Math.round(d.speed * 3.6)
    speed.textContent = String(km)
    clock.textContent = race.time ? timeText(race.time) : '00:00.000'
    if (pedal && pedal.hidden !== prefs.auto) pedal.hidden = prefs.auto
    if (!lapTime && race.lap === 2) lapTime = race.time
    lap.textContent = String(race.lap)
    if (rank) rank.textContent = String(race.place)
    flash.textContent = label
      ? ''
      : race.flash ||
        (Math.abs(d.drift) > 0.4 ? '漂移集气' : lapTime && race.time - lapTime < 1.75 ? '最后一圈' : '')
    hint.hidden = race.time > 3 && km > 1
    bar.style.transform = 'scaleX(' + Math.min(km / 300, 1) + ')'
    charge.style.transform = 'scaleX(' + (race.bottles === 2 ? 1 : race.charge) + ')'
    slots.forEach((b, i) => b.classList.toggle('ready', i < race.bottles))
    boost?.classList.toggle('ready', race.bottles > 0)
    layout.classList.toggle('boosting', d.boost > 0.3)
    race.drivers.forEach((car, i) => {
      const pos = track.at(car.finish ? 0 : car.s).point
      circles[i].setAttribute('cx', String(pos.x))
      circles[i].setAttribute('cy', String(pos.z))
    })
  }
}
