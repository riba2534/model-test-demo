import { Vector3, type PerspectiveCamera } from 'three'
import {
  clamp,
  dist,
  district,
  Game,
  ground,
  routes,
  paints,
  tokens,
  angle,
  directions,
  type Keys,
} from './game'
import { gates } from './bay'
import { mapper } from './map'
import { Sound } from './audio'
import { directory } from './directory'
import { service } from './garage'
export const byId = (id: string) => document.getElementById(id)!
function text(id: string, value: string) {
  const el = byId(id)
  if (el.textContent !== value) el.textContent = value
}
const money = (v: number) => v.toLocaleString('en-US')
function makeDial() {
  const marks = byId('marks')
  for (let i = 0; i < 49; i++) {
    const tick = document.createElementNS('http://www.w3.org/2000/svg', 'path')
    tick.setAttribute('transform', 'translate(120 117) rotate(' + (-102 + i * 4.25) + ')')
    tick.setAttribute('d', i % 4 ? 'M-1.85 -108h3.7v10h-3.7z' : 'M-2.05 -108h4.1v16h-4.1z')
    tick.setAttribute('fill', i > 39 ? '#ff5e46' : 'white')
    marks.appendChild(tick)
  }
  return (km: number) => {
    const count = Math.min(49, 1 + Math.round(km * 0.188))
    Array.from(marks.children).forEach((t, i) => {
      t.setAttribute('opacity', i < count || i > 39 ? '1' : '.42')
    })
  }
}
export function controls(g: Game, cam: PerspectiveCamera) {
  const down = new Set<string>()
  const sound = new Sound()
  g.onEvent = sound.chime
  const dial = makeDial(),
    panel = byId('panel')
  const atlas = mapper(g, byId('mini') as HTMLCanvasElement, byId('bigMap') as HTMLCanvasElement)
  const view = {
    mode: 0,
    orbit: -0.075,
    pitch: 0,
    drag: false,
    hold: 0,
    paused: false,
    started: false,
    night: false,
    locked: false,
    aim: false,
    sensitivity: 1,
    fire: false,
  }
  const stars = byId('stars')
  for (let i = 0; i < 5; i++) stars.insertAdjacentHTML('beforeend', '<svg><use href="#star"/></svg>')
  const races = byId('races'),
    chips = byId('paints')
  const catalog = directory(g, () => pause(false))
  const price = 600
  const range = byId('sensitivity') as HTMLInputElement
  range.oninput = () => {
    view.sensitivity = Number(range.value) / 100
    text('senseText', range.value + '%')
  }
  function tab(page: string) {
    for (const b of document.querySelectorAll<HTMLButtonElement>('[data-page]')) {
      const chosen = page === b.dataset.page
      byId(b.dataset.page!).hidden = !chosen
      b.setAttribute('aria-pressed', String(chosen))
    }
  }
  for (const b of document.querySelectorAll<HTMLButtonElement>('[data-page]'))
    b.onclick = () => tab(b.dataset.page!)
  tab('work')
  const sea = g.sea
  function centerView() {
    view.hold = view.orbit = view.pitch = 0
    view.mode = g.firstPerson ? 2 : 0
    view.started = true
  }
  function bayStart(race: boolean) {
    g.startBay(race)
    centerView()
    pause(false)
  }
  byId('bayLink').onclick = () => tab('harbor')
  byId('bayRace').onclick = byId('again').onclick = () => bayStart(true)
  byId('bayExplore').onclick = () => bayStart(false)
  byId('bayCancel').onclick = () => {
    g.select(-1)
    pause(false)
  }
  byId('bayBeach').onclick = () => {
    g.returnToCoast()
    g.select(-1)
    Object.assign(g.walker, { x: 36, z: 180, yaw: -Math.PI / 2 })
    centerView()
    pause(false)
  }
  function refresh() {
    text(
      'medals',
      '日落徽章  ' + g.data.found.length + ' / ' + tokens.length + '    ·    $' + money(g.data.cash)
    )
    const log = g.data.bay
    text('bayBest', log ? log.best.toFixed(2) + ' 秒 · ' + log.wins + ' 次夺冠' : '尚未完赛')
    text('respawn', sea.racing ? '回到上一道航门' : sea.active ? '返回白沙滩' : '返回最近的公路')
    text('bayRace', sea.racing ? '重新开始' : '开始比赛')
    byId('bayCancel').hidden = !sea.racing
    text('price', '每次 $' + price)
    races.replaceChildren()
    for (const [i, r] of routes.entries()) {
      const b = document.createElement('button')
      b.innerHTML =
        '<em>0' +
        (i + 1) +
        '</em>' +
        r.name +
        '<span>' +
        (g.data.best[i] ? '最佳 ' + g.data.best[i].toFixed(1) + 's' : r.limit + ' 秒') +
        ' · $' +
        money(r.cash) +
        '</span>'
      if (i === g.selected) b.className = 'active'
      b.onclick = () => {
        g.select(i)
        view.mode = 0
        view.orbit = 0
        pause(false)
      }
      races.append(b)
    }
    chips.replaceChildren()
    for (const [i, col] of paints.entries()) {
      const b = document.createElement('button')
      b.style.backgroundColor = '#' + col.toString(16).padStart(6, '0')
      b.setAttribute('aria-label', ['日落橙', '浅海蓝', '曜金黄', '莓果红', '宝石蓝', '珍珠白', '碳黑'][i])
      if (g.data.paint === col) b.className = 'active'
      b.onclick = () => {
        if (g.data.paint === col) return
        if (g.data.cash < price) {
          text('price', '余额不足，收集徽章或完成挑战可赚取现金')
          return
        }
        g.data.cash -= price
        g.data.paint = g.owned.color = col
        g.save()
        refresh()
      }
      chips.append(b)
    }
    catalog.refresh()
    atlas.draw(true)
  }
  const stick = byId('stick')
  let stickId = -1,
    forward = 0,
    sideways = 0
  function releaseStick() {
    forward = sideways = 0
    stickId = -1
    stick.querySelector('i')!.style.transform = ''
  }
  function steer(e: PointerEvent) {
    if (e.pointerId !== stickId) return
    const rect = stick.getBoundingClientRect()
    const x = e.clientX - rect.x - rect.width / 2,
      y = e.clientY - rect.y - rect.height / 2
    const len = Math.max(28, Math.hypot(x, y))
    sideways = -x / len
    forward = -y / len
    stick.querySelector('i')!.style.transform = 'translate(' + -sideways * 28 + 'px,' + -forward * 28 + 'px)'
    view.started = true
  }
  stick.onpointerdown = (e) => {
    e.preventDefault()
    sound.start()
    stickId = e.pointerId
    stick.setPointerCapture(stickId)
    steer(e)
  }
  stick.onpointermove = steer
  stick.onlostpointercapture = releaseStick
  function clear() {
    view.fire = view.aim = false
    releaseStick()
    pointer = -1
    down.clear()
    view.drag = false
    document.querySelectorAll('#touch button').forEach((b) => b.classList.remove('on'))
  }
  function pause(value: boolean) {
    clear()
    view.paused = value
    panel.hidden = !value
    byId('hud').hidden = value
    if (value) {
      if (document.pointerLockElement === canvas) document.exitPointerLock()
      refresh()
      panel.scrollTop = 0
    } else {
      if (!g.driver && (view.mode === 2) !== g.firstPerson) centerView()
      sound.start()
    }
    sound.tick(g, value)
  }
  function toggleAudio() {
    sound.toggle()
    byId('sound')
      .querySelector('use')!
      .setAttribute('href', sound.enabled ? '#audio' : '#mute')
    sound.tick(g, view.paused)
  }
  function action(code: string) {
    if (code === 'Escape' || code === 'KeyM' || code === 'Tab') {
      pause(!view.paused)
      return
    }
    if (view.paused) return
    sound.start()
    if (code === 'Enter' && !mobile.matches) capture()
    if (code === 'KeyB') {
      if (sea.finish && g.time < sea.finish.until) bayStart(true)
      else {
        pause(true)
        tab('harbor')
      }
      return
    }
    if (sea.active && ['KeyJ', 'KeyK', 'KeyQ', 'Digit1', 'Digit2', 'KeyZ', 'Space'].includes(code)) return
    if (code === 'KeyK' && g.paintMode) {
      action('Digit1')
      return
    }
    if (!g.driver && ['Digit1', 'Digit2', 'KeyZ'].includes(code)) {
      if (!g.fight.hp) return
      const mode = code === 'KeyZ' ? !g.paintMode : code === 'Digit2'
      if (g.paintMode !== mode) {
        g.fight.disengage()
        view.fire = view.aim = false
        for (const key of ['Primary', 'Guard', 'KeyK', 'KeyJ', 'KeyG']) down.delete(key)
        g.paintMode = mode
        view.started = true
        view.orbit = view.pitch = 0
        if (mode) {
          view.mode = 2
          g.firstPerson = true
        }
        g.say(mode ? '彩球挑战 · 击中彩环赚奖金' : '徒手 · 按住连拳', 1.5)
      }
    }
    if (!g.driver && (code === 'KeyJ' || code === 'KeyK' || code === 'KeyQ')) {
      view.started = true
      if (g.paintMode && code === 'KeyJ') view.fire = true
      else if (!g.paintMode || code === 'KeyQ')
        g.fight.input(code === 'KeyJ' ? 'light' : code === 'KeyK' ? 'heavy' : 'dodge')
    }
    if (code === 'Space' && !g.driver) {
      view.started = true
      g.fight.jump(g)
    }
    if (code === 'KeyE' && !g.fight.opponent) service(g, -1)
    if (code === 'KeyH') g.horn()
    if (code === 'KeyL' && g.driver) {
      g.headlights = !g.headlights
      g.say(g.headlights ? '车灯开启' : '车灯关闭', 1)
    }
    if (code === 'KeyT') byId('radio').click()
    if (code === 'KeyF') {
      const prev = g.player
      g.switchCar()
      if (prev === g.player) return
      clear()
      centerView()
    }
    if (code === 'KeyR') {
      g.reset()
      centerView()
    }
    if (code === 'KeyC') {
      view.started = true
      view.mode = (view.mode + (g.driving ? 1 : 2)) % 3
      g.firstPerson = !g.driver && view.mode === 2
      g.say(
        g.firstPerson ? '第一人称' : view.mode === 1 ? '远景跟随' : view.mode === 2 ? '引擎盖视角' : '近景跟随',
        1
      )
      view.orbit = 0
      view.pitch = 0
    }
    if (code === 'KeyV') toggleAudio()
  }
  for (const id of ['mission', 'radar', 'pauseBtn']) byId(id).onclick = () => pause(true)
  byId('sound').onclick = () => action('KeyV')
  byId('bigMap').onclick = (e) => {
    if (atlas.destination(e)) pause(false)
  }
  for (const id of ['closeBtn', 'resume']) byId(id).onclick = () => pause(false)
  byId('free').onclick = () => {
    g.select(-1)
    pause(false)
  }
  byId('spar').onclick = () => {
    g.returnToCoast()
    view.mode = view.pitch = 0
    view.started = false
    view.orbit = -0.075
    pause(false)
  }
  byId('night').onclick = () => {
    view.night = !view.night
    byId('night').setAttribute('aria-pressed', String(view.night))
    pause(false)
  }
  byId('radio').onclick = () => {
    sound.radio = !sound.radio
    if (sound.radio && !sound.enabled) toggleAudio()
    byId('radio').setAttribute('aria-pressed', String(sound.radio))
    if (view.paused) pause(false)
    g.say(sound.radio ? '海岸电台  ·  98.6 FM' : '电台已关闭')
  }

  byId('respawn').onclick = () => {
    pause(false)
    action('KeyR')
  }
  window.addEventListener('blur', clear)
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && view.started) pause(true)
  })
  function keyCode(e: KeyboardEvent) {
    if (e.code) return e.code
    if (/^[a-z]$/i.test(e.key)) return 'Key' + e.key.toUpperCase()
    if (e.key === 'Shift') return 'ShiftLeft'
    if (e.key === '1' || e.key === '2') return 'Digit' + e.key
    return e.key === ' ' || e.key === 'Spacebar' ? 'Space' : e.key
  }
  window.addEventListener('keydown', (e) => {
    if (e.altKey || e.metaKey || e.ctrlKey) return
    const code = keyCode(e)
    if (
      ['Space', 'Tab', 'Enter', 'ArrowUp', 'ArrowDown', 'ArrowRight', 'ArrowLeft'].includes(code) &&
      !view.paused
    )
      e.preventDefault()
    if (e.repeat) return
    if (view.paused && code !== 'KeyM' && code !== 'Escape') return
    down.add(code)
    action(code)
  })
  window.addEventListener('keyup', (e) => down.delete(keyCode(e)))
  document
    .querySelectorAll<HTMLButtonElement>('[data-action]')
    .forEach((b) => (b.onclick = () => action(b.dataset.action!)))
  document.querySelectorAll<HTMLButtonElement>('[data-hold]').forEach((b) => {
    const code = b.dataset.hold!
    b.onpointerdown = (e) => {
      e.preventDefault()
      down.add(code)
      action(code)
      b.classList.add('on')
      b.setPointerCapture(e.pointerId)
    }
    b.onlostpointercapture =
      b.onpointerup =
      b.onpointercancel =
        () => {
          down.delete(code)
          b.classList.remove('on')
        }
  })
  const canvas = byId('world')
  let pointer = -1,
    x = 0,
    y = 0,
    originX = 0,
    originY = 0,
    tap = false
  let lockDenied = typeof canvas.requestPointerLock !== 'function'
  document.addEventListener('pointerlockerror', () => {
    lockDenied = true
  })
  function capture() {
    if (document.pointerLockElement === canvas || view.paused || !canvas.requestPointerLock) return
    try {
      const result = canvas.requestPointerLock()
      result?.catch(() => {
        lockDenied = true
      })
    } catch {
      lockDenied = true
    }
  }
  document.addEventListener('pointerlockchange', () => {
    const was = view.locked
    view.locked = document.pointerLockElement === canvas
    if (view.locked) {
      if (view.paused) {
        document.exitPointerLock()
        return
      }
      lockDenied = false
      view.started = true
      view.drag = false
      pointer = -1
    } else if (was && !view.paused) pause(true)
  })
  function look(dx: number, dy: number, mult: number) {
    if (view.paused || (!dx && !dy)) return
    view.started = true
    const rate = mult * view.sensitivity * (view.aim ? 0.53 : 1)
    if (g.driving) {
      view.orbit -= dx * rate
      view.hold = 2.3
    } else {
      view.orbit = 0
      g.fight.turn(g, -dx * rate)
    }
    view.pitch = clamp(
      view.pitch + dy * rate,
      g.firstPerson ? -1.36 : g.driver ? -0.19 : -0.4,
      g.firstPerson ? 1.33 : 1.02
    )
  }
  document.addEventListener('mousemove', (e) => {
    if (view.locked) look(e.movementX, e.movementY, 0.00265)
  })
  canvas.oncontextmenu = (e) => e.preventDefault()
  canvas.onpointerdown = (e) => {
    if (view.paused) return
    sound.start()
    view.started = true
    if (e.pointerType !== 'mouse') e.preventDefault()
    if (e.pointerType === 'mouse' && view.locked) return
    if (pointer !== -1) return
    pointer = e.pointerId
    canvas.setPointerCapture(pointer)
    tap = e.button === 0
    view.drag = true
    x = originX = e.clientX
    y = originY = e.clientY
  }
  canvas.onpointermove = (e) => {
    if (view.locked || !view.drag || e.pointerId !== pointer) return
    if (Math.hypot(e.clientX - originX, e.clientY - originY) > 5) tap = false
    look(e.clientX - x, e.clientY - y, e.pointerType === 'mouse' ? 0.003 : 0.0052)
    x = e.clientX
    y = e.clientY
  }
  function release(e: PointerEvent) {
    if (e.pointerType === 'mouse' && e.type !== 'lostpointercapture') {
      down.delete('Guard')
      down.delete('Primary')
    }
    if (pointer !== e.pointerId) return
    if (e.type === 'pointerup' && tap && view.drag) {
      // A first click enters mouse look. Drags never start a fight.
      if (e.pointerType === 'mouse' && typeof canvas.requestPointerLock === 'function' && !lockDenied) capture()
      else if (!g.driver) action('KeyJ')
    }
    pointer = -1
    view.drag = tap = false
  }
  document.addEventListener('pointerup', release)
  document.addEventListener('pointercancel', release)
  canvas.onlostpointercapture = release
  // Mouse buttons can be pressed together. Pointer events report only
  // transitions between no buttons and at least one button.
  canvas.addEventListener('mousedown', (e) => {
    // Touch browsers also synthesize compatibility mouse events after a tap.
    if (
      view.paused ||
      ('sourceCapabilities' in e &&
        (e.sourceCapabilities as { firesTouchEvents?: boolean } | null)?.firesTouchEvents)
    )
      return
    if (g.driver || sea.active || (e.button === 0 && !view.locked)) return
    if (e.button === 2) down.add('Guard')
    if (e.button === 0) {
      down.add('Primary')
      action('KeyJ')
    }
  })
  document.addEventListener('mouseup', (e) => {
    if (e.button === 0) down.delete('Primary')
    if (e.button === 2) down.delete('Guard')
  })
  const keys = (): Keys => {
    const pressed = (a: string, b: string) => Number(down.has(a) || down.has(b))
    const throttle = pressed('KeyW', 'ArrowUp') - pressed('KeyS', 'ArrowDown')
    const turn = g.driving
      ? pressed('KeyA', 'ArrowLeft') - pressed('KeyD', 'ArrowRight')
      : Number(down.has('KeyA')) - Number(down.has('KeyD'))
    const look = Number(down.has('ArrowLeft')) - Number(down.has('ArrowRight'))
    const guard = down.has('Guard') || down.has('KeyG')
    if (throttle || turn || look || guard) view.started = true
    view.aim = guard && g.paintMode
    if (g.paintMode && (down.has('Primary') || down.has('KeyJ'))) view.fire = true
    return {
      throttle: throttle || forward,
      turn: turn || sideways,
      look,
      brake: g.driving && down.has('Space'),
      guard: !g.paintMode && guard,
      crouch: down.has('KeyX'),
      boost:
        !!pressed('ShiftLeft', 'ShiftRight') || (g.fight.opponent ? forward < -0.94 : Math.abs(forward) > 0.93),
      light: !g.paintMode && (down.has('KeyJ') || down.has('Primary')),
      heavy: !g.paintMode && down.has('KeyK'),
    }
  }
  let previousSpeed = -1,
    lastMap = -1,
    level = -1
  const target = byId('target'),
    screen = new Vector3()
  const boost = byId('boost').querySelector('i')!
  const rival = byId('rival'),
    hud = byId('hud'),
    mobile = matchMedia('(pointer: coarse), (max-width:850px), (max-height:490px)')
  const icon = byId('missionType').querySelector('use')!
  function fighters() {
    const f = g.fight,
      bot = f.opponent
    hud.classList.toggle('walking', !g.driving)
    byId('vitals').hidden = g.driving
    rival.hidden = !bot
    if (g.driving) return
    text('hp', String(Math.ceil(f.hp)))
    text('energy', String(Math.floor(f.stamina)))
    byId('life').style.transform = 'scaleX(' + f.hp / 100 + ')'
    byId('endurance').style.transform = 'scaleX(' + f.stamina / 100 + ')'
    if (!bot) return
    screen.set(bot.x, ground(bot.x, bot.z) + 2.09, bot.z).project(cam)
    rival.hidden = screen.z > 1 || Math.abs(screen.x) > 0.96
    rival.style.left = (screen.x + 1) * 50 + '%'
    rival.style.top = clamp((1 - screen.y) * 50, 12, 79) + '%'
    rival.querySelector('i')!.style.transform = 'scaleX(' + bot.hp / 100 + ')'
    const wind = bot.progress < 0.48 && ['jab', 'heavy', 'cross', 'hook'].includes(bot.action)
    rival.classList.toggle('warn', wind)
    rival.querySelector('span')!.textContent = wind
      ? bot.action === 'heavy'
        ? '重拳'
        : '出拳'
      : bot.action === 'guard'
        ? '格挡'
        : bot.action === 'hurt'
          ? '命中'
          : ''
  }
  function draw() {
    const p = g.player,
      v = Math.round(Math.abs(p.speed) * 3.6)
    sound.tick(g, view.paused)
    if (g.time - lastMap > 0.04) {
      atlas.draw()
      lastMap = g.time
      byId('street').querySelector('span')!.textContent = district(p)
    }
    if (v !== previousSpeed) {
      dial(v)
      previousSpeed = v
      byId('km').innerHTML = '<span>' + '0'.repeat(Math.max(0, 3 - String(v).length)) + '</span>' + v
    }
    text('gear', !v ? 'N' : p.speed < 0 ? 'R' : String(Math.min(7, 1 + Math.floor(v / 44))))
    byId('gauge').hidden = !g.driving || (sea.riding && g.firstPerson)
    boost.style.width = (sea.riding ? sea.energy : g.nitro) * 100 + '%'
    text('cash', money(g.data.cash))
    if (g.level !== level) {
      level = g.level
      Array.from(stars.children).forEach((el, i) => el.classList.toggle('lit', i < level))
    }
    text('move', sea.riding ? '骑行' : sea.swimming ? '游泳' : g.driver ? '驾驶' : '移动')
    const paint = g.paintMode,
      fp = g.firstPerson && !g.driver,
      hero = g.fight.hero
    hud.dataset.view = g.driver ? 'car' : fp ? 'first' : 'third'
    hud.dataset.motion = sea.riding
      ? sea.boat.lift > 2.2
        ? 'air'
        : 'ride'
      : sea.swimming
        ? 'swim'
        : hero.air !== undefined
          ? 'jump'
          : (hero.crouch ?? 0) > 0.5
            ? 'crouch'
            : hero.action
    const cross = byId('cross')
    cross.hidden = g.driving || sea.swimming || (!fp && !paint)
    cross.classList.toggle('hit', Math.max(g.splash.scored, g.fight.impact?.at ?? -10) > g.time - 0.18)
    const label = byId('equip').querySelector('strong')!
    const kind = paint ? '彩球' : '徒手'
    if (label.textContent !== kind) {
      label.textContent = kind
      byId('equip')
        .querySelector('use')!
        .setAttribute('href', paint ? '#ball' : '#fist')
    }
    text('primary', paint ? '投球' : '出拳')
    text('secondary', paint ? '拉近' : '格挡')
    text('touchGuard', paint ? '拉近' : '格挡')
    text('touchAttack', paint ? '投球' : '连拳')
    text('touchHeavy', paint ? '徒手' : '重拳')
    const condition = g.driver?.condition ?? 100
    byId('wear').hidden = !g.driver || condition >= 99
    if (condition < 99) text('wear', '车况  ' + Math.ceil(condition) + '%')
    const boarding = sea.boardable(g)
    text('accel', sea.active ? '冲刺' : g.driver ? '氮气' : '快跑')
    text('door', sea.riding ? '下艇' : boarding ? '上艇' : g.driver ? '下车' : '上车')
    text('brakeName', sea.riding ? '刹车' : '手刹')
    byId('brakeHint').hidden = !g.driving
    hud.querySelector<HTMLButtonElement>('#hints [data-action="Space"]')!.hidden = sea.swimming
    const r = routes[g.selected]
    const goal = g.goal ? directions(p, g.goal)[0] : null
    target.hidden = !goal || sea.racing
    const distance = goal ? Math.ceil(dist(p, goal)) : 0
    const dir = goal ? angle(Math.atan2(p.x - goal.x, p.z - goal.z) - p.yaw) : 0
    const route = dir > 2.48 || dir < -2.48 ? '掉头' : dir > 0.39 ? '左转' : dir < -0.39 ? '右转' : '直行'
    if (goal) {
      screen.set(goal.x, 3.6, goal.z).project(cam)
      const visible = screen.z < 1 && Math.abs(screen.x) < 0.91 && Math.abs(screen.y) < 0.8
      const side = visible ? 0 : dir > 0 ? -1 : 1
      target.style.left = (visible ? (screen.x + 1) * 50 : side === 1 ? 93 : 7) + '%'
      target.style.top = (visible ? clamp((1 - screen.y) * 50, 29, 64) : 51) + '%'
      target.style.setProperty('--turn', -side * 90 + 'deg')
      text('meters', distance + ' M')
    }
    text('category', r ? '计时挑战  /  0' + (g.selected + 1) : g.pin ? '目的地' : '日落海岸')
    text('title', r ? r.name : g.pin ? '地图导航' : '自由探索')
    let sub = goal
      ? route + ' · ' + distance + ' 米'
      : '收集日落徽章  ' + g.data.found.length + ' / ' + tokens.length
    target.querySelector('use')!.setAttribute('href', g.pin || goal !== g.goal ? '#pin' : '#flag')
    if (goal && goal !== g.goal) {
      text('title', route + ' · ' + distance + ' 米')
      sub = g.step ? '剩余 ' + (r.limit - g.elapsed).toFixed(1) + ' 秒' : '沿路线前往目的地'
    } else if (r) {
      if (!g.driver) sub = '上车后穿过检查点'
      else if (!g.step) sub = route === '直行' ? '穿过起点，开启计时' : route + '，前往起点'
      else {
        sub =
          '检查点 ' +
          g.step +
          ' / ' +
          (r.pts.length - 1) +
          '   ·   剩余 ' +
          (r.limit - g.elapsed).toFixed(1) +
          ' 秒'
        if (distance < 76 && g.step < r.pts.length - 1 && route === '直行') {
          const a = goal!,
            b = r.pts[g.step + 1]
          const turn = angle(Math.atan2(a.x - b.x, a.z - b.z) - p.yaw)
          if (Math.abs(turn) > 0.6) text('title', turn > 0 ? '前方左转' : '前方右转')
        } else if (route !== '直行') text('title', route + ' · ' + distance + ' 米')
      }
    }
    fighters()
    catalog.draw()
    const free = !g.driving && !sea.active && !goal
    const brawl = g.fight.opponent
    icon.setAttribute('href', free || brawl ? '#fist' : g.pin ? '#pin' : '#flag')
    if (free || brawl) {
      const near = !brawl && g.fight.nearest(g)
      text('category', brawl ? '街头切磋' : '自由探索')
      text(
        'title',
        brawl
          ? g.fight.combo > 1
            ? g.fight.combo + ' 连击'
            : g.fight.hero.action === 'guard'
              ? '格挡中'
              : '交手中'
          : district(p)
      )
      if (brawl) {
        sub =
          g.fight.stamina < 11
            ? '体力不足 · 稍作休息'
            : brawl.action === 'guard'
              ? '重拳可破防'
              : '注意格挡和闪避'
        target.hidden = true
      } else if (paint) {
        icon.setAttribute('href', '#ball')
        text('title', '彩球挑战')
        sub =
          g.splash.scored > g.time - 7
            ? g.splash.streak + ' 连中 · 寻找下一个彩环'
            : !view.locked && !mobile.matches && !lockDenied
              ? '点击锁定鼠标 · 左键投球'
              : '瞄准彩环 · 连中奖金递增'
      } else
        sub = mobile.matches
          ? '划屏转向 · 点相机换视角'
          : !view.locked
            ? lockDenied
              ? '拖动环视 · J 连拳 · Enter 锁定'
              : fp
                ? '点击画面锁定鼠标 · 左键出拳'
                : '点击画面锁定鼠标 · C 第一人称'
            : near
              ? '左键出拳 · K 重拳 · Q 闪避'
              : '移动鼠标环视 · Esc 暂停'
    }
    if (g.jobs.id >= 0 && !brawl) {
      text('category', '城市委托')
      text('title', g.jobs.title)
      sub = g.jobs.objective
      icon.setAttribute('href', '#job')
    }
    const finish = sea.finish && sea.finish.until > g.time ? sea.finish : null
    byId('rank').hidden = !sea.racing
    byId('raceCue').hidden = !sea.racing || (sea.countdown <= 0 && sea.elapsed > 0.8)
    byId('again').hidden = !finish
    if (sea.racing) {
      byId('courseHeading').style.transform = 'rotate(' + -dir + 'rad)'
      const nextGate = gates[sea.step + 1]
      const nextDir =
        nextGate && goal
          ? angle(Math.atan2(goal.x - nextGate.x, goal.z - nextGate.z) - Math.atan2(p.x - goal.x, p.z - goal.z))
          : 0
      text('category', '海湾竞速　/　' + (sea.step + 1) + ' ⁄ ' + gates.length)
      text('title', sea.countdown > 0 ? '准备出发' : route + ' · ' + distance + ' 米')
      sub =
        sea.countdown > 0
          ? mobile.matches
            ? '按住油门 · 穿过金色航门'
            : '按住 W 起步 · 穿过金色航门'
          : !nextGate
            ? '冲过终点线'
            : Math.abs(nextDir) > 0.26
              ? '过门后' + (nextDir > 0 ? '左转' : '右转')
              : '对准金色航门'
      text('raceCue', sea.countdown > 0 ? String(Math.ceil(sea.countdown)) : 'GO')
      text('place', sea.place + ' / 4')
      text('timer', sea.elapsed.toFixed(1) + ' s')
    } else if (finish) {
      text('category', finish.record ? '海湾竞速 · 个人新纪录' : '海湾竞速 · 完赛')
      text('title', '第 ' + finish.place + ' 名 · ' + finish.seconds.toFixed(2) + ' 秒')
      sub = '奖金 +$' + money(finish.cash)
      text('again', mobile.matches ? '再赛一场' : 'B · 再赛一场')
    } else if (!goal && (sea.active || boarding)) {
      icon.setAttribute('href', '#pin')
      text('category', '日落湾 · 自由探索')
      text('title', sea.riding ? '水上摩托' : sea.swimming ? '海湾畅游' : '白沙滩')
      sub = sea.riding
        ? mobile.matches
          ? '停稳后点人形下水'
          : '减速后 F 下艇 · B 参加比赛'
        : mobile.matches
          ? '点人形按钮上艇'
          : 'F 上艇 · B 海湾竞速'
    } else if (!goal && !brawl && !paint && p.x > 19 && p.x < 35)
      sub = mobile.matches ? '走入海中游泳 · 点地图参赛' : '走入海中游泳 · B 海湾竞速'
    text('objective', sub)
    const notice =
      g.custody > 0.15
        ? '正在被拦截 · ' + (4 - g.custody).toFixed(1) + ' 秒'
        : g.drift >= 1
          ? '漂移  ·  ' + Math.floor(g.drift) + ' 米'
          : g.time < g.until &&
              !(g.jobs.id >= 0 && g.message.startsWith(g.jobs.title)) &&
              !(brawl && g.message.startsWith('彩球'))
            ? g.message
            : ''
    byId('notice').classList.toggle('show', !!notice)
    if (notice) text('notice', notice)
  }
  return { view, keys, draw }
}
