import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Battle } from '../src/sim/battle.ts'
import { muzzleWorldPosition } from '../src/sim/geometry.ts'
import { OBSTACLES } from '../src/world/mapLayout.ts'
import { groundHeightAt, terrainHeightAt } from '../src/world/heightfield.ts'
import { segmentObstacleHit } from '../src/world/collision.ts'
import { VEHICLES, shellSpec } from '../src/data/tanks.ts'
import type { PlayerInput, ProjectileState, TankState } from '../src/types.ts'

const idle: PlayerInput = {
  throttle: 0,
  steer: 0,
  handbrake: false,
  aimPoint: null,
  fire: false,
  selectShell: null,
  useRepair: false,
}

function runToRunning(b: Battle): void {
  for (let i = 0; i < 120 && b.phase !== 'running'; i++) b.step(0.05, idle)
  assert.equal(b.phase, 'running')
}

test('repair kit is not consumed when no module is damaged', () => {
  const b = new Battle({ playerVehicle: 't34_85', seed: 7 })
  runToRunning(b)
  const charges = b.player.repairCharges
  b.step(0.05, { ...idle, useRepair: true })
  assert.equal(b.player.repairCharges, charges)
  assert.equal(b.player.repairCooldown, 0)
  b.player.modules.track = true
  b.step(0.05, { ...idle, useRepair: true })
  assert.equal(b.player.modules.track, false)
  assert.equal(b.player.repairCharges, charges - 1)
  assert.ok(b.player.repairCooldown > 0)
})

test('fast projectile still hits a tank near the end of a long step segment', () => {
  const b = new Battle({ playerVehicle: 't34_85', seed: 11 })
  runToRunning(b)
  const enemy = b.tanks.find((t) => t.team === 'enemy' && t.alive)
  assert.ok(enemy)
  // park the target on the flat spawn plateau; a 60 m segment puts it far from the segment midpoint
  enemy.x = 40
  enemy.z = 420
  enemy.y = groundHeightAt(40, 420)
  enemy.yaw = 0
  enemy.hp = enemy.maxHp
  const spec = shellSpec(b.player.spec, 'AP')
  const proj: ProjectileState = {
    id: 9999,
    ownerId: b.player.id,
    team: 'ally',
    shell: 'AP',
    spec,
    caliber: b.player.spec.gun.caliber,
    x: 40,
    y: enemy.y + 1.5,
    z: 480,
    vx: 0,
    vy: 0,
    vz: -1200,
    distance: 0,
    alive: true,
  }
  b.projectiles.push(proj)
  const before = enemy.hp
  b.step(0.05, idle)
  const events = b.drainEvents()
  const armor = events.find((e) => e.type === 'armor' && e.targetId === enemy.id)
  assert.ok(armor, 'armor event emitted')
  assert.ok(enemy.hp < before || !enemy.alive || armor.blocked > 0)
})

test('obstacles are evaluated at their terrain elevation and from inside the box', () => {
  const windmill = OBSTACLES.find((o) => o.kind === 'building' && Math.abs(o.x - 300) < 0.01 && Math.abs(o.z + 130) < 0.01)
  assert.ok(windmill)
  assert.ok(windmill.baseY > 20, `windmill baseY=${windmill.baseY}`)
  const wy = windmill.baseY + 3
  assert.ok(segmentObstacleHit(300, wy, -110, 300, wy, -150, true), 'windmill blocks sight lines at its real elevation')
  assert.equal(segmentObstacleHit(300, 1, -110, 300, 1, -150, true), null, 'ground-level rays below the hilltop are clear')

  const church = OBSTACLES.find((o) => o.kind === 'building' && Math.abs(o.x + 345) < 0.01 && Math.abs(o.z + 80) < 0.01)
  assert.ok(church)
  assert.ok(Math.abs(church.baseY - terrainHeightAt(-345, -80)) < 1e-6)
  const cy = church.baseY + 2
  const inside = segmentObstacleHit(-345, cy, -80, -345, cy, -60, true)
  assert.ok(inside && inside.t === 0, 'ray starting inside the building hits immediately')
  assert.ok(inside.nz < -0.5, 'normal faces back against the ray')
  const roof = church.baseY + church.height + 5
  assert.equal(segmentObstacleHit(-345, roof, -110, -345, roof, -50, true), null)
})

test('muzzle position follows gun elevation', () => {
  const spec = VEHICLES.is2
  const make = (gunPitch: number): TankState => ({
    id: 1,
    team: 'ally',
    spec,
    name: 't',
    slot: 0,
    isPlayer: true,
    alive: true,
    deathTime: 0,
    x: 10,
    y: 5,
    z: 20,
    yaw: 0.5,
    turretYaw: 0.2,
    gunPitch,
    speed: 0,
    yawRate: 0,
    hp: spec.hp,
    maxHp: spec.hp,
    reload: 0,
    reloadTotal: spec.gun.reload,
    shell: 'AP',
    ammo: { ...spec.ammo },
    dispersion: 0,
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
  })
  const flat = muzzleWorldPosition(make(0))
  assert.ok(Math.abs(flat.y - (5 + spec.hitbox.muzzle.y)) < 1e-6)
  const up = muzzleWorldPosition(make(0.35))
  assert.ok(up.y > flat.y + 0.5, 'elevated gun raises the muzzle')
  const horizFlat = Math.hypot(flat.x - 10, flat.z - 20)
  const horizUp = Math.hypot(up.x - 10, up.z - 20)
  assert.ok(horizUp < horizFlat - 0.1, 'elevated gun pulls the muzzle back')
})
