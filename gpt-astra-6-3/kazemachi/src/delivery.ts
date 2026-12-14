import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { Batches, paint } from './streets.ts'
import type { Block } from './world.ts'

const placements = [
  [-19.4, -31.67, 1, '#9bbba9', '青 山 生 花', '練馬 480', '32-17'],
  [-1.71, -8.5, 2, '#f5e9ce', '風 見 商 店', '練馬 481', '24-06'],
  [28.32, -9, 2, '#749eba', '海 風 運 送', '練馬 480', '64-28'],
  [31.63, 43, 0, '#efe0cc', '田 中 青 果', '練馬 481', '80-52'],
] as const
export function deliveries(root: T.Group, block: Block) {
  const batch = new Batches()
  const slab = new T.BoxGeometry(),
    moulding = new RoundedBoxGeometry(1, 1, 1, 2, 0.14)
  const tire = new T.CylinderGeometry(1, 1, 1, 28).rotateZ(Math.PI / 2),
    sign = new T.PlaneGeometry()
  const coat = new T.MeshStandardMaterial({ roughness: 0.39, metalness: 0.12 })
  const ink = '#273345',
    silver = '#c7ccd0',
    ivory = '#fcf6df',
    rubber = '#252634'
  const lamps = new T.MeshBasicMaterial({ color: 0xffe6ac })
  for (const [cx, cz, quarter, tint, shop, prefecture, numbers] of placements) {
    const turn = new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 1, 0), (quarter * Math.PI) / 2)
    function part(
      geometry: T.BufferGeometry,
      x: number,
      y: number,
      z: number,
      w: number,
      h: number,
      d: number,
      color: string,
      rx = 0,
      ry = 0,
      rz = 0,
      mat: T.Material = coat,
    ) {
      const rot = turn.clone().multiply(new T.Quaternion().setFromEuler(new T.Euler(rx, ry, rz)))
      const p = new T.Vector3(x, y, z).applyQuaternion(turn).add(new T.Vector3(cx, 0, cz))
      batch.add(
        geometry,
        mat,
        color,
        new T.Matrix4().compose(p, rot, new T.Vector3(w, h, d)),
        geometry !== sign,
      )
    }
    const label = new T.MeshLambertMaterial({
      map: paint(512, 128, (c) => {
        c.fillStyle = ivory
        c.fillRect(0, 0, 512, 128)
        c.fillStyle = '#315064'
        c.font = '800 66px serif'
        c.textAlign = 'center'
        c.fillText(shop, 256, 88)
        c.fillStyle = '#c25343'
        c.fillRect(0, 0, 512, 8)
        c.fillRect(0, 120, 512, 8)
      }),
    })
    const plate = new T.MeshLambertMaterial({
      map: paint(240, 120, (c) => {
        c.fillStyle = '#ffd46f'
        c.fillRect(0, 0, 240, 120)
        c.fillStyle = ink
        c.textAlign = 'center'
        c.font = 'bold 30px sans-serif'
        c.fillText(prefecture, 120, 37)
        c.font = 'bold 74px sans-serif'
        c.fillText(numbers, 120, 105)
      }),
    })
    part(moulding, 0, 0.328, 0, 1.278, 0.328, 3.12, rubber)
    part(moulding, 0, 0.669, 0, 1.461, 0.79, 3.34, tint)
    part(moulding, 0, 1.305, -0.177, 1.443, 0.959, 2.98, ivory)
    part(moulding, 0, 1.76, -0.16, 1.492, 0.106, 3.12, ivory)
    part(moulding, 0, 1.301, 1.385, 1.415, 0.892, 0.364, ivory, -0.242)
    part(moulding, 0, 1.349, 1.461, 1.337, 0.678, 0.22, ink, -0.242)
    part(moulding, 0, 1.351, 1.466, 1.273, 0.627, 0.228, '#50758b', -0.242)
    part(slab, 0, 1.542, 1.539, 1.23, 0.126, 0.014, '#80a6b3', -0.242)
    part(moulding, 0, 0.681, 1.653, 1.273, 0.289, 0.099, ink)
    part(moulding, 0, 1.344, -1.666, 1.229, 0.629, 0.06, ink)
    part(moulding, 0, 1.344, -1.679, 1.153, 0.542, 0.055, '#5d8291')
    for (let i = 0; i < 4; i++) part(slab, 0, 0.583 + i * 0.057, 1.708, 0.654, 0.021, 0.011, silver)
    for (const s of [-1, 1]) {
      part(moulding, 0.336 * s, 1.083, 1.66, 0.528, 0.025, 0.019, rubber, 0, 0, 0.184)
      part(moulding, 0.485 * s, 0.693, 1.7, 0.282, 0.18, 0.054, ivory, 0, 0, 0, lamps)
      part(moulding, 0.622 * s, 0.714, -1.652, 0.136, 0.385, 0.084, '#ad3523')
      part(moulding, 0.622 * s, 0.818, -1.689, 0.124, 0.089, 0.025, '#ff942b')
      part(moulding, 0, 0.4, s * 1.651, 1.473, 0.155, 0.148, silver)
      part(moulding, 0, 0.407, s * 1.724, 0.42, 0.209, 0.031, ink)
      part(sign, 0, 0.407, s * 1.742, 0.372, 0.18, 1, '#ffffff', 0, s > 0 ? 0 : Math.PI, 0, plate)
      part(slab, s * 0.732, 0.624, 0, 0.021, 0.105, 3.137, ivory)
      part(moulding, s * 0.715, 1.328, 0.802, 0.064, 0.614, 0.915, ink)
      part(moulding, s * 0.725, 1.335, 0.801, 0.06, 0.55, 0.848, '#456375')
      part(moulding, s * 0.718, 1.335, 1.29, 0.074, 0.58, 0.243, '#638a9b', -0.26)
      part(slab, s * 0.757, 1.471, 0.79, 0.009, 0.138, 0.843, '#7795a8')
      part(slab, s * 0.734, 0.751, 0.284, 0.023, 0.557, 0.017, ink)
      part(moulding, s * 0.743, 0.944, 0.459, 0.035, 0.05, 0.155, silver)
      part(moulding, s * 0.784, 1.141, 1.317, 0.176, 0.046, 0.051, ink)
      part(moulding, s * 0.859, 1.184, 1.304, 0.125, 0.189, 0.099, ink)
      part(moulding, s * 0.861, 1.184, 1.254, 0.108, 0.149, 0.009, silver)
      part(sign, s * 0.728, 1.342, -0.667, 1.19, 0.32, 1, '#ffffff', 0, (s * Math.PI) / 2, 0, label)
      for (const z of [-1.068, 1.085]) {
        part(tire, s * 0.635, 0.34, z, 0.325, 0.193, 0.325, rubber)
        part(tire, s * 0.664, 0.34, z, 0.279, 0.171, 0.279, '#3d3e42')
        part(tire, s * 0.678, 0.34, z, 0.196, 0.159, 0.196, silver)
        part(tire, s * 0.692, 0.34, z, 0.131, 0.148, 0.131, ink)
        part(tire, s * 0.702, 0.34, z, 0.091, 0.154, 0.091, silver)
        for (let i = 0; i < 6; i++)
          part(
            tire,
            s * 0.767,
            0.34 + 0.147 * Math.sin((i * Math.PI) / 3),
            z + 0.147 * Math.cos((i * Math.PI) / 3),
            0.015,
            0.021,
            0.015,
            ink,
          )
      }
    }
    block(cx, cz, quarter % 2 ? 3.49 : 1.65, quarter % 2 ? 1.65 : 3.49, 1.83)
  }
  const parked = new T.Group()
  parked.name = 'deliveries'
  batch.flush(parked)
  root.add(parked)
  return (dusk: number) => lamps.color.set(0xffe7c6).multiplyScalar(0.77 + 0.96 * dusk)
}
