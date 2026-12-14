import {
  AdditiveBlending,
  CircleGeometry,
  Color,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshPhongMaterial,
  ShaderMaterial,
  SphereGeometry,
  type Scene,
  type Texture,
} from 'three'
import type { Actor, Slot, Team } from '../contract.ts'
import { Parts, black, dark, slate, steel, frost, orange, type Point } from './mesh.ts'
import { flare } from './gear.ts'

const sides = [-1, 1]
const flashDepth = [-0.872, -1.088, -0.682]
const colors = [
  { base: 0x12375e, coat: 0x008cd9, trim: 0x3feaff, visor: 0x8effff },
  { base: 0x61212a, coat: 0xe13520, trim: 0xff6421, visor: 0xffb533 },
]

function helmet(team: Team) {
  const h = new Parts()
  const { base, trim, coat, visor } = colors[team]
  h.orb([0, 0, 0], [0.136, 0.158, 0.132], black)
  h.pad([0, 0.059, 0.004], [0.152, 0.124, 0.163], coat)
  h.box([0, 0.038, -0.108], [0.252, 0.096, 0.101], dark, 0.035)
  h.box([0, 0.062, -0.131], [0.28, 0.028, 0.089], base, 0.01, 0.11)
  h.box([0, 0.025, -0.137], [0.223, 0.061, 0.052], visor, 0.019, 0, 0, 0, 1.7)
  h.box([0, 0.04, -0.164], [0.184, 0.01, 0.004], frost)
  h.pad([0, -0.063, -0.092], [0.102, 0.084, 0.078], slate, 0.13)
  h.ring([0, -0.073, -0.162], 0.043, 0.047, black, 'z', 8)
  h.ring([0, -0.073, -0.187], 0.032, 0.006, steel, 'z', 8)
  for (let i = -1; i <= 1; i++) h.box([0, -0.073 + i * 0.016, -0.191], [0.041, 0.006, 0.005], black)
  for (const k of sides) {
    h.box([k * 0.112, -0.011, -0.087], [0.036, 0.071, 0.106], base, 0.013, -0.15, k * 0.38)
    h.ring([k * 0.139, 0.003, 0.016], 0.077, 0.039, dark, 'x', 10)
    h.ring([k * 0.163, 0.006, 0.014], 0.054, 0.018, trim, 'x', 10)
    h.ring([k * 0.174, 0.006, 0.014], 0.036, 0.01, black, 'x', 10)
    h.box([k * 0.052, 0.141, 0.023], [0.03, 0.054, 0.179], base, 0.012)
  }
  h.box([0, 0.034, 0.142], [0.18, 0.051, 0.022], base, 0.008)
  h.box([0, 0.033, 0.154], [0.151, 0.019, 0.008], trim, 0, 0, 0, 0, 2)
  return h
}

function jacket(team: Team) {
  const b = new Parts()
  const { coat, base, trim } = colors[team]
  b.pad([0, 0.038, 0], [0.216, 0.16, 0.147], black)
  b.ring([0, 0.287, 0], 0.174, 0.405, base, 'y', 10, 0.214)
  b.box([0, 0.361, -0.028], [0.422, 0.316, 0.287], dark, 0.055)
  b.ring([0, 0.545, 0], 0.116, 0.179, black, 'y', 8)
  b.box([0, 0.493, 0], [0.37, 0.093, 0.276], coat, 0.025)
  b.box([0, 0.374, -0.149], [0.361, 0.176, 0.102], coat, 0.029)
  b.box([0, 0.392, -0.196], [0.294, 0.061, 0.028], base, 0.009)
  b.box([0, 0.4, -0.212], [0.118, 0.02, 0.011], trim, 0, 0, 0, 0, 2)
  b.box([0, 0.102, 0], [0.4, 0.087, 0.31], slate, 0.02)
  b.box([0, 0.108, -0.168], [0.101, 0.065, 0.025], steel, 0.009)
  for (let i = -1; i <= 1; i++) {
    b.box([i * 0.113, 0.226, -0.16], [0.103, 0.127, 0.094], slate, 0.015)
    b.box([i * 0.113, 0.243, -0.206], [0.073, 0.023, 0.011], black)
  }
  for (const k of sides) {
    b.box([k * 0.183, 0.398, -0.089], [0.066, 0.276, 0.157], base, 0.02, 0.31)
    b.box([k * 0.165, 0.468, -0.157], [0.052, 0.046, 0.041], trim, 0.005, 0.29)
    b.box([k * 0.206, 0.108, 0.026], [0.067, 0.15, 0.112], black, 0.014)
    b.box([k * 0.191, 0.27, 0.106], [0.072, 0.18, 0.084], coat, 0.012)
  }
  b.box([0, 0.32, 0.159], [0.344, 0.39, 0.147], black, 0.034)
  b.box([0, 0.347, 0.22], [0.307, 0.281, 0.091], coat, 0.027)
  b.box([0, 0.381, 0.263], [0.248, 0.145, 0.031], base, 0.012)
  for (let i = -1; i <= 1; i++) b.box([0, 0.378 + i * 0.033, 0.283], [0.153, 0.014, 0.011], trim, 0, 0, 0, 0, 1.8)
  b.box([0, 0.198, 0.237], [0.253, 0.066, 0.068], slate, 0.013)
  b.ring([-0.188, 0.515, 0.153], 0.006, 0.318, black, 'y', 6)
  return b
}

function arms(team: Team, slot: Slot) {
  const b = new Parts()
  const { base, coat, trim } = colors[team]
  // Shoulder pivot at y=1.36. The suit faces local -Z.
  for (const k of sides) {
    const shoulder: Point = [k * 0.244, -0.014, 0]
    const elbow: Point = k === 1 ? [0.335, -0.196, -0.16] : [-0.226, -0.229, -0.259]
    const reach = slot === 2 ? 0.422 : 0.28
    const palm: Point = k === 1 ? [0.112, -0.099, -reach] : [0.035, -0.071, slot === 2 ? -0.427 : -0.55]
    b.link(shoulder, elbow, 0.101, 0.078, base)
    b.pad(shoulder, [0.121, 0.134, 0.142], coat)
    b.pad([k * 0.265, -0.049, -0.035], [0.117, 0.048, 0.139], trim, -0.61)
    b.pad(elbow, [0.086, 0.085, 0.09], black)
    b.link(elbow, palm, 0.084, 0.063, dark)
    b.link([elbow[0] * 0.85, -0.18, elbow[2] - 0.04], palm, 0.081, 0.064, coat)
    b.pad(palm, [0.076, 0.088, 0.078], black)
  }
  if (slot === 2) {
    b.box([0.106, 0.008, -0.468], [0.113, 0.107, 0.249], black, 0.013)
    b.box([0.106, 0.043, -0.473], [0.123, 0.063, 0.191], orange, 0.009)
    b.ring([0.106, 0.026, -0.583], 0.051, 0.071, dark, 'z', 8)
    return b
  }
  b.box([0.107, 0.023, -0.156], [0.086, 0.107, 0.235], slate, 0.012)
  b.box([0.106, 0.026, -0.365], [0.121, 0.142, 0.291], black, 0.019)
  b.box([0.107, 0.026, -0.56], [0.102, 0.108, 0.179], slot === 1 ? frost : slate, 0.014)
  b.box([0.107, -0.063, -0.415], [0.076, 0.147, 0.09], dark, 0.01, -0.22)
  b.ring([0.106, 0.027, -0.722], 0.037, 0.174, dark, 'z', 8)
  if (slot === 1) {
    b.ring([0.106, 0.027, -0.909], 0.036, 0.204, slate, 'z', 8)
    b.ring([0.106, 0.027, -0.987], 0.043, 0.073, black, 'z', 8)
    b.ring([0.106, 0.134, -0.37], 0.063, 0.29, dark, 'z', 12)
    b.ring([0.106, 0.134, -0.521], 0.051, 0.016, trim, 'z', 12)
    b.ring([0.106, 0.134, -0.452], 0.067, 0.019, orange, 'z', 12)
    return b
  }
  b.ring([0.106, 0.027, -0.696], 0.044, 0.025, trim, 'z', 8)
  b.ring([0.106, 0.027, -0.79], 0.043, 0.049, black, 'z', 8)
  b.ring([0.106, 0.125, -0.37], 0.045, 0.133, dark, 'z', 10)
  b.ring([0.106, 0.125, -0.438], 0.033, 0.011, trim, 'z', 10)
  return b
}

function leg(team: Team) {
  const hip = new Parts(),
    knee = new Parts()
  const { base, coat } = colors[team]
  hip.link([0, 0.036, 0], [0, -0.373, 0], 0.114, 0.083, base)
  hip.pad([0, -0.146, 0], [0.119, 0.178, 0.131], base)
  hip.ring([0, -0.183, 0], 0.125, 0.073, dark, 'y', 10)
  hip.box([0, -0.184, -0.087], [0.159, 0.133, 0.106], slate, 0.019)
  hip.box([0, -0.169, -0.143], [0.121, 0.037, 0.014], black)
  knee.ring([0, -0.191, 0], 0.077, 0.379, dark, 'y', 12, 0.095)
  knee.pad([0, 0, -0.018], [0.107, 0.109, 0.11], black)
  knee.box([0, -0.011, -0.099], [0.148, 0.151, 0.058], coat, 0.023, 0.126)
  knee.box([0, -0.156, -0.07], [0.117, 0.145, 0.051], base, 0.014)
  knee.ring([0, -0.265, 0], 0.089, 0.078, black, 'y')
  knee.box([0, -0.339, -0.051], [0.172, 0.123, 0.273], black, 0.035)
  knee.box([0, -0.396, -0.045], [0.178, 0.042, 0.291], dark, 0.012)
  return { hip, knee }
}

export function suit(team: Team, mat: MeshPhongMaterial, glow: Texture, shadow: Texture) {
  const root = new Group()
  const floor = new Mesh(
    new CircleGeometry(0.69, 18),
    new MeshBasicMaterial({ map: shadow, transparent: true, opacity: 0.64, depthWrite: false, color: 0x09102a }),
  )
  floor.rotation.x = -Math.PI / 2
  floor.position.y = 0.014
  floor.scale.y = 0.67
  const body = jacket(team).mesh(mat, 'jacket', true)
  const head = helmet(team).mesh(mat, 'helmet', true)
  const poses = ([0, 1, 2] as const).map((slot) => arms(team, slot).mesh(mat, 'grip', true))
  const grip = poses[0]
  head.position.set(0, 0.721, -0.042)
  grip.position.set(0, 0.476, -0.042)
  const blast = flare(glow)
  blast.name = 'light'
  blast.position.set(0.106, 0.027, -0.872)
  grip.add(blast)
  body.add(head, grip)
  const { hip, knee } = leg(team)
  const upper = hip.mesh(mat, 'hip', true),
    lower = knee.mesh(mat, 'knee', true)
  lower.position.y = -0.405
  upper.add(lower)
  for (const k of sides) {
    const leg = upper.clone()
    leg.name = k === 1 ? 'right' : 'left'
    leg.position.set(k * 0.123, -0.052, 0)
    body.add(leg)
  }
  const shield = new Mesh(
    new SphereGeometry(0.55, 24, 16),
    new ShaderMaterial({
      uniforms: { tint: { value: new Color(colors[team].trim) } },
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      vertexShader: `
      varying float edge;
      void main(){
        vec4 view = modelViewMatrix * vec4(position,1.0);
        edge = 1.0 - clamp(dot(normalize(normalMatrix * normal),normalize(-view.xyz)),0.0,1.0);
        gl_Position = projectionMatrix * view;
      }`,
      fragmentShader: `
      varying float edge;
      uniform vec3 tint;
      void main(){
        gl_FragColor = vec4(tint, 0.035 + 0.6 * pow(edge,3.0));
        #include <colorspace_fragment>
      }`,
    }),
  )
  shield.name = 'shield'
  root.add(body, floor, shield)
  return { root, poses }
}

export function animateSuit(template: ReturnType<typeof suit>, scene: Scene, id: number) {
  const root = template.root.clone()
  root.name = 'operator-' + id
  scene.add(root)
  const body = root.getObjectByName('jacket')!,
    head = root.getObjectByName('helmet')!
  const grip = root.getObjectByName('grip') as Mesh,
    flash = grip.getObjectByName('light')!
  const shield = root.getObjectByName('shield')!
  const legs = [root.getObjectByName('left')!, root.getObjectByName('right')!]
  let phase = id,
    lean = 0,
    crouch = 0,
    fall = 0,
    stride = 0
  return (a: Actor, dt: number, time: number) => {
    const dead = a.hp <= 0
    const ease = 1 - Math.exp(-dt * 16)
    fall = dead ? Math.min(1, fall + dt * 2.1) : 0
    root.visible = fall < 1 || a.respawn > 1.35
    if (!root.visible) return
    phase += a.speed * dt * 2.45
    stride += ((dead ? 0 : Math.min(1, a.speed / 4)) - stride) * ease
    lean += (a.pitch - lean) * ease
    crouch += (Number(a.crouch) - crouch) * ease
    const step = Math.cos(phase) * stride
    const bounce = Math.abs(Math.sin(phase)) * 0.039 * stride + 0.005 * Math.sin(time * 2.4 + id)
    const tilt = 1 - (1 - fall) ** 2
    root.position.set(a.x, a.y, a.z)
    root.rotation.y = a.yaw
    shield.visible = a.shield > 0 && !dead
    if (shield.visible) {
      shield.position.y = 0.9 - 0.24 * crouch
      shield.scale.set(1, 1.82 - 0.43 * crouch, 1.13).multiplyScalar(1 + 0.026 * Math.sin(time * 7))
    }
    grip.geometry = template.poses[a.slot].geometry
    flash.position.z = flashDepth[a.slot]
    body.position.y = (0.882 - 0.53 * crouch + bounce) * (1 - tilt) + 0.246 * tilt
    body.rotation.set(tilt * 1.47 - 0.1 * stride - 0.11 * crouch, 0.047 * step, 0.039 * step)
    head.rotation.set(lean * 0.6 - 0.31 * tilt + 0.071 * stride, 0, 0)
    grip.rotation.set(lean + 0.052 * a.flash + 0.089 * stride - 0.82 * tilt, -0.055 + 0.02 * step, 0)
    for (let j = 0; j < legs.length; j++) {
      const d = j === 0 ? 1 : -1
      const swing = step * d
      const bend = 0.095 + crouch * 1.06 + Math.max(0, d * Math.sin(phase)) * 0.43 * stride
      legs[j].rotation.set(bend + 0.56 * swing + 0.2 * tilt, 0, -0.13 * d)
      legs[j].children[0].rotation.x = -2 * bend
    }
    flash.visible = !dead && a.flash > 0.04
    flash.rotation.z = time * 33
    flash.scale.setScalar(0.26 + 1.44 * a.flash)
  }
}
