import * as THREE from 'three'
import { clamp } from './config.ts'
import type { CameraMode, RendererHandle, CameraRigHandle, EffectsSystem, AudioSystem, TankView, WorldHandle, GameUI, UIActions } from './contracts.ts'
import { DEFAULT_SETTINGS, type AimRayResult, type HudFrame, type PlayerInput, type ScreenMarker, type Settings, type TankSpec, type TankState, type Vec3, type VehicleId } from './types.ts'
import { VEHICLES } from './data/tanks.ts'
import { createRenderer } from './render/renderer.ts'
import { createEffects } from './render/effects.ts'
import { createCameraRig } from './render/camera.ts'
import { createAudio } from './audio/sound.ts'
import { buildWorld } from './world/world.ts'
import { buildHangar } from './world/hangar.ts'
import { createTankView } from './tanks/tankView.ts'
import { createUI } from './ui/ui.ts'
import { Battle } from './sim/battle.ts'
import { Input } from './input.ts'
import { groundHeightAt } from './world/heightfield.ts'

type AppState = 'loading' | 'garage' | 'battle'

declare global {
  interface Window {
    __ironFront?: {
      getState(): AppState
      getBattle(): Battle | null
      getAim(): AimRayResult | null
      getCamera(): THREE.PerspectiveCamera
      getScene(): THREE.Scene
      getSettings(): Settings
      startBattle(v?: VehicleId): void
      quitToGarage(): void
      selectVehicle(v: VehicleId): void
      setAim(yaw: number, pitch: number): void
      setSniper(on: boolean, zoom?: number): void
      teleportPlayer(x: number, z: number, yaw?: number): void
      setPaused(p: boolean): void
      damageTank(tankId: number, amount: number): void
      setHp(tankId: number, hp: number): void
      aimAt(tankId: number | null): void
      getRuntime(): { paused: boolean; sniper: boolean; zoom: number; resultsShown: boolean }
    }
  }
}

function aimDirection(yaw: number, pitch: number): Vec3 {
  const cp = Math.cos(pitch)
  return { x: Math.sin(yaw) * cp, y: Math.sin(pitch), z: Math.cos(yaw) * cp }
}

function findTank(b: Battle, id: number): TankState | undefined {
  return b.tanks.find((t) => t.id === id)
}

function nextFrames(n: number): Promise<void> {
  return new Promise((resolve) => {
    let left = n
    const tick = () => {
      if (--left <= 0) resolve()
      else requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
  })
}

function makeShowcaseState(spec: TankSpec): TankState {
  return {
    id: 0,
    team: 'ally',
    spec,
    name: '指挥官',
    slot: 0,
    isPlayer: true,
    alive: true,
    deathTime: 0,
    x: 0,
    y: 0,
    z: 0,
    yaw: 0,
    turretYaw: 0,
    gunPitch: 0,
    speed: 0,
    yawRate: 0,
    hp: spec.hp,
    maxHp: spec.hp,
    reload: 0,
    reloadTotal: spec.gun.reload,
    shell: 'AP',
    ammo: { ...spec.ammo },
    dispersion: (spec.gun.dispersion * Math.PI) / 180,
    modules: { engine: false, track: false, gun: false, ammo: false, optics: false },
    repairCooldown: 0,
    repairCharges: 2,
    spottedByPlayer: true,
    isSpotted: false,
    inBush: false,
    lastFireTime: -99,
    lastHitTime: -99,
    kills: 0,
    damageDealt: 0,
    damageBlocked: 0,
    assisted: 0,
    shotsFired: 0,
    shotsHit: 0,
    pens: 0,
  }
}

export async function startGame(): Promise<void> {
  const app = document.getElementById('app')
  if (!app) throw new Error('#app not found')

  const canvas = document.createElement('canvas')
  canvas.className = 'gl-canvas'
  app.appendChild(canvas)
  const uiRoot = document.createElement('div')
  uiRoot.id = 'ui-root'
  uiRoot.style.position = 'fixed'
  uiRoot.style.inset = '0'
  uiRoot.style.zIndex = '10'
  app.appendChild(uiRoot)

  let state: AppState = 'loading'
  let settings: Settings = { ...DEFAULT_SETTINGS }
  let selectedVehicle: VehicleId = 't34_85'
  let battleVehicle: VehicleId = 't34_85'
  let battleCounter = 0

  let renderer: RendererHandle | null = null
  let rig: CameraRigHandle | null = null
  let audio: AudioSystem | null = null
  let ui: GameUI | null = null
  let world: WorldHandle | null = null
  let hangar: WorldHandle | null = null
  let effects: EffectsSystem | null = null
  let battle: Battle | null = null
  let input: Input | null = null
  let camera: THREE.PerspectiveCamera | null = null

  const battleScene = new THREE.Scene()
  const garageScene = new THREE.Scene()

  let tankViews = new Map<number, TankView>()
  let everSpotted = new Set<number>()
  let garageTank: TankView | null = null
  let garageDummy: TankState | null = null
  let garageOrbit = 0.55

  let finalTime = 0
  let lastTime = performance.now()
  let fps = 60
  let paused = false
  let resultsShown = false
  let resultsDelay = 0
  let lockReleasedForEnd = false
  let sniper = false
  let zoom = 1
  let aimYaw = Math.PI
  let aimPitch = -0.05
  let observedTankId: number | null = null
  let lastAim: AimRayResult | null = null
  let ready = false
  let lastPauseToggle = -1e9
  let debugAimTarget: number | null = null

  const tmpVec = new THREE.Vector3()

  function lockPointer(): void {
    if (!canvas) return
    try {
      Promise.resolve(canvas.requestPointerLock()).catch(() => {})
    } catch {
      // ignore browsers that reject pointer lock without a user gesture
    }
  }

  function unlockAudio(): void {
    if (!audio) return
    audio.unlock()
    audio.setVolumes(settings.master, settings.music, settings.sfx)
    const scene = state === 'garage' ? 'garage' : resultsShown ? 'results' : state === 'battle' ? 'battle' : 'none'
    audio.setScene(scene)
  }

  function applySettings(next: Settings, initial = false): void {
    const prevQuality = settings.quality
    settings = { ...next }
    renderer?.setQuality(settings.quality)
    world?.setQuality(settings.quality)
    hangar?.setQuality(settings.quality)
    effects?.setQuality(settings.quality)
    audio?.setVolumes(settings.master, settings.music, settings.sfx)
    if (!initial && settings.quality !== prevQuality && state === 'garage') swapGarageTank()
  }

  function swapGarageTank(): void {
    if (garageTank) {
      garageScene.remove(garageTank.root)
      garageTank.dispose()
      garageTank = null
    }
    const spec = VEHICLES[selectedVehicle]
    garageTank = createTankView(spec, settings.quality)
    garageTank.root.position.set(0, 0, 0)
    garageDummy = makeShowcaseState(spec)
    garageScene.add(garageTank.root)
  }

  function disposeBattleViews(): void {
    for (const view of tankViews.values()) {
      battleScene.remove(view.root)
      view.dispose()
    }
    tankViews = new Map()
  }

  function setPaused(p: boolean): void {
    if (state !== 'battle' || resultsShown || !ui) return
    if (paused === p) return
    lastPauseToggle = performance.now()
    paused = p
    ui.showPause(p)
    audio?.setPaused(p)
    input?.reset()
    lastTime = performance.now()
    if (p) {
      if (document.pointerLockElement === canvas) document.exitPointerLock()
    } else {
      lockPointer()
    }
  }

  function startBattle(vehicle: VehicleId): void {
    if (!ready || !ui) return
    if (battle) disposeBattleViews()
    effects?.reset()
    battleVehicle = vehicle
    const b = new Battle({ playerVehicle: vehicle, seed: 20261214 + battleCounter++ })
    battle = b
    tankViews = new Map()
    for (const tank of b.tanks) {
      const view = createTankView(tank.spec, settings.quality)
      view.root.visible = tank.team === 'ally'
      view.update(tank, 0, finalTime)
      battleScene.add(view.root)
      tankViews.set(tank.id, view)
    }
    everSpotted = new Set<number>()
    aimYaw = b.player.yaw
    aimPitch = -0.05
    zoom = 1
    sniper = false
    paused = false
    resultsShown = false
    resultsDelay = 0
    lockReleasedForEnd = false
    observedTankId = null
    lastAim = null
    debugAimTarget = null
    input?.reset()
    lastTime = performance.now()
    state = 'battle'
    ui.hideGarage()
    ui.hideResults()
    ui.showPause(false)
    ui.showBattle(b.player, b.tanks)
    unlockAudio()
    audio?.setPaused(false)
    lockPointer()
  }

  function quitToGarage(): void {
    if (!ui) return
    if (document.pointerLockElement === canvas) document.exitPointerLock()
    disposeBattleViews()
    battle = null
    paused = false
    sniper = false
    zoom = 1
    resultsShown = false
    observedTankId = null
    lastAim = null
    input?.reset()
    state = 'garage'
    ui.hideResults()
    ui.hideBattle()
    ui.showPause(false)
    ui.showGarage(selectedVehicle)
    ui.updateGarageSelection(selectedVehicle)
    audio?.setPaused(false)
    const scene = audio?.isReady() ? 'garage' : 'none'
    audio?.setScene(scene)
    lastTime = performance.now()
  }

  const actions: UIActions = {
    onStartBattle: (v: VehicleId) => startBattle(v),
    onSelectVehicle: (v: VehicleId) => {
      if (selectedVehicle !== v) {
        selectedVehicle = v
        swapGarageTank()
      }
      ui?.updateGarageSelection(v)
    },
    onSettingsChange: (s: Settings) => applySettings(s),
    onResume: () => setPaused(false),
    onRestart: () => startBattle(battleVehicle),
    onQuitToGarage: () => quitToGarage(),
    onGarageRotate: (dx: number) => {
      garageOrbit -= dx * 0.006
    },
    onUnlockAudio: () => unlockAudio(),
  }

  function onResize(): void {
    if (!renderer || !rig) return
    const w = Math.max(1, window.innerWidth)
    const h = Math.max(1, window.innerHeight)
    renderer.setSize(w, h, window.devicePixelRatio || 1)
    rig.setAspect(w / h)
  }

  function updateGarage(dt: number): void {
    if (!ui || !rig || !renderer || !camera || !hangar) return
    rig.update(dt, finalTime, null, 'hangar', 0, 0.3, 1, garageOrbit)
    camera.updateMatrixWorld()
    if (garageTank && garageDummy) {
      garageTank.update(garageDummy, dt, finalTime)
      garageTank.root.position.set(0, 0, 0)
      garageTank.root.quaternion.identity()
      garageTank.root.scale.setScalar(0.68)
    }
    hangar.update(dt, finalTime, camera)
    audio?.update(dt, finalTime, null, camera.position, 0)
    renderer.render(garageScene, camera, dt, finalTime)
  }

  function updateBattle(dt: number): void {
    if (!ui || !rig || !renderer || !camera || !battle || !input || !audio) return
    const b = battle
    const player = b.player
    const inp = input.consume()

    if (inp.escape && !resultsShown && b.phase !== 'ended') {
      // Esc unlocks pointer lock, which pauses via pointerlockchange; ignore the echo of that same keypress
      if (performance.now() - lastPauseToggle > 350) {
        if (paused) setPaused(false)
        else setPaused(true)
      }
    }

    if (paused) {
      rig.update(0, finalTime, player, sniper ? 'sniper' : 'third', aimYaw, aimPitch, zoom, 0)
      camera.updateMatrixWorld()
      world?.update(0, finalTime, camera)
      const pv = tankViews.get(player.id)
      if (pv && player.alive) pv.setVisible(!sniper)
      renderer.render(battleScene, camera, 0, finalTime)
      return
    }

    const active = b.phase !== 'ended' && !resultsShown
    if (active && player.alive) {
      if (inp.toggleSniper) {
        sniper = !sniper
        if (!sniper) zoom = 1
        else if (zoom < 2) zoom = 2
      }
      if (sniper && inp.wheel !== 0) {
        const levels = [1, 2, 4, 8]
        let idx = levels.indexOf(zoom)
        if (idx < 0) idx = 1
        idx = clamp(idx + (inp.wheel < 0 ? 1 : -1), 0, levels.length - 1)
        zoom = levels[idx]
      }
      const dbgTarget = debugAimTarget != null ? findTank(b, debugAimTarget) : undefined
      if (dbgTarget && dbgTarget.alive) {
        const dx = dbgTarget.x - player.x
        const dz = dbgTarget.z - player.z
        aimYaw = Math.atan2(dx, dz)
        aimPitch = clamp(Math.atan2(dbgTarget.y + 1.2 - (player.y + 2.2), Math.hypot(dx, dz)), -0.5, 0.52)
      } else {
        if (debugAimTarget != null && !dbgTarget) debugAimTarget = null
        const sens = settings.sensitivity * 0.0021 * (sniper ? 1 / Math.pow(zoom, 0.72) : 1)
        aimYaw -= inp.mouseDX * sens
        const dy = settings.invertY ? -inp.mouseDY : inp.mouseDY
        aimPitch -= dy * sens
        aimPitch = clamp(aimPitch, sniper ? -0.34 : -0.5, sniper ? 0.34 : 0.52)
      }
    }

    let mode: CameraMode
    let camTarget: TankState | null = player
    if (b.phase === 'ended') {
      const obsId = player.alive ? player.id : (observedTankId ?? player.id)
      const t = findTank(b, obsId)
      camTarget = t ?? player
      observedTankId = camTarget.id
      mode = 'dead'
      aimYaw += dt * 0.12
      sniper = false
      zoom = 1
    } else if (!player.alive) {
      let obs = observedTankId != null ? findTank(b, observedTankId) : undefined
      if (!obs || (obs.id !== player.id && !obs.alive)) {
        const candidates = b.tanks.filter((t) => t.team === player.team && t.alive && !t.isPlayer)
        candidates.sort((a, c) => c.hp - a.hp)
        obs = candidates[0] ?? player
        observedTankId = obs.id
      }
      camTarget = obs
      mode = 'dead'
      aimYaw += dt * 0.1
      sniper = false
      zoom = 1
    } else {
      observedTankId = null
      mode = sniper ? 'sniper' : 'third'
    }

    rig.update(dt, finalTime, camTarget, mode, aimYaw, aimPitch, zoom, 0)
    camera.updateMatrixWorld()
    world?.update(dt, finalTime, camera)

    let aim: AimRayResult | null = null
    if (player.alive && b.phase !== 'ended') {
      const dir = aimDirection(aimYaw, aimPitch)
      aim = b.aimRay(camera.position, dir, 1400, player.shell)
    }
    lastAim = aim

    if (b.phase !== 'ended') {
      const pi: PlayerInput = {
        throttle: player.alive ? inp.throttle : 0,
        steer: player.alive ? inp.steer : 0,
        handbrake: inp.handbrake,
        aimPoint: player.alive && aim ? aim.point : null,
        fire: player.alive && inp.fire && !resultsShown,
        selectShell: player.alive ? inp.selectShell : null,
        useRepair: player.alive ? inp.useRepair : false,
      }
      b.step(dt, pi)
    }

    const events = b.drainEvents()
    for (const ev of events) {
      effects?.onEvent(ev)
      audio.onEvent(ev, camera.position)
      if (ev.type === 'shot') {
        tankViews.get(ev.tankId)?.onFire(ev.shell)
        const d = Math.hypot(ev.x - camera.position.x, ev.z - camera.position.z)
        if (ev.isPlayer) rig.addShake(0.42 + ev.caliber / 260)
        else if (d < 140) rig.addShake(0.18 * (1 - d / 140))
      } else if (ev.type === 'tankDestroyed') {
        tankViews.get(ev.tankId)?.setDestroyed(true)
        everSpotted.add(ev.tankId)
        const d = Math.hypot(ev.x - camera.position.x, ev.z - camera.position.z)
        if (d < 170) rig.addShake(0.55 * (1 - d / 170))
      } else if (ev.type === 'armor') {
        if (ev.targetIsPlayer) rig.addShake(Math.min(0.65, 0.2 + ev.damage / 900))
        else if (ev.attackerIsPlayer && ev.outcome === 'penetrated') rig.addShake(0.12)
      }
    }

    // sync tank views + visibility
    for (const t of b.tanks) {
      const view = tankViews.get(t.id)
      if (!view) continue
      if (t.team === 'enemy' && t.spottedByPlayer) everSpotted.add(t.id)
      let visible: boolean
      if (t.team === 'ally') visible = true
      else visible = t.spottedByPlayer || (!t.alive && everSpotted.has(t.id))
      if (t.isPlayer && sniper && t.alive && b.phase !== 'ended') visible = false
      view.setVisible(visible)
      view.update(t, dt, finalTime)
      if (visible) effects?.updateTank(t, dt, finalTime)
    }

    effects?.syncProjectiles(b.projectiles)
    effects?.update(dt, finalTime, camera)

    // screen-space markers
    const width = window.innerWidth
    const height = window.innerHeight
    const fwd = aimDirection(aimYaw, aimPitch)
    const markers: ScreenMarker[] = []
    for (const t of b.tanks) {
      if (t.team === 'enemy' && !t.spottedByPlayer && !(everSpotted.has(t.id) && !t.alive)) continue
      const topY = t.y + t.spec.dimensions.height + 0.9
      const dx = t.x - camera.position.x
      const dy = topY - camera.position.y
      const dz = t.z - camera.position.z
      const dist = Math.hypot(dx, dy, dz)
      const inFront = dx * fwd.x + dy * fwd.y + dz * fwd.z > 0.5
      tmpVec.set(t.x, topY, t.z).project(camera)
      const onScreen = inFront && tmpVec.z > -1 && tmpVec.z < 1 && Math.abs(tmpVec.x) <= 1.02 && Math.abs(tmpVec.y) <= 1.02
      const sx = (tmpVec.x * 0.5 + 0.5) * width
      const sy = (-tmpVec.y * 0.5 + 0.5) * height
      markers.push({
        tankId: t.id,
        team: t.team,
        cls: t.spec.cls,
        name: t.name,
        vehicleName: t.spec.name,
        hpFrac: Math.max(0, t.hp / t.maxHp),
        distance: dist,
        x: sx,
        y: sy,
        onScreen,
        isPlayer: t.isPlayer,
        alive: t.alive,
      })
    }

    const hud: HudFrame = {
      time: b.time,
      timeLimit: b.timeLimit,
      phase: b.phase,
      countdown: b.countdown,
      player,
      tanks: b.tanks,
      events,
      aim: player.alive && b.phase !== 'ended' ? aim : null,
      sniper: sniper && player.alive && b.phase !== 'ended',
      zoom,
      fov: camera.fov,
      camYaw: aimYaw,
      fps: Math.round(fps),
      playerSpotted: b.playerSpotted,
      capture: { ally: b.capture.ally, enemy: b.capture.enemy },
      markers,
      observedTankId: player.alive ? null : observedTankId,
    }
    ui.update(hud)

    if (b.phase === 'ended' && b.result && !resultsShown) {
      if (!lockReleasedForEnd) {
        lockReleasedForEnd = true
        if (document.pointerLockElement === canvas) document.exitPointerLock()
      }
      resultsDelay += dt
      if (resultsDelay > 2.8) {
        resultsShown = true
        ui.showResults(b.result)
        audio.setScene('results')
      }
    }

    audio.update(dt, finalTime, player, camera.position, aimYaw)
    renderer.render(battleScene, camera, dt, finalTime)
  }

  function frame(now: number): void {
    requestAnimationFrame(frame)
    if (!ready) return
    const rawDt = (now - lastTime) / 1000
    lastTime = now
    const dt = clamp(Number.isFinite(rawDt) ? rawDt : 0, 0, 0.05)
    finalTime += dt
    if (rawDt > 0.0005) fps = fps * 0.94 + (1 / Math.min(rawDt, 0.25)) * 0.06
    if (state === 'garage') updateGarage(dt)
    else if (state === 'battle') updateBattle(dt)
  }

  try {
    ui = createUI(uiRoot, actions, DEFAULT_SETTINGS)
    settings = { ...ui.settings }
    renderer = createRenderer(canvas, settings.quality)
    camera = new THREE.PerspectiveCamera(58, 1, 0.08, 4000)
    rig = createCameraRig(camera, window.innerWidth / Math.max(1, window.innerHeight))
    audio = createAudio()
    input = new Input(canvas)
    applySettings(settings, true)

    canvas.addEventListener('contextmenu', (e) => e.preventDefault())
    canvas.addEventListener('mousedown', (e) => {
      if (state !== 'battle' || paused || resultsShown || !battle || !input) return
      if (document.pointerLockElement !== canvas) {
        if (e.button === 0) {
          unlockAudio()
          lockPointer()
        }
        return
      }
      if (e.button === 0) input.queueFire()
      else if (e.button === 2) input.queueSniperToggle()
    })
    document.addEventListener('pointerlockchange', () => {
      if (
        document.pointerLockElement !== canvas &&
        state === 'battle' &&
        !paused &&
        !resultsShown &&
        battle &&
        battle.phase !== 'ended'
      ) {
        setPaused(true)
      }
    })
    window.addEventListener('pointerdown', unlockAudio)
    window.addEventListener('keydown', unlockAudio)
    window.addEventListener('resize', onResize)
    onResize()

    ui.showLoading(0.05, '正在启动引擎...')
    await nextFrames(2)

    ui.showLoading(0.18, '正在生成天空、地形与河流...')
    await nextFrames(1)
    world = buildWorld(battleScene, settings.quality)
    ui.showLoading(0.62, '正在布置植被、建筑与桥梁...')
    await nextFrames(1)
    effects = createEffects(battleScene, settings.quality)
    ui.showLoading(0.82, '正在准备车库机库...')
    await nextFrames(1)
    hangar = buildHangar(garageScene, settings.quality)
    ui.showLoading(0.95, '正在发动引擎...')
    await nextFrames(1)
    swapGarageTank()

    ui.hideLoading()
    state = 'garage'
    ui.showGarage(selectedVehicle)
    ui.updateGarageSelection(selectedVehicle)
    lastTime = performance.now()
    ready = true
    requestAnimationFrame(frame)
  } catch (err) {
    console.error(err)
    const msg = document.createElement('div')
    msg.style.cssText = 'position:fixed;inset:0;display:flex;align-items:center;justify-content:center;padding:24px;color:#e8e2cf;background:#0d0f0c;font:16px/1.6 sans-serif;text-align:center;z-index:9999'
    msg.textContent = `初始化失败：${err instanceof Error ? err.message : String(err)}`
    app.appendChild(msg)
    ui?.hideLoading()
    return
  }

  window.__ironFront = {
    getState: () => state,
    getBattle: () => battle,
    getAim: () => lastAim,
    getCamera: () => camera as THREE.PerspectiveCamera,
    getScene: () => battleScene,
    getSettings: () => settings,
    startBattle: (v?: VehicleId) => {
      if (v) selectedVehicle = v
      startBattle(v ?? selectedVehicle)
    },
    quitToGarage,
    selectVehicle: (v: VehicleId) => {
      selectedVehicle = v
      swapGarageTank()
      ui?.updateGarageSelection(v)
    },
    setAim: (yaw: number, pitch: number) => {
      aimYaw = yaw
      aimPitch = pitch
    },
    setSniper: (on: boolean, z?: number) => {
      sniper = on
      zoom = on ? (z ?? 2) : 1
    },
    teleportPlayer: (x: number, z: number, yaw?: number) => {
      if (!battle) return
      const p = battle.player
      p.x = x
      p.z = z
      p.y = groundHeightAt(x, z)
      if (yaw !== undefined) {
        p.yaw = yaw
        aimYaw = yaw
      }
    },
    setPaused: (p: boolean) => setPaused(p),
    damageTank: (tankId: number, amount: number) => {
      const t = battle ? findTank(battle, tankId) : undefined
      if (t && t.alive) t.hp = Math.max(1, t.hp - amount)
    },
    setHp: (tankId: number, hp: number) => {
      const t = battle ? findTank(battle, tankId) : undefined
      if (t && t.alive) t.hp = Math.max(1, Math.min(t.maxHp, hp))
    },
    aimAt: (tankId: number | null) => {
      debugAimTarget = tankId
    },
    getRuntime: () => ({ paused, sniper, zoom, resultsShown }),
  }
}
