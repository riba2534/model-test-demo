/** 实例化的构件：长幡、阙楼、金人、石兽、螭首、塔腰火盆 */
import { InstancedMesh, Matrix4, type BufferGeometry } from 'three'
import type { LitMaterial } from '../render/lit.ts'
import { Geo, type V3 } from './geo.ts'
import { C } from './kit.ts'
import { CHOIR, CHOIR_FIRE, PIER, PLAZA_FIRE, PLINTH_R, PLINTH_Y, RAMP, RAMP_FIRE, RE, RF, RS, SIGNAL, TIERS, TY, rampY, wallFree, type Face } from './layout.ts'
import { PYRAMID } from './types.ts'
import { beastGeometry, chiGeometry, colossusGeometry, towerGeometry } from './statues.ts'
import type { Sculpt } from './sdf.ts'

const H = PYRAMID.height, T = PYRAMID.top
/** 位置、朝向（绕 y，0 朝 +z）、缩放 */
type Put = [x: number, y: number, z: number, yaw: number, s: number]
const YAW = [Math.PI, Math.PI / 2, 0, -Math.PI / 2] as const
/** 面局部坐标（u 沿面、r 向外）转世界 */
const onFace = (f: Face, u: number, r: number): [number, number] => (f === 0 ? [-u, -r] : f === 1 ? [r, -u] : f === 2 ? [u, r] : [-r, u])

export function instances(name: string, g: BufferGeometry, m: LitMaterial, list: Put[]): InstancedMesh {
  const o = new InstancedMesh(g, m, list.length), a = new Matrix4(), b = new Matrix4()
  list.forEach(([x, y, z, yaw, s], i) => o.setMatrixAt(i, a.makeTranslation(x, y, z).multiply(b.makeRotationY(yaw)).scale({ x: s, y: s, z: s } as never)))
  o.name = name; o.castShadow = true; o.computeBoundingSphere()
  return o
}

/** 长幡：旗杆、横担、幡面。幡面坐标在顶点着色器里随风展开 */
export function bannerGeometry(nx: number, ny: number, seg: number): BufferGeometry {
  const g = new Geo(2000), pole = 8.8, hoist = 6.1, fly = 1.35, y1 = pole - 0.55
  g.part = 14; g.mat = C.LACQUER; g.seed = 0.3
  g.lathe([[0.06, 0], [0.04, pole]], seg, { uScale: 0.4 })
  g.mat = C.BRONZE; g.lathe([[0.14, 0], [0.13, 0.35], [0.07, 0.42]], seg)
  g.mat = C.GOLD; g.lathe([[0.04, pole], [0.075, pole + 0.05], [0.03, pole + 0.12], [0.06, pole + 0.26], [0.045, pole + 0.4], [0, pole + 0.68]], seg)
  g.mat = C.BANNER; g.seed = 0
  const b = g.n
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
    const u = i / nx, v = j / ny, tail = v < 0.16 ? Math.abs(u * 2 - 1) * (0.16 - v) * hoist * 0.9 - (0.16 - v) * hoist * 0.45 : 0
    g.v(u * fly + 0.05, y1 - hoist + v * hoist - tail, 0, 0, 0, 1, u, v)
  }
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const o = b + j * (nx + 1) + i; g.quad(o, o + 1, o + nx + 2, o + nx + 1) }
  return g.build()
}

export interface Scatter { fine: InstancedMesh; coarse: InstancedMesh; towers: InstancedMesh; backTowers: InstancedMesh; colossi: InstancedMesh; beasts: InstancedMesh; chis: InstancedMesh; bowls: InstancedMesh; bowlFire: [V3, number][] }

export function buildScatter(kit: LitMaterial, cloth: LitMaterial, beast: Sculpt): Scatter {
  const fine: Put[] = [], coarse: Put[] = [], towers: Put[] = [], backTowers: Put[] = [], colossi: Put[] = [], beasts: Put[] = [], chis: Put[] = [], bowls: Put[] = [], bowlFire: [V3, number][] = []
  // 塔顶四缘，避开鼎与御道口
  const e = T - 0.75
  for (const z of [-21, -14, -7, 0, 7, 14, 21]) if (Math.abs(z) > 9) for (const s of [-1, 1]) fine.push([s * e, H, z, 0, 0.92])
  for (const x of [-22, -16, -11, 11, 16, 22]) fine.push([x, H, e, 0, 0.92])
  for (const x of [-22.6, 22.6]) fine.push([x, H, -e, 0, 0.92])
  // 御道两侧垂带
  const cx = (RAMP.stair + RAMP.cheek) / 2
  for (let i = 0; i < TIERS; i++) for (const t of [0.02, 0.5]) for (const s of [-1, 1]) {
    const r = RS[i] + (RE[i] - RS[i]) * t; if (i === TIERS - 1 && t > 0.4) continue
    ;(i > 4 ? fine : coarse).push([s * cx, rampY(r) + RAMP.cheekRise * 0.55, -r, 0, 1])
  }
  for (let i = 0; i < TIERS - 1; i++) for (const f of [0, 1, 2, 3] as Face[]) {
    const y = TY[i + 1], n = Math.floor((RE[i] - 8) / PIER)
    // 台沿长幡
    for (let k = -n; k <= n; k++) {
      const u = (k + 0.5) * PIER
      if (Math.abs(u) > RE[i] - 9 || Math.abs(u) < 24 || (f === 0 && i === SIGNAL.tier && Math.abs(u) < 98) || (i === TIERS - 2) || (f === 2 && k & 1)) continue
      const [x, z] = onFace(f, u, RE[i] - 0.1); coarse.push([x, y, z, 0, f === 0 ? 1 : 1.15])
    }
    // 转角阙楼：随高度缩小，子阙一侧沿面
    if (f === 0 || f === 2) for (const s of [-1, 1]) {
      const k = [1.65, 1.5, 1.4, 1.28, 1.16, 1.0, 0.85, 0.62][i], o = RE[i] - 4.6 * k
      ;(f === 0 && i < 5 ? towers : backTowers).push([s * o, y, (f === 0 ? -1 : 1) * o, s * (f === 0 ? 1 : -1) > 0 ? Math.PI : 0, k])
    }
  }
  // 御道起点的双阙，与各级台面上夹御道的小阙
  for (const s of [-1, 1]) {
    towers.push([s * 40, PLINTH_Y, -382, s > 0 ? 0 : Math.PI, 2.7])
    for (const i of [0, 1, 2]) towers.push([s * (RAMP.cheek + 7), TY[i + 1], -(RE[i] - 6), s > 0 ? 0 : Math.PI, 0.95])
    // 十二金人
    for (let k = 0; k < 6; k++) colossi.push([s * (78 + k * 36), PLINTH_Y, -383.5, Math.PI, 17])
    for (let i = 0; i < TIERS; i++) beasts.push([s * (RAMP.cheek + 1.6), i ? TY[i] : 0, i ? -(RE[i - 1] - 1.2) : -(PLINTH_R - 0.4), Math.PI, i ? 1.35 : 1.9])
  }
  beasts.forEach((b, i) => { if ((i % TIERS) === 0) b[1] = PLINTH_Y })
  // 塔顶与上部台沿的螭首
  for (const f of [0, 1, 2, 3] as Face[]) for (let k = -7; k <= 7; k++) {
    const u = k * 4.8, [x, z] = onFace(f, u, T + 2.3)
    if (Math.abs(u) > (f === 0 ? 19.5 : 10)) chis.push([x, H - 0.72, z, YAW[f], 1.05])
  }
  for (let i = 4; i < TIERS - 1; i++) for (let k = -14; k <= 14; k++) { const u = k * 12; if (Math.abs(u) < RE[i] - 2 && Math.abs(u) > 20) { const [x, z] = onFace(0, u, RE[i] + 2); chis.push([x, TY[i + 1] - 0.9, z, YAW[0], 1.5]) } }
  // 塔腰火盆，位置与着色器里的照明一致
  const fire = (x: number, y: number, z: number, s: number) => { bowls.push([x, y, z, (bowls.length * 1.3) % 6, s]); bowlFire.push([[x, y + 2.03 * s, z], 1.6 * s]) }
  for (const f of [0, 1, 2, 3] as Face[]) for (let i = 0; i < TIERS; i++) {
    if (f === 2 && i < 4) continue
    const n = Math.floor(RE[i] / PIER), lim = f === 0 ? (CHOIR.tiers.includes(i) ? 48 : 22) : 12
    for (let k = -n; k <= n; k++) { const u = k * PIER; if (Math.abs(u) < lim || Math.abs(u) > RE[i] - 7 || !wallFree(f, i, u, 0)) continue; const [x, z] = onFace(f, u, RF[i] + 2.6); fire(x, TY[i], z, 1.3) }
  }
  // 垂带上的火盆：座石斜嵌进踏面
  for (const s of [-1, 1]) {
    for (const r of RAMP_FIRE) { const y = rampY(r) + RAMP.cheekRise * 0.7; fire(s * cx, r < RS[0] && RE.some((e, i) => r < e && r > (RS[i + 1] ?? 0)) ? y : y - 0.5, -r, 1) }
    for (const i of CHOIR.tiers) for (const u of CHOIR_FIRE.u) fire(s * u, TY[i], -(RE[i] + TY[i + 1] - TY[i] + CHOIR_FIRE.out), 1.15)
    for (let k = 0; k < PLAZA_FIRE.n; k++) fire(s * (PLAZA_FIRE.x0 + k * PLAZA_FIRE.pitch), PLINTH_Y, -PLAZA_FIRE.r, PLAZA_FIRE.s)
  }
  const bowl = new Geo(3000)
  bowl.mat = C.STONE; bowl.seed = 0.5; bowl.box(0, 0.15, 0, 1.1, 0.3, 1.1, 0, 0b100)
  bowl.mat = C.BRONZE; bowl.lathe([[0.3, 0.3], [0.1, 0.5], [0.1, 1.25], [0.42, 1.55], [0.58, 1.95], [0.58, 2.02], [0.46, 1.95]], 8); bowl.mat = C.COAL; bowl.lathe([[0.48, 1.93], [0, 2.02]], 7)
  return {
    fine: instances('banner-fine', bannerGeometry(9, 28, 8), cloth, fine),
    coarse: instances('banner-coarse', bannerGeometry(3, 10, 4), cloth, coarse),
    towers: instances('que', towerGeometry(), kit, towers),
    backTowers: instances('que-back', towerGeometry(true), kit, backTowers),
    colossi: instances('colossus', colossusGeometry(), kit, colossi),
    beasts: instances('beast', beastGeometry(beast), kit, beasts),
    chis: instances('chi', chiGeometry(), kit, chis),
    bowls: instances('bowl', bowl.build(), kit, bowls),
    bowlFire,
  }
}
