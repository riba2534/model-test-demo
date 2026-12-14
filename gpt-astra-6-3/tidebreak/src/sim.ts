import { GEAR, DURATION, LIMIT, RESPAWN, eye, forward } from './contract.ts'
import type { Actor, Controls, Difficulty, Event, Match, V } from './contract.ts'
import { intersect, move, nearest, path, scenery } from './sim/space.ts'

const names = ['你', 'Frost', 'Vega', 'Orca', 'Echo', 'Blaze', 'Kite', 'Nova']
const positions = [1.3, -8.1, 9.8, -13.6]
const damage = [30, 110, 39]
const distance = (a: V, b: V) => Math.hypot(a.x - b.x, a.z - b.z)
const viewpoint = (a: Actor) => ({ x: a.x, y: eye(a), z: a.z })
const random = (a: number, b: number) => a + Math.random() * (b - a)

function loadout() {
  return {
    ammo: GEAR.map((g) => Number(g.mag)),
    reserve: GEAR.map((g) => Number(g.reserve)),
    cooldown: 0,
    reload: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    grounded: true,
    bloom: 0,
    enemy: -1,
    nextScan: 0,
    reaction: 0,
    strafe: 1,
    sidestep: 0,
    targetY: 0,
    waypoint: { x: 0, z: 0 },
    goal: { x: 0, z: 0 },
    reroute: 0,
    patrol: false,
  }
}
type State = ReturnType<typeof loadout>

function clearShot(a: Actor, b: Actor) {
  const from = viewpoint(a)
  const v = { x: b.x - a.x, y: 0, z: b.z - a.z }
  for (const offset of [0.44, 0.03]) {
    v.y = eye(b) - offset - from.y
    if (scenery(from, v) >= 1) return eye(b) - offset
  }
  return 0
}

function turn(a: Actor, yaw: number, pitch: number, dt: number) {
  const delta = yaw - a.yaw
  const angle = Math.atan2(Math.sin(delta), Math.cos(delta))
  const blend = 1 - Math.exp(-12 * dt)
  a.yaw += angle * blend
  a.pitch += (pitch - a.pitch) * blend
  return Math.abs(angle) < 0.15
}

function route(a: Actor, s: State, dt: number) {
  s.reroute -= dt
  if (s.reroute <= 0 || Math.hypot(a.x - s.waypoint.x, a.z - s.waypoint.z) < 0.4) {
    if (Math.hypot(a.x - s.goal.x, a.z - s.goal.z) < 1.7) {
      s.patrol = !s.patrol
      s.goal = nearest({ x: random(-12, 12), z: (a.team ? 1 : -1) * (s.patrol ? 3 : 13) })
    }
    s.waypoint = path(a, s.goal)
    s.reroute = 0.45
  }
  const x = s.waypoint.x - a.x,
    z = s.waypoint.z - a.z
  turn(a, Math.atan2(-x, -z), 0, dt)
  const scale = 4.5 / Math.max(0.4, Math.hypot(x, z))
  move(a, s, x * scale, z * scale, false, dt)
}

export function createMatch(difficulty: Difficulty): Match {
  const actors: Actor[] = names.map((name, id) => ({
    id,
    name,
    team: id < 4 ? 0 : 1,
    x: 0,
    y: 0,
    z: 0,
    yaw: 0,
    pitch: 0,
    hp: 100,
    kills: 0,
    deaths: 0,
    streak: 0,
    respawn: 0,
    shield: 0,
    slot: id === 2 || id === 6 ? 1 : id === 3 || id === 7 ? 2 : 0,
    speed: 0,
    crouch: false,
    eyeHeight: 1.58,
    flash: 0,
  }))
  const state = actors.map(loadout)
  const player = actors[0]
  let jumping = false

  function spawn(a: Actor) {
    const s = (state[a.id] = loadout())
    const sign = a.team ? -1 : 1
    const options = positions.map((x) => ({ x: sign * x, y: 0, z: 24 * sign }))
    let point = options[a.id % 4]
    if (a.deaths) {
      let best = -Infinity
      for (const option of options) {
        let score = Math.random() * 4
        for (const b of actors) {
          if (!b.hp || b === a) continue
          const dist = distance(option, b)
          if (dist < 1.4) score -= 50
          if (a.team !== b.team) score += Math.min(18, dist)
        }
        if (score > best) {
          best = score
          point = option
        }
      }
    }
    Object.assign(a, point, {
      hp: 100,
      shield: 1.8,
      yaw: a.team ? Math.PI : 0,
      pitch: 0,
      flash: 0,
      crouch: false,
      eyeHeight: 1.58,
      speed: 0,
      respawn: 0,
    })
    s.goal = nearest({ x: a.deaths ? random(-13, 13) : point.x, z: -sign * 12 })
  }

  actors.forEach(spawn)
  const match: Match = {
    player,
    actors,
    time: DURATION,
    score: [0, 0],
    over: false,
    step,
    get ammo() {
      return state[0].ammo
    },
    get reserve() {
      return state[0].reserve
    },
    get reload() {
      return state[0].reload
    },
  }

  function reload(a: Actor, s: State, events: Event[]) {
    const k = a.slot
    if (!s.reload && s.ammo[k] < GEAR[k].mag && s.reserve[k]) {
      s.reload = GEAR[k].reload
      events.push({ type: 'reload', id: a.id })
    }
  }

  function shoot(a: Actor, s: State, events: Event[], dir: V) {
    const k = a.slot
    if (s.reload || s.cooldown > 0 || !s.ammo[k]) return
    s.ammo[k]--
    s.cooldown = GEAR[k].interval
    s.bloom = Math.min(1, s.bloom + 0.33)
    a.flash = 1
    a.shield = 0
    const from = viewpoint(a)
    let t = scenery(from, dir)
    let victim: Actor | undefined
    let head = false
    for (const b of actors) {
      if (b.team === a.team || !b.hp || b.shield > 0) continue
      const impact = intersect(from, dir, b)
      if (impact.t < t) {
        victim = b
        head = impact.head
        t = impact.t
      }
    }
    const to = { x: a.x + t * dir.x, y: from.y + t * dir.y, z: a.z + t * dir.z }
    const power = a === player ? (head ? 110 : damage[k]) : [19, 50, 26][k] * (head ? 1.45 : 1)
    const dealt = victim ? Math.min(victim.hp, Math.round(power)) : 0
    events.push({ type: 'shot', id: a.id, slot: k, from, to, hit: victim?.id ?? null, head, damage: dealt })
    if (!victim) return
    victim.hp -= dealt
    if (victim.hp > 0) return
    victim.respawn = RESPAWN
    victim.streak = 0
    victim.deaths++
    victim.speed = 0
    state[victim.id].reload = 0
    a.kills++
    a.streak++
    events.push({ type: 'kill', id: a.id, victim: victim.id, streak: a.streak, head, slot: k })
    if (++match.score[a.team] === LIMIT) match.over = true
  }

  function control(a: Actor, s: State, c: Controls, events: Event[], dt: number) {
    a.yaw = c.yaw
    a.pitch = c.pitch
    a.crouch = c.crouch
    a.eyeHeight += ((c.crouch ? 1.04 : 1.58) - a.eyeHeight) * (1 - Math.exp(-dt * 16))
    if (c.slot !== null && a.slot !== c.slot) {
      a.slot = c.slot
      s.reload = 0
      s.cooldown = Math.max(s.cooldown, 0.2)
      s.bloom = 0
      events.push({ type: 'switch', id: a.id })
    }
    const speed = (a.crouch ? 2.5 : c.aim ? 3.4 : 6.25) / Math.max(1, Math.hypot(c.forward, c.right))
    const dir = forward(c.yaw)
    move(
      a,
      s,
      (dir.x * c.forward - dir.z * c.right) * speed,
      (dir.z * c.forward + dir.x * c.right) * speed,
      c.jump && !jumping,
      dt,
    )
    jumping = c.jump
    if (c.reload || s.ammo[a.slot] === 0) reload(a, s, events)
    if (c.fire && !s.reload && s.cooldown <= 0) {
      const spread =
        (s.bloom * 0.018 + (a.speed > 1 ? 0.006 : 0) + (!s.grounded ? 0.03 : 0)) * (c.aim ? 0.24 : a.crouch ? 0.5 : 1)
      shoot(a, s, events, forward(a.yaw + random(-spread, spread), a.pitch + random(-spread, spread)))
    }
  }

  function bot(a: Actor, s: State, events: Event[], dt: number) {
    const level = a.team ? difficulty : 1
    s.nextScan -= dt
    s.reaction -= dt
    if (s.nextScan <= 0 || (s.enemy >= 0 && actors[s.enemy].hp === 0)) {
      let closest = 48,
        id = -1
      for (const b of actors) {
        if (a.team === b.team || !b.hp || b.shield > 0) continue
        const d = distance(a, b) * (b.id === s.enemy ? 0.7 : 1)
        if (d > closest) continue
        const height = clearShot(a, b)
        if (!height) continue
        closest = d
        s.targetY = height
        id = b.id
      }
      if (id !== s.enemy) s.reaction = random(0.26, 0.54) * [1.45, 1, 0.66][level]
      s.enemy = id
      s.nextScan = random(0.09, 0.16)
    }
    if (!s.ammo[a.slot]) reload(a, s, events)
    const b = actors[s.enemy]
    if (!b) {
      route(a, s, dt)
      return
    }
    const dx = b.x - a.x,
      dz = b.z - a.z,
      range = Math.max(0.1, Math.hypot(dx, dz))
    const yaw = Math.atan2(-dx, -dz),
      pitch = Math.atan2(s.targetY - eye(a), range)
    const ready = turn(a, yaw, pitch, dt)
    s.sidestep -= dt
    if (s.sidestep <= 0) {
      s.sidestep = random(0.5, 1.3)
      s.strafe = -Math.sign(s.strafe) * random(0.7, 2.4)
    }
    const advance = range > 18 ? 1.6 : range < 4 ? -1.7 : 0.2
    move(a, s, (dx * advance - dz * s.strafe) / range, (dz * advance + dx * s.strafe) / range, false, dt)
    if (!ready || s.reaction > 0 || s.reload || s.cooldown > 0) return

    const error = (0.37 + 0.023 * range) * [1.6, 1, 0.7][level]
    const spread = Math.atan2(error, range)
    shoot(a, s, events, forward(yaw + random(-spread, spread), pitch + random(-spread, spread)))
    s.cooldown = Math.max(s.cooldown, random(0.14, 0.25))
    if (a.slot !== 1 && s.ammo[a.slot] % 5 === 0) s.cooldown += random(0.26, 0.5)
  }

  function step(dt: number, input: Controls): Event[] {
    const events: Event[] = []
    if (match.over || dt <= 0) return events
    match.time = Math.max(0, match.time - dt)
    if (!match.time) {
      match.over = true
      return events
    }
    for (const a of actors) {
      const s = state[a.id]
      a.flash = Math.max(0, a.flash - dt * 12)
      if (!a.hp) {
        a.respawn -= dt
        if (a.respawn <= 0) {
          spawn(a)
          events.push({ type: 'respawn', id: a.id })
        }
        continue
      }
      a.shield = Math.max(0, a.shield - dt)
      s.bloom = Math.max(0, s.bloom - dt * 2.1)
      s.cooldown = Math.max(0, s.cooldown - dt)
      if (s.reload > 0) {
        s.reload = Math.max(0, s.reload - dt)
        if (!s.reload) {
          const k = a.slot
          const transfer = Math.min(GEAR[k].mag - s.ammo[k], s.reserve[k])
          s.ammo[k] += transfer
          s.reserve[k] -= transfer
        }
      }
      if (a === player) control(a, s, input, events, dt)
      else bot(a, s, events, dt)
      if (match.over) break
    }
    return events
  }
  return match
}
