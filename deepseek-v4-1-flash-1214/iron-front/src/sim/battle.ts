import {
  BATTLE_TIME_LIMIT,
  COUNTDOWN_TIME,
  GRAVITY,
  TEAM_SIZE,
  WATER_LEVEL,
  clamp,
  degToRad,
  mulberry32,
} from '../config.ts'
import type { Team } from '../config.ts'
import {
  ALLY_BOT_LINEUP,
  ALLY_NAMES,
  ENEMY_LINEUP,
  ENEMY_NAMES,
  VEHICLES,
  shellSpec,
} from '../data/tanks.ts'
import type { BattleApi, BattleCaptureState, BattleOptions } from '../contracts.ts'
import type {
  AimRayResult,
  ArmorEvent,
  ArmorPart,
  BattleEndReason,
  BattleEvent,
  BattlePhase,
  BattleResult,
  BattleResultKind,
  ModuleEvent,
  ModuleId,
  PlayerBattleStats,
  PlayerInput,
  ProjectileHitEvent,
  ProjectileState,
  ScoreRow,
  ShellSpec,
  ShellType,
  ShotEvent,
  TankDestroyedEvent,
  TankState,
  Vec3,
} from '../types.ts'
import { groundHeightAt, groundNormalAt, isWater } from '../world/heightfield.ts'
import { SPAWNS } from '../world/mapLayout.ts'
import { segmentGroundHit, segmentObstacleHit } from '../world/collision.ts'
import type { GroundHit, SegmentHit } from '../world/collision.ts'
import {
  applyTrackZone,
  classifyBoxNormal,
  effectiveArmorFor,
  impactAngle,
  penChanceFor,
  resolveArmorOutcome,
  splashDamageFor,
  type ArmorOutcomeResult,
} from './armor.ts'
import {
  muzzleWorldPosition,
  sanitizeAxis,
  segmentTankHit,
  type TankBoxHit,
} from './geometry.ts'
import {
  computeDispersion,
  computeShotDirection,
  fireBloomPeak,
  updateTurretAndGun,
} from './gunnery.ts'
import { separateTanks, stepTankMovement } from './movement.ts'
import { SpottingSystem } from './spotting.ts'
import { updateCapture } from './capture.ts'
import { AIManager, type TankCommand } from './ai.ts'
import {
  DEFAULT_SEED,
  MAX_PROJECTILE_AGE,
  PROJECTILE_BOUND,
  REPAIR_CHARGES,
  REPAIR_COOLDOWN,
  SPOT_INTERVAL,
} from './tuning.ts'

const MODULE_IDS: ModuleId[] = ['engine', 'track', 'gun', 'ammo', 'optics']

function createTank(
  id: number,
  team: Team,
  spec: TankState['spec'],
  name: string,
  slot: number,
  isPlayer: boolean,
  spawn: { x: number; z: number; yaw: number },
): TankState {
  const x = spawn.x
  const z = spawn.z
  return {
    id,
    team,
    spec,
    name,
    slot,
    isPlayer,
    alive: true,
    deathTime: 0,
    x,
    y: groundHeightAt(x, z),
    z,
    yaw: spawn.yaw,
    turretYaw: 0,
    gunPitch: 0,
    speed: 0,
    yawRate: 0,
    hp: spec.hp,
    maxHp: spec.hp,
    reload: 0,
    reloadTotal: spec.gun.reload,
    shell: 'AP',
    ammo: { ...spec.ammo },
    dispersion: degToRad(spec.gun.dispersion),
    modules: { engine: false, track: false, gun: false, ammo: false, optics: false },
    repairCooldown: 0,
    repairCharges: REPAIR_CHARGES,
    spottedByPlayer: false,
    isSpotted: false,
    inBush: false,
    lastFireTime: -999,
    lastHitTime: -999,
    kills: 0,
    damageDealt: 0,
    damageBlocked: 0,
    assisted: 0,
    shotsFired: 0,
    shotsHit: 0,
    pens: 0,
  }
}

/** Pure-TypeScript battle simulation implementing `BattleApi`. */
export class Battle implements BattleApi {
  readonly tanks: TankState[] = []
  readonly player: TankState
  readonly projectiles: ProjectileState[] = []
  time = 0
  readonly timeLimit: number
  phase: BattlePhase = 'countdown'
  countdown: number = COUNTDOWN_TIME
  readonly capture: BattleCaptureState = {
    ally: 0,
    enemy: 0,
    disputedAlly: false,
    disputedEnemy: false,
  }
  playerSpotted = false
  result: BattleResult | null = null

  private readonly rng: () => number
  private readonly spotting: SpottingSystem
  private readonly ai: AIManager
  private events: BattleEvent[] = []
  private nextProjectileId = 1
  private readonly projAge = new Map<number, number>()
  private readonly bloomLeft = new Map<number, number>()
  private readonly bloomPeak = new Map<number, number>()
  private readonly turretRate = new Map<number, number>()
  private spotTimer = 0
  private readonly lastCaptureEmit: Record<Team, { time: number; progress: number; disputed: boolean }> = {
    ally: { time: -1, progress: 0, disputed: false },
    enemy: { time: -1, progress: 0, disputed: false },
  }

  constructor(opts: BattleOptions) {
    this.timeLimit = opts.timeLimit ?? BATTLE_TIME_LIMIT
    this.rng = mulberry32(opts.seed ?? DEFAULT_SEED)

    let id = 0
    let botIdx = 0
    for (let slot = 0; slot < TEAM_SIZE; slot++) {
      if (slot === 3) {
        const spec = VEHICLES[opts.playerVehicle]
        this.tanks.push(createTank(id++, 'ally', spec, '指挥官', slot, true, SPAWNS.ally[slot]))
      } else {
        const spec = VEHICLES[ALLY_BOT_LINEUP[botIdx]]
        const name = ALLY_NAMES[botIdx]
        this.tanks.push(createTank(id++, 'ally', spec, name, slot, false, SPAWNS.ally[slot]))
        botIdx++
      }
    }
    for (let slot = 0; slot < TEAM_SIZE; slot++) {
      const spec = VEHICLES[ENEMY_LINEUP[slot]]
      const name = ENEMY_NAMES[slot]
      this.tanks.push(createTank(id++, 'enemy', spec, name, slot, false, SPAWNS.enemy[slot]))
    }
    const player = this.tanks.find((t) => t.isPlayer)
    if (!player) throw new Error('player tank missing')
    this.player = player
    this.spotting = new SpottingSystem()
    this.ai = new AIManager(this.tanks, this.rng)
  }

  drainEvents(): BattleEvent[] {
    const ev = this.events
    this.events = []
    return ev
  }

  private emit(ev: BattleEvent): void {
    this.events.push(ev)
  }

  isSpotted(tankId: number): boolean {
    return this.spotting.isSpottedByTeam(tankId, 'ally')
  }

  step(dtRaw: number, input: PlayerInput): void {
    const dt = clamp(dtRaw, 0, 0.05)
    if (!(dt > 0)) return
    if (this.phase === 'ended') return

    if (this.phase === 'countdown') {
      this.countdown -= dt
      if (this.countdown > 0) return
      this.countdown = 0
      this.phase = 'running'
      this.time = 0
      this.emit({ type: 'battleStart' })
      this.runSpotting()
      return
    }

    this.time += dt

    for (const t of this.tanks) {
      if (t.reload > 0) t.reload = Math.max(0, t.reload - dt)
      if (t.repairCooldown > 0) t.repairCooldown = Math.max(0, t.repairCooldown - dt)
    }

    const botCommands = this.ai.update(dt, this.time, this.spotting)
    const commands: Array<TankCommand | null> = new Array(this.tanks.length).fill(null)

    for (let i = 0; i < this.tanks.length; i++) {
      const tank = this.tanks[i]
      if (!tank.alive) continue
      let cmd: TankCommand
      if (tank.isPlayer) {
        cmd = {
          throttle: sanitizeAxis(input.throttle),
          steer: sanitizeAxis(input.steer),
          handbrake: !!input.handbrake,
          aimPoint: input.aimPoint,
          fire: !!input.fire,
          useRepair: !!input.useRepair,
          selectShell: input.selectShell,
        }
      } else {
        cmd = botCommands.get(tank.id) ?? {
          throttle: 0,
          steer: 0,
          handbrake: false,
          aimPoint: null,
          fire: false,
          useRepair: false,
          selectShell: null,
        }
      }
      if (cmd.selectShell && tank.ammo[cmd.selectShell] > 0) {
        tank.shell = cmd.selectShell
      }
      if (cmd.useRepair) this.repairTank(tank)
      commands[i] = cmd
    }

    for (let i = 0; i < this.tanks.length; i++) {
      const tank = this.tanks[i]
      const cmd = commands[i]
      if (!tank.alive || !cmd) continue
      stepTankMovement(tank, cmd, dt)
    }
    separateTanks(this.tanks)

    for (let i = 0; i < this.tanks.length; i++) {
      const tank = this.tanks[i]
      const cmd = commands[i]
      if (!tank.alive || !cmd) {
        this.turretRate.set(tank.id, 0)
        continue
      }
      const rate = updateTurretAndGun(tank, cmd.aimPoint, dt)
      this.turretRate.set(tank.id, rate)
      let bl = (this.bloomLeft.get(tank.id) ?? 0) - dt
      if (bl < 0) bl = 0
      this.bloomLeft.set(tank.id, bl)
      const peak = this.bloomPeak.get(tank.id) ?? 0
      const aimTime = tank.spec.gun.aimTime > 0 ? tank.spec.gun.aimTime : 1
      const bloom = bl > 0 ? peak * (bl / aimTime) : 0
      tank.dispersion = computeDispersion(tank, rate, bloom)
    }

    for (let i = 0; i < this.tanks.length; i++) {
      const tank = this.tanks[i]
      const cmd = commands[i]
      if (!tank.alive || !cmd || !cmd.fire) continue
      if (tank.reload > 0) continue
      if (tank.ammo[tank.shell] <= 0) continue
      this.fireTank(tank)
    }

    this.updateProjectiles(dt)

    this.spotTimer += dt
    if (this.spotTimer >= SPOT_INTERVAL) {
      this.spotTimer -= SPOT_INTERVAL
      this.runSpotting()
    }

    const prevAlly = this.capture.ally
    const prevEnemy = this.capture.enemy
    const prevDA = this.capture.disputedAlly
    const prevDE = this.capture.disputedEnemy
    const capRes = updateCapture(this.capture, this.tanks, dt)
    this.emitCaptureEvents(prevAlly, prevEnemy, prevDA, prevDE)

    let allyAlive = 0
    let enemyAlive = 0
    for (const t of this.tanks) {
      if (!t.alive) continue
      if (t.team === 'ally') allyAlive++
      else enemyAlive++
    }
    if (allyAlive === 0 || enemyAlive === 0) {
      const kind: BattleResultKind =
        allyAlive === 0 && enemyAlive === 0 ? 'draw' : enemyAlive === 0 ? 'victory' : 'defeat'
      this.endBattle(kind, 'elimination')
      return
    }
    if (capRes.winner) {
      this.endBattle(capRes.winner === 'ally' ? 'victory' : 'defeat', 'capture')
      return
    }
    if (this.time >= this.timeLimit) {
      let allyHp = 0
      let allyMax = 0
      let enemyHp = 0
      let enemyMax = 0
      for (const t of this.tanks) {
        if (t.team === 'ally') {
          allyHp += t.hp
          allyMax += t.maxHp
        } else {
          enemyHp += t.hp
          enemyMax += t.maxHp
        }
      }
      const allyFrac = allyMax > 0 ? allyHp / allyMax : 0
      const enemyFrac = enemyMax > 0 ? enemyHp / enemyMax : 0
      const diff = allyFrac - enemyFrac
      const kind: BattleResultKind = Math.abs(diff) < 0.02 ? 'draw' : diff > 0 ? 'victory' : 'defeat'
      this.endBattle(kind, 'timeout')
    }
  }

  private runSpotting(): void {
    const res = this.spotting.evaluate(this.tanks, this.time)
    for (const ev of res.events) this.emit(ev)
    this.playerSpotted = this.player.isSpotted
  }

  private repairTank(tank: TankState): boolean {
    if (tank.repairCharges <= 0 || tank.repairCooldown > 0) return false
    let repaired = false
    for (const moduleId of MODULE_IDS) {
      if (tank.modules[moduleId]) {
        tank.modules[moduleId] = false
        repaired = true
        const ev: ModuleEvent = { type: 'module', tankId: tank.id, module: moduleId, damaged: false }
        this.emit(ev)
      }
    }
    if (!repaired) return false
    tank.repairCharges -= 1
    tank.repairCooldown = REPAIR_COOLDOWN
    return true
  }

  private fireTank(tank: TankState): void {
    const shell = tank.shell
    const shellInfo: ShellSpec = shellSpec(tank.spec, shell)
    tank.ammo[shell] -= 1
    const gun = tank.spec.gun
    tank.reloadTotal = gun.reload * (tank.modules.gun ? 1.3 : 1) * (tank.modules.ammo ? 1.5 : 1)
    tank.reload = tank.reloadTotal

    const muzzle = muzzleWorldPosition(tank)
    const dir = computeShotDirection(
      tank.yaw + tank.turretYaw,
      tank.gunPitch,
      tank.dispersion,
      this.rng,
    )
    const speed = shellInfo.velocity
    const id = this.nextProjectileId++
    const proj: ProjectileState = {
      id,
      ownerId: tank.id,
      team: tank.team,
      shell,
      spec: shellInfo,
      caliber: gun.caliber,
      x: muzzle.x,
      y: muzzle.y,
      z: muzzle.z,
      vx: dir.x * speed,
      vy: dir.y * speed,
      vz: dir.z * speed,
      distance: 0,
      alive: true,
    }
    this.projectiles.push(proj)
    this.projAge.set(id, 0)

    const ev: ShotEvent = {
      type: 'shot',
      tankId: tank.id,
      team: tank.team,
      isPlayer: tank.isPlayer,
      name: tank.name,
      x: muzzle.x,
      y: muzzle.y,
      z: muzzle.z,
      dx: dir.x,
      dy: dir.y,
      dz: dir.z,
      shell,
      caliber: gun.caliber,
    }
    this.emit(ev)

    tank.shotsFired += 1
    tank.lastFireTime = this.time
    const peak = fireBloomPeak(tank)
    this.bloomPeak.set(tank.id, peak)
    this.bloomLeft.set(tank.id, gun.aimTime)
    tank.dispersion = computeDispersion(tank, this.turretRate.get(tank.id) ?? 0, peak)
  }

  private updateProjectiles(dt: number): void {
    const list = this.projectiles
    for (const p of list) {
      if (!p.alive) continue
      const age = (this.projAge.get(p.id) ?? 0) + dt
      this.projAge.set(p.id, age)
      if (age > MAX_PROJECTILE_AGE) {
        p.alive = false
        continue
      }

      const prevX = p.x
      const prevY = p.y
      const prevZ = p.z
      p.vy -= GRAVITY * dt
      const nextX = prevX + p.vx * dt
      const nextY = prevY + p.vy * dt
      const nextZ = prevZ + p.vz * dt
      const speed = Math.hypot(p.vx, p.vy, p.vz)
      p.distance += speed * dt

      if (Math.abs(nextX) > PROJECTILE_BOUND || Math.abs(nextZ) > PROJECTILE_BOUND || nextY < -20) {
        p.alive = false
        continue
      }

      let bestT = 2
      let hitKind: 'tank' | 'obstacle' | 'ground' | null = null
      let hitTank: TankState | null = null
      let hitBox: TankBoxHit | null = null
      let hitObstacle: SegmentHit | null = null
      let hitGround: GroundHit | null = null

      // broad phase: segment AABB expanded by the largest possible tank footprint / height
      const segMinX = Math.min(prevX, nextX) - 14
      const segMaxX = Math.max(prevX, nextX) + 14
      const segMinY = Math.min(prevY, nextY) - 12
      const segMaxY = Math.max(prevY, nextY) + 12
      const segMinZ = Math.min(prevZ, nextZ) - 14
      const segMaxZ = Math.max(prevZ, nextZ) + 14
      for (const t of this.tanks) {
        if (!t.alive || t.team === p.team) continue
        if (t.x < segMinX || t.x > segMaxX || t.z < segMinZ || t.z > segMaxZ || t.y < segMinY || t.y > segMaxY) {
          continue
        }
        const h = segmentTankHit(t, prevX, prevY, prevZ, nextX, nextY, nextZ)
        if (h && h.t < bestT) {
          bestT = h.t
          hitKind = 'tank'
          hitTank = t
          hitBox = h
        }
      }
      const oh = segmentObstacleHit(prevX, prevY, prevZ, nextX, nextY, nextZ)
      if (oh && oh.t < bestT) {
        bestT = oh.t
        hitKind = 'obstacle'
        hitTank = null
        hitBox = null
        hitObstacle = oh
      }
      const gh = segmentGroundHit(prevX, prevY, prevZ, nextX, nextY, nextZ)
      if (gh && gh.t < bestT) {
        bestT = gh.t
        hitKind = 'ground'
        hitTank = null
        hitBox = null
        hitGround = gh
      }
      // the projectile can also enter the river surface well above the river bed
      if (prevY > WATER_LEVEL && nextY <= WATER_LEVEL) {
        const frac = (prevY - WATER_LEVEL) / (prevY - nextY)
        const wx = prevX + (nextX - prevX) * frac
        const wz = prevZ + (nextZ - prevZ) * frac
        if (isWater(wx, wz) && frac < bestT) {
          bestT = frac
          hitKind = 'ground'
          hitTank = null
          hitBox = null
          hitObstacle = null
          hitGround = { t: frac, x: wx, y: WATER_LEVEL, z: wz, water: true }
        }
      }

      if (!hitKind) {
        p.x = nextX
        p.y = nextY
        p.z = nextZ
        continue
      }

      p.alive = false

      if (hitKind === 'tank' && hitTank && hitBox) {
        const attacker = this.tanks.find((t) => t.id === p.ownerId) ?? null
        const invSpeed = speed > 1e-9 ? 1 / speed : 0
        const dirX = p.vx * invSpeed
        const dirY = p.vy * invSpeed
        const dirZ = p.vz * invSpeed
        const basePart = classifyBoxNormal(
          hitBox.box,
          hitBox.localNx,
          hitBox.localNy,
          hitBox.localNz,
        )
        const part = applyTrackZone(basePart, hitBox.y, hitTank.y)
        const angle = impactAngle(dirX, dirY, dirZ, hitBox.nx, hitBox.ny, hitBox.nz)
        const outcome = resolveArmorOutcome(hitTank.spec, part, angle, p.spec, this.rng)
        this.settleDamage(
          attacker,
          hitTank,
          p.shell,
          part,
          outcome,
          hitBox.x,
          hitBox.y,
          hitBox.z,
          hitBox.nx,
          hitBox.ny,
          hitBox.nz,
          true,
        )
        if (p.spec.type === 'HE' && p.spec.splash > 0) {
          this.applySplash(p, attacker, hitTank, hitBox.x, hitBox.y, hitBox.z)
        }
      } else if (hitKind === 'obstacle' && hitObstacle) {
        const ev: ProjectileHitEvent = {
          type: 'projectileHit',
          projectileId: p.id,
          ownerId: p.ownerId,
          team: p.team,
          x: hitObstacle.x,
          y: hitObstacle.y,
          z: hitObstacle.z,
          nx: hitObstacle.nx,
          ny: hitObstacle.ny,
          nz: hitObstacle.nz,
          kind: 'obstacle',
          shell: p.shell,
          caliber: p.caliber,
          speed,
        }
        this.emit(ev)
      } else if (hitKind === 'ground' && hitGround) {
        let gx = hitGround.x
        let gy = hitGround.y
        let gz = hitGround.z
        let nx = 0
        let ny = 1
        let nz = 0
        const kind: 'terrain' | 'water' = hitGround.water ? 'water' : 'terrain'
        if (hitGround.water) {
          gy = WATER_LEVEL
        } else {
          const n = groundNormalAt(gx, gz)
          nx = n.x
          ny = n.y
          nz = n.z
        }
        const ev: ProjectileHitEvent = {
          type: 'projectileHit',
          projectileId: p.id,
          ownerId: p.ownerId,
          team: p.team,
          x: gx,
          y: gy,
          z: gz,
          nx,
          ny,
          nz,
          kind,
          shell: p.shell,
          caliber: p.caliber,
          speed,
        }
        this.emit(ev)
      }
    }

    for (let i = list.length - 1; i >= 0; i--) {
      if (!list[i].alive) {
        this.projAge.delete(list[i].id)
        list.splice(i, 1)
      }
    }
  }

  private applySplash(
    proj: ProjectileState,
    attacker: TankState | null,
    directTarget: TankState,
    hx: number,
    hy: number,
    hz: number,
  ): void {
    const shell = proj.spec
    for (const other of this.tanks) {
      if (!other.alive || other.id === directTarget.id || other.team === proj.team) continue
      const centerY = other.y + other.spec.hitbox.hull.cy
      const dist = Math.hypot(other.x - hx, centerY - hy, other.z - hz)
      if (dist >= shell.splash) continue
      const damage = splashDamageFor(shell, dist)
      let ex = hx - other.x
      let ey = hy - centerY
      let ez = hz - other.z
      const elen = Math.hypot(ex, ey, ez)
      if (elen < 1e-4) {
        ex = 0
        ey = 1
        ez = 0
      } else {
        ex /= elen
        ey /= elen
        ez /= elen
      }
      const result: ArmorOutcomeResult = {
        outcome: 'heSplash',
        damage,
        blocked: 0,
        effectiveArmor: 0,
        moduleHit: null,
      }
      this.settleDamage(
        attacker,
        other,
        proj.shell,
        'hullSide',
        result,
        hx,
        hy,
        hz,
        ex,
        ey,
        ez,
        false,
      )
    }
  }

  private settleDamage(
    attacker: TankState | null,
    target: TankState,
    shell: ShellType,
    part: ArmorPart,
    result: ArmorOutcomeResult,
    hitX: number,
    hitY: number,
    hitZ: number,
    nx: number,
    ny: number,
    nz: number,
    direct: boolean,
  ): void {
    const damage = result.damage
    const blocked = result.blocked
    let moduleHit: ModuleId | null = result.moduleHit
    if (result.moduleHit) {
      const mod = result.moduleHit
      const was = target.modules[mod]
      target.modules[mod] = true
      if (!was) {
        const ev: ModuleEvent = { type: 'module', tankId: target.id, module: mod, damaged: true }
        this.emit(ev)
      }
    } else {
      moduleHit = null
    }

    const prevAlive = target.alive
    target.hp = Math.max(0, target.hp - damage)
    target.lastHitTime = this.time
    if (attacker && attacker.team !== target.team) {
      attacker.damageDealt += damage
      if (direct) attacker.shotsHit += 1
      if (result.outcome === 'penetrated') attacker.pens += 1
      if (
        attacker.team === 'ally' &&
        !attacker.isPlayer &&
        target.team === 'enemy' &&
        this.spotting.spotterOf(target.id) === this.player.id
      ) {
        this.player.assisted += damage
      }
    }
    target.damageBlocked += blocked

    const destroyed = prevAlive && target.hp <= 0
    if (destroyed) {
      target.alive = false
      target.deathTime = this.time
      if (attacker && attacker.team !== target.team) attacker.kills += 1
    }

    const armorEv: ArmorEvent = {
      type: 'armor',
      attackerId: attacker ? attacker.id : -1,
      targetId: target.id,
      attackerName: attacker ? attacker.name : '',
      targetName: target.name,
      attackerIsPlayer: attacker ? attacker.isPlayer : false,
      targetIsPlayer: target.isPlayer,
      shell,
      outcome: result.outcome,
      damage,
      blocked,
      x: hitX,
      y: hitY,
      z: hitZ,
      nx,
      ny,
      nz,
      armorPart: part,
      effectiveArmor: result.effectiveArmor,
      moduleHit,
      destroyed,
      targetHp: target.hp,
      targetMaxHp: target.maxHp,
    }
    this.emit(armorEv)

    if (destroyed) {
      const destroyedEv: TankDestroyedEvent = {
        type: 'tankDestroyed',
        tankId: target.id,
        attackerId: attacker ? attacker.id : null,
        attackerName: attacker ? attacker.name : '',
        name: target.name,
        team: target.team,
        vehicle: target.spec.id,
        isPlayer: target.isPlayer,
        x: target.x,
        y: target.y,
        z: target.z,
        byPlayer: attacker ? attacker.isPlayer : false,
      }
      this.emit(destroyedEv)
    }
  }

  private emitCaptureEvents(
    prevAlly: number,
    prevEnemy: number,
    prevDA: boolean,
    prevDE: boolean,
  ): void {
    const entries: Array<{ team: Team; prev: number; prevD: boolean }> = [
      { team: 'ally', prev: prevAlly, prevD: prevDA },
      { team: 'enemy', prev: prevEnemy, prevD: prevDE },
    ]
    for (const { team, prev, prevD } of entries) {
      const progress = this.capture[team]
      const disputed = team === 'ally' ? this.capture.disputedAlly : this.capture.disputedEnemy
      if (progress === prev && disputed === prevD) continue
      const last = this.lastCaptureEmit[team]
      const progressed = Math.abs(progress - last.progress) > 0.005
      const disputeChanged = disputed !== last.disputed
      const timeDue = this.time - last.time >= 0.25
      const resetToZero = progress === 0 && last.progress !== 0
      const completed = progress >= 1
      if (timeDue || progressed || disputeChanged || resetToZero || completed) {
        this.emit({ type: 'capture', team, progress, disputed })
        last.time = this.time
        last.progress = progress
        last.disputed = disputed
      }
    }
  }

  private endBattle(kind: BattleResultKind, reason: BattleEndReason): void {
    if (this.phase === 'ended') return
    this.phase = 'ended'
    this.result = this.buildResult(kind, reason)
    this.emit({ type: 'battleEnd', result: kind, reason })
  }

  private buildResult(kind: BattleResultKind, reason: BattleEndReason): BattleResult {
    const p = this.player
    const xp = Math.round(
      p.damageDealt * 0.4 +
        p.kills * 120 +
        p.damageBlocked * 0.15 +
        p.assisted * 0.5 +
        (kind === 'victory' ? 300 : 80),
    )
    const credits = Math.round(
      p.damageDealt * 0.6 + p.kills * 80 + (kind === 'victory' ? 800 : 300),
    )
    const playerStats: PlayerBattleStats = {
      tankId: p.id,
      vehicle: p.spec.id,
      name: p.name,
      kills: p.kills,
      damage: p.damageDealt,
      blocked: p.damageBlocked,
      assisted: p.assisted,
      shots: p.shotsFired,
      hits: p.shotsHit,
      penetrations: p.pens,
      survived: p.alive,
      hpLeft: p.hp,
      maxHp: p.maxHp,
      xp,
      credits,
    }
    const rows: ScoreRow[] = []
    for (const team of ['ally', 'enemy'] as Team[]) {
      const teamRows: ScoreRow[] = this.tanks
        .filter((t) => t.team === team)
        .map((t) => {
          const score =
            t.damageDealt +
            t.kills * 150 +
            t.damageBlocked * 0.3 +
            t.assisted * 0.5 +
            (t.alive ? 100 : 0)
          return {
            tankId: t.id,
            team: t.team,
            name: t.name,
            vehicle: t.spec.id,
            vehicleName: t.spec.name,
            cls: t.spec.cls,
            isPlayer: t.isPlayer,
            alive: t.alive,
            hp: t.hp,
            maxHp: t.maxHp,
            kills: t.kills,
            damage: t.damageDealt,
            blocked: t.damageBlocked,
            score,
          }
        })
      teamRows.sort((a, b) => b.score - a.score || a.tankId - b.tankId)
      rows.push(...teamRows)
    }
    return {
      result: kind,
      reason,
      duration: this.time,
      player: playerStats,
      rows,
    }
  }

  aimRay(origin: Vec3, dir: Vec3, maxDist: number, shell: ShellType): AimRayResult {
    const maxD = Number.isFinite(maxDist) ? Math.max(0, maxDist) : 0
    const dlen = Math.hypot(dir.x, dir.y, dir.z)
    if (!(dlen > 1e-9) || !(maxD > 0)) {
      return {
        point: { x: origin.x, y: origin.y, z: origin.z },
        distance: 0,
        targetId: null,
        targetPart: null,
        effectiveArmor: null,
        penChance: null,
      }
    }
    const dx = dir.x / dlen
    const dy = dir.y / dlen
    const dz = dir.z / dlen
    const endX = origin.x + dx * maxD
    const endY = origin.y + dy * maxD
    const endZ = origin.z + dz * maxD

    let bestDist = Infinity
    let bestKind: 'tank' | 'obstacle' | 'terrain' | null = null
    let bestTank: TankState | null = null
    let bestBoxHit: TankBoxHit | null = null

    for (const t of this.tanks) {
      if (!t.alive || t.team !== 'enemy') continue
      if (!this.spotting.isSpottedByTeam(t.id, 'ally')) continue
      const hit = segmentTankHit(t, origin.x, origin.y, origin.z, endX, endY, endZ)
      if (!hit || hit.t <= 1e-6) continue
      const dist = hit.t * maxD
      if (dist < bestDist) {
        bestDist = dist
        bestKind = 'tank'
        bestTank = t
        bestBoxHit = hit
      }
    }
    const oh = segmentObstacleHit(origin.x, origin.y, origin.z, endX, endY, endZ, false)
    if (oh && oh.t > 1e-6) {
      const dist = oh.t * maxD
      if (dist < bestDist) {
        bestDist = dist
        bestKind = 'obstacle'
      }
    }

    const terrainLimit = Math.min(maxD, bestDist)
    let prevAbove = origin.y - groundHeightAt(origin.x, origin.z)
    if (prevAbove <= 0) {
      bestDist = 0
      bestKind = 'terrain'
    } else if (terrainLimit > 0) {
      let prevD = 0
      let step = 3
      for (;;) {
        const dd = Math.min(step, terrainLimit)
        const x = origin.x + dx * dd
        const y = origin.y + dy * dd
        const z = origin.z + dz * dd
        const above = y - groundHeightAt(x, z)
        if (above <= 0) {
          const frac = prevAbove / (prevAbove - above)
          const hitD = prevD + (dd - prevD) * frac
          if (hitD < bestDist) {
            bestDist = hitD
            bestKind = 'terrain'
          }
          break
        }
        prevAbove = above
        prevD = dd
        if (dd >= terrainLimit) break
        step += 3
      }
    }

    const point: Vec3 =
      bestKind === null || !Number.isFinite(bestDist)
        ? { x: endX, y: endY, z: endZ }
        : {
            x: origin.x + dx * bestDist,
            y: origin.y + dy * bestDist,
            z: origin.z + dz * bestDist,
          }
    const distance = Math.hypot(point.x - origin.x, point.y - origin.y, point.z - origin.z)

    if (bestKind === 'tank' && bestTank && bestBoxHit) {
      const basePart = classifyBoxNormal(
        bestBoxHit.box,
        bestBoxHit.localNx,
        bestBoxHit.localNy,
        bestBoxHit.localNz,
      )
      const part = applyTrackZone(basePart, bestBoxHit.y, bestTank.y)
      const angle = impactAngle(dx, dy, dz, bestBoxHit.nx, bestBoxHit.ny, bestBoxHit.nz)
      const sh = shellSpec(this.player.spec, shell)
      const effArmor = effectiveArmorFor(bestTank.spec, part, angle, sh)
      const penChance = penChanceFor(effArmor, sh.penetration)
      return {
        point,
        distance,
        targetId: bestTank.id,
        targetPart: part,
        effectiveArmor: effArmor,
        penChance,
      }
    }
    return {
      point,
      distance,
      targetId: null,
      targetPart: null,
      effectiveArmor: null,
      penChance: null,
    }
  }
}
