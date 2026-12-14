import type { Controls, Driver, Race, RaceFactory, Track } from './types.ts'

const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x))
function ease(x: number, target: number, rate: number, dt: number) {
  const delta = x - target
  return Math.abs(delta) < 0.001 ? target : target + delta * Math.exp(-rate * dt)
}

interface Car extends Driver {
  lateral: number
  turbo: number
  jet: number
  lastPad: number
  recovery: number
  nextBurst: number
}

function grid(i: number): Car {
  const row = Math.ceil(i / 2)
  return {
    s: row * 7,
    x: i === 0 || i === 5 ? 0 : i % 2 ? -3.5 : 3.5,
    yaw: 0,
    speed: 0,
    steer: 0,
    drift: 0,
    boost: 0,
    finish: 0,
    lateral: 0,
    turbo: 0,
    jet: 0,
    lastPad: -Infinity,
    recovery: 0,
    nextBurst: 4 + ((i * 3.3) % 8),
  }
}

// Uniform samples keep spline evaluation out of the fixed-step simulation.
function sampleBends(track: Track) {
  const count = Math.ceil(track.length / 4)
  const bends = Array.from({ length: count }, (_, i) => track.at((i * track.length) / count).curvature)
  return (s: number) => {
    const u = (s * count) / track.length
    const i = Math.floor(u)
    return bends[i % count] + (bends[(i + 1) % count] - bends[i % count]) * (u - i)
  }
}

export const createRace: RaceFactory = (track, laps, rivals, difficulty) => {
  const cars = Array.from({ length: rivals + 1 }, (_, i) => grid(i))
  const player = cars[0]
  const line = track.length * laps
  const edge = track.halfWidth - 1.18
  // A rotated car needs more space between its centre and the guardrail.
  const limit = (car: Car) => edge - 1.9 * Math.abs(Math.sin(car.yaw))
  const bendAt = sampleBends(track)
  const wrap = (distance: number) => distance - track.length * Math.round(distance / track.length)
  let flashTime = 0
  let slide = 0
  let slideTime = 0
  let wall = 0
  let nitroDown = false
  let request = 0

  const race: Race = {
    drivers: cars,
    time: 0,
    charge: 0,
    bottles: 1,
    lap: 1,
    place: cars.length,
    flash: '',
    hit: 0,
    step(dt, input) {
      if (player.finish || dt <= 0) return
      flashTime -= dt
      if (flashTime <= 0) race.flash = ''
      race.hit = Math.max(0, race.hit - dt * 3.2)
      for (let i = 0; i < cars.length; i++) {
        const car = cars[i]
        car.turbo = Math.max(0, car.turbo - dt)
        car.jet = Math.max(0, car.jet - dt)
        car.recovery = Math.max(0, car.recovery - dt)
        const bend = bendAt(car.s)
        if (i === 0) drive(input, bend, dt)
        else rival(car, i, bend, dt)
        advance(car, bend, dt)
      }
      contacts()
      race.time = player.finish || race.time + dt
      race.lap = Math.min(laps, 1 + Math.floor(player.s / track.length))
      race.place = 1
      for (let i = 1; i < cars.length; i++) {
        const other = cars[i]
        if (player.finish ? other.finish && other.finish < player.finish : other.s > player.s) race.place++
      }
    },
  }

  function flash(text: string) {
    race.flash = text
    flashTime = 0.86
  }

  function endSlide() {
    slide = 0
    slideTime = 0
  }

  function drift(input: Controls, bend: number, dt: number) {
    const car = player
    const moving = car.speed > 13 && car.recovery === 0 && !input.brake && !wall
    if (!moving) endSlide()
    if (slide && !input.drift) {
      if (slideTime >= 0.28) {
        car.jet = Math.max(car.jet, 0.4 + Math.min(0.65, slideTime * 0.48))
        flash(car.turbo ? '氮气叠喷' : slideTime >= 0.95 ? '强力小喷' : '小喷')
      }
      endSlide()
    }
    if (moving && input.drift && Math.abs(input.steer) > 0.3) {
      if (slide !== Math.sign(input.steer)) slideTime = 0
      slide = Math.sign(input.steer)
    }
    if (slide) {
      slideTime += dt
      // Sliding into the bend recovers more energy than sliding on a straight.
      const alignment = clamp(bend * slide * 94, 0, 1)
      if (race.bottles < 2) {
        race.charge += dt * (0.38 + 0.52 * alignment) * Math.min(1, car.speed / 44)
        if (race.charge >= 1) {
          race.charge -= 1
          race.bottles++
          flash('氮气就绪')
        }
      }
    }
    car.drift = ease(car.drift, slide, slide ? 8 : 11, dt)
  }

  function drive(input: Controls, bend: number, dt: number) {
    const car = player
    if (input.reset) {
      endSlide()
      wall = 0
      car.x = car.yaw = car.lateral = car.drift = car.steer = car.jet = car.turbo = 0
      car.speed = Math.min(car.speed, 18)
      car.recovery = 0.45
      race.hit = 0
      flash('已复位')
    }

    if (input.nitro && !nitroDown) request = 0.2
    nitroDown = input.nitro
    if (request > 0 && !input.brake && !car.turbo && race.bottles && (input.throttle || car.speed > 4)) {
      request = 0
      race.bottles--
      car.turbo = 2.25
      flash(car.jet ? '氮气叠喷' : '氮气加速')
    }
    request = Math.max(0, request - dt)
    if (input.brake) car.turbo = car.jet = 0
    drift(input, bend, dt)
    car.steer = ease(car.steer, clamp(input.steer, -1, 1), 13, dt)

    // Frenet coordinates: the road supplies the base heading. At speed the
    // tyres understeer outwards. A held drift trades grip for extra rotation.
    const load = clamp(bend * (5 + car.speed * 1.28), -1.5, 1.5)
    const slip = Math.abs(car.drift)
    const turn = car.steer * (0.28 - slip * 0.09) + car.drift * 0.15
    const centering = -car.x * 0.58 * (1 - Math.abs(car.steer)) * Math.min(1, car.speed / 14)
    const sideways = car.speed * clamp(turn - load * 0.205, -0.38, 0.38) + centering
    car.lateral = ease(car.lateral, sideways, 10 - slip * 4, dt)
    const yaw = wall ? wall * 0.035 : car.steer * 0.215 + car.drift * 0.44 - load * 0.055
    car.yaw = ease(car.yaw, yaw * Math.min(1, car.speed / 10), 10, dt)
    car.x += car.lateral * dt

    const cornerLoss = Math.max(0, Math.abs(load) - Math.sign(load) * turn * 3) * 4.8
    const drag = slip * (5 - 3 * clamp(load * car.drift, 0, 1))
    const top = (car.turbo ? (car.jet ? 87 : 82) : car.jet ? 74 : 61.5) - cornerLoss - drag
    const power = car.turbo ? 36 : car.jet ? 29 : 22 - car.speed * 0.19
    if (input.brake) car.speed = Math.max(0, car.speed - 36 * dt)
    else if (input.throttle || car.turbo || car.jet) car.speed += clamp(top - car.speed, -16 * dt, power * dt)
    else car.speed = Math.max(0, car.speed - 8 * dt)

    // One impact per contact. Grinding against the rail limits speed without
    // constantly shaking the camera, and steering away releases immediately.
    const boundary = limit(car)
    if (car.x * wall < boundary - 1.4) wall = 0
    if (Math.abs(car.x) > boundary) {
      const impact = Math.abs(car.lateral)
      const side = Math.sign(car.x)
      car.x = side * boundary
      car.lateral = wall ? 0 : -side * Math.min(7, impact * 0.65)
      if (!wall && !car.recovery && car.speed > 5) {
        race.hit = clamp(impact / 20, 0.18, 1)
        car.speed *= 0.91 - race.hit * 0.18
        car.recovery = 0.45
        car.jet = 0
        endSlide()
        flash('擦墙')
      }
      wall = side
      if (car.speed > 40) car.speed = Math.max(40, car.speed - 45 * dt)
    }
  }

  function rival(car: Car, i: number, bend: number, dt: number) {
    // Give each rival a line and a burst rhythm, then adjust for nearby cars.
    const ahead = bendAt(car.s + 18)
    let target = 4.4 * Math.sin(i * 2.4 + car.s * 0.018) + clamp(ahead * 170, -2.5, 2.5)
    for (const pad of track.pads) {
      const distance = wrap(pad.s - car.s)
      if (distance > -4 && distance < 68 && (i + difficulty) % 3 !== 0) {
        target = pad.x
        break
      }
    }
    for (const other of cars) {
      if (other === car || other.finish) continue
      const gap = wrap(other.s - car.s)
      if (gap <= -3 || gap > 19 || Math.abs(other.x - car.x) > 2.65) continue
      const side =
        Math.abs(other.x) > edge - 3 ? -Math.sign(other.x) : Math.sign(car.x - other.x) || (i % 2 ? 1 : -1)
      target = other.x + 3.2 * side
      break
    }
    const steer = clamp((clamp(target, -edge + 0.7, edge - 0.7) - car.x) * 0.35, -1, 1)
    car.steer = ease(car.steer, steer, 8, dt)
    car.lateral = car.steer * Math.min(car.speed * 0.24, 13)
    const sliding = Math.abs(bend) > 0.009 && car.speed > 34 && i % 3 !== 0
    car.drift = ease(car.drift, sliding ? Math.sign(bend) * 0.77 : 0, 6, dt)
    car.yaw = car.steer * 0.2 + car.drift * 0.39
    const boundary = limit(car)
    car.x = clamp(car.x + car.lateral * dt, -boundary, boundary)
    if (race.time > car.nextBurst && Math.abs(ahead) < 0.014) {
      car.turbo = 1.2 + difficulty * 0.35
      car.nextBurst = race.time + 11 + i * 0.6 - difficulty * 1.8
    }
    const pace = 45 + 6 * difficulty + i * 0.98 + Math.sin(race.time * 0.8 + i * 4) * 2.6
    const catchup = clamp((player.s - car.s) * 0.025, -2, 3)
    const top = pace + catchup - Math.min(6, 305 * Math.abs(ahead)) + (car.turbo ? 17 : car.jet ? 12 : 0)
    const power = car.turbo || car.jet ? 25 : 15 + difficulty * 2 - car.speed * 0.1
    car.speed += clamp(top - car.speed, -13 * dt, power * dt)
  }

  function advance(car: Car, bend: number, dt: number) {
    for (const pad of track.pads) {
      const gap = wrap(pad.s - car.s)
      if (Math.abs(gap) > 4.5 || Math.abs(car.x - pad.x) > 2.5 || car.speed < 1) continue
      const center = car.s + gap
      if (center <= car.lastPad + 0.01) continue
      car.lastPad = center
      car.jet = 1.05
      if (car === player) flash('加速带')
    }
    car.boost = ease(car.boost, car.turbo ? 1 : car.jet ? 0.75 : 0, 17, dt)
    const apex = clamp(bend * car.x * 0.65, -0.065, 0.065)
    const progress = Math.max(0, car.speed - Math.abs(car.lateral) * 0.085) * (1 + apex) * dt
    car.s += progress
    if (!car.finish && car.s >= line) {
      car.finish = race.time + dt * (1 - (car.s - line) / progress)
      if (car === player) car.s = line
    }
  }

  function contacts() {
    for (let i = 0; i < cars.length; i++) {
      const a = cars[i]
      if (a.finish) continue
      for (let j = i + 1; j < cars.length; j++) {
        const b = cars[j]
        if (b.finish) continue
        const gap = wrap(a.s - b.s)
        if (Math.abs(gap) > 5.2 || Math.abs(a.x - b.x) >= 2.15) continue
        const front = gap >= 0 ? a : b
        const rear = gap >= 0 ? b : a
        const side = Math.sign(rear.x - front.x) || -Math.sign(front.x) || 1
        const separation = 2.15 - Math.abs(rear.x - front.x)
        const shift = Math.min(separation, Math.max(0, 5.2 - Math.abs(gap)) * 0.6)
        const share = clamp(shift * 0.72, shift - (limit(front) + side * front.x), limit(rear) - side * rear.x)
        rear.x += side * share
        front.x -= side * (shift - share)
        if (!rear.recovery && rear.speed > front.speed + 2) {
          rear.speed -= Math.min(7, (rear.speed - front.speed) * 0.6)
          rear.recovery = 0.4
          if (a === player) race.hit = Math.max(race.hit, 0.32)
        }
      }
    }
  }

  return race
}
