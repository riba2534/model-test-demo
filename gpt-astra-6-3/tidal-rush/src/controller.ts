import { createWorld } from './world'
import { createRace } from './race'
import { createCar } from './car'
import { tracks, courses } from './track'
import { circuit, showroom } from './view'
import { createHUD, controls } from './hud'
import { audio } from './audio'
import { app, menu, modal, settings, help, records, courseMenu } from './menu'
import { bestRun, capture } from './replay'
import { touchUI, prefs, save, paints, laps, recordKey, timeText, modes, finishRace } from './data'
import { icon } from './graphics'

declare const __REVISION__: string
document.documentElement.dataset.revision = __REVISION__
let state: 'lobby' | 'loading' | 'garage' | 'race' | 'pause' | 'results' = 'lobby'
let display: ReturnType<typeof showroom> | undefined
let game: ReturnType<typeof run> | undefined

function teardown() {
  display?.destroy()
  display = undefined
  game?.stop()
  game = undefined
  audio.stop()
}
function home() {
  teardown()
  state = 'lobby'
  menu()
}

function garage() {
  state = 'garage'
  app.innerHTML = `<div class="showroom">
    <header><button data-do="home">${icon('ArrowLeft')}返回大厅</button><h2>TIDAL GT</h2></header>
    <div class="paints"><small>${icon('MoveHorizontal')}左右拖动查看车身</small><b></b>
    <div>${paints.map((p, i) => `<button data-do="paint" data-num="${i}" style="background-color:#${p.hex.toString(16).padStart(6, '0')}" aria-label="${p.name}"></button>`).join('')}</div></div>
  </div>`
  display = showroom(app.querySelector('.showroom')!, createCar)
  checkPaint()
}
function checkPaint() {
  app.querySelector('.paints b')!.textContent = paints[prefs.paint].name
  app.querySelectorAll<HTMLElement>('[data-do=paint]').forEach((el, i) => {
    el.setAttribute('aria-pressed', String(i === prefs.paint))
    el.innerHTML = i === prefs.paint ? icon('Check') : ''
  })
}
function run() {
  state = 'race'
  const host = document.createElement('div')
  host.className = 'stage'
  app.replaceChildren(host)
  const track = tracks[prefs.course]
  const race = createRace(track, laps, prefs.solo ? 0 : 5, prefs.difficulty)
  const recordRun = prefs.solo ? bestRun(prefs.course, prefs.records[recordKey()]) : undefined
  const view = circuit(host, track, race, createWorld, createCar, recordRun?.samples)
  const updateHUD = createHUD(host, track, race, touchUI, !!recordRun?.samples.length)
  const input = controls()
  input.bind()
  const d = race.drivers[0]
  let raf = 0,
    prev = 0,
    secs = 3,
    pool = 0,
    braking = false,
    gas = false
  if (recordRun) capture(recordRun.current, d, 0)
  let split = 0,
    topSpeed = 0
  const step = 1 / 120
  function tick(now: number) {
    if (state !== 'race') return
    const dt = prev ? Math.min((now - prev) * 0.001, 0.12) : 0
    prev = now
    if (secs > 0) {
      const phase = Math.ceil(secs)
      secs = Math.max(0, secs - dt)
      if (Math.ceil(secs) !== phase) audio.tone(secs ? 540 : 1050, secs ? 0.17 : 0.45, 0.23)
    } else {
      pool += dt
      while (pool >= step) {
        const keys = input.input()
        braking = keys.brake
        gas = keys.throttle
        race.step(step, keys)
        if (!split && race.lap === 2) {
          split = race.time
          audio.tone(880, 0.26, 0.15)
        }
        if (recordRun) capture(recordRun.current, d, race.time)
        topSpeed = Math.max(topSpeed, d.speed)
        pool -= step
      }
      audio.update(d, race.hit, gas)
    }
    view.draw(dt, braking)
    updateHUD(secs)
    if (d.finish > 0) {
      audio.finish()
      state = 'results'
      const victory = !prefs.solo && race.place === 1
      const { old, record } = finishRace(d.finish, victory)
      if (record) recordRun?.save(d.finish)
      modal(
        victory ? '夺得冠军' : '比赛完成',
        `<div class="finish">
      <span>${courses[prefs.course].name}　·　${modes[prefs.solo]}　·　${laps} 圈</span>
      <b>${timeText(d.finish)}</b>
      <strong>${prefs.solo ? '计时完成' : '第 ' + race.place + ' 名 / 6'}</strong>
      <small>${record ? '刷新个人最佳' : '个人最佳 ' + timeText(old)}　 ·　经验 +${victory ? 60 : 40}</small></div>
      <div class="summary splits"><span>第 1 圈<b>${timeText(split)}</b></span><span>第 2 圈<b>${timeText(d.finish - split)}</b></span><span>极速<b>${Math.round(topSpeed * 3.6)} km/h</b></span></div>
      <div class="result-actions"><button class="alt" data-do="home">${icon('House')}返回大厅</button>
      <button class="primary" data-do="start">${icon('RotateCcw')}再来一局</button></div>`,
        '',
        false,
      )
      return
    }
    raf = requestAnimationFrame(tick)
  }
  function pause() {
    if (state !== 'race') return
    state = 'pause'
    cancelAnimationFrame(raf)
    audio.stop()
    input.clear()
    pauseMenu()
  }
  function pauseMenu() {
    modal(
      '比赛暂停',
      `<div class="actions">
    <button data-do="resume" class="primary">${icon('Play')}继续比赛</button>
    <button data-do="start" class="alt">${icon('RotateCcw')}重新开始</button>
    <button data-do="settings" class="alt">${icon('Settings')}游戏设置</button>
    <button data-do="home" class="alt">${icon('House')}返回大厅</button>
    </div>`,
      '',
      false,
    )
  }
  function resume() {
    if (state !== 'pause') return
    app.querySelector('.shade')?.remove()
    host.inert = false
    state = 'race'
    prev = 0
    raf = requestAnimationFrame(tick)
  }
  view.draw(0, false)
  updateHUD(secs)
  audio.tone(540, 0.17, 0.23)
  raf = requestAnimationFrame(tick)
  return {
    pause,
    pauseMenu,
    resume,
    input,
    stop() {
      cancelAnimationFrame(raf)
      input.clear()
      view.destroy()
    },
  }
}
function load(what: 'start' | 'garage') {
  if (state === 'loading') return
  teardown()
  state = 'loading'
  const overlay = document.createElement('div')
  overlay.className = 'loading'
  overlay.textContent = what === 'start' ? '正在进入' + courses[prefs.course].name : '正在打开车库'
  app.append(overlay)
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      try {
        if (what === 'garage') garage()
        else game = run()
      } catch (err) {
        console.error(err)
        home()
        modal(
          '无法开启 3D 画面',
          `<p class="tip">请开启浏览器的硬件加速，使用支持 WebGL 2 的浏览器重试。</p><button class="primary" data-do="home">返回大厅</button>`,
        )
      }
    }),
  )
}
function close() {
  if (state === 'pause') {
    game!.pauseMenu()
  } else home()
}
function camera() {
  prefs.far = !prefs.far
  save()
}
menu()
app.addEventListener('click', (ev) => {
  const button = (ev.target as HTMLElement).closest<HTMLButtonElement>('button[data-do]')
  if (!button || state === 'loading') return
  const action = button.dataset.do
  const num = Number(button.dataset.num)
  audio.unlock()
  if (action !== 'audio' && action !== 'sound') audio.tone(690, 0.075, 0.11, 'sine', 0, 960)
  switch (action) {
    case 'start':
    case 'garage':
      load(action)
      break
    case 'home':
      home()
      break
    case 'resume':
      game?.resume()
      break
    case 'pause':
      game?.pause()
      break
    case 'reset':
      game?.input.set('KeyR', true)
      game?.input.set('KeyR', false)
      break
    case 'camera':
      camera()
      break
    case 'paint':
      prefs.paint = num
      display?.paint()
      checkPaint()
      break
    case 'full':
      if (document.fullscreenElement) void document.exitFullscreen()
      else void document.documentElement.requestFullscreen().catch(() => {})
      break
    case 'audio':
      prefs.muted = !prefs.muted
      button.innerHTML = icon(prefs.muted ? 'VolumeX' : 'Volume2')
      break
    case 'settings':
      settings()
      break
    case 'help':
      help()
      break
    case 'records':
      records()
      break
    case 'courses':
      courseMenu()
      break
    case 'close':
      close()
      break
    case 'track':
      prefs.course = num
      courseMenu()
      break
    case 'level':
      prefs.difficulty = num as 0 | 1 | 2
      courseMenu()
      break
    case 'mode':
      prefs.solo = num
      courseMenu()
      break
    case 'quality':
      prefs.quality = num
      settings()
      break
    case 'auto':
    case 'music':
    case 'far':
      prefs[action] = !!num
      settings()
      break
    case 'sound':
      prefs.muted = !num
      settings()
      break
  }
  save()
  audio.volume()
})
document.addEventListener('fullscreenchange', () => {
  const b = document.querySelector('[data-do=full]')
  if (b) b.innerHTML = icon(document.fullscreenElement ? 'Minimize' : 'Maximize')
})
function keyCode(ev: KeyboardEvent) {
  const special: Record<string, string> = { ' ': 'Space', Shift: 'ShiftLeft', Control: 'ControlLeft' }
  return ev.code || special[ev.key] || (/^[a-z]$/i.test(ev.key) ? 'Key' + ev.key.toUpperCase() : ev.key)
}
document.addEventListener('keydown', (ev) => {
  if (ev.metaKey || ev.altKey || ev.repeat) return
  const code = keyCode(ev)
  if (state === 'race') {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(code)) ev.preventDefault()
    if (code === 'Escape' || code === 'KeyP') game!.pause()
    else if (code === 'KeyC') camera()
    else game!.input.set(code, true)
  } else if (state === 'pause' && (code === 'KeyP' || code === 'Escape')) {
    if (app.querySelector('[data-do=close]')) close()
    else game!.resume()
  } else if (code === 'Escape' && state !== 'loading') {
    home()
  } else if (
    code === 'Enter' &&
    state === 'lobby' &&
    !app.querySelector('.shade') &&
    !(ev.target instanceof HTMLButtonElement)
  ) {
    audio.unlock()
    load('start')
  }
})
document.addEventListener('keyup', (ev) => game?.input.set(keyCode(ev), false))
window.addEventListener('blur', () => game?.pause())
document.addEventListener('visibilitychange', () => {
  if (document.hidden) game?.pause()
})
