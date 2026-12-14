import { test } from 'node:test'
import assert from 'node:assert/strict'
import { GRAVITY, COUNTDOWN_TIME, WATER_LEVEL, degToRad } from '../src/config.ts'
import { VEHICLES, shellSpec } from '../src/data/tanks.ts'
import type { ShellType } from '../src/data/tanks.ts'
import type { BattleEvent, ProjectileState, TankState } from '../src/types.ts'
import { Battle } from '../src/sim/battle.ts'
import { groundHeightAt } from '../src/world/heightfield.ts'
import { BASES, SPAWNS } from '../src/world/mapLayout.ts'
import { BUSHES, concealmentAt } from '../src/world/cover.ts'
import { muzzleWorldPosition } from '../src/sim/geometry.ts'
import { armorThickness } from '../src/sim/armor.ts'
import {
  advance,
  neutralInput,
  parkOtherTanks,
  placeTank,
  stepUntilRunning,
} from './sim-helpers.ts'

function close(actual: number, expected: number, eps = 1e-6, msg = ''): void {
  assert.ok(
    Math.abs(actual - expected) <= eps,
    `${msg} expected ${expected} ± ${eps}, got ${actual}`,
  )
}

function makeProjectile(
  overrides: Partial<ProjectileState> & { shell: ShellType; ownerId: number; team: 'ally' | 'enemy' },
): ProjectileState {
  const ownerSpec = overrides.ownerId < 7 ? VEHICLES.t34_85 : VEHICLES.panther
  const shellSpecObj = overrides.spec ?? shellSpec(ownerSpec, overrides.shell)
  return {
    id: 9000,
    caliber: 85,
    x: 0,
    y: 10,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    distance: 0,
    alive: true,
    ...overrides,
    spec: shellSpecObj,
  }
}

function collectEvents(battle: Battle, out: BattleEvent[]): void {
  out.push(...battle.drainEvents())
}

function freeze(tank: TankState): void {
  tank.modules.track = true
  tank.repairCharges = 0
  tank.speed = 0
  tank.yawRate = 0
  tank.reload = 999
}

/* ------------------------------------------------------------------ *
 * Initialization / phases
 * ------------------------------------------------------------------ */

test('battle initializes 7v7 teams, player slot 3, countdown and battleStart', () => {
  const battle = new Battle({ playerVehicle: 'is2', seed: 11 })
  assert.equal(battle.tanks.length, 14)
  const ids = new Set(battle.tanks.map((t) => t.id))
  assert.equal(ids.size, 14)
  assert.equal(battle.player.isPlayer, true)
  assert.equal(battle.player.slot, 3)
  assert.equal(battle.player.name, '指挥官')
  assert.equal(battle.player.spec.id, 'is2')
  assert.equal(battle.player.team, 'ally')
  assert.equal(battle.player.x, SPAWNS.ally[3].x)
  assert.equal(battle.player.z, SPAWNS.ally[3].z)
  assert.equal(battle.player.y, groundHeightAt(battle.player.x, battle.player.z))
  assert.equal(battle.player.yaw, SPAWNS.ally[3].yaw)
  assert.equal(battle.tanks.filter((t) => t.team === 'ally').length, 7)
  assert.equal(battle.tanks.filter((t) => t.team === 'enemy').length, 7)
  assert.deepEqual(
    battle.tanks.filter((t) => t.team === 'ally' && !t.isPlayer).map((t) => t.slot),
    [0, 1, 2, 4, 5, 6],
  )
  for (let slot = 0; slot < 7; slot++) {
    const enemy = battle.tanks.find((t) => t.team === 'enemy' && t.slot === slot)
    assert.ok(enemy)
    assert.equal(enemy.x, SPAWNS.enemy[slot].x)
    assert.equal(enemy.z, SPAWNS.enemy[slot].z)
  }
  for (const t of battle.tanks) {
    assert.equal(t.alive, true)
    assert.equal(t.hp, t.maxHp)
    assert.equal(t.hp, t.spec.hp)
    assert.deepEqual(t.ammo, t.spec.ammo)
    assert.notEqual(t.ammo, t.spec.ammo)
    assert.equal(t.shell, 'AP')
    assert.equal(t.reload, 0)
    assert.deepEqual(t.modules, { engine: false, track: false, gun: false, ammo: false, optics: false })
    assert.equal(t.repairCharges, 2)
    assert.equal(t.repairCooldown, 0)
    close(t.dispersion, degToRad(t.spec.gun.dispersion))
    assert.equal(t.turretYaw, 0)
    assert.equal(t.gunPitch, 0)
    assert.equal(t.spottedByPlayer, false)
    assert.equal(t.isSpotted, false)
    assert.equal(t.speed, 0)
    assert.equal(t.y, groundHeightAt(t.x, t.z))
  }

  assert.equal(battle.phase, 'countdown')
  assert.equal(battle.countdown, COUNTDOWN_TIME)
  assert.equal(battle.time, 0)
  assert.equal(battle.timeLimit, 600)
  assert.equal(battle.result, null)
  assert.equal(battle.playerSpotted, false)
  assert.deepEqual(battle.capture, {
    ally: 0,
    enemy: 0,
    disputedAlly: false,
    disputedEnemy: false,
  })

  // dt is clamped to 0.05; countdown ignores driving/firing input
  const px = battle.player.x
  const pz = battle.player.z
  battle.step(1, neutralInput({ throttle: 1, fire: true, aimPoint: { x: 0, y: 2, z: 0 } }))
  close(battle.countdown, COUNTDOWN_TIME - 0.05)
  assert.equal(battle.time, 0)
  assert.equal(battle.player.x, px)
  assert.equal(battle.player.z, pz)
  assert.equal(battle.drainEvents().length, 0)

  // finish countdown -> running + battleStart
  stepUntilRunning(battle)
  assert.equal(battle.phase, 'running')
  assert.equal(battle.countdown, 0)
  assert.equal(battle.time, 0)
  const startEvents = battle.drainEvents()
  assert.equal(startEvents.filter((e) => e.type === 'battleStart').length, 1)
  battle.step(1 / 60, neutralInput())
  assert.ok(battle.time > 0 && battle.time < 0.02)
  assert.equal(battle.drainEvents().filter((e) => e.type === 'battleStart').length, 0)
})

/* ------------------------------------------------------------------ *
 * Player input: shell switching, firing, reload, repair
 * ------------------------------------------------------------------ */

test('player shell selection, firing, reload cycle and module reload multipliers', () => {
  const battle = new Battle({ playerVehicle: 't34_85', seed: 5 })
  stepUntilRunning(battle)
  parkOtherTanks(battle, [battle.player.id])
  const p = battle.player

  // shell switching only when ammo remains
  battle.step(1 / 60, neutralInput({ selectShell: 'HE' }))
  assert.equal(p.shell, 'HE')
  battle.step(1 / 60, neutralInput({ selectShell: 'APCR' }))
  assert.equal(p.shell, 'APCR')
  p.ammo.HE = 0
  battle.step(1 / 60, neutralInput({ selectShell: 'HE' }))
  assert.equal(p.shell, 'APCR')
  battle.drainEvents()

  // fire AP from rest
  battle.step(1 / 60, neutralInput({ selectShell: 'AP' }))
  const ammoBefore = p.ammo.AP
  const dispBefore = p.dispersion
  const posBefore = { x: p.x, y: p.y, z: p.z, yaw: p.yaw, turretYaw: p.turretYaw, pitch: p.gunPitch }
  battle.step(1 / 60, neutralInput({ fire: true }))
  const events = battle.drainEvents()
  const shots = events.filter((e): e is Extract<BattleEvent, { type: 'shot' }> => e.type === 'shot')
  assert.equal(shots.length, 1)
  const shot = shots[0]
  assert.equal(shot.tankId, p.id)
  assert.equal(shot.team, 'ally')
  assert.equal(shot.isPlayer, true)
  assert.equal(shot.name, '指挥官')
  assert.equal(shot.shell, 'AP')
  assert.equal(shot.caliber, 85)
  close(Math.hypot(shot.dx, shot.dy, shot.dz), 1, 1e-9)
  assert.ok(shot.dz < -0.99)
  const expectedMuzzle = muzzleWorldPosition({ ...p, x: posBefore.x, y: posBefore.y, z: posBefore.z, yaw: posBefore.yaw, turretYaw: posBefore.turretYaw })
  close(shot.x, expectedMuzzle.x, 1e-6)
  close(shot.y, expectedMuzzle.y, 1e-6)
  close(shot.z, expectedMuzzle.z, 1e-6)
  assert.equal(p.ammo.AP, ammoBefore - 1)
  assert.equal(p.shotsFired, 1)
  close(p.lastFireTime, battle.time, 1e-9)
  close(p.reload, p.reloadTotal, 1e-9)
  close(p.reloadTotal, p.spec.gun.reload, 1e-9)
  assert.ok(p.dispersion > dispBefore + degToRad(0.1), 'firing bloom increased dispersion')
  assert.equal(battle.projectiles.length, 1)
  const proj = battle.projectiles[0]
  assert.equal(proj.ownerId, p.id)
  assert.equal(proj.team, 'ally')
  assert.equal(proj.shell, 'AP')
  assert.equal(proj.caliber, 85)
  assert.equal(proj.alive, true)
  assert.ok(proj.vz < -700)
  // gravity acts during the same step's projectile update
  close(proj.vy, shot.dy * shellSpec(p.spec, 'AP').velocity - GRAVITY / 60, 0.05)
  assert.ok(proj.distance > 0)

  // reloading blocks a second shot and ignores fire input
  const xBefore = p.x
  battle.step(1 / 60, neutralInput({ fire: true }))
  const ev2 = battle.drainEvents()
  assert.equal(ev2.filter((e) => e.type === 'shot').length, 0)
  assert.equal(p.shotsFired, 1)
  assert.equal(p.ammo.AP, ammoBefore - 1)
  assert.equal(p.x, xBefore)
  assert.ok(p.reload > 0)

  // gun + ammo module damage lengthen reload by 1.3 * 1.5
  p.modules.gun = true
  p.modules.ammo = true
  p.reload = 0
  p.ammo.AP = 5
  battle.step(1 / 60, neutralInput({ fire: true }))
  const ev3 = battle.drainEvents()
  assert.equal(ev3.filter((e) => e.type === 'shot').length, 1)
  close(p.reloadTotal, p.spec.gun.reload * 1.3 * 1.5, 1e-6)
  close(p.reload, p.reloadTotal, 1e-6)

  // empty ammo ignores fire
  p.modules.gun = false
  p.modules.ammo = false
  p.reload = 0
  p.ammo.AP = 0
  p.shell = 'AP'
  battle.step(1 / 60, neutralInput({ fire: true }))
  assert.equal(battle.drainEvents().filter((e) => e.type === 'shot').length, 0)
})

test('repair kit fixes every damaged module, uses charges and enforces cooldown', () => {
  const battle = new Battle({ playerVehicle: 't34_85', seed: 6 })
  stepUntilRunning(battle)
  parkOtherTanks(battle, [battle.player.id])
  const p = battle.player
  p.modules.engine = true
  p.modules.track = true
  p.modules.gun = true
  p.modules.ammo = true
  p.modules.optics = true
  const startX = p.x
  battle.step(1 / 60, neutralInput({ throttle: 1, useRepair: true }))
  const ev = battle.drainEvents()
  assert.deepEqual(p.modules, { engine: false, track: false, gun: false, ammo: false, optics: false })
  assert.equal(p.repairCharges, 1)
  close(p.repairCooldown, 40)
  const repaired = ev.filter(
    (e): e is Extract<BattleEvent, { type: 'module' }> => e.type === 'module' && e.tankId === p.id,
  )
  assert.equal(repaired.length, 5)
  for (const e of repaired) assert.equal(e.damaged, false)
  // track was fixed so the tank can move on the same step
  assert.ok(Math.hypot(p.x - startX, p.z - 454) > 0)

  // cooldown blocks a second repair
  p.modules.track = true
  const px = p.x
  const pz = p.z
  battle.step(1 / 60, neutralInput({ useRepair: true }))
  battle.drainEvents()
  assert.equal(p.modules.track, true)
  assert.equal(p.repairCharges, 1)
  assert.equal(p.x, px)
  assert.equal(p.z, pz)

  // after 40s cooldown expires and the second charge works
  advance(battle, 40.1, neutralInput(), 0.05)
  assert.equal(p.repairCooldown, 0)
  battle.drainEvents()
  battle.step(1 / 60, neutralInput({ useRepair: true }))
  battle.drainEvents()
  assert.equal(p.modules.track, false)
  assert.equal(p.repairCharges, 0)
  assert.ok(p.repairCooldown > 39.9)

  // no charges left
  p.modules.track = true
  p.repairCooldown = 0
  battle.step(1 / 60, neutralInput({ useRepair: true }))
  assert.equal(p.modules.track, true)
  assert.equal(p.repairCharges, 0)
})

/* ------------------------------------------------------------------ *
 * Projectiles / ballistics / armor integration
 * ------------------------------------------------------------------ */

test('fired shell flies ballistically, hits an enemy tank and removes itself', () => {
  const battle = new Battle({ playerVehicle: 't34_85', seed: 20261214 })
  stepUntilRunning(battle)
  const player = battle.player
  const enemy = battle.tanks.find((t) => t.team === 'enemy' && t.slot === 0) as TankState
  parkOtherTanks(battle, [player.id, enemy.id])
  placeTank(player, -150, 180, Math.PI)
  placeTank(enemy, -150, 140, 0)
  freeze(enemy)

  const aim = { x: enemy.x, y: enemy.y + 1.2, z: enemy.z }
  // aim for a few frames so turret/pitch settle
  for (let i = 0; i < 5; i++) battle.step(1 / 60, neutralInput({ aimPoint: aim }))
  battle.drainEvents()

  battle.step(1 / 60, neutralInput({ aimPoint: aim, fire: true }))
  const first = battle.drainEvents()
  assert.equal(first.filter((e) => e.type === 'shot').length, 1)
  assert.equal(battle.projectiles.length, 1)
  const proj = battle.projectiles[0]
  const v0 = shellSpec(player.spec, 'AP').velocity
  close(Math.hypot(proj.vx, proj.vy, proj.vz), v0, 1)

  const events: BattleEvent[] = []
  let hitFrame = -1
  for (let i = 0; i < 30; i++) {
    battle.step(1 / 60, neutralInput({ aimPoint: aim }))
    const ev = battle.drainEvents()
    events.push(...ev)
    if (ev.some((e) => e.type === 'armor')) {
      hitFrame = i
      break
    }
  }
  assert.ok(hitFrame >= 0, 'shell reached the enemy tank')
  assert.equal(battle.projectiles.length, 0)
  assert.equal(events.filter((e) => e.type === 'projectileHit').length, 0)
  const armor = events.find(
    (e): e is Extract<BattleEvent, { type: 'armor' }> => e.type === 'armor',
  )
  assert.ok(armor)
  assert.equal(armor.attackerId, player.id)
  assert.equal(armor.targetId, enemy.id)
  assert.equal(armor.attackerName, '指挥官')
  assert.equal(armor.targetName, enemy.name)
  assert.equal(armor.attackerIsPlayer, true)
  assert.equal(armor.targetIsPlayer, false)
  assert.equal(armor.shell, 'AP')
  assert.ok(armor.outcome === 'penetrated' || armor.outcome === 'nonPenetrated')
  assert.equal(armor.armorPart, 'hullFront')
  assert.ok(armor.effectiveArmor >= 115 - 1e-6)
  assert.equal(armor.destroyed, false)
  assert.equal(armor.targetMaxHp, enemy.maxHp)
  assert.equal(armor.targetHp, enemy.hp)
  assert.ok(Number.isFinite(armor.x) && Number.isFinite(armor.y) && Number.isFinite(armor.z))
  assert.ok(Number.isFinite(armor.nx) && Number.isFinite(armor.ny) && Number.isFinite(armor.nz))
  assert.ok(Math.abs(armor.nz - 1) < 0.1, 'hit the enemy front face')
  assert.equal(player.shotsHit, 1)
  if (armor.outcome === 'penetrated') {
    assert.ok(armor.damage >= 135 && armor.damage <= 225)
    assert.equal(enemy.hp, enemy.maxHp - armor.damage)
    assert.equal(player.damageDealt, armor.damage)
    assert.equal(player.pens, 1)
    assert.equal(armor.blocked, 0)
  } else {
    assert.equal(armor.damage, 0)
    assert.equal(armor.blocked, shellSpec(player.spec, 'AP').damage)
    assert.equal(enemy.hp, enemy.maxHp)
    assert.equal(enemy.damageBlocked, armor.blocked)
    assert.equal(player.pens, 0)
  }
})

test('manual projectiles hit water, terrain, obstacles, pass through friendlies and expire out of bounds', () => {
  const battle = new Battle({ playerVehicle: 't34_85', seed: 7 })
  stepUntilRunning(battle)
  parkOtherTanks(battle, [battle.player.id])
  battle.drainEvents()

  // water impact over the river at (0, 18)
  {
    const p = makeProjectile({
      id: 9101,
      ownerId: battle.player.id,
      team: 'ally',
      shell: 'AP',
      x: 0,
      y: 2,
      z: 18,
      vy: -20,
    })
    battle.projectiles.push(p)
    const events: BattleEvent[] = []
    for (let i = 0; i < 10 && battle.projectiles.length > 0; i++) {
      battle.step(0.05, neutralInput())
      collectEvents(battle, events)
    }
    const hit = events.find((e) => e.type === 'projectileHit')
    assert.ok(hit && hit.type === 'projectileHit')
    assert.equal(hit.kind, 'water')
    assert.equal(hit.shell, 'AP')
    assert.equal(hit.ownerId, battle.player.id)
    close(hit.y, WATER_LEVEL, 0.05)
    close(hit.nx, 0)
    close(hit.ny, 1)
    close(hit.nz, 0)
    assert.equal(battle.projectiles.length, 0)
  }

  // terrain impact in the open field
  {
    const gy = groundHeightAt(-150, 180)
    const p = makeProjectile({
      id: 9102,
      ownerId: battle.player.id,
      team: 'ally',
      shell: 'HE',
      x: -150,
      y: gy + 12,
      z: 180,
      vy: -30,
    })
    battle.projectiles.push(p)
    const events: BattleEvent[] = []
    for (let i = 0; i < 60 && battle.projectiles.length > 0; i++) {
      battle.step(0.05, neutralInput())
      collectEvents(battle, events)
    }
    const hit = events.find((e) => e.type === 'projectileHit')
    assert.ok(hit && hit.type === 'projectileHit')
    assert.equal(hit.kind, 'terrain')
    assert.ok(Math.abs(hit.y - groundHeightAt(hit.x, hit.z)) < 0.3)
    assert.ok(Math.abs(Math.hypot(hit.nx, hit.ny, hit.nz) - 1) < 0.05)
    assert.ok(hit.ny > 0.5)
    assert.equal(battle.projectiles.length, 0)
  }

  // obstacle impact against the church
  {
    const church = { x: -345, z: -80, yaw: 0.1 }
    const ax = Math.sin(church.yaw)
    const az = Math.cos(church.yaw)
    const sx = church.x + ax * 24
    const sz = church.z + az * 24
    const p = makeProjectile({
      id: 9103,
      ownerId: battle.player.id,
      team: 'ally',
      shell: 'AP',
      x: sx,
      y: groundHeightAt(sx, sz) + 2,
      z: sz,
      vx: -ax * 120,
      vz: -az * 120,
    })
    battle.projectiles.push(p)
    const events: BattleEvent[] = []
    for (let i = 0; i < 20 && battle.projectiles.length > 0; i++) {
      battle.step(0.05, neutralInput())
      collectEvents(battle, events)
    }
    const hit = events.find((e) => e.type === 'projectileHit')
    assert.ok(hit && hit.type === 'projectileHit')
    assert.equal(hit.kind, 'obstacle')
    assert.ok(Math.abs(Math.hypot(hit.nx, hit.ny, hit.nz) - 1) < 0.05)
    assert.ok(hit.y > groundHeightAt(hit.x, hit.z))
    assert.equal(battle.projectiles.length, 0)
  }

  // friendly tank does not block or get hurt
  {
    const ally = battle.tanks.find((t) => t.id === 0) as TankState
    placeTank(ally, -150, 140, 0)
    ally.modules.track = true
    const p = makeProjectile({
      id: 9104,
      ownerId: battle.player.id,
      team: 'ally',
      shell: 'AP',
      x: -150,
      y: ally.y + 1.0,
      z: 150,
      vz: -200,
    })
    battle.projectiles.push(p)
    battle.step(0.05, neutralInput())
    const ev = battle.drainEvents()
    assert.equal(ev.filter((e) => e.type === 'armor').length, 0)
    assert.equal(ally.hp, ally.maxHp)
    const stillAlive = battle.projectiles.some((q) => q.id === 9104)
    assert.ok(stillAlive, 'shell ignored the friendly tank')
    battle.projectiles.length = 0
  }

  // out of bounds expires silently
  {
    const p = makeProjectile({
      id: 9105,
      ownerId: battle.player.id,
      team: 'ally',
      shell: 'AP',
      x: 557,
      y: 100,
      z: 0,
      vx: 200,
    })
    battle.projectiles.push(p)
    battle.step(0.05, neutralInput())
    const ev = battle.drainEvents()
    assert.equal(ev.length, 0)
    assert.equal(battle.projectiles.length, 0)
  }
})

test('HE direct hit also splashes a nearby second tank with heSplash damage', () => {
  const battle = new Battle({ playerVehicle: 't34_85', seed: 20261214 })
  stepUntilRunning(battle)
  const player = battle.player
  const e1 = battle.tanks.find((t) => t.team === 'enemy' && t.slot === 0) as TankState
  const e2 = battle.tanks.find((t) => t.team === 'enemy' && t.slot === 1) as TankState
  parkOtherTanks(battle, [player.id, e1.id, e2.id])
  placeTank(player, -170, 140, Math.PI / 2)
  placeTank(e1, -150, 140, 0)
  placeTank(e2, -154.36, 142.0, Math.PI / 2)
  freeze(e1)
  freeze(e2)

  battle.step(1 / 60, neutralInput({ selectShell: 'HE' }))
  assert.equal(player.shell, 'HE')
  const aim = { x: e1.x, y: e1.y + 1.2, z: e1.z }
  for (let i = 0; i < 5; i++) battle.step(1 / 60, neutralInput({ aimPoint: aim }))
  battle.drainEvents()
  battle.step(1 / 60, neutralInput({ aimPoint: aim, fire: true }))
  const events: BattleEvent[] = battle.drainEvents()
  assert.ok(events.some((e) => e.type === 'shot' && e.shell === 'HE'))
  for (let i = 0; i < 30; i++) {
    battle.step(1 / 60, neutralInput({ aimPoint: aim }))
    const ev = battle.drainEvents()
    events.push(...ev)
    if (ev.filter((e) => e.type === 'armor').length >= 2) break
  }
  const armors = events.filter(
    (e): e is Extract<BattleEvent, { type: 'armor' }> => e.type === 'armor',
  )
  assert.ok(armors.length >= 2, `expected direct + splash armor events, got ${armors.length}`)
  const direct = armors.find((a) => a.targetId === e1.id)
  const splash = armors.find((a) => a.targetId === e2.id && a.outcome === 'heSplash')
  assert.ok(direct)
  assert.equal(direct.attackerId, player.id)
  assert.equal(direct.armorPart, 'hullSide')
  assert.ok(direct.outcome === 'penetrated' || direct.outcome === 'heSplash')
  assert.ok(splash)
  assert.equal(splash.attackerId, player.id)
  assert.equal(splash.blocked, 0)
  assert.equal(splash.armorPart, 'hullSide')
  assert.equal(splash.moduleHit, null)
  assert.equal(splash.destroyed, false)
  assert.ok(splash.damage > 0 && splash.damage <= Math.round(225 * 0.32))
  assert.equal(e2.hp, e2.maxHp - splash.damage)
  assert.equal(player.shotsHit, 1, 'splash does not add extra shotsHit')
  assert.equal(player.damageDealt, direct.damage + splash.damage)
  assert.equal(
    events.filter((e) => e.type === 'projectileHit').length,
    0,
    'tank hits do not emit projectileHit',
  )
})

/* ------------------------------------------------------------------ *
 * Spotting integration
 * ------------------------------------------------------------------ */

test('spotting reports spot events, keeps targets for 2.5s, records spotter and clears inBush', () => {
  const battle = new Battle({ playerVehicle: 't34_85', seed: 9 })
  stepUntilRunning(battle)
  const player = battle.player
  const enemy = battle.tanks.find((t) => t.team === 'enemy' && t.slot === 0) as TankState
  parkOtherTanks(battle, [player.id, enemy.id])
  placeTank(player, -150, 180, Math.PI)
  placeTank(enemy, -150, 140, 0)
  freeze(enemy)
  battle.drainEvents()

  // after the first 0.2s spotting tick both teams see each other
  advance(battle, 0.25)
  const events = battle.drainEvents()
  const spotTrue = events.filter(
    (e): e is Extract<BattleEvent, { type: 'spot' }> => e.type === 'spot',
  )
  assert.ok(spotTrue.some((e) => e.tankId === enemy.id && e.team === 'ally' && e.spotted === true))
  assert.ok(spotTrue.some((e) => e.tankId === player.id && e.team === 'enemy' && e.spotted === true))
  assert.equal(enemy.spottedByPlayer, true)
  assert.equal(enemy.isSpotted, false)
  assert.equal(player.isSpotted, true)
  assert.equal(battle.playerSpotted, true)
  assert.equal(battle.isSpotted(enemy.id), true)
  assert.equal(enemy.inBush, false)

  // spotterId is the nearest ally observer (the player; parked allies are far away)
  const spotter = (battle as unknown as { spotting: { spotterOf(id: number): number | null } }).spotting
  assert.equal(spotter.spotterOf(enemy.id), player.id)

  // move the enemy far out of range/LOS; spotting lingers for 2.5s
  placeTank(enemy, 0, -470, 0)
  advance(battle, 2.2)
  const lingerEvents = battle.drainEvents()
  assert.equal(enemy.spottedByPlayer, true)
  assert.equal(
    lingerEvents.some((e) => e.type === 'spot' && e.tankId === enemy.id && e.spotted === false),
    false,
  )

  advance(battle, 0.5)
  const lostEvents = battle.drainEvents()
  assert.equal(enemy.spottedByPlayer, false)
  assert.equal(battle.isSpotted(enemy.id), false)
  assert.ok(
    lostEvents.some((e) => e.type === 'spot' && e.tankId === enemy.id && e.team === 'ally' && e.spotted === false),
  )
  assert.ok(
    lostEvents.some((e) => e.type === 'spot' && e.tankId === player.id && e.team === 'enemy' && e.spotted === false),
  )
  assert.equal(player.isSpotted, false)
  assert.equal(battle.playerSpotted, false)
  assert.equal(spotter.spotterOf(enemy.id), null)
})

test('inBush flag and bush concealment in the spotting loop', () => {
  const battle = new Battle({ playerVehicle: 't34_85', seed: 10 })
  stepUntilRunning(battle)
  const player = battle.player
  const enemy = battle.tanks.find((t) => t.team === 'enemy' && t.slot === 0) as TankState
  parkOtherTanks(battle, [player.id, enemy.id])
  const bush = BUSHES.find((b) => b.kind === 'bush' && concealmentAt(b.x, b.z) >= 0.5)
  assert.ok(bush)
  placeTank(enemy, bush.x, bush.z, 0)
  placeTank(player, bush.x, bush.z + 35, Math.PI)
  freeze(enemy)
  battle.drainEvents()
  advance(battle, 0.25)
  const events = battle.drainEvents()
  assert.equal(enemy.inBush, true)
  assert.equal(concealmentAt(bush.x, bush.z) > 0.2, true)
  assert.ok(events.some((e) => e.type === 'spot' && e.tankId === enemy.id && e.spotted === true))
  assert.equal(enemy.spottedByPlayer, true)
})

test('assisted damage is credited to the player when an ally bot damages a target the player spotted', () => {
  const battle = new Battle({ playerVehicle: 't34_85', seed: 12 })
  stepUntilRunning(battle)
  const player = battle.player
  const enemy = battle.tanks.find((t) => t.team === 'enemy' && t.slot === 0) as TankState
  parkOtherTanks(battle, [player.id, enemy.id])
  placeTank(player, -150, 180, Math.PI)
  placeTank(enemy, -150, 140, 0)
  freeze(enemy)
  battle.drainEvents()
  advance(battle, 0.25)
  assert.equal(enemy.spottedByPlayer, true)
  battle.drainEvents()

  const allyBot = battle.tanks.find((t) => t.id === 0) as TankState
  assert.equal(allyBot.isPlayer, false)
  // HE shell from the north into the enemy's rear (rear armor 40 mm, HE pen 98 penetrates)
  const shell = shellSpec(VEHICLES.t34_85, 'HE')
  const proj = makeProjectile({
    id: 9201,
    ownerId: allyBot.id,
    team: 'ally',
    shell: 'HE',
    spec: shell,
    caliber: 85,
    x: enemy.x,
    y: enemy.y + 1.2,
    z: enemy.z - 12,
    vz: 300,
  })
  battle.projectiles.push(proj)
  const events: BattleEvent[] = []
  for (let i = 0; i < 10 && battle.projectiles.length > 0; i++) {
    battle.step(1 / 60, neutralInput())
    collectEvents(battle, events)
  }
  const armor = events.find(
    (e): e is Extract<BattleEvent, { type: 'armor' }> => e.type === 'armor',
  )
  assert.ok(armor)
  assert.equal(armor.attackerId, allyBot.id)
  assert.equal(armor.targetId, enemy.id)
  assert.equal(armor.shell, 'HE')
  assert.equal(armor.outcome, 'penetrated')
  assert.ok(armor.damage > 0)
  assert.equal(player.assisted, armor.damage)
  assert.equal(allyBot.damageDealt, armor.damage)
  assert.equal(allyBot.shotsHit, 1)
  assert.equal(player.damageDealt, 0)
  assert.equal(player.shotsHit, 0)
  assert.equal(enemy.hp, enemy.maxHp - armor.damage)
})

/* ------------------------------------------------------------------ *
 * aimRay
 * ------------------------------------------------------------------ */

test('aimRay reports terrain, obstacles, spotted tank armor parts and ignores unspotted tanks', () => {
  const battle = new Battle({ playerVehicle: 't34_85', seed: 13 })
  stepUntilRunning(battle)
  const player = battle.player
  const enemy = battle.tanks.find((t) => t.team === 'enemy' && t.slot === 0) as TankState
  parkOtherTanks(battle, [player.id, enemy.id])
  placeTank(player, -150, 180, Math.PI)
  placeTank(enemy, -150, 140, 0)
  freeze(enemy)

  // enemy is not spotted yet right after teleporting (before next 0.2s tick)
  const originFront = { x: -150, y: enemy.y + 2.0, z: enemy.z + 30 }
  const unspotted = battle.aimRay(originFront, { x: 0, y: 0, z: -1 }, 100, 'AP')
  assert.equal(unspotted.targetId, null)
  assert.equal(unspotted.targetPart, null)
  assert.equal(unspotted.penChance, null)

  // wait for spotting tick
  advance(battle, 0.25)
  assert.equal(enemy.spottedByPlayer, true)
  battle.drainEvents()

  // turret front from the front at turret height
  const ray = battle.aimRay(originFront, { x: 0, y: 0, z: -1 }, 100, 'AP')
  assert.equal(ray.targetId, enemy.id)
  assert.equal(ray.targetPart, 'turretFront')
  const expectedArmor = armorThickness(enemy.spec, 'turretFront')
  close(ray.effectiveArmor as number, expectedArmor, 1e-6)
  assert.equal(ray.penChance, 'high')
  assert.ok(ray.distance > 10 && ray.distance < 40)
  assert.ok(
    Math.abs(
      ray.distance -
        Math.hypot(
          ray.point.x - originFront.x,
          ray.point.y - originFront.y,
          ray.point.z - originFront.z,
        ),
    ) < 1e-6,
  )
  // HE thresholds use the same effective armor against HE penetration (98 vs 100 -> medium)
  const heRay = battle.aimRay(originFront, { x: 0, y: 0, z: -1 }, 100, 'HE')
  assert.equal(heRay.targetId, enemy.id)
  assert.equal(heRay.effectiveArmor, armorThickness(enemy.spec, 'turretFront'))
  assert.equal(heRay.penChance, 'medium')

  // hull side from the west (above the track zone; terrain there is lower than the ray)
  const sideRay = battle.aimRay(
    { x: enemy.x - 25, y: enemy.y + 1.2, z: enemy.z },
    { x: 1, y: 0, z: 0 },
    100,
    'AP',
  )
  assert.equal(sideRay.targetId, enemy.id)
  assert.equal(sideRay.targetPart, 'hullSide')
  close(sideRay.effectiveArmor as number, armorThickness(enemy.spec, 'hullSide'))
  assert.equal(sideRay.penChance, 'high')

  // low side hit becomes the track zone
  const trackRay = battle.aimRay(
    { x: enemy.x - 25, y: enemy.y + 0.4, z: enemy.z },
    { x: 1, y: 0, z: 0 },
    100,
    'AP',
  )
  assert.equal(trackRay.targetId, enemy.id)
  assert.equal(trackRay.targetPart, 'track')
  assert.equal(trackRay.penChance, 'high')

  // AP vs APCR normalization changes effective armor on an angled plate
  const angled = new Battle({ playerVehicle: 't34_85', seed: 14 })
  stepUntilRunning(angled)
  const angEnemy = angled.tanks.find((t) => t.team === 'enemy' && t.slot === 0) as TankState
  const angPlayer = angled.player
  parkOtherTanks(angled, [angPlayer.id, angEnemy.id])
  placeTank(angPlayer, -150, 180, Math.PI)
  placeTank(angEnemy, -150, 140, degToRad(35))
  freeze(angEnemy)
  advance(angled, 0.25)
  // oblique shot from the south against the 35°-rotated turret hits its side plate
  const origin = { x: angEnemy.x, y: angEnemy.y + 2.0, z: angEnemy.z + 30 }
  const dirAng = { x: 0, y: 0, z: -1 }
  const apRay = angled.aimRay(origin, dirAng, 100, 'AP')
  const apcrRay = angled.aimRay(origin, dirAng, 100, 'APCR')
  assert.equal(apRay.targetId, angEnemy.id)
  assert.equal(apRay.targetPart, 'turretSide')
  assert.ok((apRay.effectiveArmor as number) > armorThickness(angEnemy.spec, 'turretSide'))
  assert.ok(apcrRay.effectiveArmor !== null && apRay.effectiveArmor !== null)
  assert.ok(
    (apcrRay.effectiveArmor as number) > (apRay.effectiveArmor as number),
    'APCR has less normalization so angled armor is effectively thicker',
  )

  // terrain straight down
  const gx = -150
  const gz = 180
  const gy = groundHeightAt(gx, gz)
  const down = battle.aimRay({ x: gx, y: gy + 30, z: gz }, { x: 0, y: -1, z: 0 }, 200, 'AP')
  assert.equal(down.targetId, null)
  assert.equal(down.targetPart, null)
  assert.equal(down.effectiveArmor, null)
  assert.equal(down.penChance, null)
  close(down.distance, 30, 0.5)
  close(down.point.y, gy, 0.2)

  // obstacle (church) stops the ray before the ground
  const church = { x: -345, z: -80, yaw: 0.1 }
  const ax = Math.sin(church.yaw)
  const az = Math.cos(church.yaw)
  const ox = church.x + ax * 22
  const oz = church.z + az * 22
  const oy = groundHeightAt(ox, oz) + 2
  const obs = battle.aimRay(
    { x: ox, y: oy, z: oz },
    { x: -ax, y: 0, z: -az },
    100,
    'AP',
  )
  assert.equal(obs.targetId, null)
  assert.equal(obs.targetPart, null)
  assert.ok(obs.distance < 15, `church hit distance ${obs.distance}`)
  assert.ok(obs.point.y > groundHeightAt(obs.point.x, obs.point.z))
})

/* ------------------------------------------------------------------ *
 * Capture, win conditions and results
 * ------------------------------------------------------------------ */

test('capture victory completes after 40s, emits capture events and builds a valid result', () => {
  const battle = new Battle({ playerVehicle: 't34_85', seed: 42 })
  stepUntilRunning(battle)
  const player = battle.player
  parkOtherTanks(battle, [player.id])
  placeTank(player, BASES.enemy.x, BASES.enemy.z, Math.PI)
  battle.drainEvents()

  const captureEvents: Array<Extract<BattleEvent, { type: 'capture' }>> = []
  let steps = 0
  while (battle.phase === 'running' && steps < 4000) {
    battle.step(1 / 60, neutralInput())
    steps++
    for (const e of battle.drainEvents()) {
      if (e.type === 'capture') captureEvents.push(e)
    }
  }
  assert.equal(battle.phase, 'ended')
  assert.ok(battle.result)
  assert.equal(battle.result.result, 'victory')
  assert.equal(battle.result.reason, 'capture')
  close(battle.capture.ally, 1)
  close(battle.result.duration, 40, 0.2)
  assert.ok(captureEvents.length > 20, `capture events ${captureEvents.length}`)
  assert.ok(captureEvents.every((e) => e.team === 'ally' && e.disputed === false))
  assert.ok(captureEvents.some((e) => e.progress === 1))
  for (let i = 1; i < captureEvents.length; i++) {
    assert.ok(captureEvents[i].progress >= captureEvents[i - 1].progress - 1e-9)
  }

  const res = battle.result
  assert.equal(res.rows.length, 14)
  assert.equal(res.rows.filter((r) => r.team === 'ally').length, 7)
  assert.equal(res.rows.filter((r) => r.team === 'enemy').length, 7)
  for (const team of ['ally', 'enemy'] as const) {
    const rows = res.rows.filter((r) => r.team === team)
    for (let i = 1; i < rows.length; i++) {
      assert.ok(rows[i - 1].score >= rows[i].score, 'rows sorted by score within team')
    }
  }
  const prow = res.rows.find((r) => r.isPlayer)
  assert.ok(prow)
  assert.equal(prow.tankId, player.id)
  assert.equal(prow.vehicle, 't34_85')
  assert.equal(prow.cls, 'medium')
  assert.equal(prow.alive, true)
  assert.equal(prow.score, 100)
  assert.equal(res.player.tankId, player.id)
  assert.equal(res.player.vehicle, 't34_85')
  assert.equal(res.player.name, '指挥官')
  assert.equal(res.player.survived, true)
  assert.equal(res.player.hpLeft, player.hp)
  assert.equal(res.player.maxHp, player.maxHp)
  assert.equal(res.player.xp, 300)
  assert.equal(res.player.credits, 800)
})

test('timeout yields draw / victory / defeat based on surviving HP fractions', () => {
  // draw: both at full HP
  {
    const b = new Battle({ playerVehicle: 't34_85', seed: 20, timeLimit: 0.04 })
    stepUntilRunning(b)
    b.step(0.05, neutralInput())
    assert.equal(b.phase, 'ended')
    assert.ok(b.result)
    assert.equal(b.result.result, 'draw')
    assert.equal(b.result.reason, 'timeout')
    assert.equal(b.result.player.xp, 80)
    assert.equal(b.result.player.credits, 300)
    close(b.result.duration, 0.05)
  }
  // victory: enemy damaged
  {
    const b = new Battle({ playerVehicle: 't34_85', seed: 21, timeLimit: 0.04 })
    stepUntilRunning(b)
    const enemy = b.tanks.find((t) => t.team === 'enemy') as TankState
    enemy.hp = enemy.maxHp * 0.5
    b.step(0.05, neutralInput())
    assert.ok(b.result)
    assert.equal(b.result.result, 'victory')
    assert.equal(b.result.reason, 'timeout')
    assert.equal(b.result.player.xp, 300)
    assert.equal(b.result.player.credits, 800)
  }
  // defeat: ally damaged
  {
    const b = new Battle({ playerVehicle: 't34_85', seed: 22, timeLimit: 0.04 })
    stepUntilRunning(b)
    const ally = b.tanks.find((t) => t.team === 'ally' && !t.isPlayer) as TankState
    ally.hp = ally.maxHp * 0.5
    b.step(0.05, neutralInput())
    assert.ok(b.result)
    assert.equal(b.result.result, 'defeat')
    assert.equal(b.result.reason, 'timeout')
    assert.equal(b.result.player.xp, 80)
    assert.equal(b.result.player.credits, 300)
  }
})

test('elimination, player xp/credits stats, score rows, battleEnd event and frozen ended phase', () => {
  const battle = new Battle({ playerVehicle: 'is2', seed: 23 })
  stepUntilRunning(battle)
  const p = battle.player
  p.damageDealt = 1000
  p.kills = 2
  p.damageBlocked = 500
  p.assisted = 200
  p.shotsFired = 6
  p.shotsHit = 5
  p.pens = 4
  p.hp = 1000
  for (const t of battle.tanks) {
    if (t.team === 'enemy') {
      t.alive = false
      t.hp = 0
      t.deathTime = 1
    }
  }
  battle.drainEvents()
  battle.step(1 / 60, neutralInput())
  assert.equal(battle.phase, 'ended')
  const events = battle.drainEvents()
  const endEvents = events.filter(
    (e): e is Extract<BattleEvent, { type: 'battleEnd' }> => e.type === 'battleEnd',
  )
  assert.equal(endEvents.length, 1)
  assert.equal(endEvents[0].result, 'victory')
  assert.equal(endEvents[0].reason, 'elimination')
  const result = battle.result
  assert.ok(result)
  assert.equal(result.result, 'victory')
  assert.equal(result.reason, 'elimination')
  assert.equal(result.player.damage, 1000)
  assert.equal(result.player.kills, 2)
  assert.equal(result.player.blocked, 500)
  assert.equal(result.player.assisted, 200)
  assert.equal(result.player.shots, 6)
  assert.equal(result.player.hits, 5)
  assert.equal(result.player.penetrations, 4)
  assert.equal(result.player.survived, true)
  assert.equal(result.player.hpLeft, 1000)
  assert.equal(result.player.vehicle, 'is2')
  assert.equal(result.player.xp, Math.round(1000 * 0.4 + 2 * 120 + 500 * 0.15 + 200 * 0.5 + 300))
  assert.equal(result.player.credits, Math.round(1000 * 0.6 + 2 * 80 + 800))
  assert.equal(result.rows.length, 14)
  const prow = result.rows.find((r) => r.isPlayer)
  assert.ok(prow)
  assert.equal(prow.score, 1000 + 2 * 150 + 500 * 0.3 + 200 * 0.5 + 100)
  assert.equal(prow.damage, 1000)
  assert.equal(prow.kills, 2)
  assert.equal(prow.blocked, 500)
  assert.equal(prow.alive, true)
  // enemies are all dead in rows
  for (const r of result.rows.filter((x) => x.team === 'enemy')) {
    assert.equal(r.alive, false)
    assert.equal(r.hp, 0)
  }
  // ally rows sorted by score desc
  const allyRows = result.rows.filter((r) => r.team === 'ally')
  for (let i = 1; i < allyRows.length; i++) {
    assert.ok(allyRows[i - 1].score >= allyRows[i].score)
  }
  assert.equal(allyRows[0].tankId, p.id)

  // once ended, stepping freezes time and state and emits no more events
  const tSnapshot = battle.time
  const px = p.x
  const pz = p.z
  const resultRef = battle.result
  battle.step(0.05, neutralInput({ throttle: 1, fire: true }))
  assert.equal(battle.time, tSnapshot)
  assert.equal(battle.phase, 'ended')
  assert.equal(p.x, px)
  assert.equal(p.z, pz)
  assert.equal(battle.drainEvents().length, 0)
  assert.equal(battle.result, resultRef)
})

/* ------------------------------------------------------------------ *
 * AI auto-repair of broken tracks
 * ------------------------------------------------------------------ */

test('AI bot repairs a broken track after ~2.5s when it has repair charges', () => {
  const battle = new Battle({ playerVehicle: 't34_85', seed: 30 })
  stepUntilRunning(battle)
  const bot = battle.tanks.find((t) => t.team === 'enemy' && t.slot === 0) as TankState
  parkOtherTanks(battle, [bot.id])
  placeTank(bot, -150, 140, 0)
  bot.modules.track = true
  bot.repairCharges = 2
  bot.repairCooldown = 0
  battle.drainEvents()
  advance(battle, 2.4)
  const early = battle.drainEvents()
  assert.equal(bot.modules.track, true, 'still broken before 2.5s')
  assert.equal(early.filter((e) => e.type === 'module' && e.tankId === bot.id).length, 0)
  advance(battle, 0.25)
  const ev = battle.drainEvents()
  assert.equal(bot.modules.track, false)
  assert.equal(bot.repairCharges, 1)
  assert.ok(bot.repairCooldown > 35 && bot.repairCooldown <= 40)
  assert.ok(
    ev.some((e) => e.type === 'module' && e.tankId === bot.id && e.module === 'track' && e.damaged === false),
  )
})
