import { CAPTURE_TIME } from '../config.ts'
import type { Team } from '../config.ts'
import type { TankState } from '../types.ts'
import { BASES } from '../world/mapLayout.ts'
import { CAPTURE_DECAY_RATE } from './tuning.ts'

export interface CaptureRuntime {
  ally: number
  enemy: number
  disputedAlly: boolean
  disputedEnemy: boolean
}

export interface CaptureStepResult {
  allyChanged: boolean
  enemyChanged: boolean
  allyDisputedChanged: boolean
  enemyDisputedChanged: boolean
  winner: Team | null
}

function inBase(tank: TankState, base: { x: number; z: number; radius: number }): boolean {
  return Math.hypot(tank.x - base.x, tank.z - base.z) <= base.radius
}

/**
 * Advance both capture bars one step. Allies capture the enemy base; enemies capture
 * the ally base. Up to 3 tanks speed up capture; contested circles freeze progress;
 * empty circles decay progress slowly.
 */
export function updateCapture(state: CaptureRuntime, tanks: TankState[], dt: number): CaptureStepResult {
  const prevAlly = state.ally
  const prevEnemy = state.enemy
  const prevDA = state.disputedAlly
  const prevDE = state.disputedEnemy

  const enemyBase = BASES.enemy
  const allyBase = BASES.ally
  let allyOnEnemyBase = 0
  let enemyOnEnemyBase = 0
  let enemyOnAllyBase = 0
  let allyOnAllyBase = 0
  for (const t of tanks) {
    if (!t.alive) continue
    if (t.team === 'ally') {
      if (inBase(t, enemyBase)) allyOnEnemyBase++
      if (inBase(t, allyBase)) allyOnAllyBase++
    } else {
      if (inBase(t, enemyBase)) enemyOnEnemyBase++
      if (inBase(t, allyBase)) enemyOnAllyBase++
    }
  }

  // ally team capturing the enemy base
  if (allyOnEnemyBase > 0 && enemyOnEnemyBase > 0) {
    state.disputedAlly = true
  } else {
    state.disputedAlly = false
    if (allyOnEnemyBase > 0) {
      state.ally = Math.min(1, state.ally + dt * (1 / CAPTURE_TIME) * Math.min(allyOnEnemyBase, 3))
    } else if (state.ally > 0) {
      state.ally = Math.max(0, state.ally - CAPTURE_DECAY_RATE * dt)
    }
  }

  // enemy team capturing the ally base
  if (enemyOnAllyBase > 0 && allyOnAllyBase > 0) {
    state.disputedEnemy = true
  } else {
    state.disputedEnemy = false
    if (enemyOnAllyBase > 0) {
      state.enemy = Math.min(1, state.enemy + dt * (1 / CAPTURE_TIME) * Math.min(enemyOnAllyBase, 3))
    } else if (state.enemy > 0) {
      state.enemy = Math.max(0, state.enemy - CAPTURE_DECAY_RATE * dt)
    }
  }

  let winner: Team | null = null
  if (state.ally >= 1) winner = 'ally'
  else if (state.enemy >= 1) winner = 'enemy'

  return {
    allyChanged: state.ally !== prevAlly,
    enemyChanged: state.enemy !== prevEnemy,
    allyDisputedChanged: state.disputedAlly !== prevDA,
    enemyDisputedChanged: state.disputedEnemy !== prevDE,
    winner,
  }
}
