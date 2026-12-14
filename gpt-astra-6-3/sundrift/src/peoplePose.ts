import * as T from 'three'
import type { Motion } from './street'
import type { Boat } from './bay'
import { bars, helmAngle } from './fleetRig'

const mix = T.MathUtils.lerp
const ease = (t: number, start: number, end: number) => T.MathUtils.smoothstep(t, start, end)
const bump = (t: number, start: number, peak: number, end: number) =>
  ease(t, start, peak) * (1 - ease(t, peak, end))

// The planted ankle travels backwards relative to the hip. The distance
// constraint also caps pelvis height when reaching at a sprint.
export function step(phase: number, move: number, run: number, side: number) {
  const swing = side * Math.sin(phase)
  const lift = Math.max(0, side * Math.cos(phase))
  const foot = move * lift * lift * (0.139 + 0.19 * run)
  const ankle = foot + 0.098
  const z = -move * swing * (0.306 + 0.073 * run) + side * (1 - move) * 0.062
  const hip = Math.min(
    0.941 - (0.047 + 0.034 * run) * move * swing * swing + 0.022 * move * run,
    0.098 + Math.sqrt(0.851 ** 2 - z * z)
  )
  const h = hip - ankle
  const reach = Math.hypot(h, z)
  const bend = Math.sqrt(Math.max(0, 0.426 ** 2 - reach ** 2 / 4))
  const kneeY = (hip + ankle) / 2 - (bend * z) / reach
  const kneeZ = z / 2 - (bend * h) / reach
  return { hip, foot, z, kneeY, kneeZ }
}

// All poses are evaluated in the actor's own space (forward is -Z). A cycle
// has independent weight transfer, torso rotation, reach and follow-through.
// The same pose is used when a frame is skipped or replayed at a new rate.
export function articulation(m: Motion, t: number, index: number, paintMode = false, toss = 0) {
  const { phase, action, progress: p, side, run } = m
  const move = Math.min(1, Math.hypot(m.stride, m.strafe))
  const fighting = m.fighting || !['idle', 'flee'].includes(action)
  const guard = Number(fighting)
  const swing = Math.sin(phase) * (m.stride + 0.32 * m.strafe)
  const attack = ['jab', 'cross', 'hook', 'heavy'].includes(action)
  const heavy = action === 'heavy',
    hook = action === 'hook',
    jab = action === 'jab'
  const drive = attack ? bump(p, 0.14, 0.43, 0.91) : 0
  const extend = attack ? bump(p, heavy ? 0.285 : 0.185, 0.48, 0.856) : 0
  const wind = attack ? bump(p, 0, 0.205, 0.397) : 0
  const follow = attack ? bump(p, 0.46, 0.583, 0.97) : 0
  const recoil = action === 'hurt' ? bump(p, 0, 0.22, 1) : 0
  const dodge = action === 'dodge' ? bump(p, 0, 0.42, 1) : 0
  const down = action === 'down',
    rise = action === 'rise'
  const drop = down ? ease(p, 0.01, 0.26) : rise ? 1 - ease(p, 0.47, 0.92) : 0
  const floor = down ? ease(p, 0.095, 0.354) : rise ? 1 - ease(p, 0.02, 0.439) : 0
  const seat = drop - floor
  const bounce = down ? bump(p, 0.259, 0.307, 0.358) : 0
  const push = rise ? bump(p, 0.31, 0.552, 0.897) : 0
  const airborne = m.air === undefined ? 0 : Math.sin(Math.PI * m.air)
  const crouch = (m.crouch ?? 0) * (1 - airborne)
  const absorb = Math.min(1, crouch + (m.landing ?? 0) * 0.56) * (1 - drop)
  const carry = paintMode && action === 'idle'
  const delivery = carry ? bump(1 - toss, 0, 0.25, 0.86) : 0
  const gather = carry ? bump(1 - toss, 0, 0.092, 0.26) : 0
  const balance = m.strafe * (1 - guard)
  const breath = Math.sin(2.17 * t + index) * 0.006 * (1 - move) * (1 - drop)
  const timing = Math.cos(phase)
  const transfer = (heavy ? 0.122 : jab ? 0.072 : 0.095) * drive
  const gait = step(phase, move, run, -1)
  const lean = side * (0.38 * dodge + 0.212 * recoil + follow * 0.055)
  const roll = side * (0.74 * drive + follow * 0.17 - wind * (heavy ? 0.61 : 0.28))
  const h = fighting
    ? 0.855 -
      0.039 * move * swing * swing -
      0.166 * dodge -
      0.032 * recoil -
      0.067 * wind +
      0.026 * extend +
      0.009 * Math.sin(t * 5 + index)
    : gait.hip
  const hipX = mix(
    0.011 * timing * move + 0.11 * side * dodge + 0.024 * side * drive + 0.017 * balance,
    side * 0.039 * seat,
    drop
  )
  const hipY = mix(h, 0.146, drop) + 0.033 * bounce + 0.049 * push - 0.298 * absorb - 0.073 * airborne
  const hipZ = mix(
    -transfer + wind * 0.031 + 0.11 * recoil + dodge * 0.068 + 0.127 * absorb - 0.08 * delivery,
    0.184,
    drop
  )
  const twist = mix(
    fighting
      ? -0.21 + 0.032 * Math.cos(t * 4) + roll - 0.48 * side * recoil - 0.42 * side * dodge
      : swing * (0.104 + 0.086 * run) +
          0.04 * Math.cos(t * 1.3) * (1 - move) -
          0.125 * balance +
          0.79 * delivery -
          0.39 * gather +
          0.23 * airborne,
    0.055 * side,
    drop
  )
  const pitch =
    mix(
      fighting
        ? -0.157 - 0.109 * drive - 0.154 * dodge + 0.356 * recoil - 0.081 * wind
        : -0.032 - 0.051 * move - 0.17 * run,
      0.32,
      drop
    ) +
    1.241 * floor -
    0.12 * bounce -
    0.848 * push -
    0.365 * absorb -
    0.11 * airborne -
    0.205 * delivery
  const bank =
    mix(
      0.025 * timing * move - lean + 0.098 * side * wind - 0.094 * balance + 0.094 * delivery,
      0.028 * side,
      drop
    ) +
    side * push * 0.18
  const pelvisYaw = mix(
    fighting ? -0.143 + 0.32 * roll : -swing * 0.103 - 0.188 * balance + 0.26 * delivery,
    0,
    drop
  )
  const headPitch =
    0.055 +
    0.066 * move +
    0.09 * run -
    0.124 * guard +
    0.31 * recoil -
    0.106 * dodge -
    0.052 * floor -
    0.18 * seat +
    0.26 * absorb
  const headYaw =
    -0.81 * twist + 0.074 * Math.sin(t * 1.2 + index) * (1 - guard) - 0.32 * side * recoil + side * floor * 0.53
  return {
    airborne,
    absorb,
    carry,
    delivery,
    gather,
    move,
    swing,
    fighting,
    attack,
    heavy,
    hook,
    extend,
    drive,
    wind,
    follow,
    recoil,
    dodge,
    drop,
    floor,
    seat,
    hipX,
    hipY,
    hipZ,
    breath,
    twist,
    pitch,
    bank,
    pelvisYaw,
    headPitch,
    headYaw,
  }
}

type Frame = ReturnType<typeof articulation>
export type WaterPose = { boat?: Boat; speed: number; first?: boolean }

// All dimensions are in boat coordinates. The same steering pivot and grip
// centres drive the bar mesh and the two arm targets, even in a banked jump.
export function afloat(w: WaterPose, phase: number, t: number, f: Frame) {
  const b = w.boat
  if (b) {
    const speed = ease(Math.abs(b.speed), 0, 27)
    const stand = ease(b.lift, 0, 1.26)
    const lean = helmAngle(b) * (0.55 + 0.36 * speed)
    f.hipX = -0.116 * lean
    f.hipY = 0.805 + 0.085 * stand + 0.023 * speed - 0.037 * b.splash
    f.hipZ = 0.172 - 0.029 * stand
    f.twist = 0.44 * lean
    f.pitch = -0.359 - 0.227 * speed - 0.08 * stand - 0.098 * b.splash
    f.bank = lean
    f.headPitch = -0.91 * f.pitch
    f.headYaw = lean * 0.75
    f.breath = 0.005 * Math.sin(t * (3 + speed * 8))
  } else {
    // Anchor the base of the head just above the local wave. Transition
    // continuously between treading water and a rolling freestyle stroke.
    const crawl = ease(w.speed, 0, 2.75)
    const roll = Math.sin(phase) * crawl
    f.pitch = -0.18 - 1.142 * crawl
    f.hipY = 0.038 - 0.563 * Math.cos(f.pitch) - 0.043 * Math.sin(f.pitch)
    f.hipZ = -0.54 * Math.sin(f.pitch) - 0.22 * crawl
    f.hipX = -0.036 * roll
    f.bank = -0.315 * roll
    f.twist = -0.128 * Math.cos(phase) * crawl
    f.headPitch = -0.79 * f.pitch
    f.headYaw = -0.48 * Math.max(0, roll)
    f.breath = 0.021 * Math.sin(t * 3.39) + 0.011 * Math.cos(phase * 2) * crawl
  }
}
type Bone = T.Matrix4
const V = T.Vector3
const anchor = new V(),
  target = new V(),
  pole = new V(),
  axis = new V(),
  hinge = new V(),
  mid = new V()
const xAxis = new V(),
  yAxis = new V(),
  zAxis = new V(),
  rotation = new T.Euler()
function segment(matrix: Bone, a: T.Vector3, b: T.Vector3) {
  yAxis.subVectors(a, b).normalize()
  // Use the lateral axis to avoid flipping the sleeve piping on extension.
  zAxis.set(0, -yAxis.z, yAxis.y)
  if (zAxis.lengthSq() < 1e-6) zAxis.set(0, 0, 1)
  zAxis.normalize()
  xAxis.crossVectors(yAxis, zAxis)
  matrix.makeBasis(xAxis, yAxis, zAxis).setPosition(a)
}
// Two-link analytic inverse kinematics with a bend direction for each joint.
// Limiting the reach before solving prevents broken elbows and hyperextension.
function chain(first: Bone, second: Bone, length: number, endLength: number) {
  axis.subVectors(target, anchor)
  const reach = T.MathUtils.clamp(axis.length(), 0.055, length + endLength - 0.001)
  axis.normalize()
  target.copy(anchor).addScaledVector(axis, reach)
  hinge.copy(pole).addScaledVector(axis, -axis.dot(pole)).normalize()
  const along = (length * length - endLength * endLength + reach * reach) / (2 * reach)
  mid
    .copy(anchor)
    .addScaledVector(axis, along)
    .addScaledVector(hinge, Math.sqrt(Math.max(0, length * length - along * along)))
  segment(first, anchor, mid)
  segment(second, mid, target)
}

export function legPose(m: Motion, f: Frame, s: number, hip: Bone, thigh: Bone, shin: Bone, shoe: Bone) {
  const stepper = step(m.phase, f.move, m.run, s)
  const pivot = (s * m.side === 1 ? f.drive : 0) + (s > 0 ? f.delivery : 0)
  const walkLift = f.fighting ? 0.076 * Math.max(0, s * Math.cos(m.phase)) ** 2 * f.move : stepper.foot
  const lift = mix(walkLift * (1 - 0.56 * f.absorb), s > 0 ? 0.125 : 0.269, f.airborne)
  const sideTravel = 0.128 * s * Math.sin(m.phase) * m.strafe
  const footX = s * (f.fighting ? 0.207 : 0.105 + 0.065 * Math.abs(m.strafe) + 0.037 * f.absorb) + sideTravel
  const footZ = mix(
    f.fighting
      ? s * 0.202 - 0.151 * s * Math.sin(m.phase) * m.stride - (s === -1 ? 0.089 * f.drive : 0)
      : s *
          (0.062 * (1 - f.move) -
            Math.sin(m.phase) * m.stride * (0.306 + 0.073 * m.run) * (1 - 0.46 * f.absorb)),
    s > 0 ? 0.342 : -0.213,
    f.airborne
  )
  const spread = 0.08 * (1 - f.move) + f.drop * 0.17
  const ankleX = mix(footX, s * (0.174 + spread * 0.37), f.drop)
  const ankleY = mix(0.098 + lift + 0.033 * pivot, 0.104, f.drop)
  const ankleZ = mix(footZ, -0.226 - 0.019 * s - 0.392 * f.floor, f.drop)
  anchor.set(s * 0.086, 0, 0).applyMatrix4(hip)
  target.set(ankleX, ankleY, ankleZ)
  pole.set(s * (f.fighting ? 0.33 : 0.11), 0.18 + f.floor * 0.4, -1)
  chain(thigh, shin, 0.426, 0.426)
  const flex = -lift * 0.74 - 0.17 * pivot + 1.39 * f.floor - (s > 0 ? 0.55 : 0.056) * f.airborne
  shoe.makeRotationFromEuler(
    rotation.set(flex, -s * (0.044 + spread) + 0.32 * m.side * pivot, 0.247 * s * f.floor, 'YXZ')
  )
  shoe.setPosition(
    target.x - shoe.elements[4] * 0.098,
    target.y - shoe.elements[5] * 0.098,
    target.z - shoe.elements[6] * 0.098
  )
}

export function waterLeg(
  w: WaterPose,
  phase: number,
  t: number,
  s: number,
  hip: Bone,
  thigh: Bone,
  shin: Bone,
  shoe: Bone
) {
  anchor.set(s * 0.09, 0, 0).applyMatrix4(hip)
  const crawl = ease(w.speed, 0, 2.75)
  if (w.boat) {
    target.set(s * 0.38, 0.317, 0.255)
    pole.set(s * 0.78, 0.1, -1)
  } else {
    const kick = s * Math.sin(phase * 3)
    target.set(
      s * mix(0.263 + 0.112 * Math.sin(t * 3.8), 0.124, crawl),
      anchor.y + mix(-0.68 + s * 0.075 * Math.cos(t * 3.8), -0.122 + kick * 0.143, crawl),
      anchor.z + mix(0.16 + s * 0.18 * Math.sin(t * 3.8), 0.803 + 0.024 * Math.cos(phase * 3) * s, crawl)
    )
    pole.set(s * 0.29, -crawl, crawl - 1)
  }
  chain(thigh, shin, 0.426, 0.426)
  const flex = w.boat ? 0 : -0.744 - 1.72 * crawl
  shoe.makeRotationFromEuler(rotation.set(flex, -s * 0.13, 0, 'YXZ'))
  shoe.setPosition(
    target.x - shoe.elements[4] * 0.098,
    target.y - shoe.elements[5] * 0.098,
    target.z - shoe.elements[6] * 0.098
  )
}

export function waterArm(
  w: WaterPose,
  phase: number,
  t: number,
  s: number,
  upper: Bone,
  arm: Bone,
  lower: Bone
) {
  anchor.set(s * 0.205, 0.43, 0).applyMatrix4(upper)
  if (w.boat) {
    const a = helmAngle(w.boat)
    target.set(
      s * bars.span * Math.cos(a) + bars.reach * Math.sin(a),
      bars.y,
      bars.z + bars.reach * Math.cos(a) - s * bars.span * Math.sin(a)
    )
    pole.set(s * 0.86, -1, 0.45)
  } else {
    const crawl = ease(w.speed, 0, 2.75)
    const pull = Math.sin(phase) * s,
      reach = Math.cos(phase) * s
    const lift = Math.max(0, -pull)
    target.set(
      anchor.x + s * mix(0.276 + 0.128 * Math.sin(t * 3), 0.028 + 0.255 * lift, crawl),
      anchor.y + mix(-0.046 - 0.065 * Math.cos(t * 3), -0.069 - 0.376 * pull, crawl),
      anchor.z + mix(-0.311 + 0.12 * Math.cos(t * 3), -0.58 * reach, crawl)
    )
    pole.set(s * (0.56 + 0.39 * lift), -1 + crawl * (1.55 + lift), 0.23)
  }
  chain(arm, lower, 0.309, 0.302)
}

export function armPose(m: Motion, f: Frame, s: number, upper: Bone, arm: Bone, lower: Bone) {
  const { move, swing, wind, extend, follow, drop, floor, seat, hipX, hipY, hipZ } = f
  anchor.set(s * 0.205, 0.43, -0.004).applyMatrix4(upper)
  if (f.carry && s > 0) {
    target.set(
      hipX + 0.331 - 0.265 * f.delivery + 0.049 * f.gather,
      hipY + 0.288 + 0.311 * f.delivery + 0.268 * f.gather,
      hipZ - 0.335 - 0.671 * f.delivery + 0.261 * f.gather
    )
    pole.set(0.8, -1 + 0.79 * f.delivery, 0.355)
    chain(arm, lower, 0.309, 0.31)
    return
  }
  if (!f.fighting) {
    const pitch =
      mix(
        -0.157 - s * swing * (0.42 + 0.395 * m.run) - 0.18 * move + 0.065 * s * (1 - move),
        s > 0 ? 0.878 : -0.815,
        f.airborne
      ) +
      0.24 * f.absorb -
      0.375 * f.delivery
    arm.makeRotationFromEuler(
      rotation.set(
        pitch,
        s * 0.055,
        s * (0.171 + 0.078 * m.run + 0.432 * f.airborne + 0.166 * f.absorb + 0.207 * f.delivery),
        'YXZ'
      )
    )
    arm.setPosition(s * 0.205, 0.428, 0).premultiply(upper)
    lower.makeRotationFromEuler(
      rotation.set(
        0.327 + 0.247 * move + 0.71 * m.run + 0.458 * f.absorb + 0.18 * f.airborne,
        s * 0.16,
        -s * 0.206,
        'YXZ'
      )
    )
    lower.setPosition(0, -0.309, 0).premultiply(arm)
    return
  }
  const strike = s === m.side && f.attack
  const duck = f.dodge + f.recoil
  const load = strike ? wind : 0
  const length = strike ? extend : 0
  const swingOut = strike && f.hook ? bump(m.progress, 0.04, 0.31, 0.51) : 0
  const chase = strike ? follow : 0
  const shielding = m.action === 'guard'
  const restX = s * ((shielding ? 0.074 : 0.148) + 0.015 * Math.cos(m.phase)) - 0.16 * m.side * duck
  const restY = (shielding ? 0.698 : 0.53) + 0.018 * s - 0.025 * move + 0.067 * duck
  const restZ = -(s > 0 ? 0.292 : 0.409) + 0.09 * f.recoil
  const handX = mix(restX + s * (0.255 * load + 0.205 * swingOut), s * (0.022 - 0.171 * chase), length)
  const handY = mix(restY - load * (f.heavy ? 0.28 : 0.073), f.heavy ? 0.673 : f.hook ? 0.602 : 0.632, length)
  const handZ = mix(restZ + (f.heavy ? 0.32 : 0.158) * load, -1.016, length)
  const brace = seat * (s === m.side ? 1 : 0.25)
  target.set(
    hipX + mix(handX, s * (0.474 - 0.14 * brace + 0.246 * floor), drop),
    hipY + mix(handY, -0.046 + 0.043 * seat, drop),
    hipZ + mix(handZ, 0.244 * floor + 0.08 * s * floor + 0.292 * brace, drop)
  )
  pole.set(
    s * (0.55 + length * (f.hook ? 3 : 0.35) + 0.44 * load),
    -1 + length * (f.hook ? 1 : 0.51) + 1.25 * drop - 0.31 * floor,
    0.245 - 0.716 * drop
  )
  chain(arm, lower, 0.309, 0.31)
}
