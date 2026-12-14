import { test } from 'node:test'
import assert from 'node:assert/strict'
import { BATTLE_TIME_LIMIT } from '../src/config.ts'
import { VEHICLES } from '../src/data/tanks.ts'
import type { VehicleId } from '../src/data/tanks.ts'
import type { BattleEvent, TankState } from '../src/types.ts'
import { Battle } from '../src/sim/battle.ts'
import { neutralInput } from './sim-helpers.ts'

const TEAM_SET = new Set(['ally', 'enemy'])
const SHELL_SET = new Set(['AP', 'APCR', 'HE'])
const OUTCOME_SET = new Set(['penetrated', 'nonPenetrated', 'ricochet', 'tracked', 'heSplash'])
const PART_SET = new Set([
  'hullFront',
  'hullSide',
  'hullRear',
  'hullTop',
  'turretFront',
  'turretSide',
  'turretRear',
  'turretTop',
  'track',
])
const MODULE_SET = new Set(['engine', 'track', 'gun', 'ammo', 'optics'])
const VEHICLE_SET = new Set(Object.keys(VEHICLES))

function finite(...xs: number[]): boolean {
  return xs.every((x) => Number.isFinite(x))
}

function assertFiniteTank(t: TankState): void {
  const nums = [
    t.x,
    t.y,
    t.z,
    t.yaw,
    t.turretYaw,
    t.gunPitch,
    t.speed,
    t.yawRate,
    t.hp,
    t.maxHp,
    t.reload,
    t.reloadTotal,
    t.dispersion,
    t.repairCooldown,
    t.repairCharges,
    t.lastFireTime,
    t.lastHitTime,
    t.kills,
    t.damageDealt,
    t.damageBlocked,
    t.assisted,
    t.shotsFired,
    t.shotsHit,
    t.pens,
  ]
  assert.ok(nums.every((n) => Number.isFinite(n)), `non-finite value on tank ${t.id} (${t.name})`)
  assert.ok(t.hp >= 0 && t.hp <= t.maxHp, `hp out of range on tank ${t.id}`)
  assert.ok(t.ammo.AP >= 0 && t.ammo.APCR >= 0 && t.ammo.HE >= 0, 'negative ammo')
  assert.ok(
    Number.isInteger(t.ammo.AP) && Number.isInteger(t.ammo.APCR) && Number.isInteger(t.ammo.HE),
    'fractional ammo',
  )
  assert.ok(t.reload >= 0)
  assert.ok(t.repairCharges >= 0 && t.repairCharges <= 2)
  assert.ok(t.dispersion > 0 && t.dispersion < 1)
  assert.ok(t.yaw > -Math.PI * 1.01 && t.yaw <= Math.PI + 1e-6)
  assert.ok(finite(t.x, t.y, t.z, t.yaw, t.turretYaw, t.gunPitch, t.speed))
}

function validateEvent(ev: BattleEvent, tankIds: Set<number>): void {
  switch (ev.type) {
    case 'battleStart':
      return
    case 'shot':
      assert.ok(tankIds.has(ev.tankId), 'shot tank id')
      assert.ok(TEAM_SET.has(ev.team))
      assert.equal(typeof ev.isPlayer, 'boolean')
      assert.equal(typeof ev.name, 'string')
      assert.ok(finite(ev.x, ev.y, ev.z, ev.dx, ev.dy, ev.dz))
      assert.ok(Math.abs(Math.hypot(ev.dx, ev.dy, ev.dz) - 1) < 1e-6, 'shot direction unit')
      assert.ok(SHELL_SET.has(ev.shell))
      assert.ok(ev.caliber > 0 && finite(ev.caliber))
      return
    case 'projectileHit':
      assert.ok(ev.projectileId > 0)
      assert.ok(tankIds.has(ev.ownerId))
      assert.ok(TEAM_SET.has(ev.team))
      assert.ok(finite(ev.x, ev.y, ev.z, ev.nx, ev.ny, ev.nz, ev.speed))
      assert.ok(Math.abs(Math.hypot(ev.nx, ev.ny, ev.nz) - 1) < 1e-4, 'hit normal unit')
      assert.ok(['terrain', 'water', 'obstacle', 'armor'].includes(ev.kind))
      assert.ok(SHELL_SET.has(ev.shell))
      assert.ok(ev.caliber > 0)
      assert.ok(ev.speed >= 0)
      return
    case 'armor':
      assert.ok(tankIds.has(ev.attackerId), 'armor attacker id')
      assert.ok(tankIds.has(ev.targetId), 'armor target id')
      assert.equal(typeof ev.attackerName, 'string')
      assert.equal(typeof ev.targetName, 'string')
      assert.equal(typeof ev.attackerIsPlayer, 'boolean')
      assert.equal(typeof ev.targetIsPlayer, 'boolean')
      assert.ok(SHELL_SET.has(ev.shell))
      assert.ok(OUTCOME_SET.has(ev.outcome))
      assert.ok(finite(ev.damage) && ev.damage >= 0)
      assert.ok(finite(ev.blocked) && ev.blocked >= 0)
      assert.ok(finite(ev.x, ev.y, ev.z, ev.nx, ev.ny, ev.nz))
      assert.ok(Math.abs(Math.hypot(ev.nx, ev.ny, ev.nz) - 1) < 1e-4, 'armor normal unit')
      assert.ok(PART_SET.has(ev.armorPart))
      assert.ok(finite(ev.effectiveArmor) && ev.effectiveArmor >= 0)
      assert.ok(ev.moduleHit === null || MODULE_SET.has(ev.moduleHit))
      assert.equal(typeof ev.destroyed, 'boolean')
      assert.ok(finite(ev.targetHp) && ev.targetHp >= 0 && ev.targetHp <= ev.targetMaxHp)
      assert.ok(ev.targetMaxHp > 0)
      assert.equal(ev.destroyed, ev.targetHp === 0, 'destroyed flag matches hp')
      if (ev.outcome === 'penetrated') {
        assert.ok(ev.damage > 0)
        assert.equal(ev.blocked, 0)
      } else if (ev.outcome === 'heSplash') {
        assert.equal(ev.blocked, 0)
      } else {
        assert.equal(ev.damage, 0)
        assert.ok(ev.blocked > 0)
      }
      return
    case 'tankDestroyed':
      assert.ok(tankIds.has(ev.tankId))
      assert.ok(ev.attackerId === null || tankIds.has(ev.attackerId))
      assert.equal(typeof ev.attackerName, 'string')
      assert.equal(typeof ev.name, 'string')
      assert.ok(TEAM_SET.has(ev.team))
      assert.ok(VEHICLE_SET.has(ev.vehicle))
      assert.equal(typeof ev.isPlayer, 'boolean')
      assert.ok(finite(ev.x, ev.y, ev.z))
      assert.equal(typeof ev.byPlayer, 'boolean')
      return
    case 'spot':
      assert.ok(tankIds.has(ev.tankId))
      assert.ok(TEAM_SET.has(ev.team))
      assert.equal(typeof ev.spotted, 'boolean')
      return
    case 'module':
      assert.ok(tankIds.has(ev.tankId))
      assert.ok(MODULE_SET.has(ev.module))
      assert.equal(typeof ev.damaged, 'boolean')
      return
    case 'capture':
      assert.ok(TEAM_SET.has(ev.team))
      assert.ok(finite(ev.progress) && ev.progress >= 0 && ev.progress <= 1)
      assert.equal(typeof ev.disputed, 'boolean')
      return
    case 'battleEnd':
      assert.ok(['victory', 'defeat', 'draw'].includes(ev.result))
      assert.ok(['elimination', 'capture', 'timeout'].includes(ev.reason))
      return
  }
}

function snapshotBattle(b: Battle) {
  return {
    time: b.time,
    phase: b.phase,
    countdown: b.countdown,
    capture: { ...b.capture },
    playerSpotted: b.playerSpotted,
    result: b.result,
    projectiles: b.projectiles.map((p) => ({ ...p, spec: { ...p.spec } })),
    tanks: b.tanks.map((t) => ({
      id: t.id,
      alive: t.alive,
      deathTime: t.deathTime,
      x: t.x,
      y: t.y,
      z: t.z,
      yaw: t.yaw,
      turretYaw: t.turretYaw,
      gunPitch: t.gunPitch,
      speed: t.speed,
      yawRate: t.yawRate,
      hp: t.hp,
      maxHp: t.maxHp,
      reload: t.reload,
      reloadTotal: t.reloadTotal,
      shell: t.shell,
      ammo: { ...t.ammo },
      dispersion: t.dispersion,
      modules: { ...t.modules },
      repairCooldown: t.repairCooldown,
      repairCharges: t.repairCharges,
      spottedByPlayer: t.spottedByPlayer,
      isSpotted: t.isSpotted,
      inBush: t.inBush,
      lastFireTime: t.lastFireTime,
      lastHitTime: t.lastHitTime,
      kills: t.kills,
      damageDealt: t.damageDealt,
      damageBlocked: t.damageBlocked,
      assisted: t.assisted,
      shotsFired: t.shotsFired,
      shotsHit: t.shotsHit,
      pens: t.pens,
    })),
  }
}

/* ------------------------------------------------------------------ *
 * Headless 120s battle + performance
 * ------------------------------------------------------------------ */

test('120s headless AI battle: finite state, both teams fight, valid events and fast steps', (t) => {
  const playerVehicle: VehicleId = 't34_85'
  const battle = new Battle({ playerVehicle, seed: 20261214 })
  assert.equal(battle.timeLimit, BATTLE_TIME_LIMIT)
  const input = neutralInput()
  const tankIds = new Set(battle.tanks.map((x) => x.id))
  const initial = battle.tanks.map((x) => ({ id: x.id, x: x.x, z: x.z, ammo: { ...x.ammo } }))
  const spawnById = new Map(initial.map((i) => [i.id, i]))

  let stepMs = 0
  let totalMs = 0
  let steps = 0
  const shotsByTeam = { ally: 0, enemy: 0 }
  const shotsByTank = new Map<number, number>()
  const damageByTeam = { ally: 0, enemy: 0 }
  const damageByAttacker = new Map<number, number>()
  const killsByTeam = { ally: 0, enemy: 0 }
  let destroyedEvents = 0
  let modulesDamaged = 0
  let spots = 0
  let captures = 0

  const wallStart = performance.now()
  while (battle.time < 120 && battle.phase !== 'ended') {
    const s0 = performance.now()
    battle.step(1 / 60, input)
    stepMs += performance.now() - s0
    steps++
    const events = battle.drainEvents()
    for (const ev of events) {
      validateEvent(ev, tankIds)
      switch (ev.type) {
        case 'shot':
          shotsByTeam[ev.team]++
          shotsByTank.set(ev.tankId, (shotsByTank.get(ev.tankId) ?? 0) + 1)
          break
        case 'armor':
          damageByAttacker.set(ev.attackerId, (damageByAttacker.get(ev.attackerId) ?? 0) + ev.damage)
          if (ev.attackerId < 7) damageByTeam.ally += ev.damage
          else damageByTeam.enemy += ev.damage
          break
        case 'tankDestroyed':
          destroyedEvents++
          if (ev.team === 'enemy') killsByTeam.ally++
          else killsByTeam.enemy++
          break
        case 'module':
          if (ev.damaged) modulesDamaged++
          break
        case 'spot':
          spots++
          break
        case 'capture':
          captures++
          break
        default:
          break
      }
    }
    if (steps % 30 === 0) {
      for (const tank of battle.tanks) assertFiniteTank(tank)
      for (const p of battle.projectiles) {
        assert.ok(finite(p.x, p.y, p.z, p.vx, p.vy, p.vz, p.distance), 'non-finite projectile')
      }
    }
  }
  totalMs = performance.now() - wallStart
  assert.ok(steps > 6000, `expected ~7200 steps, got ${steps}`)

  for (const tank of battle.tanks) {
    assertFiniteTank(tank)
    assert.equal(tank.shotsFired, shotsByTank.get(tank.id) ?? 0, `shot count mismatch tank ${tank.id}`)
    assert.equal(
      tank.damageDealt,
      damageByAttacker.get(tank.id) ?? 0,
      `damage mismatch tank ${tank.id}`,
    )
    assert.ok(tank.shotsHit <= tank.shotsFired)
    assert.ok(tank.pens <= tank.shotsHit)
    const startAmmo = spawnById.get(tank.id)
    assert.ok(startAmmo)
    const used = startAmmo.ammo.AP - tank.ammo.AP + (startAmmo.ammo.APCR - tank.ammo.APCR) + (startAmmo.ammo.HE - tank.ammo.HE)
    assert.equal(used, tank.shotsFired, 'ammo used matches shots fired')
    assert.ok(tank.ammo.AP <= startAmmo.ammo.AP)
    // movement: bots drive away from their spawns
    const moved = Math.hypot(tank.x - startAmmo.x, tank.z - startAmmo.z)
    if (!tank.isPlayer) assert.ok(moved > 30, `bot ${tank.id} barely moved (${moved})`)
  }

  // both teams fired, dealt damage and scored kills within 120s
  assert.ok(shotsByTeam.ally > 0, 'ally team fired')
  assert.ok(shotsByTeam.enemy > 0, 'enemy team fired')
  assert.ok(damageByTeam.ally > 0, 'ally team dealt damage')
  assert.ok(damageByTeam.enemy > 0, 'enemy team dealt damage')
  assert.ok(killsByTeam.ally > 0, 'ally team scored a kill')
  assert.ok(killsByTeam.enemy > 0, 'enemy team scored a kill')
  assert.equal(killsByTeam.ally + killsByTeam.enemy, destroyedEvents)
  assert.equal(destroyedEvents, battle.tanks.reduce((s, x) => s + x.kills, 0))
  assert.ok(modulesDamaged > 0, 'module damage occurred')
  assert.ok(spots > 0, 'spot events occurred')
  assert.ok(captures >= 0)
  assert.ok(battle.tanks.filter((x) => x.team === 'ally' && x.alive).length >= 1)
  assert.ok(battle.tanks.filter((x) => x.team === 'enemy' && x.alive).length >= 1)

  // all tanks that died have hp 0; all alive tanks have hp > 0
  for (const tank of battle.tanks) {
    if (tank.alive) assert.ok(tank.hp > 0)
    else assert.ok(tank.hp === 0 && tank.deathTime >= 0)
  }

  // performance: average step well below 2 ms and whole 120s sim far below 15 s
  const avgStep = stepMs / steps
  t.diagnostic(
    `120s sim: steps=${steps} total=${totalMs.toFixed(1)}ms step=${stepMs.toFixed(1)}ms avgStep=${avgStep.toFixed(3)}ms shots=${shotsByTeam.ally}/${shotsByTeam.enemy} dmg=${damageByTeam.ally}/${damageByTeam.enemy} kills=${killsByTeam.ally}/${killsByTeam.enemy}`,
  )
  assert.ok(avgStep < 2, `average step ${avgStep.toFixed(3)}ms should be < 2ms`)
  assert.ok(totalMs < 15000, `120s simulation took ${totalMs.toFixed(0)}ms (should be far below 15s)`)

  // if the battle ended early, the result must still be structurally valid
  if (battle.result) {
    assert.equal(battle.result.rows.length, 14)
    assert.ok(['victory', 'defeat', 'draw'].includes(battle.result.result))
    assert.ok(['elimination', 'capture', 'timeout'].includes(battle.result.reason))
  }
})

test('simulation is deterministic for the same seed (events and final state identical)', () => {
  const run = () => {
    const battle = new Battle({ playerVehicle: 't34_85', seed: 20261214, timeLimit: 600 })
    const input = neutralInput()
    const events: BattleEvent[] = []
    for (let i = 0; i < 60 * 120 && battle.phase !== 'ended'; i++) {
      battle.step(1 / 60, input)
      events.push(...battle.drainEvents())
    }
    return { events, snap: snapshotBattle(battle) }
  }
  const a = run()
  const b = run()
  assert.equal(a.events.length, b.events.length)
  assert.deepEqual(a.events, b.events)
  assert.deepEqual(a.snap, b.snap)
  assert.ok(a.events.length > 100, 'simulation generated a meaningful event stream')
})

/* ------------------------------------------------------------------ *
 * AI-side sanity: all selectable vehicles init cleanly and bots leave spawns
 * ------------------------------------------------------------------ */

test('every playable vehicle starts a battle with the correct player tank', () => {
  for (const vehicle of ['t34_85', 'is2', 'su100'] as VehicleId[]) {
    const battle = new Battle({ playerVehicle: vehicle, seed: 3, timeLimit: 42 })
    assert.equal(battle.player.spec.id, vehicle)
    assert.equal(battle.player.slot, 3)
    assert.equal(battle.timeLimit, 42)
    assert.equal(battle.tanks.length, 14)
    // finish countdown and take one running step
    const input = neutralInput()
    for (let i = 0; i < 100 && battle.phase === 'countdown'; i++) battle.step(0.05, input)
    assert.equal(battle.phase, 'running')
    battle.step(1 / 60, input)
    assert.ok(battle.time > 0)
    assert.ok(Number.isFinite(battle.player.x))
  }
})

test('AI bots path across the map and do not stay idle at spawn', () => {
  const battle = new Battle({ playerVehicle: 't34_85', seed: 31 })
  const input = neutralInput()
  for (let i = 0; i < 100 && battle.phase === 'countdown'; i++) battle.step(0.05, input)
  const start = battle.tanks.map((t) => ({ id: t.id, x: t.x, z: t.z }))
  assert.equal(battle.phase, 'running')
  // 15 seconds is plenty for bots to leave the spawn plateau
  for (let i = 0; i < 60 * 15 && battle.phase === 'running'; i++) {
    battle.step(1 / 60, input)
    battle.drainEvents()
  }
  for (const t of battle.tanks) {
    if (t.isPlayer) continue
    const s = start.find((p) => p.id === t.id)
    assert.ok(s)
    const dist = Math.hypot(t.x - s.x, t.z - s.z)
    assert.ok(dist > 40, `bot ${t.id} (${t.name}) only moved ${dist.toFixed(1)}m in 15s`)
    assert.ok(t.reload >= 0)
  }
})
