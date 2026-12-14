import { DirectionalLight, HemisphereLight, MeshPhongMaterial, PerspectiveCamera, PointLight, Scene } from 'three'
import type { Models, Slot, Team } from './contract.ts'
import { loadout } from './models/gear.ts'
import { animateSuit, suit } from './models/operator.ts'
import { falloff, finish } from './models/mesh.ts'

const centerline = [0.103, 0.12, 0.096]

export function createModels(scene: Scene): Models {
  const fpCamera = new PerspectiveCamera(65, 16 / 9, 0.014, 6)
  const fpScene = new Scene()
  const sun = new DirectionalLight(0xffedce, 2.25)
  sun.position.set(-3, 6, 1)
  const rim = new DirectionalLight(0x9bd6ff, 3.2)
  rim.position.set(1, 2, -5)
  const pulse = new PointLight(0xff9b44, 0, 1.15)
  fpScene.add(new HemisphereLight(0xd6ecff, 0x968882, 1.86), sun, rim, pulse)

  const glow = falloff(true),
    shadow = falloff(),
    map = finish()
  const coating = new MeshPhongMaterial({ vertexColors: true, map, specular: 0x414956, shininess: 38 })
  const fabric = new MeshPhongMaterial({ vertexColors: true, map, specular: 0x232833, shininess: 19 })
  const gear = ([0, 1, 2] as const).map((slot) => loadout(slot, coating, glow))
  for (const model of gear) {
    fpScene.add(model.group)
    model.group.visible = false
  }
  const teams = ([0, 1] as const).map((team) => suit(team, fabric, glow, shadow))
  const actorsById = new Map<number, { team: Team; play: ReturnType<typeof animateSuit> }>()
  let slot: Slot = 0,
    change = 0,
    walk = 0,
    stride = 0,
    recoil = 0,
    prev = 0,
    swayX = 0,
    swayY = 0
  let yaw: number | undefined,
    pitch = 0
  return {
    fpScene,
    fpCamera,
    update(actors, dt, aim, progress, time) {
      for (let i = 1; i < actors.length; i++) {
        const a = actors[i]
        let character = actorsById.get(a.id)
        if (!character || character.team !== a.team) {
          scene.getObjectByName('operator-' + a.id)?.removeFromParent()
          character = { team: a.team, play: animateSuit(teams[a.team], scene, a.id) }
          actorsById.set(a.id, character)
        }
        character.play(a, dt, time)
      }
      const player = actors[0]
      if (player.slot !== slot) {
        gear[slot].group.visible = false
        slot = player.slot
        change = 1
        recoil = 0
      }
      const { group, arm, flash } = gear[slot]
      pulse.intensity = 0
      group.visible = player.hp > 0 && !(slot === 1 && aim > 0.9)
      const ease = 1 - Math.exp(-dt * 12)
      if (yaw !== undefined) {
        swayX += Math.sin(player.yaw - yaw) * 0.12
        swayY += Math.sin(player.pitch - pitch) * 0.125
      }
      yaw = player.yaw
      pitch = player.pitch
      swayX = Math.max(-0.019, Math.min(0.019, swayX * (1 - ease)))
      swayY = Math.max(-0.016, Math.min(0.016, swayY * (1 - ease)))
      change = Math.max(0, change - dt * 4.8)
      if (!group.visible) return
      if (player.flash > prev) recoil = slot === 1 ? 1.35 : 1
      prev = player.flash
      recoil *= Math.exp(-dt * 14)
      walk += player.speed * dt * 2.36
      stride += (Math.min(1, player.speed / 4) - stride) * ease
      const load = progress < 0 ? 0 : Math.sin(progress * Math.PI)
      const reach = load ** 3
      const focus = aim * (1 - load) * (1 - change)
      const free = 1 - focus
      const x = Math.min(1, fpCamera.aspect / 1.55)
      const rise = Math.sin(time * 2.13) * 0.002 + 0.009 * stride * Math.sin(2 * walk) + swayY
      const drift = Math.sin(walk) * 0.015 * stride + swayX
      group.position.set(
        ((slot === 2 ? 0.158 : 0.19) * x + drift) * free - 0.025 * load,
        ((slot === 2 ? -0.13 : -0.17) + rise) * free -
          centerline[slot] * focus -
          0.25 * change -
          0.032 * load +
          0.009 * recoil,
        (slot === 2 ? -0.422 : -0.55) + focus * 0.052 - 0.04 * load + 0.043 * recoil,
      )
      group.rotation.set(
        0.08 * free - 0.575 * change + 0.16 * load + recoil * (slot === 2 ? 0.16 : 0.062),
        (0.123 * x + drift * 0.48) * free + 0.34 * load,
        (-0.045 + stride * 0.021 * Math.sin(walk)) * free + 0.71 * load - 0.26 * change,
      )
      arm.position.set(-0.06 * reach, 0.114 * reach, (slot === 2 ? -0.031 : 0.172) * reach)
      arm.rotation.set(0.16 * reach, -0.12 * reach, -0.35 * reach)
      flash.visible = player.flash > 0.05
      if (flash.visible) {
        flash.rotation.z = time * 91
        flash.scale.setScalar((0.25 + 0.69 * player.flash) * (slot === 2 ? 0.8 : 1))
        pulse.position.copy(flash.position).applyQuaternion(group.quaternion).add(group.position)
        pulse.position.y += 0.084
        pulse.intensity = 0.22 * player.flash
      }
    },
  }
}
