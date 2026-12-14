import './style.css'
import * as T from 'three'
import {
  createIcons,
  Play,
  VolumeX,
  Volume2,
  MapPin,
  Mouse,
  BookHeart,
  Camera,
  CircleHelp,
  ArrowLeftRight,
  X,
} from 'lucide'
import { sites, approach, home } from './world.ts'
import { buildTown } from './buildings.ts'
import { buildStreets, plant } from './streets.ts'
import { createHuman } from './heroes.ts'
import { createRobot, attachCopter } from './robots.ts'
import { cast as names, bedroom } from './cast.ts'
import { anywhereDoor, timeMachine } from './gadgets.ts'
import { buildRoom } from './room.ts'
import { makeLight, buildOutskirts } from './horizon.ts'
import { makeEffects, shadow } from './effects.ts'
import { Collision, distance, turn, ease, clamp, lerp } from './motion.ts'
import { gadgets, drawMap } from './art.ts'
import { el, bindInput } from './controls.ts'
import { Music } from './audio.ts'
import { makeLens, studioReflection } from './lens.ts'
import { airCourse } from './flight.ts'
import { tourFrame, shots, duration, tourLens, landmarkView } from './tour.ts'

const icons = () =>
  createIcons({
    icons: { Play, VolumeX, Volume2, MapPin, Mouse, BookHeart, Camera, CircleHelp, ArrowLeftRight, X },
  })
const storageKey = 'dora-tour/snacks'
function loadBook(): Set<number> {
  try {
    const ids = JSON.parse(localStorage.getItem(storageKey) || '[]')
    return new Set(ids.filter((i: number) => Number.isInteger(i) && i >= 0 && i < sites.length))
  } catch {
    return new Set()
  }
}
const seen = loadBook()
const stage = el<HTMLCanvasElement>('stage'),
  sheet = el<HTMLDialogElement>('sheet')
const mini = el<HTMLCanvasElement>('mini')
const music = new Music()
const clock = new T.Clock()
const scene = new T.Scene(),
  world = new T.Group(),
  cam = new T.PerspectiveCamera(53, 1, 0.055, 390)
const collision = new Collision(),
  interior = new Collision()
const bedroomScene = new T.Scene(),
  party = new T.Group()
let inside = false
let panorama: 'home' | 'lot' | null = null
let framing = 0
let display = scene
type Transition = { kind: 'door' | 'machine'; elapsed: number; duration: number; arrival: string }
let transition: Transition | undefined
let t = 0,
  index = 0,
  heading = 0.04,
  fly = false,
  evening = false,
  dusk = 0,
  alt = 0,
  tour = -1,
  target = -1
let jump = 0,
  speed = 0,
  toastTimer = 0
const player = new T.Vector3(0, 0, 24),
  focus = new T.Vector3()
const landing = { x: 0, z: 0 }
const actorShadow = shadow(party)
function toast(s: string, ms = 2400) {
  el('toast').innerText = s
  el('toast').classList.add('show')
  clearTimeout(toastTimer)
  toastTimer = window.setTimeout(() => el('toast').classList.remove('show'), ms)
}
function flash() {
  el('flash').animate([{ opacity: 0.94 }, { opacity: 0 }], { duration: 490 })
}
function panel(title: string, content: string) {
  input.reset()
  sheet.querySelector('h2')!.textContent = title
  el('content').innerHTML = content
  sheet.showModal()
}
function openMap() {
  panel(
    '任意门 · 选择目的地',
    `<canvas id="fullmap" width="720" height="720"></canvas>
    <div id="destinations">${sites.map((s, i) => `<button data-go="${i}"><span class="${seen.has(i) ? 'collected' : ''}">${seen.has(i) ? '✓' : i + 1}</span>${s.name}</button>`).join('')}<button data-go="room"><span>家</span>大雄的房间</button></div>
    <small>穿过任意门后，向前走就能捡到铜锣烧。</small>`,
  )
  drawMap(el<HTMLCanvasElement>('fullmap'), inside ? home : player, input.state.yaw, seen, false)
  el('destinations')
    .querySelectorAll('button')
    .forEach((b, i) => (b.onclick = () => warp(i)))
}
function atHome() {
  return !fly && alt === 0 && distance(player, { x: home.x, z: -33.6 }) < 4.15
}
function depart(kind: Transition['kind'], arrival: string) {
  input.reset()
  music.chime()
  transition = { kind, arrival, duration: kind === 'door' ? 1.24 : inside ? 3.52 : 2.5, elapsed: 0 }
  el('hud').hidden = true
  el('toast').classList.remove('show')
}
function enterHome() {
  if (!inside && !atHome()) return
  if (inside && atDesk()) return item(2)
  if (!inside) return warp(sites.length)
  player.set(home.x, 0, -32.35)
  panorama = 'home'
  framing = 1
  input.state.yaw = 0
  input.state.pitch = 0.12
  input.state.zoom = 3.55
  heading = 0
  jump = speed = 0
  inside = false
  depart('door', '回到街道')
}
function warp(i: number) {
  const site = sites[i]
  panorama = site === home ? 'home' : site?.icon === 'ball' ? 'lot' : null
  framing = panorama ? 1 : 0
  inside = i === sites.length
  fly = false
  alt = jump = speed = 0
  target = inside ? -1 : i
  input.state.pitch = inside ? 0.105 : 0.215
  input.state.zoom = inside ? 3.1 : 3.9
  if (inside) {
    player.set(-0.76, 0, 0.48)
    input.state.yaw = 0.15
    heading = -0.08
  } else {
    const point = approach(site)
    const start = collision.nearest(point.x, point.z)
    player.set(start.x, 0, start.z)
    input.state.yaw = Math.atan2(site.x - start.x, start.z - site.z)
    heading = panorama ? 0.06 : Math.PI - input.state.yaw
  }
  if (sheet.open) sheet.close()
  updateTools()
  depart(
    'door',
    inside ? '大雄的房间 · 书桌里藏着时光机' : site.name + (seen.has(i) ? '' : ' · 向前寻找铜锣烧'),
  )
}
function updateTools() {
  el('item0').classList.toggle('on', fly)
  el('item0').querySelector('.itemname')!.textContent = fly ? '降落' : '竹蜻蜓'
  el('item2').classList.toggle('on', evening)
}
function item(i: number) {
  if (i === 0) {
    if (inside) return toast('先回到街道，再戴上竹蜻蜓')
    if (!fly && alt > 0.05) return
    fly = !fly
    if (!fly) Object.assign(landing, collision.nearest(player.x, player.z))
    toast(fly ? '戴上竹蜻蜓 · 依次穿越五道光环' : '正在寻找落脚点', 1500)
  }
  if (i === 1) openMap()
  if (i === 2) {
    evening = !evening
    dusk = Number(evening)
    depart('machine', evening ? '时光机 · 黄昏' : '时光机 · 晴昼')
  }
  updateTools()
}
const portraits: string[] = []
function choose(i: number) {
  index = i
  el('name').textContent = names[i]
  el<HTMLImageElement>('portrait').src = portraits[i]
  if (sheet.open) {
    sheet.close()
    toast('换成了' + names[i])
    flash()
  }
}
function characters() {
  panel(
    '选择同行伙伴',
    `<div class="people">${names.map((name, i) => `<button class="${i === index ? 'selected' : ''}"><img src="${portraits[i]}" alt="">${name}</button>`).join('')}</div>`,
  )
  el('content')
    .querySelectorAll('button')
    .forEach((b, i) => (b.onclick = () => choose(i)))
}
function help() {
  panel(
    '环游哆啦A梦',
    `<p>和哆啦A梦一起找齐七个铜锣烧。沿商店街向前走，就能找到第一个。用任意门去大雄家，在门口按 E 就能上楼。</p>
  <div class="row"><b>移动</b><span>方向键或 WASD，按住 Shift 奔跑<br>手机使用左下摇杆，推到底奔跑</span></div>
  <div class="row"><b>视角</b><span>拖动画面转向，滚轮调整远近</span></div>
  <div class="row"><b>未来道具</b><span>1 竹蜻蜓　2 任意门　3 时光机<br>飞行时跟随箭头，穿过五道光环</span></div>
  <div class="row"><b>街区探索</b><span>C 换角色　M 地图　P 拍照　空格跳跃</span></div>
  <div class="row"><b>自动环游</b><span>按 Esc 或点击右上角退出</span></div>
  <a class="primary" href="/doraemon.mp4" download="环游哆啦A梦.mp4">下载 36 秒环游短片</a>
  <small>天空素材来自 <a href="https://polyhaven.com/a/kloppenheim_05_puresky" target="_blank" rel="noopener noreferrer">Poly Haven</a></small>`,
  )
}
function toggleTour() {
  tour = tour < 0 ? 0 : -1
  resize()
  input.reset()
  el('hud').hidden = tour >= 0
  el('cinema').hidden = tour < 0
  el('toast').classList.remove('show')
  flash()
}
function toggleAudio() {
  const active = music.toggle()
  const b = el('sound')
  b.innerHTML = active ? '<i data-lucide="volume-2"></i>' : '<i data-lucide="volume-x"></i>'
  b.title = active ? '关闭音乐' : '开启音乐'
  b.setAttribute('aria-label', b.title)
  b.classList.toggle('on', active)
  icons()
}
function action(code: string) {
  if (transition) return
  if (code === 'KeyE' && tour < 0) enterHome()
  if (tour >= 0) {
    if (code === 'Escape') toggleTour()
    return
  }
  if (code === 'KeyC') characters()
  if (code === 'KeyM') openMap()
  if (code === 'KeyH') help()
  if (code === 'KeyP') snap()
  if (['Digit1', 'Digit2', 'Digit3'].includes(code)) item(Number(code.slice(-1)) - 1)
  if (code === 'Space' && !fly && alt === 0 && player.y === 0) jump = 4.6
}
const input = bindInput(action)
let breakPose = false
for (const ev of ['wheel', 'pointerdown'])
  stage.addEventListener(ev, () => {
    if (!transition && tour < 0) breakPose = true
  })
function walk(dt: number) {
  const { x, z, run } = input.read()
  if (panorama && (x || z || fly || jump || breakPose)) panorama = null
  if (!panorama) framing = Math.max(0, framing - dt * 2.4)
  breakPose = false
  const { yaw } = input.state
  const v = fly ? 10 : inside ? (run ? 3.4 : 1.92) : run ? 6.4 : 3.6
  const dx = (x * Math.cos(yaw) + z * Math.sin(yaw)) * v
  const dz = (x * Math.sin(yaw) - z * Math.cos(yaw)) * v
  if (fly || alt > 0) {
    alt = clamp(alt + (fly ? 1 : -1) * dt * 0.72, 0, 1)
    if (!fly) {
      const weight = 1 - Math.pow(Math.max(0, 1 - (dt * 0.72) / (alt + 0.0001)), 8)
      player.x = lerp(player.x, landing.x, weight)
      player.z = lerp(player.z, landing.z, weight)
    }
    jump = 0
    player.y = ease(alt) * (13.4 + 0.14 * Math.sin(t * 2.9))
  } else {
    jump -= 13 * dt
    player.y = Math.max(0, player.y + jump * dt)
    if (!player.y) jump = 0
  }
  const px = player.x,
    pz = player.z
  if ((fly && alt > 0.92) || (!fly && alt === 0)) {
    const obstacles = inside ? interior : collision
    obstacles.move(player, dx * dt, dz * dt, fly ? player.y : 0)
    if (Math.hypot(dx, dz) > 0.06) heading = turn(heading, Math.atan2(dx, dz), 1 - Math.exp(-dt * 17))
  }
  speed = lerp(speed, Math.hypot(player.x - px, player.z - pz) / Math.max(0.0001, dt), 1 - Math.exp(-dt * 14))
}
function atDesk() {
  return player.z < -0.49 && player.x > -1.05 && player.x < 2.12
}
function frameCamera() {
  const { yaw, pitch, zoom } = input.state
  const theta = pitch + ease(alt) * 0.275,
    dist = zoom + alt * 2.1 + (inside ? 0 : clamp((0.58 - cam.aspect) * 4, 0, 1.2))
  focus.set(
    player.x,
    player.y + (inside ? 1.07 : 1.0) - (index === 5 ? 0.21 : index === 0 ? 0.051 : 0),
    player.z,
  )
  const delta = new T.Vector3(
    -Math.sin(yaw) * Math.cos(theta),
    Math.sin(theta),
    Math.cos(yaw) * Math.cos(theta),
  )
  let range = dist
  for (let r = 0.28; r < dist; r += 0.16) {
    if (inside && focus.z + delta.z * r > bedroom.halfDepth - 0.28) break
    if (
      (inside ? interior : collision).hit(
        focus.x + delta.x * r,
        focus.z + delta.z * r,
        focus.y + delta.y * r,
        0.1,
      )
    ) {
      range = Math.max(0.34, r - 0.21)
      break
    }
  }
  cam.position.copy(focus).addScaledVector(delta, range)
  cam.position.y = clamp(cam.position.y, 0.32, inside ? 2.93 : 30)
  if (framing > 0) {
    const view = landmarkView(player.x, cam.aspect)
    const mix = ease(framing)
    cam.position.lerp(delta.fromArray(view.eye), mix)
    focus.lerp(delta.fromArray(view.focus), mix)
  }
  cam.lookAt(focus)
  return range > 0.69
}
let lastMap = -1
function updateMap() {
  if (t - lastMap < 0.065) return
  lastMap = t
  drawMap(mini, inside ? home : player, input.state.yaw, seen)
  el('enter').hidden = !inside && !atHome()
  el('enter').textContent = inside ? (atDesk() ? '从抽屉乘时光机  E' : '回到街道  E') : '进入大雄的房间  E'
  if (inside) {
    el('place').textContent = '大雄的房间'
    el('target').textContent = ''
    return
  }
  let nearest = Infinity,
    place = '风见町'
  sites.forEach((site, i) => {
    const d = distance(site, player)
    if (d < nearest && d < 18) {
      place = site.name
      nearest = d
    }
    if (!transition && d < 1.6 && player.y < 2 && !seen.has(i)) {
      seen.add(i)
      music.chime()
      try {
        localStorage.setItem(storageKey, JSON.stringify([...seen]))
      } catch {}
      toast(
        seen.size === sites.length
          ? '找齐了七个铜锣烧，和伙伴一起分享吧'
          : '捡到铜锣烧 · ' + site.name + '   ' + seen.size + ' / ' + sites.length,
      )
    }
  })
  if (target >= 0 && (seen.has(target) || distance(player, sites[target]) > 20)) target = -1
  if (!fly)
    el('target').textContent =
      target < 0 ? '' : sites[target].name + '  ' + Math.ceil(distance(player, sites[target])) + ' m'
  el('place').textContent = place
  el('count').textContent = seen.size + ' / ' + sites.length
}

let renderer: T.WebGLRenderer
let lens: ReturnType<typeof makeLens>
function resize() {
  const ratio = innerWidth / innerHeight
  const lens = tour >= 0 ? tourLens(ratio) : { aspect: ratio, fov: ratio < 0.9 ? 65 : 53 }
  cam.aspect = lens.aspect
  cam.fov = lens.fov
  cam.updateProjectionMatrix()
  const height = Math.round(innerWidth / cam.aspect)
  stage.style.height = height + 'px'
  stage.style.top = (innerHeight - height) / 2 + 'px'
  const maxPixels = matchMedia('(pointer:coarse)').matches ? 1600000 : 2900000
  renderer.setPixelRatio(Math.min(2, devicePixelRatio, Math.sqrt(maxPixels / (innerWidth * height))))
  renderer.setSize(innerWidth, height, false)
}
function snap() {
  lens(display, cam, focus, dusk, inside)
  const data = stage.toDataURL('image/jpeg', 0.96)
  flash()
  panel(
    '环游哆啦A梦 · 留影',
    `<img id="photo" alt="街区照片" src="${data}"><a class="primary" href="${data}" download="环游哆啦A梦-${Date.now()}.jpg">保存照片</a>`,
  )
}
function start() {
  renderer = new T.WebGLRenderer({
    canvas: stage,
    antialias: true,
    alpha: true,
    powerPreference: 'high-performance',
  })
  const actors = names.map((_, i) => (i === 0 || i === 5 ? createRobot(i) : createHuman(i, attachCopter)))
  lens = makeLens(renderer)
  const studio = studioReflection()
  for (const { root } of actors)
    root.traverse((o) => {
      if (o instanceof T.Mesh && o.material instanceof T.MeshStandardMaterial) {
        o.material.envMap = studio
        o.material.envMapIntensity = o.material.metalness > 0.12 ? 0.93 : 0.26
      }
    })
  const portal = anywhereDoor(),
    machine = timeMachine()
  const gallery = new T.Scene(),
    faceCam = new T.OrthographicCamera(-0.437, 0.437, 0.437, -0.437, 0.1, 10)
  const keyLight = new T.DirectionalLight(0xfff4df, 2.2)
  keyLight.position.set(3, 4, 5)
  gallery.add(keyLight, new T.HemisphereLight(0xfffaff, 0xffdece, 2))
  renderer.setSize(192, 192, false)
  actors.forEach(({ root }, i) => {
    gallery.add(root)
    const y = [0.9, 1.22, 1.22, 1.39, 1.105, 0.738][i]
    faceCam.zoom = 0.874 / [1.02, 0.69, 0.79, 0.81, 0.77, 0.847][i]
    faceCam.updateProjectionMatrix()
    faceCam.position.set(0.63, y + 0.12, 4)
    faceCam.lookAt(0, y, 0)
    renderer.render(gallery, faceCam)
    portraits.push(stage.toDataURL())
    party.add(root)
  })
  choose(0)
  window.addEventListener('resize', resize)
  resize()
  const light = makeLight(scene, renderer)
  scene.add(world)
  const streets = buildStreets(world, collision.add)
  const town = buildTown(world, collision.add)
  const train = buildOutskirts(world, plant, collision.add)
  const effects = makeEffects(world)
  const rings = airCourse(world, (text) => {
    music.chime()
    toast(text, 1400)
  })
  const room = new T.Group()
  const openDrawer = buildRoom(room, interior.add)
  let extension = 0
  const glow = new T.PointLight(0x55dcff, 0, 2.6)
  glow.position.set(0.17, 1.04, -1.79)
  bedroomScene.add(glow)
  const rear = room.getObjectByName('south-wall')!
  const windowLight = new T.DirectionalLight(0xfff3d2, 1.85)
  windowLight.position.set(1, 4, -4)
  windowLight.castShadow = true
  Object.assign(windowLight.shadow.camera, { left: -5, right: 5, top: 5, bottom: -5, near: 0.08, far: 18 })
  windowLight.shadow.camera.updateProjectionMatrix()
  windowLight.shadow.mapSize.set(1024, 1024)
  windowLight.shadow.normalBias = 0.013
  windowLight.shadow.bias = -0.00025
  const fill = new T.HemisphereLight(0xfffdf7, 0xffebd4, 1.87)
  const lamp = new T.PointLight(0xfff2d7, 6, 6)
  lamp.position.set(0, 2.73, 0.45)
  bedroomScene.background = new T.Color(0xffeed4)
  bedroomScene.add(room, windowLight, fill, lamp)

  const pals = actors.map(() => shadow(party))
  const loc = new T.Vector3()
  let lastShot = -1
  function render() {
    const dt = Math.min(0.065, clock.getDelta())
    requestAnimationFrame(render)
    if (sheet.open) return
    t += dt
    const f = tour >= 0 ? tourFrame(tour, cam.aspect) : null
    const clockTrip = f ? f.kind === 'ride' : transition?.kind === 'machine'
    const tripTime = f?.local ?? transition?.elapsed ?? 0
    const closeup = clockTrip && (!!f || inside) && tripTime < 1.02
    const indoors = f ? f.kind === 'bedroom' || closeup : inside
    const riding = clockTrip && !closeup
    const active = f ? f.lead : index
    let show = true
    if (f) {
      if (f.shot !== lastShot) {
        el('scene-name').textContent = shots[f.shot]
        lastShot = f.shot
      }
      el('track').style.width = (tour / duration) * 100 + '%'
      loc.copy(f.actor)
      cam.position.copy(f.eye)
      focus.copy(f.focus)
      cam.lookAt(focus)
    } else {
      if (!transition) walk(dt)
      show = frameCamera()
      loc.copy(player)
      updateMap()
    }
    if (closeup) {
      const u = ease(tripTime / 1.02)
      cam.position.set(lerp(-0.77, 0.09, u), lerp(2.03, 1.09, u), lerp(-0.51, -1.63, u))
      focus.set(0.17, 0.83, -1.82)
      cam.lookAt(focus)
      show = false
    }
    const k = f ? f.dusk : dusk
    const flying = f ? f.flying : fly || alt > 0.02
    display = indoors ? bedroomScene : scene
    const parent = riding ? machine.riders : display
    if (party.parent !== parent) parent.add(party)
    const others = actors.map((_, i) => i).filter((i) => i !== active)
    const friend = active === 0 ? 1 : 0
    const add = (i: number, x: number, y: number, z: number, angle: number, v = 0, flying = false) => {
      const actor = actors[i]
      actor.root.visible = true
      actor.root.position.set(x, y, z)
      actor.root.rotation.y = angle
      actor.update(t, dt, v, flying)
      const pad = i === active ? actorShadow : pals[i]
      pad.visible = y < 1.2
      pad.position.set(x, riding ? 0.004 : indoors ? 0.026 : 0.054, z)
    }
    actors.forEach(({ root }, i) => {
      root.visible = pals[i].visible = false
    })
    actorShadow.visible = false
    if (riding) {
      add(active, -0.48, 0, 0.008, 0.1)
      add(friend, 0.5, 0, 0.02, -0.12)
      machine.render(renderer, cam.aspect, f ? f.local : transition!.elapsed * 1.76)
    } else {
      if (show) add(active, loc.x, loc.y, loc.z, f ? f.angle : heading, f ? f.speed : speed, flying)
      if (f) {
        for (const p of f.companions) add(p.id, p.x, p.y, p.z, p.angle, p.speed, f.flying)
      } else if (!indoors) {
        // Companions wait along the route. Keep them out of the camera's path at close range.
        const narrow = cam.aspect < 0.68
        const spots = [
          narrow ? [-0.95, 21.74, 0.2] : [-1.21, 22.99, 0.21],
          narrow ? [1.01, 21.7, -0.22] : [1.22, 22.84, -0.23],
          [43.79, 42.22, 0.37],
          [46.3, 42.12, -0.43],
          [-14, -16.27, -0.3],
        ]
        others.forEach((i, j) => {
          const [x, z, angle] = spots[j]
          if (
            Math.hypot(loc.x - x, loc.z - z) < 0.79 ||
            cam.position.distanceToSquared(new T.Vector3(x, 1, z)) < 1.1 ||
            distance(loc, { x, z }) > 36
          )
            return
          add(i, x, 0, z, angle + 0.08 * Math.sin(t * 1.2 + i))
        })
      }
      if (indoors) {
        const opening = closeup ? 1 : f ? clamp((f.local - 2.75) * 1.3, 0, 1) : atDesk() ? 1 : 0
        extension = closeup ? 1 : lerp(extension, opening, 1 - Math.exp(-dt * 9))
        openDrawer(extension)
        glow.intensity = extension * (0.51 + 0.15 * Math.cos(6 * t))
        rear.visible = cam.position.z < bedroom.halfDepth - 0.2
        fill.intensity = 1.87 - 0.62 * k
        lamp.intensity = 6 + 6 * k
        windowLight.color.set(0xfff3d2).lerp(new T.Color(0xff9255), k)
        windowLight.intensity = 1.85 - 0.8 * k
      } else {
        light(cam.position, focus, k)
        train(t, k)
        effects(t, cam, loc, !!f || framing > 0.7, seen)
        const hint = rings(t, player, !f && fly && alt > 0.95, input.state.yaw)
        if (!f && fly && el('target').textContent !== hint) el('target').textContent = hint
        streets?.(t, dt)
        town?.(t, dt, k)
      }
      lens(display, cam, focus, k, indoors)
      if (transition?.kind === 'door') portal(renderer, cam.aspect, transition.elapsed / transition.duration)
      if (f?.kind === 'bedroom' && f.local < 1.08) portal(renderer, cam.aspect, f.local / 1.08)
    }
    if (transition) {
      transition.elapsed += dt
      if (transition.elapsed >= transition.duration) {
        toast(transition.arrival, 1700)
        if (transition.kind === 'machine') flash()
        transition = undefined
        el('hud').hidden = false
      }
    }
    if (f) {
      tour += dt
      if (tour >= duration) toggleTour()
    }
  }
  el('enter').onclick = enterHome
  el('tools').innerHTML = gadgets
  icons()
  for (let i = 0; i < 3; i++) el('item' + i).onclick = () => item(i)
  el('snap').onclick = snap
  el('sound').onclick = toggleAudio
  el('map').onclick = el('book').onclick = openMap
  el('help').onclick = help
  el('who').onclick = characters
  el('end').onclick = el('tour').onclick = toggleTour
  el('close').onclick = () => sheet.close()
  sheet.onclick = (e) => {
    if (e.target === sheet) sheet.close()
  }
  render()
  el('loading').hidden = true
  stage.addEventListener('webglcontextlost', () => {
    toast('显卡连接中断，请刷新后重试', 30000)
  })
}
try {
  start()
} catch (e) {
  console.error(e)
  el('loading').querySelector('span')!.textContent = '无法启动三维场景，请开启浏览器图形加速后刷新。'
  el('loading').querySelector('.bar')?.remove()
}
