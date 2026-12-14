import * as T from 'three'
import type { Game } from './game'
import { gloveGeometry, riderMaterial, sleeveGeometry } from './peopleGlove'
import { articulation } from './peoplePose'

const mix = T.MathUtils.lerp
const ease = T.MathUtils.smoothstep

// Keep the hands in the main lighting and post-processing passes. Mapping the
// view model to a narrow slice of the depth buffer preserves finger occlusion
// even when looking into a wall, without a second scene or cleared depth.
function foreground(mat: T.Material) {
  mat.onBeforeCompile = (program) => {
    program.vertexShader = program.vertexShader.replace(
      '#include <project_vertex>',
      '#include <project_vertex>\ngl_Position.z = .25 * gl_Position.z - .75 * gl_Position.w;'
    )
  }
}

export function paintSphere() {
  const geo = new T.SphereGeometry(0.061, 32, 32)
  const p = geo.getAttribute('position'),
    colors: number[] = []
  const color = new T.Color()
  for (let i = 0; i < p.count; i++) {
    const h = Math.abs(p.getY(i))
    color.setHex(h < 0.005 ? 0xff6d27 : h < 0.012 ? 0xffedd2 : 0x04d5e9)
    colors.push(color.r, color.g, color.b)
  }
  geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  return geo
}

export function makeHands(scene: T.Scene, cam: T.PerspectiveCamera) {
  const root = new T.Group()
  root.name = 'First person'
  root.visible = false
  root.matrixAutoUpdate = false
  scene.add(root)
  const fabric = riderMaterial()
  foreground(fabric)
  const paint = new T.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.29,
    metalness: 0.12,
    envMapIntensity: 0.8,
  })
  foreground(paint)
  const ball = new T.Mesh(paintSphere(), paint)
  ball.name = 'Paint ball'
  ball.rotation.set(0.28, 0.13, -0.46)
  const arms = [-1, 1].map((side) => {
    const hand = new T.Mesh(gloveGeometry(side < 0), fabric)
    const sleeve = new T.Mesh(sleeveGeometry(side < 0), fabric)
    hand.name = side < 0 ? 'Left glove' : 'Right glove'
    sleeve.name = side < 0 ? 'Left sleeve' : 'Right sleeve'
    root.add(hand, sleeve)
    if (side > 0) hand.add(ball)
    return { side, hand, sleeve }
  })
  const axis = new T.Vector3(),
    up = new T.Vector3(0, 1, 0)
  function fitSleeve(hand: T.Mesh, sleeve: T.Mesh, s: number, size: number) {
    sleeve.position
      .set(0, -0.08 * size, 0)
      .applyQuaternion(hand.quaternion)
      .add(hand.position)
    axis.subVectors(sleeve.position, axis)
    sleeve.scale.set(s * size, axis.length(), size)
    sleeve.quaternion.setFromUnitVectors(up, axis.normalize())
    sleeve.rotateY(s * 0.22)
  }
  const lastFacing = new T.Quaternion(),
    delta = new T.Quaternion()
  let last = -1,
    guard = 0,
    draw = 0,
    sway = 0,
    bob = 0,
    ready = 0
  return (g: Game) => {
    const m = g.fight.hero
    root.visible = g.firstPerson && !g.driver && !g.sea.riding
    if (!root.visible) {
      last = -1
      return
    }
    const dt = last < 0 ? 0 : Math.max(0, Math.min(g.time - last, 0.1))
    const follow = last < 0 ? 1 : 1 - Math.exp(-dt * 24)
    if (last < 0) {
      lastFacing.copy(cam.quaternion)
      sway = bob = 0
    }
    // A small wrist lag follows swift changes of view direction.
    delta.copy(lastFacing).invert().multiply(cam.quaternion)
    lastFacing.copy(cam.quaternion)
    last = g.time
    sway = T.MathUtils.clamp(sway * Math.exp(-14 * dt) + delta.y * 0.11, -0.031, 0.031)
    bob = T.MathUtils.clamp(bob * Math.exp(-14 * dt) - delta.x * 0.1, -0.026, 0.026)
    cam.updateWorldMatrix(true, false)
    root.matrix.copy(cam.matrixWorld)
    root.matrixWorldNeedsUpdate = true
    const f = articulation(m, g.time, 0)
    const phase = m.phase,
      air = m.air === undefined ? 0 : Math.sin(m.air * Math.PI)
    const landing = m.landing ?? 0
    const breathing = Math.sin(g.time * 2.17) * 0.004
    const paintMode = g.paintMode && m.action === 'idle' && !g.sea.swimming
    const arc = 1 - g.toss
    const release = paintMode && g.toss > 0 ? 1 - ease(arc, 0.15, 0.82) : 0
    const reach = release * ease(arc, 0, 0.23)
    const retrieve = paintMode && g.toss > 0 ? Math.sin(ease(arc, 0.34, 0.99) * Math.PI) : 0
    guard = mix(guard, Number(m.action === 'guard'), follow)
    ready = mix(ready, Number(f.fighting), follow)
    draw = mix(draw, Number(paintMode), follow)
    // Adjust placement, not the shape of the hands, on narrow displays.
    const lens = Math.tan((cam.fov * Math.PI) / 360) / 0.754
    const span = T.MathUtils.clamp(cam.aspect / 1.59, 0.34, 1.18)
    const size = Math.min(1, 0.53 + 0.59 * span) * lens
    const offset = Math.min(1, 0.2 + 0.8 * span) * lens
    const rock = Math.cos(phase) * f.move
    for (const { side: s, hand, sleeve } of arms) {
      hand.scale.set(s * size, size, size)
      if (g.sea.swimming) {
        // The hand enters at the top of the stroke, drops under the frame
        // during the pull and recovers along the outer edge of the view.
        const crawl = ease(g.walker.speed, 0, 2.75)
        const reach = s * Math.cos(phase),
          pull = s * Math.sin(phase),
          tread = g.time * 3
        const x = mix(0.255 + 0.056 * Math.sin(tread), 0.313 - 0.127 * reach - 0.075 * pull, crawl)
        const y = mix(-0.237 - 0.041 * Math.cos(tread), -0.265 + 0.075 * reach - 0.116 * pull, crawl)
        const z = mix(-0.366 + 0.04 * Math.cos(tread), -0.333 - 0.202 * reach, crawl)
        hand.position.set(s * x * offset + sway * size, y * lens + bob * size, z)
        hand.rotation.set(
          -1.417 - 0.229 * pull * crawl,
          s * (0.32 + 0.21 * pull * crawl),
          s * (0.27 * pull * crawl + 0.07),
          'YXZ'
        )
        hand.morphTargetInfluences![0] = 0.94 - 0.059 * pull * crawl
        ball.visible = false
        axis.set(s * 0.375 * offset, -0.43 * lens, -0.095)
        fitSleeve(hand, sleeve, s, size)
        continue
      }
      const hit = s === m.side && f.attack
      const punch = hit ? f.extend : 0
      const wind = hit ? f.wind : 0
      const hook = hit && f.hook ? Math.sin(Math.PI * ease(m.progress, 0.09, 0.52)) : 0
      const carrying = s > 0 ? draw : 0
      const push = s > 0 ? reach : 0
      const swing = s * f.swing * (1 - guard) * (1 - carrying * 0.64)
      const stride = swing * (0.019 + 0.019 * m.run)
      const duck = m.side * f.dodge
      let x =
        s *
        (0.221 -
          0.033 * ready -
          (0.094 - 0.055 * (1 - span)) * guard +
          0.045 * hook +
          0.048 * wind +
          0.022 * air +
          0.025 * carrying)
      let y =
        -0.189 +
        0.033 * ready +
        0.116 * guard -
        0.024 * s -
        0.029 * wind -
        0.043 * landing +
        0.023 * air -
        0.027 * f.recoil
      let z = -0.377 + s * 0.026 + 0.032 * ready + 0.055 * guard + 0.036 * wind + 0.042 * f.recoil
      x += rock * 0.011 - 0.018 * m.strafe + duck * 0.041 + 0.021 * f.recoil * m.side + stride * 0.48
      y += breathing + stride + 0.007 * Math.sin(phase * 2) * f.move - 0.021 * m.run - 0.032 * f.dodge
      z += stride - 0.028 * (m.crouch ?? 0) - 0.018 * air
      x = mix(x, s * (0.051 - 0.111 * f.follow), punch)
      y = mix(y, -0.078 + 0.031 * Number(f.heavy), punch)
      z = mix(z, -0.604, punch)
      x = mix(x, 0.045, push)
      y = mix(y, -0.051, push) - carrying * 0.098 * retrieve
      z = mix(z, -0.57, push) - 0.047 * carrying
      const lowered = f.drop * 0.57
      hand.position.set(x * offset + sway * size, (y - lowered) * lens + bob * size, z)
      const punchAngle = punch + push
      hand.rotation.set(
        -0.497 +
          0.18 * guard +
          0.15 * air -
          0.16 * wind -
          0.21 * carrying -
          0.961 * punch -
          0.743 * push +
          0.08 * swing,
        s * (0.242 - 0.17 * punch + 0.19 * hook + 0.844 * carrying - 0.74 * push - 0.084 * guard + 0.04 * rock),
        s * (0.314 - 0.16 * guard + 0.11 * wind - 0.249 * punchAngle - 0.84 * carrying) + 0.17 * duck,
        'YXZ'
      )
      hand.morphTargetInfluences![0] =
        Math.min(1, 0.08 + 0.24 * air + 0.67 * carrying + 0.29 * push) * (1 - punch)
      if (s > 0) {
        ball.visible = paintMode && g.toss < 0.21
        ball.scale.setScalar(1 - ease(g.toss, 0.03, 0.21))
        ball.position.set(-0.006, 0.125, -0.064)
      }
      axis.set(s * (0.364 + 0.062 * hook - 0.09 * punchAngle) * offset, -0.444 * lens, -0.131)
      fitSleeve(hand, sleeve, s, size)
    }
  }
}
