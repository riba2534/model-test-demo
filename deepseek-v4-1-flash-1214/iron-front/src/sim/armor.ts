import { clamp, degToRad } from '../config.ts'
import type { ArmorPart, HitOutcome, ModuleId, PenChance, ShellSpec, TankSpec } from '../types.ts'

export function armorThickness(spec: TankSpec, part: ArmorPart): number {
  const a = spec.armor
  switch (part) {
    case 'hullFront':
      return a.hull.front
    case 'hullSide':
      return a.hull.side
    case 'hullRear':
      return a.hull.rear
    case 'hullTop':
      return a.hull.top
    case 'turretFront':
      return a.turret.front
    case 'turretSide':
      return a.turret.side
    case 'turretRear':
      return a.turret.rear
    case 'turretTop':
      return a.turret.top
    case 'track':
      return a.hull.side
  }
}

export function classifyHullNormal(nx: number, ny: number, nz: number): ArmorPart {
  if (nz > 0.5) return 'hullFront'
  if (nz < -0.5) return 'hullRear'
  if (Math.abs(nx) > 0.5) return 'hullSide'
  if (ny > 0.5) return 'hullTop'
  return 'hullSide'
}

export function classifyTurretNormal(nx: number, ny: number, nz: number): ArmorPart {
  if (nz > 0.5) return 'turretFront'
  if (nz < -0.5) return 'turretRear'
  if (Math.abs(nx) > 0.5) return 'turretSide'
  if (ny > 0.5) return 'turretTop'
  return 'turretSide'
}

export function classifyBoxNormal(box: 'hull' | 'turret', nx: number, ny: number, nz: number): ArmorPart {
  return box === 'hull' ? classifyHullNormal(nx, ny, nz) : classifyTurretNormal(nx, ny, nz)
}

/** Low hull side/front hits strike the track zone. */
export function applyTrackZone(part: ArmorPart, hitY: number, tankY: number): ArmorPart {
  if ((part === 'hullFront' || part === 'hullSide') && hitY < tankY + 0.75) return 'track'
  return part
}

/** Impact angle (radians) between incoming unit shell direction and outward unit normal. */
export function impactAngle(
  shellDirX: number,
  shellDirY: number,
  shellDirZ: number,
  nx: number,
  ny: number,
  nz: number,
): number {
  const cosA = clamp(-(shellDirX * nx + shellDirY * ny + shellDirZ * nz), 0, 1)
  return Math.acos(cosA)
}

export function effectiveArmorFor(spec: TankSpec, part: ArmorPart, angleRad: number, shell: ShellSpec): number {
  const thickness = armorThickness(spec, part)
  if (shell.type === 'HE') {
    return thickness / Math.max(Math.cos(angleRad), 0.1)
  }
  const effAngle = Math.max(0, angleRad - degToRad(shell.normalization))
  return thickness / Math.max(Math.cos(effAngle), 0.08)
}

export function isRicochet(angleRad: number, shell: ShellSpec): boolean {
  if (shell.type === 'HE') return false
  const effAngle = Math.max(0, angleRad - degToRad(shell.normalization))
  const limit = shell.type === 'APCR' ? 75 : 70
  return effAngle > degToRad(limit)
}

export function penChanceFor(effectiveArmor: number, penetration: number): PenChance {
  if (effectiveArmor <= penetration * 0.9) return 'high'
  if (effectiveArmor <= penetration * 1.1) return 'medium'
  if (effectiveArmor <= penetration * 1.25) return 'low'
  return 'none'
}

export interface ArmorOutcomeResult {
  outcome: HitOutcome
  damage: number
  blocked: number
  effectiveArmor: number
  moduleHit: ModuleId | null
}

function rollCritical(rng: () => number): ModuleId | null {
  if (rng() >= 0.22) return null
  const r = rng() * 100
  if (r < 25) return 'engine'
  if (r < 50) return 'track'
  if (r < 70) return 'gun'
  if (r < 85) return 'ammo'
  return 'optics'
}

/**
 * Pure armor resolution for a direct hit. RNG call order is part of the contract's
 * determinism: track roll; then penetration roll, damage roll, crit roll(s) for AP/APCR;
 * penetration roll, damage roll, crit roll(s) for HE penetration; HE splash needs no roll.
 */
export function resolveArmorOutcome(
  spec: TankSpec,
  part: ArmorPart,
  angleRad: number,
  shell: ShellSpec,
  rng: () => number,
): ArmorOutcomeResult {
  const effectiveArmor = effectiveArmorFor(spec, part, angleRad, shell)

  if (part === 'track') {
    let moduleHit: ModuleId | null = null
    if (rng() < 0.55) moduleHit = 'track'
    return {
      outcome: 'tracked',
      damage: 0,
      blocked: shell.damage,
      effectiveArmor,
      moduleHit,
    }
  }

  if (shell.type === 'HE') {
    if (shell.penetration >= effectiveArmor) {
      const damage = Math.round(shell.damage * (0.75 + 0.5 * rng()))
      const moduleHit = rollCritical(rng)
      return {
        outcome: 'penetrated',
        damage,
        blocked: 0,
        effectiveArmor,
        moduleHit,
      }
    }
    const damage = Math.round(shell.damage * 0.45 * Math.max(0, 1 - effectiveArmor / (shell.penetration * 2.2)))
    return {
      outcome: 'heSplash',
      damage,
      blocked: 0,
      effectiveArmor,
      moduleHit: null,
    }
  }

  // AP / APCR
  if (isRicochet(angleRad, shell)) {
    return {
      outcome: 'ricochet',
      damage: 0,
      blocked: shell.damage,
      effectiveArmor,
      moduleHit: null,
    }
  }
  const effPen = shell.penetration * (0.75 + 0.5 * rng())
  if (effPen >= effectiveArmor) {
    const damage = Math.round(shell.damage * (0.75 + 0.5 * rng()))
    const moduleHit = rollCritical(rng)
    return {
      outcome: 'penetrated',
      damage,
      blocked: 0,
      effectiveArmor,
      moduleHit,
    }
  }
  return {
    outcome: 'nonPenetrated',
    damage: 0,
    blocked: shell.damage,
    effectiveArmor,
    moduleHit: null,
  }
}

export function splashDamageFor(shell: ShellSpec, dist: number): number {
  if (shell.splash <= 0 || dist >= shell.splash) return 0
  return Math.round(shell.damage * 0.32 * (1 - dist / shell.splash))
}
