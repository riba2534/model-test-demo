import { clamp } from '../config.ts'
import type { Team } from '../config.ts'
import { shellSpec } from '../data/tanks.ts'
import type { ShellType, TankClass, TankState, Vec3 } from '../types.ts'
import { BASES } from '../world/mapLayout.ts'
import { lineOfSight } from '../world/collision.ts'
import { isOnBridge } from '../world/heightfield.ts'
import { barrelDirection, muzzleWorldPosition, wrapPi } from './geometry.ts'
import { findPath, resolveWalkablePoint, type NavPoint } from './nav.ts'
import type { SpottingSystem } from './spotting.ts'
import { AI, TANK_REPAIR_DELAY } from './tuning.ts'

export interface TankCommand {
  throttle: number
  steer: number
  handbrake: boolean
  aimPoint: Vec3 | null
  fire: boolean
  useRepair: boolean
  selectShell: ShellType | null
}

type Lane = 'west' | 'center' | 'east'

const LANE_POINTS_RAW: Record<Team, Record<Lane, NavPoint>> = {
  ally: {
    west: { x: -272, z: -95 },
    center: { x: 0, z: -90 },
    east: { x: 255, z: -115 },
  },
  enemy: {
    west: { x: -272, z: 95 },
    center: { x: 0, z: 90 },
    east: { x: 255, z: 115 },
  },
}

const TD_HOLDS_RAW: Record<Team, Record<'west' | 'east', NavPoint>> = {
  ally: {
    west: { x: -20, z: 125 },
    east: { x: 30, z: 130 },
  },
  enemy: {
    west: { x: -170, z: -155 },
    east: { x: 245, z: -170 },
  },
}

interface BotBrain {
  tankId: number
  team: Team
  cls: TankClass
  lane: Lane
  lanePoint: NavPoint
  holdPoint: NavPoint | null
  stage: number
  atHold: boolean
  defending: boolean
  path: NavPoint[]
  pathIdx: number
  objective: NavPoint | null
  repathCooldown: number
  targetId: number | null
  hadTarget: boolean
  searching: boolean
  lostTimer: number
  targetCheckTimer: number
  aimPoint: Vec3 | null
  lastAimPoint: Vec3 | null
  aimError: { x: number; y: number; z: number } | null
  stuckTimer: number
  reverseTimer: number
  reverseSteer: number
  trackTimer: number
  shellRolled: boolean
}

function forwardAimPoint(tank: TankState): Vec3 {
  return {
    x: tank.x + Math.sin(tank.yaw) * 80,
    y: tank.y + 1.6,
    z: tank.z + Math.cos(tank.yaw) * 80,
  }
}

function steerToward(tank: TankState, worldYaw: number): number {
  const yawErr = wrapPi(worldYaw - tank.yaw)
  if (Math.abs(yawErr) < 0.015) return 0
  return clamp(-yawErr * 2.2, -1, 1)
}

/** Bot AI manager: pathing, target selection, lead aiming, firing, repairs and team tasks. */
export class AIManager {
  private readonly rng: () => number
  private readonly tanks: TankState[]
  private readonly tankById = new Map<number, TankState>()
  private readonly brains: BotBrain[] = []
  private readonly brainByTank = new Map<number, BotBrain>()
  private readonly defenders: Record<Team, number[]> = { ally: [], enemy: [] }
  private readonly noSpotTime: Record<Team, number> = { ally: 0, enemy: 0 }
  private readonly commands = new Map<number, TankCommand>()

  constructor(tanks: TankState[], rng: () => number) {
    this.rng = rng
    this.tanks = tanks
    for (const t of tanks) this.tankById.set(t.id, t)

    const counters: Record<Team, { medium: number; td: number }> = {
      ally: { medium: 0, td: 0 },
      enemy: { medium: 0, td: 0 },
    }
    for (const t of tanks) {
      if (t.isPlayer) continue
      const cls = t.spec.cls
      let lane: Lane
      let holdPoint: NavPoint | null = null
      if (cls === 'heavy') {
        lane = 'center'
      } else if (cls === 'medium') {
        const idx = counters[t.team].medium++
        const mediumLanes: Lane[] = ['west', 'east', 'center']
        lane = mediumLanes[idx % 3]
      } else {
        const idx = counters[t.team].td++
        const side: 'west' | 'east' = idx % 2 === 0 ? 'west' : 'east'
        lane = side
        const rawHold = TD_HOLDS_RAW[t.team][side]
        holdPoint = resolveWalkablePoint(rawHold.x, rawHold.z) ?? rawHold
      }
      const rawLane = LANE_POINTS_RAW[t.team][lane]
      const lanePoint = resolveWalkablePoint(rawLane.x, rawLane.z) ?? rawLane
      const brain: BotBrain = {
        tankId: t.id,
        team: t.team,
        cls,
        lane,
        lanePoint,
        holdPoint,
        stage: 0,
        atHold: false,
        defending: false,
        path: [],
        pathIdx: 0,
        objective: null,
        repathCooldown: 0,
        targetId: null,
        hadTarget: false,
        searching: false,
        lostTimer: 0,
        targetCheckTimer: (t.id % 5) * 0.05,
        aimPoint: null,
        lastAimPoint: null,
        aimError: null,
        stuckTimer: 0,
        reverseTimer: 0,
        reverseSteer: 0,
        trackTimer: 0,
        shellRolled: false,
      }
      this.brains.push(brain)
      this.brainByTank.set(t.id, brain)
    }
  }

  update(dt: number, time: number, spotting: SpottingSystem): Map<number, TankCommand> {
    this.commands.clear()
    this.updateDefense(dt, spotting)

    for (const brain of this.brains) {
      const tank = this.tankById.get(brain.tankId)
      if (!tank) continue
      const cmd: TankCommand = {
        throttle: 0,
        steer: 0,
        handbrake: false,
        aimPoint: null,
        fire: false,
        useRepair: false,
        selectShell: null,
      }
      this.commands.set(tank.id, cmd)
      if (!tank.alive) continue

      // --- track damage auto-repair ---
      if (tank.modules.track && tank.repairCharges > 0) {
        if (tank.repairCooldown <= 0) {
          brain.trackTimer += dt
          if (brain.trackTimer >= TANK_REPAIR_DELAY) {
            brain.trackTimer = 0
            cmd.useRepair = true
          }
        } else {
          brain.trackTimer = Math.min(brain.trackTimer + dt, TANK_REPAIR_DELAY)
        }
      } else {
        brain.trackTimer = 0
      }

      // --- periodic target acquisition ---
      brain.targetCheckTimer -= dt
      if (brain.targetCheckTimer <= 0) {
        brain.targetCheckTimer = AI.targetCheckInterval
        this.refreshTarget(brain, tank, spotting)
      }

      let target = brain.targetId !== null ? this.tankById.get(brain.targetId) ?? null : null
      if (target && (!target.alive || !spotting.isSpottedByTeam(target.id, tank.team))) {
        brain.lastAimPoint = brain.aimPoint ?? brain.lastAimPoint
        brain.targetId = null
        target = null
        if (!brain.searching && brain.hadTarget) {
          brain.searching = true
          brain.lostTimer = 0
        }
      }
      if (brain.targetId === null && brain.searching) {
        brain.lostTimer += dt
        if (brain.lostTimer >= AI.targetLostHold) {
          brain.searching = false
          brain.hadTarget = false
          brain.lostTimer = 0
        }
      }

      let throttle = 0
      let steer = 0
      let fire = false
      let aimPoint: Vec3 | null = null

      if (target) {
        const distToTarget = Math.hypot(target.x - tank.x, target.z - tank.z)
        if (!brain.aimError) {
          const dist = distToTarget
          const distFactor = clamp(dist / 350, 0, 1)
          const moveFactor = clamp((Math.abs(target.speed) + Math.abs(tank.speed) * 0.5) / 12, 0, 1)
          const factor = clamp(distFactor * 0.55 + moveFactor * 0.45, 0, 1)
          const radius = AI.aimErrorMin + (AI.aimErrorMax - AI.aimErrorMin) * factor
          const ang = this.rng() * Math.PI * 2
          const r = radius * (0.45 + 0.55 * Math.sqrt(this.rng()))
          brain.aimError = {
            x: Math.cos(ang) * r,
            y: (this.rng() * 2 - 1) * radius * 0.3,
            z: Math.sin(ang) * r,
          }
        }
        const muzzle = muzzleWorldPosition(tank)
        const targetPoint = { x: target.x, y: target.y + 1.25, z: target.z }
        const dist3 = Math.hypot(
          targetPoint.x - muzzle.x,
          targetPoint.y - muzzle.y,
          targetPoint.z - muzzle.z,
        )
        const flight = dist3 / Math.max(shellSpec(tank.spec, 'AP').velocity, 1)
        const tvx = Math.sin(target.yaw) * target.speed * flight
        const tvz = Math.cos(target.yaw) * target.speed * flight
        const err = brain.aimError
        const aim: Vec3 = {
          x: targetPoint.x + tvx + err.x,
          y: targetPoint.y + err.y,
          z: targetPoint.z + tvz + err.z,
        }
        aimPoint = aim
        brain.aimPoint = aim
        brain.lastAimPoint = aim

        if (tank.reload > 0) brain.shellRolled = false
        if (tank.reload <= 0 && !brain.shellRolled) {
          this.rollShell(brain, tank, target)
        }

        if (tank.reload <= 0 && tank.ammo[tank.shell] > 0 && brain.shellRolled) {
          // aim alignment uses the same origin as the ballistic pitch solve (hull centre,
          // muzzle height) so very close targets do not invert the muzzle->aim vector
          const bx = aim.x - tank.x
          const by = aim.y - (tank.y + tank.spec.hitbox.muzzle.y)
          const bz = aim.z - tank.z
          const blen = Math.hypot(bx, by, bz) || 1
          const bd = barrelDirection(tank)
          const dot = (bd.x * bx + bd.y * by + bd.z * bz) / blen
          const alignAngle = Math.max(AI.aimAlignRad, Math.atan2(0.9, Math.max(distToTarget, 1)))
          if (dot >= Math.cos(alignAngle)) {
            if (lineOfSight(muzzle.x, muzzle.y, muzzle.z, target.x, target.y + 1.2, target.z)) {
              fire = true
              brain.aimError = null
              brain.shellRolled = false
            }
          }
        }

        const ownBase = BASES[brain.team]
        const mustDefend =
          brain.defending &&
          Math.hypot(tank.x - ownBase.x, tank.z - ownBase.z) > ownBase.radius * 0.85
        const holdToShoot =
          !mustDefend &&
          (brain.cls === 'td' ||
            (tank.reload <= 0.35 && !isOnBridge(tank.x, tank.z) && distToTarget < 260))
        if (holdToShoot) {
          throttle = 0
          // turreted tanks let the turret track while the hull stands still; TDs pivot the hull
          if (brain.cls === 'td') {
            const yawToTarget = Math.atan2(aim.x - tank.x, aim.z - tank.z)
            steer = steerToward(tank, yawToTarget)
          } else {
            steer = 0
          }
        } else {
          const adv = this.advance(brain, tank, time, dt)
          throttle = adv.throttle
          steer = adv.steer
        }
      } else if (brain.searching) {
        throttle = 0
        steer = 0
        aimPoint = brain.lastAimPoint ?? forwardAimPoint(tank)
      } else {
        this.ensureAmmo(tank)
        const adv = this.advance(brain, tank, time, dt)
        throttle = adv.throttle
        steer = adv.steer
        aimPoint = forwardAimPoint(tank)
      }

      // --- stuck detection / reverse recovery ---
      if (brain.reverseTimer > 0) {
        brain.reverseTimer -= dt
        if (brain.reverseTimer < 0) brain.reverseTimer = 0
        throttle = -1
        steer = brain.reverseSteer
      } else if (throttle > 0.3 && Math.abs(tank.speed) < AI.stuckSpeed && !tank.modules.track) {
        brain.stuckTimer += dt
        if (brain.stuckTimer > AI.stuckTime) {
          brain.stuckTimer = 0
          brain.reverseTimer = AI.reverseTime
          brain.reverseSteer = (this.rng() < 0.5 ? -1 : 1) * (0.4 + this.rng() * 0.4)
          brain.path = []
          brain.objective = null
          brain.repathCooldown = AI.reverseTime + 0.2
        }
      } else {
        brain.stuckTimer = 0
      }

      cmd.throttle = clamp(throttle, -1, 1)
      cmd.steer = clamp(steer, -1, 1)
      cmd.aimPoint = aimPoint
      cmd.fire = fire
    }

    return this.commands
  }

  private refreshTarget(brain: BotBrain, tank: TankState, spotting: SpottingSystem): void {
    const muzzle = muzzleWorldPosition(tank)
    let bestId: number | null = null
    let bestScore = Infinity
    const maxRange = Math.min(tank.spec.viewRange * AI.targetRangeFactor, AI.targetMaxRange)
    for (const other of this.tanks) {
      if (!other.alive || other.team === tank.team) continue
      if (!spotting.isSpottedByTeam(other.id, tank.team)) continue
      const dist = Math.hypot(other.x - tank.x, other.z - tank.z)
      if (dist > maxRange) continue
      let score = dist + (other.hp / other.maxHp) * 80
      if (other.id === brain.targetId) score -= 25
      if (score >= bestScore) continue
      if (!lineOfSight(muzzle.x, muzzle.y, muzzle.z, other.x, other.y + 1.2, other.z)) continue
      bestScore = score
      bestId = other.id
    }
    if (bestId !== null) {
      if (brain.targetId !== bestId) {
        brain.targetId = bestId
        brain.aimError = null
        brain.shellRolled = false
      }
      brain.lostTimer = 0
      brain.searching = false
      brain.hadTarget = true
    } else {
      if (brain.targetId !== null) {
        brain.lastAimPoint = brain.aimPoint ?? brain.lastAimPoint
        brain.targetId = null
      }
      if (!brain.searching && brain.hadTarget) {
        brain.searching = true
        brain.lostTimer = 0
      }
    }
  }

  private rollShell(brain: BotBrain, tank: TankState, target: TankState): void {
    const tough =
      target.spec.cls === 'heavy' ||
      target.spec.armor.turret.front >= 100 ||
      target.spec.armor.hull.front >= 110
    let pick: ShellType = 'AP'
    if (tough && tank.ammo.APCR > 0 && this.rng() < AI.apcrChance) pick = 'APCR'
    if (tank.ammo[pick] <= 0) {
      if (tank.ammo.AP > 0) pick = 'AP'
      else if (tank.ammo.APCR > 0) pick = 'APCR'
      else pick = 'HE'
    }
    tank.shell = pick
    brain.shellRolled = true
  }

  private ensureAmmo(tank: TankState): void {
    if (tank.ammo[tank.shell] > 0) return
    if (tank.ammo.AP > 0) tank.shell = 'AP'
    else if (tank.ammo.APCR > 0) tank.shell = 'APCR'
    else if (tank.ammo.HE > 0) tank.shell = 'HE'
  }

  private updateDefense(dt: number, spotting: SpottingSystem): void {
    for (const team of ['ally', 'enemy'] as Team[]) {
      const own = BASES[team]
      const other: Team = team === 'ally' ? 'enemy' : 'ally'

      let hasVisible = false
      for (const t of this.tanks) {
        if (t.alive && t.team === other && spotting.isSpottedByTeam(t.id, team)) {
          hasVisible = true
          break
        }
      }
      if (hasVisible) this.noSpotTime[team] = 0
      else this.noSpotTime[team] += dt

      let defs = this.defenders[team].filter((id) => {
        const tank = this.tankById.get(id)
        return !!tank && tank.alive
      })
      let enemiesInBase = 0
      let enemiesNear = 0
      let enemiesWithinRelease = 0
      for (const t of this.tanks) {
        if (!t.alive || t.team !== other) continue
        const d = Math.hypot(t.x - own.x, t.z - own.z)
        if (d <= own.radius) enemiesInBase++
        if (d <= own.radius + 55) enemiesNear++
        if (d <= own.radius + 90) enemiesWithinRelease++
      }
      const baseThreatened = defs.length > 0 ? enemiesWithinRelease > 0 : enemiesNear > 0
      if (baseThreatened && (enemiesInBase > 0 || enemiesNear > 0 || enemiesWithinRelease > 0)) {
        const need = 2
        if (defs.length < need) {
          const candidates = this.brains
            .filter((b) => b.team === team && !defs.includes(b.tankId))
            .filter((b) => {
              const tank = this.tankById.get(b.tankId)
              return !!tank && tank.alive
            })
          candidates.sort((a, b) => {
            const ta = this.tankById.get(a.tankId) as TankState
            const tb = this.tankById.get(b.tankId) as TankState
            const da = Math.hypot(ta.x - own.x, ta.z - own.z)
            const db = Math.hypot(tb.x - own.x, tb.z - own.z)
            return da - db || a.tankId - b.tankId
          })
          for (const b of candidates) {
            if (defs.length >= need) break
            defs.push(b.tankId)
          }
        }
      } else {
        defs = []
      }
      this.defenders[team] = defs
      for (const b of this.brains) {
        if (b.team === team) b.defending = defs.includes(b.tankId)
      }
    }
  }

  private shouldPushBase(team: Team, time: number): boolean {
    if (time > AI.pushLateTime) return true
    return time > AI.pushNoSpotTime && this.noSpotTime[team] > AI.noSpotDuration
  }

  private advance(brain: BotBrain, tank: TankState, time: number, dt: number): { throttle: number; steer: number } {
    brain.repathCooldown = Math.max(0, brain.repathCooldown - dt)
    const own = BASES[brain.team]
    const enemyBase = brain.team === 'ally' ? BASES.enemy : BASES.ally
    const push = this.shouldPushBase(brain.team, time)

    let objective: NavPoint
    let stopReach = 0

    if (brain.defending) {
      objective = { x: own.x, z: own.z }
      brain.atHold = false
      stopReach = AI.baseReach
    } else if (brain.cls === 'td') {
      const hold = brain.holdPoint
      if (push || !hold) {
        objective = { x: enemyBase.x, z: enemyBase.z }
        brain.atHold = false
        stopReach = AI.baseReach
      } else if (brain.atHold) {
        const faceYaw = Math.atan2(enemyBase.x - tank.x, enemyBase.z - tank.z)
        return { throttle: 0, steer: steerToward(tank, faceYaw) }
      } else {
        objective = hold
        if (Math.hypot(tank.x - hold.x, tank.z - hold.z) < AI.holdReach) {
          brain.atHold = true
          const faceYaw = Math.atan2(enemyBase.x - tank.x, enemyBase.z - tank.z)
          return { throttle: 0, steer: steerToward(tank, faceYaw) }
        }
        stopReach = AI.holdReach
      }
    } else {
      if (push) {
        objective = { x: enemyBase.x, z: enemyBase.z }
        stopReach = AI.baseReach
      } else {
        if (
          brain.stage === 0 &&
          Math.hypot(tank.x - brain.lanePoint.x, tank.z - brain.lanePoint.z) < AI.laneReach
        ) {
          brain.stage = 1
        }
        if (brain.stage === 0) {
          objective = brain.lanePoint
        } else {
          objective = { x: enemyBase.x, z: enemyBase.z }
          stopReach = AI.baseReach
        }
      }
    }

    const objDist = Math.hypot(tank.x - objective.x, tank.z - objective.z)
    if (stopReach > 0 && objDist < stopReach) {
      return { throttle: 0, steer: 0 }
    }

    if (!brain.objective || Math.hypot(brain.objective.x - objective.x, brain.objective.z - objective.z) > 0.5) {
      brain.objective = objective
      brain.path = []
      brain.pathIdx = 0
      brain.repathCooldown = 0
    }
    if (brain.path.length === 0 && brain.repathCooldown <= 0) {
      const p = findPath(tank.x, tank.z, objective.x, objective.z)
      if (p && p.length > 0) {
        brain.path = p
        brain.pathIdx = p.length > 1 ? 1 : 0
      }
      brain.repathCooldown = AI.repathCooldown
    }

    const path = brain.path
    while (
      brain.pathIdx < path.length &&
      Math.hypot(path[brain.pathIdx].x - tank.x, path[brain.pathIdx].z - tank.z) < AI.pathPointReach
    ) {
      brain.pathIdx++
    }
    if (brain.pathIdx < path.length) {
      const tp = path[brain.pathIdx]
      const desiredYaw = Math.atan2(tp.x - tank.x, tp.z - tank.z)
      const yawErr = wrapPi(desiredYaw - tank.yaw)
      const steer = clamp(-yawErr * 2.2, -1, 1)
      let throttle: number
      if (Math.abs(yawErr) > 1.15) throttle = 0
      else if (Math.abs(yawErr) > 0.5) throttle = 0.55
      else throttle = 1
      return { throttle, steer }
    }
    if (brain.repathCooldown <= 0) brain.path = []
    return { throttle: 0, steer: 0 }
  }
}
