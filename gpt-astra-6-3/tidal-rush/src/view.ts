import {
  Scene,
  WebGLRenderer,
  PerspectiveCamera,
  Mesh,
  Matrix4,
  Vector3,
  Group,
  GridHelper,
  Color,
  DirectionalLight,
  HemisphereLight,
  RingGeometry,
  MeshBasicMaterial,
  DoubleSide,
  CircleGeometry,
  MeshStandardMaterial,
  Fog,
} from 'three'
import { prefs, paints, laps } from './data'
import type { CarFactory, WorldFactory, Race, Track } from './types'
import { replay, type Samples } from './replay'
import { free, fadeGhost } from './resources'
import { tyreTrails } from './effects'

let renderer: WebGLRenderer | undefined
function stage(host: HTMLElement, garage = false) {
  if (!renderer)
    renderer = new WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' })
  const gl = renderer
  const canvas = gl.domElement
  host.prepend(canvas)
  const scene = new Scene(),
    camera = new PerspectiveCamera(52, 1, 0.1, 1300)
  let oldWidth = 0,
    oldHeight = 0,
    resolution = 1,
    oldScale = 0
  let slow = 0
  function resize(dt: number) {
    const width = Math.max(1, host.clientWidth),
      height = Math.max(1, host.clientHeight)
    if (!garage && prefs.quality === 1 && dt > 0) {
      slow = dt > 0.031 ? slow + 1 : Math.max(0, slow - 1)
      if (slow > 24) {
        resolution = Math.max(0.65, resolution * 0.83)
        slow = 0
      }
    }
    const base = Math.min(devicePixelRatio, [0.8, 1.5, 2.5][prefs.quality])
    const scale =
      Math.min(base, Math.sqrt([950000, 2100000, 4800000][prefs.quality] / (width * height))) * resolution
    if (width === oldWidth && height === oldHeight && scale === oldScale) return
    oldWidth = width
    oldHeight = height
    oldScale = scale
    gl.setDrawingBufferSize(width, height, scale)
    camera.aspect = width / height
    camera.updateProjectionMatrix()
  }
  resize(0)
  function destroy() {
    free(scene)
    gl.renderLists.dispose()
    canvas.remove()
  }
  return { gl, canvas, scene, camera, resize, destroy }
}

export function circuit(
  host: HTMLElement,
  track: Track,
  race: Race,
  createWorld: WorldFactory,
  car: CarFactory,
  samples?: Samples,
) {
  const { gl, scene, camera, resize, destroy } = stage(host)
  const world = createWorld(scene, track)
  const trails = tyreTrails(scene)
  const cars = race.drivers.map((_, i) => {
    const model = car(paints[(i + prefs.paint) % paints.length].hex, i === 0)
    scene.add(model.root)
    return model
  })
  const ghost = samples?.length ? car(0x65ffff, false) : null
  if (ghost) {
    fadeGhost(ghost.root)
    scene.add(ghost.root)
  }
  const player = race.drivers[0]
  const matrix = new Matrix4()
  const rolling = new Vector3(0, 0, 0)
  let followX = 0,
    lean = 0,
    fov = 53
  function draw(dt: number, brake: boolean) {
    resize(dt)
    const { speed, boost, drift, s, x } = player
    const frame = track.at(s)
    for (let i = 0; i < cars.length; i++) {
      const d = race.drivers[i],
        model = cars[i]
      const diff = (d.s - s) % track.length
      const behind = diff - Math.round(diff / track.length) * track.length
      model.root.visible =
        i === 0 || (behind > -4.6 && Math.abs(behind) < 430 && (!d.finish || d.s < track.length * laps + 85))
      if (!model.root.visible) continue
      const f = i ? track.at(d.s) : frame
      model.root.position.copy(f.point).addScaledVector(f.right, d.x).addScaledVector(f.up, 0.046)
      matrix.makeBasis(f.right, f.up, rolling.copy(f.forward).negate())
      model.root.quaternion.setFromRotationMatrix(matrix)
      model.root.rotateY(-d.yaw)
      model.update(dt, d.speed, d.steer, d.drift, d.boost, !i && brake)
    }
    if (ghost && samples) {
      const mark = replay(samples, race.time)
      ghost.root.visible = false
      if (mark && mark.s > s - 3 && mark.s < s + 350 && Math.hypot(mark.s - s, mark.x - x) > 2.8) {
        const f = track.at(mark.s)
        ghost.root.visible = true
        ghost.root.position.copy(f.point).addScaledVector(f.right, mark.x).addScaledVector(f.up, 0.055)
        matrix.makeBasis(f.right, f.up, rolling.copy(f.forward).negate())
        ghost.root.quaternion.setFromRotationMatrix(matrix)
        ghost.root.rotateY(-mark.yaw)
        ghost.update(dt, speed, 0, 0, 0, false)
      }
    }
    trails(cars[0].root, player, dt)
    world.update(race.time, s)
    const portrait = camera.aspect < 1.05
    const far = prefs.far
    const distance = (far ? 10.5 : 8.45) + (portrait ? 1.4 : 0) + 0.6 * boost
    const height = (far ? 4.45 : 3.37) + (portrait ? 0.48 : 0)
    const targetFOV = (portrait ? 64 : 52) + Math.min(6, speed * 0.085) + boost * 10
    fov += (targetFOV - fov) * (1 - Math.exp(-9 * dt))
    if (!race.time) fov = targetFOV
    camera.fov = fov
    camera.updateProjectionMatrix()
    followX += (x - followX) * (1 - Math.exp(-12 * dt))
    if (Math.abs(followX - x) > 4) followX = x
    const back = track.at(s - distance)
    camera.position
      .copy(back.point)
      .addScaledVector(back.up, height)
      .addScaledVector(back.right, followX * 0.92)
    const kick = race.hit * (0.09 * Math.sin(95 * race.time))
    camera.position.y += kick
    const front = track.at(s + 8.5)
    const aim = front.point
      .addScaledVector(front.right, x * 0.83 + drift * 1.5)
      .addScaledVector(front.up, portrait ? 0.45 : 0.34)
    camera.lookAt(aim)
    lean += ((drift * 0.043 + player.steer * 0.014) * Math.min(1, speed / 28) - lean) * (1 - Math.exp(-6 * dt))
    camera.rotateZ(lean + kick * 0.17)
    gl.render(scene, camera)
  }
  return { draw, destroy }
}

export function showroom(host: HTMLElement, createCar: CarFactory) {
  const { gl, scene, canvas, camera, resize, destroy } = stage(host, true)
  scene.background = new Color(0x0c2761)
  scene.fog = new Fog(0x2873cd, 4, 22)
  const sky = new HemisphereLight(0xf4fbff, 0x80adfc, 2.25)
  const lamp = new DirectionalLight(0xfff7de, 2.1)
  lamp.position.set(-4, 7, -5)
  const rim = new DirectionalLight(0x8addff, 1.8)
  rim.position.set(3, 4, 5)
  scene.add(sky, lamp, rim)
  const grid = new GridHelper(60, 60, 0x2671bc, 0x1859a1)
  grid.position.y = -0.16
  scene.add(grid)
  const disk = new Mesh(
    new CircleGeometry(3.75, 128),
    new MeshStandardMaterial({ color: 0x284687, roughness: 0.55 }),
  )
  disk.rotation.x = -Math.PI / 2
  scene.add(disk)
  for (const [inner, width, color] of [
    [3.7, 0.035, 0x52f0ff],
    [3.5, 0.012, 0xc6f4ff],
    [3.9, 0.075, 0x2772f9],
  ]) {
    const ring = new Mesh(
      new RingGeometry(inner, inner + width, 128),
      new MeshBasicMaterial({ color, side: DoubleSide }),
    )
    ring.rotation.x = -Math.PI / 2
    ring.position.y = 0.006
    scene.add(ring)
  }
  let body: Group
  function paint() {
    if (body) {
      scene.remove(body)
      free(body)
    }
    body = createCar(paints[prefs.paint].hex, true).root
    body.position.y = 0.012
    scene.add(body)
  }
  paint()
  let theta = 0.95,
    down = false,
    mouse = 0,
    last = 0,
    velocity = 0,
    frame = 0,
    wait = 0
  canvas.onpointerdown = (e) => {
    down = true
    mouse = e.clientX
    canvas.setPointerCapture(e.pointerId)
  }
  canvas.onpointermove = (e) => {
    if (!down || !canvas.hasPointerCapture(e.pointerId)) return
    velocity = (e.clientX - mouse) * 0.008
    theta += velocity
    mouse = e.clientX
    wait = 2
  }
  canvas.onlostpointercapture = () => {
    down = false
  }
  function draw(t: number) {
    frame = requestAnimationFrame(draw)
    const dt = Math.min((t - last) / 1000, 0.08)
    if (dt < 0.025) return
    last = t
    resize(dt)
    if (!down) {
      theta += (wait > 0 ? velocity : 0.0065) * dt * 30
      velocity *= Math.exp(-6 * dt)
      wait -= dt
    }
    const r = 6.3 * Math.max(1, 1.29 / camera.aspect)
    camera.position.set(Math.sin(theta) * r, r * 0.41, -Math.cos(theta) * r)
    camera.lookAt(0, 0.58, 0)
    camera.fov = 39
    camera.updateProjectionMatrix()
    gl.render(scene, camera)
  }
  draw(performance.now())
  return {
    paint,
    destroy() {
      cancelAnimationFrame(frame)
      canvas.onpointerdown = canvas.onpointermove = canvas.onlostpointercapture = null
      destroy()
    },
  }
}
