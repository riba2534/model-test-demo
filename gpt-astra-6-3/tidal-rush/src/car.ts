import { DoubleSide, Group, Mesh, MeshBasicMaterial } from 'three'
import type { CarFactory } from './types'
import { lacquer, paint, Panels } from './car/geometry'
import { body, wing, radius, axle } from './car/body'
import { front, rear } from './car/fascia'
import { wheel, caliper } from './car/wheels'
import { contactShadow, jets, lampGlow } from './car/effects'

export const createCar: CarFactory = (color, detailed) => {
  const root = new Group()
  const chassis = new Group()
  root.add(chassis, contactShadow())

  const shell = new Panels(),
    running = new Panels(),
    brake = new Panels()
  const paintwork = paint(color, 0.68)
  body(shell, paintwork, detailed)
  front(shell, running, paintwork, detailed)
  rear(shell, running, brake, paintwork, detailed)
  wing(shell, paintwork, detailed)

  const finish = lacquer()
  const lights = new MeshBasicMaterial({ vertexColors: true, side: DoubleSide })
  const stopLight = lights.clone()
  const jet = jets()
  const spill = lampGlow()
  spill.material.color.r = 0.21
  root.add(spill)
  chassis.add(
    new Mesh(shell.geometry(), finish),
    new Mesh(running.geometry(), lights),
    new Mesh(brake.geometry(), stopLight),
    jet,
  )

  const rim = wheel(detailed)
  const brakes = detailed ? caliper() : null
  const steering: Group[] = []
  const spinners: Mesh[] = []
  for (const side of [-1, 1]) {
    for (const z of [-axle, axle]) {
      const hub = new Group()
      hub.position.set(0.927 * side, radius, z)
      hub.scale.x = side
      if (z < 0) steering.push(hub)
      const tire = new Mesh(rim, finish)
      spinners.push(tire)
      hub.add(tire)
      if (brakes) hub.add(new Mesh(brakes, finish))
      root.add(hub)
    }
  }

  let elapsed = 0,
    roll = 0,
    pitch = 0,
    spin = 0
  return {
    root,
    update(dt, speed, steer, drift, boost, braking) {
      elapsed += dt
      spin = (spin - (speed * dt) / radius) % (2 * Math.PI)
      for (const wheel of spinners) wheel.rotation.x = spin
      for (const hub of steering)
        hub.rotation.y = Math.max(-0.41, Math.min(0.41, -0.255 * steer + 0.34 * drift))
      const damping = 1 - Math.exp(-dt * 11)
      roll += ((steer * 0.019 + drift * 0.01) * Math.min(1, speed / 32) - roll) * damping
      pitch += ((braking ? -0.013 : 0.01 * boost) - pitch) * damping
      chassis.rotation.set(pitch, 0, roll)
      stopLight.color.setRGB(braking ? 2 : 1, braking ? 14 : 1, braking ? 4 : 1)
      spill.material.color.r = braking ? 2 : 0.21
      jet.visible = boost > 0.005
      if (jet.visible) {
        jet.material.uniforms.time.value = elapsed
        jet.material.uniforms.power.value = Math.min(1, boost * 1.75)
        jet.scale.z = boost * (0.9 + 0.066 * Math.sin(elapsed * 51) + 0.042 * Math.cos(elapsed * 69))
      }
    },
  }
}
