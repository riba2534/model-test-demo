import * as T from 'three'
import './style.css'
import './action.css'
import './bay.css'
import { waterY } from './bay'
import { Game, dist, clamp, angle, newSave, restore, ground, type Ride } from './game'
import { START, type Vehicle } from './world'
import { byId, controls } from './hud'
import { buildCity } from './city'
import { buildCoast } from './coast'
import { buildCar } from './cars'
import { effects } from './effects'
import { makeCrowd, makeHands } from './people'
import { makeFleet } from './fleet'
import { makeJobProps } from './jobs'
import { makeStations, stationObstacles } from './garage'
import { makeSplash } from './splash'
import { makeSky } from './scenery'
import { makeWater } from './water'
import { nightLights } from './night'
import { finish } from './finish'

const slot = 'sundrift.save.1'
function readProgress() {
  try {
    return restore(JSON.parse(localStorage.getItem(slot) || 'null'))
  } catch {
    /* Storage can be unavailable in private browsing. */
  }
  return newSave()
}

function launch() {
  const canvas = byId('world') as HTMLCanvasElement
  const renderer = new T.WebGLRenderer({
    canvas,
    antialias: false,
    powerPreference: 'high-performance',
    alpha: false,
  })
  const scene = new T.Scene(),
    cam = new T.PerspectiveCamera(54, 1, 0.045, 1700)
  const compact = matchMedia('(pointer:coarse)').matches || innerWidth <= 720
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFShadowMap
  let resolution = Math.min(devicePixelRatio, compact ? 1.4 : 1.65)
  function resize() {
    cam.aspect = innerWidth / innerHeight
    cam.updateProjectionMatrix()
    renderer.setPixelRatio(Math.min(resolution, Math.sqrt(3500000 / (innerWidth * innerHeight))))
    renderer.setSize(innerWidth, innerHeight, false)
  }
  resize()
  let dirtySize = false
  window.addEventListener('resize', () => {
    dirtySize = true
  })
  const render = finish(renderer, cam, compact)
  const daylight = new T.HemisphereLight(0xfffaf4, 0xc5cbea, 1.54)
  const sun = new T.DirectionalLight(0xffe3c6, 2.96)
  sun.castShadow = true
  sun.shadow.mapSize.setScalar(compact ? 1024 : 2048)
  Object.assign(sun.shadow.camera, { left: -46, right: 46, bottom: -46, top: 46, near: 1, far: 210 })
  sun.shadow.camera.updateProjectionMatrix()
  sun.shadow.normalBias = 0.027
  sun.shadow.bias = -0.00016
  scene.add(daylight, sun, sun.target)
  scene.fog = new T.FogExp2(0xffd5be, 0.00164)
  const shadowOffset = new T.Vector3(0.96, 0.55, -0.36).normalize().multiplyScalar(114)
  function sunlight(x: number, z: number) {
    sun.target.position.set(Math.round(x), 0, Math.round(z))
    sun.position.copy(sun.target.position).add(shadowOffset)
  }
  sunlight(START.x, START.z)
  const sky = makeSky(scene)
  const coast = buildCoast(scene)
  const city = buildCity(scene)
  const g = new Game(readProgress(), [...city.obstacles, ...coast.obstacles, ...stationObstacles])
  g.startOnFoot()
  g.save = () => {
    try {
      localStorage.setItem(slot, JSON.stringify(g.data))
    } catch {
      g.say('浏览器未允许保存，本局进度仅在当前页面有效')
    }
  }
  // Capture the boulevard before adding any cars, route rings, or pedestrians.
  const env = new T.WebGLCubeRenderTarget(compact ? 128 : 256, {
    type: renderer.extensions.has('EXT_color_buffer_float') ? T.HalfFloatType : T.UnsignedByteType,
    generateMipmaps: true,
    minFilter: T.LinearMipmapLinearFilter,
  })
  const probe = new T.CubeCamera(0.2, 1250, env)
  probe.position.set(START.x, 1.55, START.z)
  sky(0, probe)
  probe.update(renderer, scene)
  scene.environment = env.texture
  scene.environmentIntensity = 1.13
  const splash = makeSplash(scene)
  const hands = makeHands(scene, cam),
    props = makeJobProps(scene),
    shops = makeStations(scene)
  const fleet = makeFleet(scene)
  const water = makeWater(scene)
  const crowd = makeCrowd(scene),
    fx = effects(scene),
    lights = nightLights(scene, sun, daylight)
  const { view, keys, draw } = controls(g, cam)
  const traffic = new Map<Ride, Vehicle>()
  const police: Vehicle[] = []
  const paints = new Map<Ride, T.Color>()
  function vehicle(c: Ride) {
    const model = buildCar(c.type, c.color, c.hero)
    scene.add(model.root)
    const paint = model.root.getObjectByName('paint') as T.Mesh<T.BufferGeometry, T.MeshStandardMaterial>
    paints.set(c, paint.material.color)
    return model
  }
  for (const c of g.cars) traffic.set(c, vehicle(c))
  function syncTraffic(dt: number, brake: boolean) {
    if (g.driver && !g.driver.hero) {
      const c = g.driver
      scene.remove(traffic.get(c)!.root)
      c.hero = true
      traffic.set(c, vehicle(c))
    }
    paints.get(g.owned)!.setHex(g.data.paint)
    const sync = (c: Ride, m: Vehicle) => {
      const active = c === g.driver
      m.root.visible = dist(g.player, c) < 185
      if (!m.root.visible) return
      m.root.position.set(c.x, ground(c.x, c.z) + 0.008, c.z)
      m.root.rotation.y = c.yaw
      m.update(
        dt,
        c.speed,
        active ? g.steer : 0,
        active ? brake : c.traffic && c.speed < 3,
        active && g.boosting,
        g.time
      )
    }
    for (const [c, m] of traffic) sync(c, m)
    while (police.length < g.police.length) {
      const m = buildCar('police')
      scene.add(m.root)
      police.push(m)
    }
    police.forEach((m, i) => {
      if (g.police[i]) sync(g.police[i], m)
      else m.root.visible = false
    })
  }
  let yaw = 0,
    height = 0,
    duel = 0,
    avoid = 0
  const center = new T.Vector2()
  const aim = new T.Vector3()
  const sea = g.sea
  const sprayEye = new T.Vector3(),
    tilt = new T.Euler()
  let afloat = false
  function camera(dt: number) {
    const p = g.player,
      v = Math.abs(p.speed),
      driving = g.driving,
      hood = driving && view.mode === 2
    const far = view.mode === 1
    view.hold -= dt
    if (!view.drag && view.hold < 0 && view.started) {
      view.orbit = angle(view.orbit) * Math.exp(-dt * 4)
      if (driving) view.pitch *= Math.exp(-dt * 4)
    }
    const hero = g.fight.hero
    if (sea.active) {
      const b = sea.boat
      const ride = sea.riding,
        fp = g.firstPerson
      const water = waterY(p.x, p.z, g.time)
      const speed = clamp(v / 34, 0, 1)
      const boost = ride && b.boost
      const portrait = Math.max(0, 1.1 - cam.aspect)
      const targetFov = fp ? 78 : ride ? 57 + speed * 7 + (boost ? 5 : 0) + portrait * 20 : 52 + portrait * 16
      if (!afloat) {
        yaw = p.yaw
        height = water
        cam.fov = targetFov
      }
      afloat = true
      cam.fov += (targetFov - cam.fov) * (1 - Math.exp(-dt * 6))
      cam.updateProjectionMatrix()
      height += (water - height) * (1 - Math.exp(-dt * 7))
      yaw += angle(p.yaw - yaw) * (fp || !ride ? 1 : 1 - Math.exp(-dt * 8))
      // The grid fills the frame at the start. Ease into the follow camera before the horn.
      const intro = fp ? 0 : T.MathUtils.smoothstep(sea.countdown, 0.15, 2.95)
      const a = yaw + view.orbit - (0.26 - portrait * 0.31) * intro,
        forwardX = -Math.sin(a),
        forwardZ = -Math.cos(a)
      if (fp) {
        if (ride) {
          sprayEye.set(0, 1.43, -0.075).applyEuler(tilt.set(b.pitch, b.yaw, b.bank, 'YXZ'))
          cam.position.set(p.x, water + b.lift, p.z).add(sprayEye)
          cam.rotation.set(-view.pitch - 0.155 + b.pitch * 0.67 - b.splash * 0.052, a, b.bank * 0.47, 'YXZ')
        } else {
          cam.position.set(p.x, water + 0.35 + 0.047 * Math.cos(hero.phase * 2), p.z)
          cam.rotation.set(-view.pitch - 0.075, a, 0.028 * Math.sin(hero.phase), 'YXZ')
        }
      } else {
        const dive = clamp(view.pitch, -0.28, 0.93)
        const length =
          (ride ? (far ? 9.85 : 5.85) : far ? 6.4 : 3.67) + portrait * 1.95 + intro * (9.8 + portrait * 14)
        const level = ride ? (far ? 4.2 : 2.32) + portrait * 1.2 + intro * 4.1 : far ? 2.95 : 1.42
        const rise = ride ? b.lift : 0
        const bounce = ride ? -0.12 * b.splash : 0
        const lookAhead = ride ? 1.42 + speed * 0.7 : 0.42
        cam.position.set(
          p.x - forwardX * length * Math.cos(dive),
          height + Math.max(0.48, level + Math.sin(dive) * length) + rise * 0.68 + bounce,
          p.z - forwardZ * length * Math.cos(dive)
        )
        aim.set(
          p.x + forwardX * lookAhead,
          height + (ride ? 1.12 : 0.22) + rise * 0.69 + (ride ? 0.2 * b.pitch : 0),
          p.z + forwardZ * lookAhead
        )
        cam.lookAt(aim)
        if (ride) cam.rotateZ(b.bank * 0.18)
      }
      cam.updateMatrixWorld()
      duel = avoid = 0
      center.set(0, 0)
      return
    }
    if (afloat) {
      afloat = false
      height = ground(p.x, p.z)
      yaw = p.yaw
    }
    const elevation = driving ? 0 : (hero.lift ?? 0) - 0.53 * (hero.crouch ?? 0) - 0.103 * (hero.landing ?? 0)
    height += (ground(p.x, p.z) - height) * (1 - Math.exp(-dt * 10))
    if (!driving && g.firstPerson) {
      const move = Math.min(1, Math.hypot(hero.stride, hero.strafe))
      const walk = hero.air === undefined ? 0.026 * move : 0
      const roll = hero.action === 'dodge' ? Math.sin(hero.progress * Math.PI) * hero.side : 0
      const fall =
        hero.action === 'down' ? clamp(hero.progress * 3, 0, 1) : hero.action === 'rise' ? 1 - hero.progress : 0
      cam.fov += ((view.aim ? 49 : 74 + hero.run * 4) - cam.fov) * (1 - Math.exp(-dt * 17))
      cam.updateProjectionMatrix()
      cam.position.set(
        p.x,
        height + 1.625 + elevation + Math.cos(2 * hero.phase) * walk - fall * 1.25 - Math.abs(roll) * 0.16,
        p.z
      )
      cam.rotation.set(
        -view.pitch + g.shake * 0.047 * Math.sin(g.time * 60),
        p.yaw,
        fall * 0.88 - roll * 0.13 + Math.cos(hero.phase) * walk * 0.26,
        'YXZ'
      )
      cam.updateMatrixWorld()
      yaw = p.yaw
      duel = avoid = 0
      center.set(0, 0)
      return
    }
    const aspect = Math.max(0, 1.28 - cam.aspect)
    const opponent = g.fight.opponent
    const ease = 1 - Math.exp(-dt * 6)
    duel += ((opponent ? 1 : 0) - duel) * ease
    const toX = opponent ? opponent.x - p.x : 0,
      toZ = opponent ? opponent.z - p.z : 0
    const framing = opponent ? Math.min(0.5, 0.81 / Math.max(1, Math.hypot(toX, toZ))) : 0
    center.x += (toX * framing - center.x) * ease
    center.y += (toZ * framing - center.y) * ease
    const intro = !view.started && !driving && !view.drag ? clamp((1 - cam.aspect) * 1.7, 0, 1) : 0
    const focusX = p.x + center.x + intro * 0.63,
      focusZ = p.z + center.y
    const fov = (driving ? 53 : view.aim ? 34 : 49 - duel * 4) + aspect * 15 + v * 0.122 + (g.boosting ? 6 : 0)
    cam.fov += (fov - cam.fov) * (g.time < 0.1 ? 1 : 1 - Math.exp(-dt * 5))
    cam.updateProjectionMatrix()
    yaw += angle(p.yaw - yaw) * (hood || (!driving && !opponent) ? 1 : 1 - Math.exp(-dt * (driving ? 8 : 16)))
    const desired = yaw + view.orbit + duel * 1.5 - intro * 0.222
    const distance =
      (driving ? (far ? 9.7 : 7.25) : (far ? 6.35 : 4.05) - duel * 0.68) + aspect * (driving ? 3.5 : 1.72)
    const h =
      (driving ? (far ? 4.6 : 2.57) : (far ? 2.86 : 1.89) - duel * 0.33) + aspect * (driving ? 1.31 : 0.45)
    // Swing around street furniture before resorting to a very short camera.
    if (!driving && !view.drag) {
      function clearance(angle: number) {
        const x = Math.sin(angle),
          z = Math.cos(angle)
        for (let i = 0.62; i < distance + 0.14; i += 0.23) {
          if (g.grid.resolve({ x: focusX + i * x, z: focusZ + i * z }, 0.205)) return i
        }
        return distance + 0.14
      }
      let best = 0
      let score = clearance(desired)
      if (score < distance) {
        for (const offset of [0.19, -0.19, 0.38, -0.38, 0.61, -0.61, 0.87, -0.87, 1.2, -1.2]) {
          const quality =
            clearance(desired + offset) - Math.abs(offset) * 0.54 - Math.abs(avoid - offset) * 0.43
          if (quality > score) {
            score = quality
            best = offset
          }
        }
      }
      avoid += (best - avoid) * (1 - Math.exp(-dt * 14))
    } else avoid = 0
    const a = desired + avoid,
      co = Math.cos(a),
      si = Math.sin(a)
    if (hood) {
      cam.position.set(
        p.x - 1.04 * Math.sin(p.yaw),
        height + (g.driver!.type === 'suv' ? 1.75 : 1.35),
        p.z - 1.04 * Math.cos(p.yaw)
      )
      aim.copy(cam.position).add(new T.Vector3(-si, -0.081 - view.pitch, -co))
    } else {
      const elev = Math.max(-0.174, Math.atan2(h - 1, distance) + view.pitch)
      let len = Math.hypot(distance, h - 1)
      const dx = si * Math.cos(elev),
        dz = co * Math.cos(elev)
      for (let i = 1; i < len; i += 0.38) {
        const q = { x: focusX + dx * i, z: focusZ + dz * i }
        if (g.grid.resolve(q, 0.17, true)) {
          len = Math.max(1, i - 0.4)
          break
        }
      }
      const shake = 0.065 * g.shake
      cam.position.set(
        focusX + dx * len + shake * Math.sin(g.time * 94),
        height + 1 + elevation * 0.53 + Math.sin(elev) * len + shake * Math.sin(g.time * 127),
        focusZ + dz * len
      )
      const rise = driving ? 0.66 : (far ? 0.56 : 0.33) - duel * 0.31
      aim.set(focusX, height + 1 + elevation * 0.61 + rise * Math.min(1, len / distance), focusZ)
    }
    cam.lookAt(aim)
    cam.rotateZ(driving ? g.slip * 0.06 : 0)
    cam.updateMatrixWorld()
  }
  let last = performance.now(),
    samples = 0,
    elapsed = 0,
    paused = false
  function frame(now: number) {
    requestAnimationFrame(frame)
    const raw = (now - last) / 1000
    if (view.paused || (document.hidden && g.time > 0)) {
      last = now
      paused = true
      return
    }
    if (!view.started && raw < 1 / 32 && g.time > 0) return
    last = now
    const dt = paused ? 0 : clamp(raw, 0, 0.11)
    paused = false
    if (dirtySize) {
      resize()
      if (!view.started && !view.drag) view.orbit = -0.075
      dirtySize = false
    }
    const k = keys()
    for (let left = dt; left > 0; left -= 1 / 90) g.tick(Math.min(left, 1 / 90), k)
    camera(dt)
    if (view.fire) {
      const direction = cam.getWorldDirection(aim)
      if (!g.firstPerson) {
        direction
          .multiplyScalar(19)
          .add(cam.position)
          .sub(new T.Vector3(g.walker.x, ground(g.walker.x, g.walker.z) + 1.61, g.walker.z))
          .normalize()
      }
      g.splash.launch(g, direction)
      view.fire = false
    }
    splash(g, cam)
    water(g, view.night)
    hands(g)
    fleet(g, view.night)
    props(g, g.jobs)
    shops(g, view.night)
    sunlight(g.player.x - Math.sin(yaw) * 9, g.player.z - Math.cos(yaw) * 9)
    coast.update?.(g.time)
    sky(g.time, cam, view.night)
    lights(view.night, g)
    syncTraffic(dt, k.brake || k.throttle * g.player.speed < 0)
    crowd(g)
    fx(g, cam, dt)
    render(scene, g, view.night)
    draw()
    if (g.time > 1 && view.started) {
      samples++
      elapsed += raw
      if (samples === 80) {
        if (elapsed > 3.5 && resolution > 0.83) {
          resolution = Math.max(0.83, resolution * 0.82)
          dirtySize = true
        }
        samples = elapsed = 0
      }
    }
  }
  frame(last + 1)
  byId('loading').style.opacity = '0'
  setTimeout(() => byId('loading').remove(), 500)
  canvas.addEventListener(
    'webglcontextlost',
    (e) => {
      e.preventDefault()
      location.reload()
    },
    { once: true }
  )
}
try {
  launch()
} catch (e) {
  console.error(e)
  byId('loadingText').textContent = '场景未能加载，请使用支持 WebGL 2 的浏览器并开启硬件加速'
}
