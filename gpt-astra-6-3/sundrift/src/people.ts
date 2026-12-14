import * as T from 'three'
import { waterY } from './bay'
import { paintwork, visibleRange } from './fleetRig'
import { dist, ground, type Game } from './game'
export { walks, walkingPose } from './walks'
export { makeHands } from './peopleHands'
import { footShadows, peopleShapes } from './peopleShapes'

const tops = [0x283754, 0xe04451, 0xef8342, 0xf9edda, 0x188885, 0x6b98b7, 0x623854, 0xdec196]
const tones = [0xc2825d, 0xecbb98, 0xa76042, 0x80462b, 0xe8ae83]
const trousers = [0x263446, 0x8b7961, 0x26242c, 0x39507b, 0xe5dfd5]
const ink = 0x20242b,
  ivory = 0xffecd1

import { legPose, armPose, articulation, afloat, waterLeg, waterArm, type WaterPose } from './peoplePose'
import { motion, type Motion } from './street'
export { step } from './peoplePose'

export function makeCrowd(scene: T.Scene) {
  const passenger = motion(),
    swimmer = motion()
  const meshes = { ...peopleShapes(), shadow: footShadows() }
  const batches = Object.values(meshes)
  scene.add(...batches)
  const bone = new T.Object3D(),
    color = new T.Color()
  const root = new T.Matrix4(),
    upper = new T.Matrix4(),
    head = new T.Matrix4()
  const arm = new T.Matrix4(),
    lowerArm = new T.Matrix4(),
    shoe = new T.Matrix4(),
    transform = new T.Matrix4()
  const thigh = new T.Matrix4(),
    shin = new T.Matrix4(),
    spine = new T.Matrix4(),
    hips = new T.Matrix4(),
    waist = new T.Matrix4()
  function local(
    parent: T.Matrix4 | undefined,
    out: T.Matrix4,
    x: number,
    y: number,
    z: number,
    rx = 0,
    ry = 0,
    rz = 0,
    w = 1,
    h = 1,
    d = 1
  ) {
    bone.position.set(x, y, z)
    bone.rotation.set(rx, ry, rz, 'YXZ')
    bone.scale.set(w, h, d)
    bone.updateMatrix()
    if (parent) out.multiplyMatrices(parent, bone.matrix)
    else out.copy(bone.matrix)
  }
  function part(
    key: keyof typeof meshes,
    parent: T.Matrix4,
    tint: number,
    x = 0,
    y = 0,
    z = 0,
    w = 1,
    h = 1,
    d = 1,
    rx = 0,
    ry = 0,
    rz = 0
  ) {
    const mesh = meshes[key]
    local(parent, transform, x, y, z, rx, ry, rz, w, h, d)
    mesh.setMatrixAt(mesh.count, transform)
    if (mesh !== meshes.shadow) mesh.setColorAt(mesh.count, color.setHex(tint))
    mesh.count++
  }
  function features(
    index: number,
    skin: number,
    hair: number,
    hero: boolean,
    female: boolean,
    near: boolean,
    cap: boolean
  ) {
    part('face', head, skin)
    part('hair', head, hair)
    if (cap) {
      const fabric = hero ? ink : trousers[index % 5]
      part('cap', head, fabric)
      part('oval', head, fabric, 0, 0.173, -0.111, 0.101, 0.012, 0.095, -0.096)
      if (hero) {
        part('box', head, 0x0e111c, 0, 0.19, 0.113, 0.087, 0.021, 0.012)
        part('box', head, ivory, 0.026, 0.191, 0.12, 0.018, 0.017, 0.006)
        part('oval', head, 0x3b414f, 0, 0.273, 0, 0.012, 0.008, 0.012)
        part('box', head, ivory, 0, 0.217, -0.11, 0.047, 0.012, 0.008)
      }
    } else if (female) {
      part('oval', head, hair, 0, 0.092, 0.09, 0.086, 0.149, 0.067)
      part('oval', head, hair, 0, 0.197, 0.138, 0.066, 0.063, 0.069)
    } else if (index % 3 === 1) {
      part('oval', head, hair, 0.019, 0.226, -0.04, 0.078, 0.05, 0.084, 0, 0, -0.22)
    }
    if (!near) return
    const shades = hero || index % 5 === 2
    if (!female && !cap) {
      for (let j = 0; j < 4; j++)
        part(
          'oval',
          head,
          hair,
          -0.033 + j * 0.022,
          0.236 - j * 0.002,
          -0.052,
          0.045,
          0.028,
          0.067,
          -0.364,
          0.29,
          -0.08
        )
    }
    if (female && !cap) {
      for (const side of [-1, 1]) {
        part('oval', head, hair, side * 0.081, 0.112, 0.037, 0.018, 0.093, 0.037, 0.25, 0, -0.068 * side)
      }
    }
    for (const side of [-1, 1]) {
      part('oval', head, skin, side * 0.088, 0.094, 0, 0.014, 0.029, 0.019, 0.19)
      part('oval', head, 0x834737, side * 0.099, 0.096, 0, 0.004, 0.016, 0.009, 0.19)
      part('oval', head, hair, side * 0.081, 0.136, -0.025, 0.009, 0.029, 0.02)
      if (hero || female) part('oval', head, 0xfbd086, side * 0.098, 0.075, -0.007, 0.006, 0.006, 0.006)
      if (shades) {
        part('oval', head, 0x151719, side * 0.043, 0.116, -0.102, 0.041, 0.027, 0.009, 0, -side * 0.29)
        part('lens', head, 0xffffff, side * 0.043, 0.116, -0.106, 0.037, 0.023, 0.009, 0, -side * 0.29)
        part('box', head, ink, side * 0.084, 0.124, -0.039, 0.007, 0.008, 0.107, 0, -side * 0.08)
        part('box', head, 0xf6c994, side * 0.085, 0.125, -0.083, 0.008, 0.004, 0.016, 0, -side * 0.14)
      } else {
        part('oval', head, 0x4b2725, side * 0.035, 0.113, -0.096, 0.019, 0.006, 0.005, 0, -side * 0.33)
        part('oval', head, 0xe3c4ae, side * 0.035, 0.111, -0.097, 0.016, 0.004, 0.005, 0, -side * 0.33)
        part('oval', head, 0x251813, side * 0.032, 0.112, -0.101, 0.006, 0.006, 0.004)
      }
      part('oval', head, hair, side * 0.035, 0.136, -0.099, 0.023, 0.004, 0.005, 0, -side * 0.27, side * 0.12)
      part('oval', head, skin, side * 0.011, 0.078, -0.108, 0.008, 0.006, 0.009)
      part('oval', head, 0x573126, side * 0.009, 0.075, -0.113, 0.004, 0.003, 0.005)
      if (hero) {
        part(
          'oval',
          head,
          hair,
          side * 0.012,
          0.056,
          -0.105,
          0.016,
          0.004,
          0.004,
          0,
          -side * 0.31,
          -side * 0.12
        )
      }
    }
    if (shades) part('box', head, ink, 0, 0.119, -0.111, 0.031, 0.006, 0.007)
    part('oval', head, skin, 0, 0.096, -0.109, 0.011, 0.029, 0.014, -0.32)
    part('oval', head, skin, 0, 0.082, -0.117, 0.011, 0.011, 0.011)
    part('oval', head, 0xa05f4c, 0, 0.043, -0.104, 0.022, 0.005, 0.005)
    part('oval', head, 0x482827, 0, 0.047, -0.106, 0.023, 0.002, 0.005)
    if (hero || (!female && index % 4 === 2)) part('beard', head, 0x58352b)
  }
  function jacket() {
    part('windbreaker', upper, 0xffffff)
    part('jacket', upper, 0x242936, 0, 0, 0, 1.024, 1, 1.041)
    part('hood', upper, 0x3b414f)
    part('hem', upper, ink, 0, 0.005, 0, 1.055, 1, 1.075)
    part('box', upper, 0xc5b6a1, 0, 0.34, -0.155, 0.016, 0.029, 0.011)
    for (const s of [-1, 1]) {
      part('box', upper, ivory, s * 0.083, 0.39, -0.141, 0.069, 0.014, 0.008, 0, -s * 0.3)
    }
  }
  function raceKit(trim: number, hero: boolean) {
    // Hard shell, brow vent, chin guard, mirrored wraparound visor and webbing.
    part('oval', head, ink, 0, 0.116, 0, 0.132, 0.158, 0.149)
    part('oval', head, trim, 0, 0.153, 0.004, 0.136, 0.141, 0.157)
    part('oval', head, ivory, 0, 0.163, 0.004, 0.069, 0.14, 0.16)
    part('oval', head, ink, 0, 0.126, -0.039, 0.139, 0.092, 0.15)
    part('lens', head, 0x91faff, 0, 0.125, -0.049, 0.138, 0.079, 0.15)
    part('oval', head, trim, 0, 0.045, -0.087, 0.111, 0.049, 0.096)
    part('box', head, ink, 0, 0.043, -0.179, 0.075, 0.029, 0.014)
    part('oval', head, ink, 0, 0.223, -0.096, 0.126, 0.018, 0.114, 0.11)
    for (const s of [-1, 1]) {
      part('oval', head, ink, s * 0.134, 0.117, 0.004, 0.011, 0.039, 0.038)
      part('oval', head, ivory, s * 0.141, 0.117, 0.004, 0.007, 0.02, 0.02)
      part('box', upper, ink, s * 0.119, 0.25, 0.105, 0.056, 0.477, 0.044, 0.014, s * 0.38, -s * 0.103)
    }
    if (hero) return
    part('box', upper, ink, 0, 0.263, 0.132, 0.207, 0.126, 0.028)
    part('box', upper, trim, 0, 0.253, 0.149, 0.177, 0.063, 0.008)
    for (const x of [-0.044, 0, 0.044])
      part('box', upper, ink, x, 0.253, 0.155, 0.019, 0.065, 0.003, 0, 0, -0.46)
  }
  function body(
    x: number,
    z: number,
    yaw: number,
    motion: Motion,
    index: number,
    t: number,
    range: number,
    hero = false,
    paintMode = false,
    toss = 0,
    water?: WaterPose
  ) {
    const { phase } = motion
    const near = range < 42
    const female = !hero && index % 3 === 0
    const height = hero ? 1.025 : female ? 0.913 + 0.01 * (index % 7) : 0.948 + 0.014 * (index % 6)
    const width = female ? 0.845 : hero ? 1.049 : 0.958 + 0.043 * (index % 4)
    const boat = water?.boat
    const top = hero ? 0xf75720 : boat ? paintwork[index] : tops[index % tops.length]
    const pants = hero ? 0x304053 : boat ? ink : trousers[index % 5]
    const skin = hero ? 0xbe7d58 : tones[(index * 3 + 1) % 5]
    const hair = hero ? 0x261f1d : [0x302626, 0x74422c, 0x191b1f, 0x432925][index % 4]
    const swing = Math.sin(phase) * Math.abs(motion.stride)
    const lift = motion.lift ?? 0
    if (water) local(undefined, root, x, waterY(x, z, t) + (boat?.lift ?? 0), z, boat?.pitch, yaw, boat?.bank)
    else local(undefined, root, x, ground(x, z) + lift, z, 0, yaw, 0, width, height, height)
    // Beyond 54 m the entire silhouette is only about 25 pixels tall.
    if (!water && range > 54 && !motion.fighting && (motion.action === 'idle' || motion.action === 'flee')) {
      const y = 0.942 - 0.045 * swing * swing
      part('distantShirt', root, top, 0, y, 0)
      part('oval', root, skin, 0, y + 0.645, -0.021, 0.09, 0.145, 0.101)
      part('oval', root, hair, 0, y + 0.758, 0, 0.096, 0.072, 0.111)
      part('shadow', root, 0, 0, 0.004, 0, 0.98, 1, 0.71)
      for (const s of [-1, 1]) {
        const lift = 0.095 * Math.max(0, s * Math.cos(phase))
        part('distantLimb', root, pants, s * 0.09, y + lift, 0, 1, 1, 1, s * swing * 0.36)
        part('distantLimb', root, skin, s * 0.216, y + 0.392, 0, 0.67, 0.7, 0.66, -s * swing * 0.41)
        part('oval', root, ink, s * 0.09, 0.063 + lift, -s * swing * 0.3 - 0.04, 0.064, 0.065, 0.133)
      }
      return
    }
    const f = articulation(motion, t, index, paintMode, toss)
    if (water) afloat(water, phase, t, f)
    const { hipX, hipY, hipZ } = f
    local(undefined, spine, hipX, hipY + f.breath, hipZ, f.pitch, f.twist, f.bank)
    upper.multiplyMatrices(root, spine)
    local(
      undefined,
      hips,
      hipX,
      hipY,
      hipZ,
      water ? f.pitch : 1.2 * f.floor + 0.26 * f.seat,
      f.pelvisYaw,
      f.bank * 0.24
    )
    if (!water?.first) {
      if (!hero) part('torso', upper, top)
      part('oval', upper, skin, 0, 0.543, -0.024, 0.069, 0.102, 0.075)
      part('oval', upper, ink, 0, 0.51, -0.01, 0.101, 0.023, 0.089)
      if (hero) jacket()
      local(upper, head, 0, 0.563, -0.043, f.headPitch, f.headYaw, -f.bank * 0.37)
      if (boat) raceKit(paintwork[index], hero)
      else features(index, skin, hair, hero, female, near, hero || index % 4 === 1)
      waist.multiplyMatrices(root, hips)
      part('waist', waist, pants)
    }
    if (!water)
      part(
        'shadow',
        root,
        0,
        0,
        0.004 - lift / height,
        hipZ + 0.19 * f.floor,
        1.13 - lift * 0.34,
        1,
        0.834 + f.drop * 1.46 - lift * 0.24
      )
    if (f.floor > 0.15) part('shadow', root, 0, 0, 0.005, hipZ + 0.5 * f.floor, 0.96, 1, 0.876)
    for (const side of [-1, 1]) {
      if (!water?.first) {
        if (water) waterLeg(water, phase, t, side, hips, thigh, shin, shoe)
        else legPose(motion, f, side, hips, thigh, shin, shoe)
        if (!water && near && lift < 0.04)
          part(
            'shadow',
            root,
            0,
            shoe.elements[12],
            0.005 - lift / height,
            shoe.elements[14] - 0.04,
            0.328,
            1,
            0.48
          )
        thigh.premultiply(root)
        shin.premultiply(root)
        shoe.premultiply(root)
        part('thigh', thigh, pants, 0, 0, 0, 1, 0.426, 1)
        part('calf', shin, pants, 0, 0, 0, 1, 0.426, 1)
        part('shoe', shoe, hero ? 0xf5ead9 : index % 2 ? 0x272d3a : 0xe2dccc)
        if (near) {
          part('shoe', shoe, 0x252835, 0, 0.002, -0.002, 1.024, 0.297, 1.024)
          if (hero) {
            part('box', shoe, top, 0, 0.071, 0.085, 0.05, 0.027, 0.012, -0.178)
            for (let k = 0; k < 4; k++)
              part('box', shoe, 0xf9d0ac, 0, 0.122 - k * 0.01, -0.058 - k * 0.024, 0.078, 0.008, 0.01, 0.36)
          }
        }
      }
      if (water) waterArm(water, phase, t, side, spine, arm, lowerArm)
      else armPose(motion, f, side, spine, arm, lowerArm)
      arm.premultiply(root)
      lowerArm.premultiply(root)
      if (hero) {
        if (!water?.first) part('racingSleeve', arm, 0xffffff, 0, 0, 0, 1, 0.31, 1)
        part('racingSleeve', lowerArm, 0xf3e9e5, 0, -0.002, 0, 0.737, 0.224, 0.766)
        part('cuff', lowerArm, ink, 0, -0.239, 0, 1.096, 1, 1.069)
      } else {
        part('arm', arm, skin, 0, 0, 0, 0.94, 0.31, 0.94)
        part('sleeve', arm, top, 0, 0, 0, 1, 0.31, 1)
        part('forearm', lowerArm, skin, 0, 0, 0, 1, 0.255, 1)
      }
      if (boat) {
        part('oval', lowerArm, ink, 0, -0.299, 0, 0.06, 0.074, 0.064)
        part('oval', lowerArm, top, 0, -0.288, -0.051, 0.045, 0.049, 0.017)
        part('oval', lowerArm, ink, 0, -0.285, -0.055, 0.041, 0.043, 0.016)
        part('oval', lowerArm, ink, -side * 0.048, -0.313, 0.016, 0.021, 0.047, 0.022, 0, 0, -0.332 * side)
        if (near) {
          for (let j = 0; j < 4; j++) {
            const x = (j - 1.5) * 0.026
            part('oval', lowerArm, ink, x, -0.342, -0.007, 0.016, 0.039, 0.045)
            part('oval', lowerArm, 0x373b47, x, -0.336, -0.038, 0.013, 0.024, 0.024)
          }
          for (const x of [-0.018, 0, 0.018])
            part('box', lowerArm, ivory, x, -0.29, -0.07, 0.009, 0.021, 0.003, 0, 0, 0.392)
          part('box', lowerArm, top, 0, -0.245, -0.052, 0.04, 0.01, 0.007)
        }
        continue
      }
      const closed = f.fighting && f.drop < 0.39
      if (hero) {
        part('oval', lowerArm, ink, 0, -0.286, 0, 0.042, 0.053, 0.052)
        part('box', lowerArm, top, side * 0.042, -0.285, 0.002, 0.004, 0.012, 0.038)
        if (side > 0 && f.carry && toss < 0.21) {
          const k = 1 - T.MathUtils.smoothstep(toss, 0.03, 0.21)
          part('paintBall', lowerArm, 0xffffff, -0.035, -0.345, -0.037, k, k, k, 0.33, 0.19, -0.6)
        }
      }
      if (closed) {
        part('hand', lowerArm, skin, 0, -0.312, 0, 1.35, 0.866, 1.342)
        for (let j = 0; j < 4; j++)
          part('oval', lowerArm, skin, -side * 0.015, -0.351, 0.033 - j * 0.023, 0.037, 0.029, 0.016, 0.096)
        part('oval', lowerArm, skin, -side * 0.043, -0.31, -0.011, 0.019, 0.019, 0.042, -0.22)
      } else {
        part('hand', lowerArm, skin, 0, -0.292, 0)
        if (near) part('oval', lowerArm, skin, -side * 0.021, -0.291, -0.036, 0.017, 0.044, 0.017, 0.412)
      }
      if (near) {
        if (hero || index % 3 === 1) part('oval', lowerArm, ink, 0, -0.231, 0, 0.048, 0.029, 0.05)
        if (hero && side < 0) {
          part('oval', lowerArm, 0xc6ceda, -0.044, -0.23, 0.011, 0.011, 0.029, 0.026)
          part('oval', lowerArm, 0x1a263b, -0.049, -0.23, 0.011, 0.008, 0.023, 0.021)
        }
      }
    }
  }
  return (g: Game) => {
    for (const m of batches) m.count = 0
    for (const pose of g.fight.crowd) {
      const range = dist(pose, g.player)
      if (range > 123) continue
      body(pose.x, pose.z, pose.yaw, pose, pose.style, g.time, range)
    }
    const waiting = g.jobs.current
    if (waiting?.action === 'pickup') {
      const { at, yaw } = waiting
      const x = at.x + Math.cos(yaw) * 6.2 + Math.sin(yaw) * 0.7
      const z = at.z - Math.sin(yaw) * 6.2 + Math.cos(yaw) * 0.7
      const range = dist(g.player, { x, z })
      if (range < 90) body(x, z, yaw + Math.PI * 0.5, passenger, 13, g.time, range)
    }
    const sea = g.sea
    if (sea.riding) {
      const b = sea.boat
      body(b.x, b.z, b.yaw, passenger, 0, g.time, 0, true, false, 0, {
        boat: b,
        speed: b.speed,
        first: g.firstPerson,
      })
    } else if (sea.swimming && !g.firstPerson) {
      const p = g.walker
      const yaw = sea.swimYaw
      swimmer.phase = g.fight.hero.phase
      body(p.x, p.z, yaw, swimmer, 0, g.time, 0, true, false, 0, {
        speed: p.speed,
      })
    } else if (!g.driver && !g.firstPerson) {
      const p = g.walker
      body(p.x, p.z, p.yaw, g.fight.hero, 0, g.time, 0, true, g.paintMode, g.toss)
    }
    for (const [i, b] of sea.rivals.entries()) {
      const range = dist(b, sea.riding ? sea.boat : g.player)
      if (range < visibleRange && i < 3)
        body(b.x, b.z, b.yaw, passenger, i + 1, g.time, range, false, false, 0, { boat: b, speed: b.speed })
    }
    for (const m of batches) {
      m.visible = m.count > 0
      m.instanceMatrix.clearUpdateRanges()
      m.instanceMatrix.addUpdateRange(0, m.count * 16)
      m.instanceMatrix.needsUpdate = true
      if (m.instanceColor) {
        m.instanceColor.clearUpdateRanges()
        m.instanceColor.addUpdateRange(0, m.count * 3)
        m.instanceColor.needsUpdate = true
      }
    }
  }
}
