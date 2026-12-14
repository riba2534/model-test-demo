import * as T from 'three'
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { writeFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { createRobot, attachCopter } from '../src/robots.ts'
import { createHuman } from '../src/heroes.ts'
import { cast, rotorName } from '../src/cast.ts'

const output = process.argv[2]
if (!output) throw new Error('请指定模型输出目录')
mkdirSync(output, { recursive: true })
globalThis.FileReader = class {
  async readAsArrayBuffer(blob) {
    this.result = await blob.arrayBuffer()
    this.onloadend?.({ target: this })
  }
}
const create = (i) => (i === 0 || i === 5 ? createRobot(i) : createHuman(i, attachCopter))
const names = ['Doraemon', 'Nobita', 'Shizuka', 'Gian', 'Suneo', 'Dorami']
function clip(i, action, speed, flying, nodes) {
  const hero = create(i)
  const moving = []
  hero.root.traverse((o) => moving.push(o))
  assert.equal(nodes.length, moving.length)
  const human = i >= 1 && i <= 4
  const freq = human
    ? Math.min(2.45, 0.68 + (0.28 * speed) / [1, 1, 1, 1.15, 0.9][i])
    : (4.8 + 11.1 * Math.min(speed / 6.4, 1)) / (2 * Math.PI)
  const length = flying ? (21 * 2 * Math.PI) / 33 : speed ? Math.round(freq * 3) / freq : 4
  const frames = Math.round(length * 40),
    dt = length / frames
  const times = Array.from({ length: frames + 1 }, (_, k) => k * dt)
  const tracks = [],
    samples = nodes.map(() => ({ position: [], quaternion: [], scale: [] }))
  for (let k = -48; k < frames; k++) {
    hero.update(k * dt, dt, speed, flying)
    if (k < 0) continue
    const taper = T.MathUtils.smoothstep(k, frames - 8, frames)
    moving.forEach((n, j) => {
      for (const key of ['position', 'scale', 'quaternion']) {
        const data = samples[j][key]
        const v = n[key].clone()
        if (key === 'scale' && !n.visible) v.setScalar(0.000001)
        if (taper > 0 && !(flying && n.name === 'blades')) {
          const first = v.clone().fromArray(data)
          if (key === 'quaternion') v.slerp(first, taper)
          else v.lerp(first, taper)
        }
        data.push(...v.toArray())
      }
    })
  }
  samples.forEach((props, j) => {
    for (const [prop, values] of Object.entries(props)) {
      if (j === 0) continue
      const q = prop === 'quaternion'
      const count = q ? 4 : 3
      const Track = q ? T.QuaternionKeyframeTrack : T.VectorKeyframeTrack
      const base = nodes[j][prop].toArray()
      const constant = values.every((x, k) => x === base[k % count])
      // Also reset the copter, eyelids and moving limbs when another clip ends.
      if (constant && nodes[j].isMesh && prop !== 'scale') continue
      const track = new Track(nodes[j].name + '.' + prop, times, values.concat(values.slice(0, count)))
      tracks.push(track.optimize())
    }
  })
  return new T.AnimationClip(action, length, tracks)
}
for (const [i, name] of names.entries()) {
  const hero = create(i)
  const nodes = []
  hero.root.traverse((n) => {
    n.name = String((n === hero.root ? name : n.name || n.type) + '_' + nodes.length).replace(
      /[^a-zA-Z0-9_-]/g,
      '_',
    )
    if (!n.visible) n.scale.setScalar(0.000001)
    n.visible = true
    nodes.push(n)
  })
  hero.root.updateMatrixWorld(true)
  const actions = [
    ['Idle', 0, false],
    ['Walk', 3.6, false],
    ['Run', 6.4, false],
    ['Flight', 9, true],
  ]
  const animations = actions.map(([action, speed, flying]) => clip(i, action, speed, flying, nodes))
  const data = await new GLTFExporter().parseAsync(hero.root, {
    binary: true,
    animations,
    onlyVisible: false,
    trs: true,
  })
  const result = await new GLTFLoader().parseAsync(data, '')
  assert.equal(result.animations.length, 4)
  const mixer = new T.AnimationMixer(result.scene)
  const rotor = result.scene.getObjectByName(nodes.find((n) => n.name.startsWith(rotorName)).name)
  let jointCount = 0
  result.scene.traverse((o) => {
    if (o.isSkinnedMesh) jointCount += o.skeleton.bones.length
  })
  assert.equal(jointCount, [1, 3, 4].includes(i) ? 5 : 0)
  const bounds = new T.Box3()
  for (const action of result.animations) {
    mixer.stopAllAction()
    mixer.clipAction(action).play()
    for (const fraction of [0, 0.13, 0.26, 0.5, 0.86, 0.996]) {
      mixer.setTime(fraction * action.duration)
      result.scene.updateMatrixWorld(true)
      bounds.setFromObject(result.scene, true)
      assert.ok(
        bounds.max.y > 0.91 &&
          bounds.max.y < 2.3 &&
          bounds.min.y > -0.25 &&
          bounds.min.x > -1.46 &&
          bounds.max.x < 1.46,
      )
      assert.equal(rotor.scale.x > 0.1, action.name === 'Flight')
    }
  }
  writeFileSync(join(output, name + '.glb'), Buffer.from(data))
  console.log(name, cast[i], data.byteLength, jointCount, result.animations.map((a) => a.name).join('/'))
}
