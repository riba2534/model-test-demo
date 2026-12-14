import { test } from 'node:test'
import assert from 'node:assert/strict'
import { degToRad } from '../src/config.ts'
import { VEHICLES, shellSpec } from '../src/data/tanks.ts'
import type { ShellSpec, TankSpec } from '../src/data/tanks.ts'
import type { TankState } from '../src/types.ts'
import { groundHeightAt, isOnBridge, isWater } from '../src/world/heightfield.ts'
import { BASES } from '../src/world/mapLayout.ts'
import { BUSHES, concealmentAt } from '../src/world/cover.ts'
import {
  armorThickness,
  classifyBoxNormal,
  classifyHullNormal,
  classifyTurretNormal,
  effectiveArmorFor,
  impactAngle,
  isRicochet,
  penChanceFor,
  resolveArmorOutcome,
  splashDamageFor,
  applyTrackZone,
} from '../src/sim/armor.ts'
import {
  barrelDirection,
  muzzleWorldPosition,
  segmentTankHit,
  wrapPi,
} from '../src/sim/geometry.ts'
import {
  computeDispersion,
  computeShotDirection,
  fireBloomPeak,
  solveGunPitchForAim,
  updateTurretAndGun,
} from '../src/sim/gunnery.ts'
import { separateTanks, stepTankMovement } from '../src/sim/movement.ts'
import { computeCamouflage, isFiringRecently, spotCheck, spotRangeFor } from '../src/sim/spotting.ts'
import { updateCapture } from '../src/sim/capture.ts'
import type { CaptureRuntime } from '../src/sim/capture.ts'
import { makeTank } from './sim-helpers.ts'

function close(actual: number, expected: number, eps = 1e-6, msg = ''): void {
  assert.ok(
    Math.abs(actual - expected) <= eps,
    `${msg} expected ${expected} ± ${eps}, got ${actual}`,
  )
}

function seqRng(values: number[]): { rng: () => number; calls: () => number } {
  let i = 0
  return {
    rng: () => {
      const v = values[i]
      i++
      if (v === undefined) throw new Error(`rng sequence exhausted at call ${i}`)
      return v
    },
    calls: () => i,
  }
}

/* ------------------------------------------------------------------ *
 * Armor formulas
 * ------------------------------------------------------------------ */

test('armor thickness table covers hull, turret and track zones', () => {
  const t34 = VEHICLES.t34_85
  assert.equal(armorThickness(t34, 'hullFront'), 75)
  assert.equal(armorThickness(t34, 'hullSide'), 45)
  assert.equal(armorThickness(t34, 'hullRear'), 40)
  assert.equal(armorThickness(t34, 'hullTop'), 18)
  assert.equal(armorThickness(t34, 'turretFront'), 90)
  assert.equal(armorThickness(t34, 'turretSide'), 60)
  assert.equal(armorThickness(t34, 'turretRear'), 50)
  assert.equal(armorThickness(t34, 'turretTop'), 16)
  assert.equal(armorThickness(t34, 'track'), 45)
})

test('effective armor applies normalization for AP/APCR and HE formula', () => {
  const t34 = VEHICLES.t34_85
  const ap = shellSpec(t34, 'AP')
  const apcr = shellSpec(t34, 'APCR')
  const he = shellSpec(t34, 'HE')

  close(effectiveArmorFor(t34, 'hullFront', 0, ap), 75)
  close(effectiveArmorFor(t34, 'hullFront', degToRad(60), ap), 75 / Math.cos(degToRad(55)))
  close(effectiveArmorFor(t34, 'hullFront', degToRad(60), apcr), 75 / Math.cos(degToRad(58)))
  close(effectiveArmorFor(t34, 'hullFront', degToRad(60), he), 150)
  close(effectiveArmorFor(t34, 'hullSide', 0, ap), 45)
  // denominator clamps
  close(effectiveArmorFor(t34, 'turretFront', degToRad(90), he), 90 / 0.1)
  close(effectiveArmorFor(t34, 'turretFront', degToRad(90), apcr), 90 / 0.08)

  // ricochet thresholds (strictly greater than 70° for AP, 75° for APCR after normalization)
  assert.equal(isRicochet(degToRad(74), ap), false)
  assert.equal(isRicochet(degToRad(74.9), ap), false)
  assert.equal(isRicochet(degToRad(76), ap), true)
  assert.equal(isRicochet(degToRad(76), apcr), false) // effAngle = 74°
  assert.equal(isRicochet(degToRad(78), apcr), true) // effAngle = 76°
  assert.equal(isRicochet(degToRad(76.9), apcr), false)
  assert.equal(isRicochet(degToRad(89), he), false)

  // impact angle helper
  close(impactAngle(0, 0, -1, 0, 0, 1), 0)
  close(impactAngle(0, 0, -1, 0, 0, -1), Math.PI / 2)
})

test('penetration chance bands match the contract thresholds', () => {
  assert.equal(penChanceFor(90, 100), 'high')
  assert.equal(penChanceFor(100, 100), 'medium')
  assert.equal(penChanceFor(110, 100), 'medium')
  assert.equal(penChanceFor(111, 100), 'low')
  assert.equal(penChanceFor(125, 100), 'low')
  assert.equal(penChanceFor(126, 100), 'none')
})

test('AP resolution: penetrate, non-penetrate, ricochet, track and critical modules', () => {
  const t34 = VEHICLES.t34_85
  const is2 = VEHICLES.is2
  const ap = shellSpec(t34, 'AP')

  // front penetration with fixed rng: pen roll 0.9, damage roll 0.5, no crit
  {
    const r = seqRng([0.9, 0.5, 0.9])
    const out = resolveArmorOutcome(t34, 'hullFront', 0, ap, r.rng)
    assert.equal(out.outcome, 'penetrated')
    assert.equal(out.damage, 180)
    assert.equal(out.blocked, 0)
    assert.equal(out.moduleHit, null)
    assert.equal(out.effectiveArmor, 75)
    assert.equal(r.calls(), 3)
  }

  // side penetration vs thick target: AP vs IS-2 side 90; crit engine (22% roll + type 10%)
  {
    const r = seqRng([0.5, 0.5, 0.0, 0.1])
    const out = resolveArmorOutcome(is2, 'hullSide', 0, ap, r.rng)
    assert.equal(out.outcome, 'penetrated')
    assert.equal(out.damage, 180)
    assert.equal(out.blocked, 0)
    assert.equal(out.effectiveArmor, 90)
    assert.equal(out.moduleHit, 'engine')
  }

  // critical module weights: track, gun, ammo, optics
  const critExpected: Array<[number, string]> = [
    [0.3, 'track'],
    [0.55, 'gun'],
    [0.75, 'ammo'],
    [0.9, 'optics'],
  ]
  for (const [roll, mod] of critExpected) {
    const r = seqRng([0.99, 0.5, 0.1, roll])
    const out = resolveArmorOutcome(t34, 'hullFront', 0, ap, r.rng)
    assert.equal(out.outcome, 'penetrated')
    assert.equal(out.moduleHit, mod)
  }

  // AP non-penetration against IS-2 front 120: 120 * 0.75 = 90 < 120
  {
    const r = seqRng([0.0])
    const out = resolveArmorOutcome(is2, 'hullFront', 0, ap, r.rng)
    assert.equal(out.outcome, 'nonPenetrated')
    assert.equal(out.damage, 0)
    assert.equal(out.blocked, ap.damage)
    assert.equal(out.moduleHit, null)
    assert.equal(r.calls(), 1)
  }

  // angled non-penetration: IS-2 side at 30° effective 90/cos30=103.9; pen roll 0.2 -> 108 >= 103.9 pen;
  // angle 60° effective 90/cos55 = 156.9 -> roll 0.2 gives 108 < 156.9
  {
    const r = seqRng([0.2])
    const out = resolveArmorOutcome(is2, 'hullSide', degToRad(60), ap, r.rng)
    assert.equal(out.outcome, 'nonPenetrated')
    assert.equal(out.blocked, ap.damage)
    assert.ok(out.effectiveArmor > 150)
  }

  // ricochet consumes no rng
  {
    const r = seqRng([])
    const out = resolveArmorOutcome(t34, 'hullSide', degToRad(80), ap, r.rng)
    assert.equal(out.outcome, 'ricochet')
    assert.equal(out.damage, 0)
    assert.equal(out.blocked, ap.damage)
    assert.equal(out.moduleHit, null)
    assert.equal(r.calls(), 0)
  }

  // track zone: 55% module damage roll, blocked = shell damage, 0 damage
  {
    const r = seqRng([0.4])
    const out = resolveArmorOutcome(t34, 'track', 0, ap, r.rng)
    assert.equal(out.outcome, 'tracked')
    assert.equal(out.damage, 0)
    assert.equal(out.blocked, ap.damage)
    assert.equal(out.moduleHit, 'track')
  }
  {
    const r = seqRng([0.6])
    const out = resolveArmorOutcome(t34, 'track', 0, ap, r.rng)
    assert.equal(out.outcome, 'tracked')
    assert.equal(out.moduleHit, null)
  }
  // HE hitting the track still resolves as tracked
  {
    const he = shellSpec(t34, 'HE')
    const r = seqRng([0.1])
    const out = resolveArmorOutcome(t34, 'track', 0, he, r.rng)
    assert.equal(out.outcome, 'tracked')
    assert.equal(out.blocked, he.damage)
    assert.equal(out.moduleHit, 'track')
  }
})

test('HE resolution: penetration, direct splash damage and splash falloff', () => {
  const t34 = VEHICLES.t34_85
  const is2 = VEHICLES.is2
  const he = shellSpec(t34, 'HE')
  assert.equal(he.splash, 3.6)
  assert.equal(he.penetration, 98)
  assert.equal(he.damage, 225)

  // HE penetration on T-34 side (45 <= 98)
  {
    const r = seqRng([0.5, 0.9])
    const out = resolveArmorOutcome(t34, 'hullSide', 0, he, r.rng)
    assert.equal(out.outcome, 'penetrated')
    assert.equal(out.damage, 225)
    assert.equal(out.blocked, 0)
    assert.equal(out.effectiveArmor, 45)
  }

  // HE non-penetration on IS-2 front at 30°
  {
    const expectedEff = 120 / Math.cos(degToRad(30))
    const expectedDamage = Math.round(
      he.damage * 0.45 * Math.max(0, 1 - expectedEff / (he.penetration * 2.2)),
    )
    assert.ok(expectedDamage > 0)
    const out = resolveArmorOutcome(is2, 'hullFront', degToRad(30), he, seqRng([]).rng)
    assert.equal(out.outcome, 'heSplash')
    assert.equal(out.damage, expectedDamage)
    assert.equal(out.blocked, 0)
    assert.equal(out.moduleHit, null)
    close(out.effectiveArmor, expectedEff)
  }

  // splash falloff
  assert.equal(splashDamageFor(he, 0), Math.round(225 * 0.32))
  assert.equal(splashDamageFor(he, 1.8), Math.round(225 * 0.32 * 0.5))
  assert.equal(splashDamageFor(he, 3.6), 0)
  assert.equal(splashDamageFor(he, 5), 0)
  // non-HE has zero splash
  assert.equal(splashDamageFor(shellSpec(t34, 'AP'), 0), 0)
})

test('armor part classification and track zone', () => {
  assert.equal(classifyHullNormal(0, 0, 1), 'hullFront')
  assert.equal(classifyHullNormal(0, 0, -1), 'hullRear')
  assert.equal(classifyHullNormal(1, 0, 0), 'hullSide')
  assert.equal(classifyHullNormal(-1, 0, 0), 'hullSide')
  assert.equal(classifyHullNormal(0, 1, 0), 'hullTop')
  assert.equal(classifyTurretNormal(0, 0, 1), 'turretFront')
  assert.equal(classifyTurretNormal(0, 0, -1), 'turretRear')
  assert.equal(classifyTurretNormal(1, 0, 0), 'turretSide')
  assert.equal(classifyTurretNormal(0, 1, 0), 'turretTop')
  assert.equal(classifyBoxNormal('turret', 0, 0, 1), 'turretFront')
  assert.equal(classifyBoxNormal('hull', 0, 0, -1), 'hullRear')

  assert.equal(applyTrackZone('hullFront', 0.74, 0), 'track')
  assert.equal(applyTrackZone('hullSide', 0.5, 0), 'track')
  assert.equal(applyTrackZone('hullFront', 0.75, 0), 'hullFront')
  assert.equal(applyTrackZone('hullRear', 0.3, 0), 'hullRear')
  assert.equal(applyTrackZone('turretFront', 0.3, 0), 'turretFront')
})

/* ------------------------------------------------------------------ *
 * Geometry / hitboxes / shells
 * ------------------------------------------------------------------ */

test('muzzle position and barrel direction follow the yaw conventions', () => {
  const t = makeTank('t34_85', 10, 20, Math.PI / 2)
  t.y = 2
  t.turretYaw = 0.1
  const m = muzzleWorldPosition(t)
  close(m.x, 10 + Math.sin(Math.PI / 2 + 0.1) * 5.2)
  close(m.y, 4)
  close(m.z, 20 + Math.cos(Math.PI / 2 + 0.1) * 5.2)

  t.turretYaw = 0
  t.gunPitch = 0
  const d0 = barrelDirection(t)
  close(d0.x, 1)
  close(d0.y, 0)
  close(d0.z, 0)
  t.gunPitch = degToRad(30)
  const d1 = barrelDirection(t)
  close(d1.x, Math.cos(degToRad(30)))
  close(d1.y, 0.5)
  close(d1.z, 0)

  close(wrapPi(0), 0)
  close(wrapPi(Math.PI * 3), Math.PI)
  assert.ok(wrapPi(Math.PI + 0.1) < 0)
})

test('tank hitboxes report front/side/rear/turret faces and inside-box hits', () => {
  const t = makeTank('t34_85', 0, 0, 0)
  const oy = t.y
  // from rear (z=-10 -> +10) enters hull rear at local z=-3
  const rear = segmentTankHit(t, 0, oy + 1.0, -10, 0, oy + 1.0, 10)
  assert.ok(rear)
  assert.equal(rear.box, 'hull')
  close(rear.t, 7 / 20)
  close(rear.nx, 0)
  close(rear.nz, -1)
  assert.equal(classifyBoxNormal(rear.box, rear.localNx, rear.localNy, rear.localNz), 'hullRear')

  // from side (x=-10 -> +10) enters hull side at local x=-1.5
  const side = segmentTankHit(t, -10, oy + 1.0, 0, 10, oy + 1.0, 0)
  assert.ok(side)
  assert.equal(side.box, 'hull')
  close(side.t, 8.5 / 20)
  close(side.nx, -1)
  assert.equal(classifyBoxNormal(side.box, side.localNx, side.localNy, side.localNz), 'hullSide')

  // from front (z=10 -> -10) enters hull front at local z=+3
  const front = segmentTankHit(t, 0, oy + 1.0, 10, 0, oy + 1.0, -10)
  assert.ok(front)
  close(front.t, 7 / 20)
  close(front.nz, 1)
  assert.equal(classifyBoxNormal(front.box, front.localNx, front.localNy, front.localNz), 'hullFront')

  // turret height passes over the hull box and hits the turret front
  const turret = segmentTankHit(t, 0, oy + 2.1, 10, 0, oy + 2.1, -10)
  assert.ok(turret)
  assert.equal(turret.box, 'turret')
  close(turret.nz, 1)
  assert.equal(classifyBoxNormal(turret.box, turret.localNx, turret.localNy, turret.localNz), 'turretFront')

  // miss above the vehicle
  assert.equal(segmentTankHit(t, 0, oy + 10, 10, 0, oy + 10, -10), null)

  // rotated tank: yaw = PI/2 makes local +Z face world +X
  const r = makeTank('t34_85', 0, 0, Math.PI / 2)
  const rf = segmentTankHit(r, 12, r.y + 1.0, 0, -12, r.y + 1.0, 0)
  assert.ok(rf)
  close(rf.nx, 1)
  assert.equal(classifyBoxNormal(rf.box, rf.localNx, rf.localNy, rf.localNz), 'hullFront')

  // origin inside the hull reports an immediate hit (point-blank muzzle)
  const inside = segmentTankHit(t, 0, oy + 1.0, 0, 0, oy + 1.0, 10)
  assert.ok(inside)
  assert.equal(inside.t, 0)
  assert.equal(inside.box, 'hull')
})

test('spread cone is uniform within the dispersion half-angle and consumes two rng values', () => {
  const noDisp = computeShotDirection(0, 0, 0, seqRng([0.3, 0.7]).rng)
  close(noDisp.x, 0)
  close(noDisp.y, 0)
  close(noDisp.z, 1)

  let calls = 0
  const r = seqRng([0.25, 0.5])
  const disp = 0.1
  const d = computeShotDirection(0, 0, disp, () => {
    calls++
    return r.rng()
  })
  assert.equal(calls, 2)
  close(Math.hypot(d.x, d.y, d.z), 1)
  const polar = disp * 0.5
  close(Math.acos(Math.min(1, d.z)), polar)
  // azimuth PI maps into the horizontal plane, x positive
  assert.ok(d.x > 0)

  // seeded samples all stay inside the cone
  let s = 123456789
  const rng = () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 4294967296
  }
  const yaw = 0.4
  const pitch = 0.1
  const base = {
    x: Math.sin(yaw) * Math.cos(pitch),
    y: Math.sin(pitch),
    z: Math.cos(yaw) * Math.cos(pitch),
  }
  const cone = 0.05
  for (let i = 0; i < 200; i++) {
    const v = computeShotDirection(yaw, pitch, cone, rng)
    close(Math.hypot(v.x, v.y, v.z), 1, 1e-9)
    const dot = v.x * base.x + v.y * base.y + v.z * base.z
    assert.ok(dot >= Math.cos(cone) - 1e-9)
  }
})

test('turret traverse, TD arc clamp, gun pitch solution and dispersion model', () => {
  const t34 = makeTank('t34_85', 0, 0, 0)
  t34.y = 2
  // normal traverse: 40 deg/s, dt=0.1 allows 4 deg = 0.06981 rad
  const rate = updateTurretAndGun(t34, { x: 100, y: 2, z: 0 }, 0.1)
  close(t34.turretYaw, degToRad(4), 1e-6)
  close(rate, degToRad(40), 1e-6)

  // gun damaged halves turret rate
  const dmg = makeTank('t34_85', 0, 0, 0)
  dmg.y = 2
  dmg.modules.gun = true
  const rate2 = updateTurretAndGun(dmg, { x: 100, y: 2, z: 0 }, 0.1)
  close(dmg.turretYaw, degToRad(2), 1e-6)
  close(rate2, degToRad(20), 1e-6)

  // TD casemate limited to ±traverseArc (SU-100 = 0.22 rad)
  const td = makeTank('su100', 0, 0, 0)
  td.y = 2
  for (let i = 0; i < 100; i++) updateTurretAndGun(td, { x: -100, y: 2, z: 0 }, 0.1)
  close(td.turretYaw, -0.22, 1e-6)
  for (let i = 0; i < 100; i++) updateTurretAndGun(td, { x: 100, y: 2, z: 0 }, 0.1)
  close(td.turretYaw, 0.22, 1e-6)

  // aimPoint null keeps turret and pitch unchanged
  const before = { yaw: td.turretYaw, pitch: td.gunPitch }
  updateTurretAndGun(td, null, 0.1)
  assert.equal(td.turretYaw, before.yaw)
  assert.equal(td.gunPitch, before.pitch)

  // ballistic low-arc pitch for a level target approximates g*d/(2v^2)
  const gun = makeTank('t34_85', 0, 0, 0)
  gun.y = 0
  const aim = { x: 0, y: gun.spec.hitbox.muzzle.y, z: 200 }
  const pitch = solveGunPitchForAim(gun, aim, 'AP')
  const v = shellSpec(gun.spec, 'AP').velocity
  close(pitch, (9.81 * 200) / (2 * v * v), 2e-4)
  // no solution -> max elevation 25°
  const high = solveGunPitchForAim(gun, { x: 0, y: gun.spec.hitbox.muzzle.y + 1e6, z: 1 }, 'AP')
  close(high, degToRad(25), 1e-9)

  // dispersion: base, movement/turn/turret penalties, bloom and gun-damage multiplier
  const d = makeTank('t34_85', 0, 0, 0)
  const base = degToRad(d.spec.gun.dispersion)
  close(computeDispersion(d, 0, 0), base)
  d.speed = d.spec.mobility.maxSpeed / 3.6
  d.yawRate = degToRad(d.spec.mobility.traverseSpeed)
  const maxTurret = degToRad(d.spec.gun.traverse)
  const expected = base + degToRad(0.06) + degToRad(0.05) + degToRad(0.04)
  close(computeDispersion(d, maxTurret, 0), expected, 1e-9)
  const peak = fireBloomPeak(d)
  close(peak, degToRad(d.spec.gun.dispersion * 1.4))
  close(computeDispersion(d, 0, peak), base + degToRad(0.06) + degToRad(0.05) + peak)
  d.modules.gun = true
  close(computeDispersion(d, 0, 0), (base + degToRad(0.06) + degToRad(0.05)) * 1.4)
})

/* ------------------------------------------------------------------ *
 * Movement, collisions, repair-related modules
 * ------------------------------------------------------------------ */

test('throttle, coast, reverse, braking, handbrake and steering', () => {
  // open dry field south of the river
  const t = makeTank('t34_85', -150, 180, Math.PI)
  const cmd = { throttle: 1, steer: 0, handbrake: false }
  for (let i = 0; i < 200; i++) stepTankMovement(t, cmd, 0.05)
  const maxSpeed = 40 / 3.6
  close(t.speed, maxSpeed, 0.02)
  assert.ok(t.z < 100, 'moved north')
  close(t.x, -150, 0.05)
  close(t.y, groundHeightAt(t.x, t.z))

  // coasting loses ~5 m/s^2
  const beforeCoast = t.speed
  for (let i = 0; i < 20; i++) stepTankMovement(t, { throttle: 0, steer: 0, handbrake: false }, 0.05)
  close(t.speed, beforeCoast - 5, 0.3)

  // handbrake stops quickly and zeroes yaw rate
  const hb = makeTank('t34_85', -150, 180, Math.PI)
  hb.speed = 10
  hb.yawRate = 1
  for (let i = 0; i < 20; i++) stepTankMovement(hb, { throttle: 0, steer: 0.5, handbrake: true }, 0.05)
  assert.equal(hb.speed, 0)
  assert.equal(hb.yawRate, 0)
  assert.equal(hb.yaw, Math.PI)

  // reverse from rest stays within reverse speed limit and moves backward
  const rev = makeTank('t34_85', -150, 180, Math.PI)
  for (let i = 0; i < 200; i++) stepTankMovement(rev, { throttle: -1, steer: 0, handbrake: false }, 0.05)
  close(rev.speed, -15 / 3.6, 0.02)
  assert.ok(rev.z > 180, 'reversed south')

  // positive steer turns right: yaw and yawRate decrease
  const st = makeTank('t34_85', -150, 180, 0)
  for (let i = 0; i < 20; i++) stepTankMovement(st, { throttle: 0, steer: 1, handbrake: false }, 0.05)
  assert.ok(st.yawRate < -0.1)
  assert.ok(st.yaw < -0.1)
  // negative steer turns left
  const st2 = makeTank('t34_85', -150, 180, 0)
  for (let i = 0; i < 20; i++) stepTankMovement(st2, { throttle: 0, steer: -1, handbrake: false }, 0.05)
  assert.ok(st2.yawRate > 0.1)
  assert.ok(st2.yaw > 0.1)
})

test('slope gravity, engine damage, water, obstacle and bridge movement', () => {
  // slope at (-40, 320): yaw 0 drives uphill (+z), yaw PI drives downhill (north)
  const up = makeTank('t34_85', -40, 320, 0)
  const down = makeTank('t34_85', -40, 320, Math.PI)
  for (let i = 0; i < 10; i++) {
    stepTankMovement(up, { throttle: 1, steer: 0, handbrake: false }, 0.05)
    stepTankMovement(down, { throttle: 1, steer: 0, handbrake: false }, 0.05)
  }
  assert.ok(up.speed < down.speed - 0.2, `uphill ${up.speed} < downhill ${down.speed}`)

  // engine damage: maxSpeed and accel x0.55
  const normal = makeTank('t34_85', -150, 180, Math.PI)
  const damaged = makeTank('t34_85', -150, 180, Math.PI)
  damaged.modules.engine = true
  for (let i = 0; i < 40; i++) {
    stepTankMovement(normal, { throttle: 1, steer: 0, handbrake: false }, 0.05)
    stepTankMovement(damaged, { throttle: 1, steer: 0, handbrake: false }, 0.05)
  }
  close(damaged.speed / normal.speed, 0.55, 0.02)
  for (let i = 0; i < 200; i++) stepTankMovement(damaged, { throttle: 1, steer: 0, handbrake: false }, 0.05)
  close(damaged.speed, (40 / 3.6) * 0.55, 0.03)

  // broken track: cannot move or turn
  const tracked = makeTank('t34_85', -150, 180, Math.PI)
  tracked.speed = 5
  tracked.modules.track = true
  stepTankMovement(tracked, { throttle: 1, steer: 1, handbrake: false }, 0.05)
  assert.equal(tracked.speed, 0)
  assert.equal(tracked.yawRate, 0)
  assert.equal(tracked.x, -150)
  assert.equal(tracked.z, 180)

  // water blocks entry: at x=100 the river starts just south of z=12.5
  const wet = makeTank('t34_85', 100, 12.5, 0)
  for (let i = 0; i < 40; i++) stepTankMovement(wet, { throttle: 1, steer: 0, handbrake: false }, 0.05)
  assert.equal(isWater(wet.x, wet.z), false)
  assert.ok(wet.z < 13)
  assert.ok(wet.speed < 0.5)

  // building obstacle stops the tank outside the footprint
  // church at (-345,-80) yaw 0.1, depth 24 -> approach from its local +z side
  const yaw = 0.1
  const ax = Math.sin(yaw)
  const az = Math.cos(yaw)
  const startX = -345 + ax * 20
  const startZ = -80 + az * 20
  const obs = makeTank('t34_85', startX, startZ, Math.atan2(-ax, -az))
  for (let i = 0; i < 100; i++) stepTankMovement(obs, { throttle: 1, steer: 0, handbrake: false }, 0.05)
  const lx = (obs.x + 345) * Math.cos(yaw) - (obs.z + 80) * Math.sin(yaw)
  const lz = (obs.x + 345) * Math.sin(yaw) + (obs.z + 80) * Math.cos(yaw)
  // pushed outside the church box (hw=6, hd=12) by the hull radius
  assert.ok(Math.abs(lx) > 6 || Math.abs(lz) > 12 - 1e-6)
  const distX = Math.max(Math.abs(lx) - 6, 0)
  const distZ = Math.max(Math.abs(lz) - 12, 0)
  assert.ok(Math.hypot(distX, distZ) >= 2.3, 'kept outside by collision radius')
  assert.ok(obs.speed < 1)

  // bridge crossing: west bridge runs along z at x=-240; drive north over it
  const bridge = makeTank('t34_85', -240, 90, Math.PI)
  let sawDeck = false
  for (let i = 0; i < 300; i++) {
    stepTankMovement(bridge, { throttle: 1, steer: 0, handbrake: false }, 0.05)
    if (isOnBridge(bridge.x, bridge.z)) {
      sawDeck = true
      close(bridge.y, groundHeightAt(bridge.x, bridge.z), 1e-6)
      assert.equal(isWater(bridge.x, bridge.z), false)
    }
  }
  assert.ok(sawDeck, 'crossed the bridge deck')
  assert.ok(bridge.z < 6, `crossed north of the bridge (z=${bridge.z})`)
  assert.ok(Math.abs(bridge.x + 240) < 1.5)
})

test('tank-tank collision separates overlapping tanks and ignores wrecks', () => {
  const a = makeTank('t34_85', -150, 180, 0, { id: 0, team: 'ally' })
  const b = makeTank('is2', -148, 180, 0, { id: 1, team: 'enemy' })
  separateTanks([a, b])
  const d = Math.hypot(a.x - b.x, a.z - b.z)
  assert.ok(d >= 4.4 - 1e-3 && d <= 4.4 + 1e-3, `distance ${d}`)
  // each moved about half the overlap
  assert.ok(a.x < -150 && b.x > -148)

  const c = makeTank('is2', -148, 180, 0, { id: 2, team: 'enemy' })
  const dead = makeTank('t34_85', -148, 180, 0, { id: 3, team: 'ally' })
  dead.alive = false
  const beforeX = c.x
  separateTanks([dead, c])
  assert.equal(c.x, beforeX)
})

/* ------------------------------------------------------------------ *
 * Spotting / concealment pure helpers
 * ------------------------------------------------------------------ */

test('camouflage, firing penalty, optics and spot range formulas', () => {
  close(computeCamouflage(0.27, 0, false, 0), 0.27)
  close(computeCamouflage(0.27, 0.5, false, 0), 0.77)
  // firing reduces concealment cover to 35% and removes another 0.1 camo
  close(computeCamouflage(0.27, 0.5, true, 0), 0.27 + 0.5 * 0.35 - 0.1)
  // moving penalty: |speed|/8 * 0.12 capped at 0.12
  close(computeCamouflage(0.27, 0, false, 4), 0.27 - 0.06)
  close(computeCamouflage(0.27, 0, false, 100), 0.27 - 0.12)
  // clamps to 0..0.85
  close(computeCamouflage(0.5, 0.5, false, 0), 0.85)
  close(computeCamouflage(0.0, 0.0, true, 12), 0)

  const viewer = makeTank('t34_85', 0, 0, 0)
  close(spotRangeFor(viewer, 0), viewer.spec.viewRange)
  close(spotRangeFor(viewer, 0.5), viewer.spec.viewRange * 0.5)
  viewer.modules.optics = true
  close(spotRangeFor(viewer, 0), viewer.spec.viewRange * 0.7)

  const firingTarget = makeTank('t34_85', 0, 0, 0)
  firingTarget.lastFireTime = 0
  assert.equal(isFiringRecently(firingTarget, 0), true)
  assert.equal(isFiringRecently(firingTarget, 1.99), true)
  assert.equal(isFiringRecently(firingTarget, 2.0), false)
})

test('spotCheck: open line of sight, firing exposure, bush cover and building block', () => {
  // open dry field pair found on the map: 40 m apart, clear LOS, no concealment
  const observer = makeTank('t34_85', -150, 180, Math.PI, { team: 'ally' })
  const target = makeTank('t34_85', -150, 140, 0, { team: 'enemy' })
  assert.equal(concealmentAt(target.x, target.z), 0)
  assert.equal(spotCheck(observer, target, 0), true)

  // firing exposes a target: use a narrowed view range so the non-firing camo misses
  // while the reduced firing camo reaches the same 40 m target
  const narrow = makeTank('t34_85', -150, 180, Math.PI, { team: 'ally' })
  narrow.spec = { ...observer.spec, viewRange: 50 } as TankSpec
  target.lastFireTime = -999
  assert.equal(spotCheck(narrow, target, 0), false)
  target.lastFireTime = 0
  assert.equal(spotCheck(narrow, target, 0), true)

  // bush cover: BUSHES[0] has concealment 0.5 and clear LOS from 35 m away
  const bush = BUSHES.find((b) => b.kind === 'bush' && concealmentAt(b.x, b.z) >= 0.5)
  assert.ok(bush)
  const bushTarget = makeTank('t34_85', bush.x, bush.z, 0, { team: 'enemy' })
  const bushObserver = makeTank('t34_85', bush.x, bush.z + 35, Math.PI, { team: 'ally' })
  assert.equal(bushTarget.inBush, false)
  assert.ok(concealmentAt(bush.x, bush.z) > 0.4)
  assert.equal(spotCheck(bushObserver, bushTarget, 0), true)
  const camoOpen = computeCamouflage(bushTarget.spec.camo, 0, false, 0)
  const camoBush = computeCamouflage(bushTarget.spec.camo, concealmentAt(bush.x, bush.z), false, 0)
  assert.ok(camoBush > camoOpen + 0.3)
  assert.ok(spotRangeFor(bushObserver, camoBush) < spotRangeFor(bushObserver, camoOpen) * 0.5)
  // a far observer whose range covers the target in the open no longer spots it in the bush
  const farObserver = makeTank('t34_85', bush.x, bush.z - 100, 0, { team: 'ally' })
  farObserver.spec = { ...observer.spec, viewRange: 200 } as TankSpec
  assert.ok(spotRangeFor(farObserver, camoOpen) > 100)
  assert.ok(spotRangeFor(farObserver, camoBush) < 100)
  assert.equal(spotCheck(farObserver, bushTarget, 0), false)

  // building blocks LOS: observer and target on opposite sides of the church
  const church = { x: -345, z: -80, yaw: 0.1 }
  const cax = Math.sin(church.yaw)
  const caz = Math.cos(church.yaw)
  const blockedTarget = makeTank('t34_85', church.x - cax * 22, church.z - caz * 22, 0, { team: 'enemy' })
  const blockedObserver = makeTank('t34_85', church.x + cax * 22, church.z + caz * 22, Math.PI, { team: 'ally' })
  assert.ok(Math.hypot(blockedTarget.x - blockedObserver.x, blockedTarget.z - blockedObserver.z) < 200)
  assert.equal(spotCheck(blockedObserver, blockedTarget, 0), false)
})

/* ------------------------------------------------------------------ *
 * Capture state machine
 * ------------------------------------------------------------------ */

function capTanks(
  entries: Array<{ team: 'ally' | 'enemy'; x: number; z: number; alive?: boolean }>,
): TankState[] {
  return entries.map(
    (e) =>
      ({
        team: e.team,
        alive: e.alive ?? true,
        x: e.x,
        z: e.z,
      }) as unknown as TankState,
  )
}

function freshCapture(): CaptureRuntime {
  return { ally: 0, enemy: 0, disputedAlly: false, disputedEnemy: false }
}

test('capture progress, multi-tank speedup, dispute, decay and winner', () => {
  const enemyBase = BASES.enemy
  const allyBase = BASES.ally
  const state = freshCapture()

  // 1 ally on enemy base: rate 1/40 per second
  let res = updateCapture(
    state,
    capTanks([{ team: 'ally', x: enemyBase.x, z: enemyBase.z }]),
    1,
  )
  close(state.ally, 1 / 40)
  assert.equal(state.enemy, 0)
  assert.equal(res.allyChanged, true)
  assert.equal(res.winner, null)

  // 3 allies speed up, 4 allies cap at 3
  const three = capTanks([
    { team: 'ally', x: enemyBase.x, z: enemyBase.z },
    { team: 'ally', x: enemyBase.x + 5, z: enemyBase.z },
    { team: 'ally', x: enemyBase.x - 5, z: enemyBase.z },
  ])
  const s3 = freshCapture()
  updateCapture(s3, three, 1)
  close(s3.ally, 3 / 40)
  const four = capTanks([
    { team: 'ally', x: enemyBase.x, z: enemyBase.z },
    { team: 'ally', x: enemyBase.x + 5, z: enemyBase.z },
    { team: 'ally', x: enemyBase.x - 5, z: enemyBase.z },
    { team: 'ally', x: enemyBase.x, z: enemyBase.z + 5 },
  ])
  const s4 = freshCapture()
  updateCapture(s4, four, 1)
  close(s4.ally, 3 / 40)

  // defender contests: progress freezes and disputed is set
  const contested = freshCapture()
  contested.ally = 0.3
  res = updateCapture(
    contested,
    capTanks([
      { team: 'ally', x: enemyBase.x, z: enemyBase.z },
      { team: 'enemy', x: enemyBase.x + 3, z: enemyBase.z + 2 },
    ]),
    1,
  )
  assert.equal(contested.disputedAlly, true)
  close(contested.ally, 0.3)
  assert.equal(contested.enemy, 0)
  assert.equal(res.allyDisputedChanged, true)

  // leaving the circle decays slowly at 0.02/s
  res = updateCapture(contested, capTanks([]), 1)
  assert.equal(contested.disputedAlly, false)
  close(contested.ally, 0.28)
  assert.equal(res.winner, null)
  // decays to zero and clamps
  updateCapture(contested, capTanks([]), 100)
  assert.equal(contested.ally, 0)

  // dead attackers do not count
  const dead = freshCapture()
  updateCapture(
    dead,
    capTanks([{ team: 'ally', x: enemyBase.x, z: enemyBase.z, alive: false }]),
    1,
  )
  assert.equal(dead.ally, 0)

  // reaching 100% declares a winner
  const near = freshCapture()
  near.ally = 0.99
  res = updateCapture(
    near,
    capTanks([
      { team: 'ally', x: enemyBase.x, z: enemyBase.z },
      { team: 'ally', x: enemyBase.x + 2, z: enemyBase.z },
    ]),
    1,
  )
  assert.equal(near.ally, 1)
  assert.equal(res.winner, 'ally')

  // enemy capture on the ally base is symmetric
  const enemyCap = freshCapture()
  res = updateCapture(
    enemyCap,
    capTanks([{ team: 'enemy', x: allyBase.x, z: allyBase.z }]),
    2,
  )
  close(enemyCap.enemy, 2 / 40)
  assert.equal(res.enemyChanged, true)
  // ally defender contests the enemy capture
  res = updateCapture(
    enemyCap,
    capTanks([
      { team: 'enemy', x: allyBase.x, z: allyBase.z },
      { team: 'ally', x: allyBase.x, z: allyBase.z + 4 },
    ]),
    1,
  )
  assert.equal(enemyCap.disputedEnemy, true)
  close(enemyCap.enemy, 2 / 40)
  enemyCap.enemy = 0.99
  res = updateCapture(enemyCap, capTanks([{ team: 'enemy', x: allyBase.x, z: allyBase.z }]), 1)
  assert.equal(res.winner, 'enemy')
})
