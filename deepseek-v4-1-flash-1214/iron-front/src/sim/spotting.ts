import { clamp } from '../config.ts'
import type { Team } from '../config.ts'
import type { SpotEvent, TankState } from '../types.ts'
import { concealmentAt } from '../world/cover.ts'
import { lineOfSight } from '../world/collision.ts'
import { FIRING_CONCEAL_DURATION, SPOT_LOST_DELAY } from './tuning.ts'

export function isFiringRecently(tank: TankState, time: number): boolean {
  return time - tank.lastFireTime < FIRING_CONCEAL_DURATION
}

export function computeCamouflage(baseCamo: number, concealment: number, firing: boolean, speed: number): number {
  const cover = concealment * (firing ? 0.35 : 1)
  const movePenalty = Math.min(0.12, (Math.abs(speed) / 8) * 0.12)
  const cam = baseCamo + cover - movePenalty - (firing ? 0.1 : 0)
  return clamp(cam, 0, 0.85)
}

export function spotRangeFor(observer: TankState, camo: number): number {
  const opticsFactor = observer.modules.optics ? 0.7 : 1
  return observer.spec.viewRange * opticsFactor * (1 - camo)
}

/** Whether `observer` can spot `target` at the current moment. */
export function spotCheck(observer: TankState, target: TankState, time: number): boolean {
  const d = Math.hypot(target.x - observer.x, target.z - observer.z)
  const firing = isFiringRecently(target, time)
  const cam = computeCamouflage(target.spec.camo, concealmentAt(target.x, target.z), firing, target.speed)
  if (d > spotRangeFor(observer, cam)) return false
  return lineOfSight(observer.x, observer.y + 2.4, observer.z, target.x, target.y + 1.4, target.z)
}

export interface SpottingEventsResult {
  events: SpotEvent[]
}

/**
 * Per-team persistent spotting state. A tank remains spotted for 2.5 s after losing
 * line of sight, and the nearest ally observer on acquisition is remembered as spotter.
 */
export class SpottingSystem {
  private spotted = new Map<number, { ally: boolean; enemy: boolean }>()
  private until = new Map<number, { ally: number; enemy: number }>()
  private spotter = new Map<number, number | null>()

  private ensure(tankId: number): void {
    if (!this.spotted.has(tankId)) {
      this.spotted.set(tankId, { ally: false, enemy: false })
      this.until.set(tankId, { ally: -1, enemy: -1 })
      this.spotter.set(tankId, null)
    }
  }

  isSpottedByTeam(tankId: number, team: Team): boolean {
    return this.spotted.get(tankId)?.[team] ?? false
  }

  spotterOf(tankId: number): number | null {
    return this.spotter.get(tankId) ?? null
  }

  evaluate(tanks: TankState[], time: number): SpottingEventsResult {
    const events: SpotEvent[] = []
    const seen = new Map<number, { ally: boolean; enemy: boolean }>()
    const coverCache = new Map<number, number>()
    const camoCache = new Map<number, number>()
    const nearestAlly = new Map<number, { id: number; d: number }>()

    for (const t of tanks) {
      this.ensure(t.id)
      const cover = concealmentAt(t.x, t.z)
      coverCache.set(t.id, cover)
      t.inBush = cover > 0.2
      seen.set(t.id, { ally: false, enemy: false })
      if (!t.alive) continue
    }

    const camoOf = (t: TankState): number => {
      let c = camoCache.get(t.id)
      if (c === undefined) {
        const firing = isFiringRecently(t, time)
        c = computeCamouflage(t.spec.camo, coverCache.get(t.id) ?? 0, firing, t.speed)
        camoCache.set(t.id, c)
      }
      return c
    }

    for (const observer of tanks) {
      if (!observer.alive) continue
      for (const target of tanks) {
        if (!target.alive || target.team === observer.team) continue
        const d = Math.hypot(target.x - observer.x, target.z - observer.z)
        if (d > spotRangeFor(observer, camoOf(target))) continue
        if (!lineOfSight(observer.x, observer.y + 2.4, observer.z, target.x, target.y + 1.4, target.z)) continue
        const flag = seen.get(target.id)
        if (!flag) continue
        flag[observer.team] = true
        if (observer.team === 'ally' && target.team === 'enemy') {
          const prev = nearestAlly.get(target.id)
          if (!prev || d < prev.d || (d === prev.d && observer.id < prev.id)) {
            nearestAlly.set(target.id, { id: observer.id, d })
          }
        }
      }
    }

    for (const t of tanks) {
      if (!t.alive) continue
      const s = seen.get(t.id)
      const flags = this.spotted.get(t.id)
      const until = this.until.get(t.id)
      if (!s || !flags || !until) continue
      for (const team of ['ally', 'enemy'] as Team[]) {
        const visible = s[team]
        if (visible) until[team] = time + SPOT_LOST_DELAY
        const now = visible || time < until[team]
        const was = flags[team]
        if (now !== was) {
          flags[team] = now
          events.push({ type: 'spot', tankId: t.id, team, spotted: now })
          if (team === 'ally') {
            if (now) {
              const best = nearestAlly.get(t.id)
              this.spotter.set(t.id, best ? best.id : null)
            } else {
              this.spotter.set(t.id, null)
            }
          }
        } else if (now && team === 'ally' && this.spotter.get(t.id) == null) {
          const best = nearestAlly.get(t.id)
          if (best) this.spotter.set(t.id, best.id)
        }
      }
      t.spottedByPlayer = this.isSpottedByTeam(t.id, 'ally')
      t.isSpotted = this.isSpottedByTeam(t.id, 'enemy')
    }

    return { events }
  }
}
