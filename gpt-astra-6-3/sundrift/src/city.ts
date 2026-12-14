import { LOD, Object3D, type Material, type Scene } from 'three'
import { BLOCK, EDGE, X, Z, rng, type BuildScene, type Obstacle, type Scenery } from './world'
import {
  cityMaterial,
  display,
  facade,
  hotel,
  label,
  lobby,
  logo,
  plaster,
  poster,
  rail,
  shop,
  stripes,
  vents,
} from './cityAtlas'
import { DistrictMesh } from './cityMesh'
import { shopPoster, shopTheme } from './cityDisplays'

const porcelain = 0xfff9ec
const cream = 0xffeac7
const bronze = 0x815339
const asphalt = 0x374553
const ocean = 0x319ba1
const blush = 0xf77272
const hotels = [porcelain, 0xffddcd, 0xc6f5ea, 0xfff2ce, 0xffd8be, 0xb1dee7, 0xe3e8ff]
const masonry = [0xf5d3ab, 0xfad8c3, 0xdebaa0, 0xfee7ce, 0xfff4db, 0xd1c3ac, 0xffecd2]
const drapes = [0xf26962, 0x53bdb6, 0xfcc553, 0xf6eee3, 0x327486]
const steel = [0xd8ebf5, 0xc2e2e6, 0xd6e5ee, 0xd6d4d3, 0xffefe2]

/** A projecting double-sided neon blade. Its illuminated faces read from both
 * directions, even on the side facing away from the sun. */
function blade(mesh: DistrictMesh, x: number, z: number, bottom: number, index: number) {
  mesh.at(x, z).slab(0, bottom, 0, 1.94, 7.65, 0.42, index % 2 ? ocean : blush)
  mesh.slab(-0.97, bottom - 0.07, 0, 0.11, 7.79, 0.49, cream)
  mesh.slab(0.97, bottom - 0.07, 0, 0.11, 7.79, 0.49, cream)
  for (const y of [bottom + 0.8, bottom + 6]) mesh.slab(-1.5, y, 0, 1.2, 0.15, 0.2, asphalt)
  for (const side of [0, 2])
    mesh.at(x, z, side).panel(0, bottom, 0.224, 1.94, 7.65, hotel(index), 0xffffff, 2.7)
}

function cornice(mesh: DistrictMesh, w: number, d: number, y: number, accent: number, radius: number) {
  mesh.slab(0, y, 0, w + 1.5, 0.35, d + 1.5, porcelain, radius)
  mesh.slab(0, y + 0.35, 0, w + 1.1, 0.21, d + 1.1, accent, radius)
  mesh.slab(0, y + 0.56, 0, w + 1.32, 0.19, d + 1.32, porcelain, radius)
}

function shops(
  detail: DistrictMesh,
  w: number,
  d: number,
  id: number,
  accent: number,
  beach: boolean,
  office: boolean
) {
  const front = d / 2,
    count = Math.max(2, Math.round(w / 9)),
    pitch = (w - 1.6) / count
  for (let i = 0; i <= count; i++) {
    const x = -w / 2 + 0.8 + pitch * i
    detail.slab(x, 0.09, front + 0.13, 0.53, 4.42, 0.45, office ? asphalt : porcelain)
    detail.slab(x, 0.08, front + 0.15, 0.64, 0.48, 0.56, office ? asphalt : accent)
    if (i === count) break
    const center = x + pitch / 2
    const brand = office ? 12 : (id + i * 5) % 16
    const frame = office ? 0x455766 : [0x233b41, 0x663d2d, 0x26303b, 0x234e50][brand % 4]
    const width = pitch - 0.51
    const glassDepth = front + 0.074
    const glassTop = office ? 4.43 : 3.44
    detail.panel(center, 0.26, glassDepth, width, glassTop - 0.26, display(brand))
    // Double doors are set off-centre on some bays. The adjacent window
    // sections have their own deep channels, brass trim and kick plates.
    const door = center + (office ? 0 : ((brand % 3) - 1) * 0.54)
    detail.slab(center, 2.48, front + 0.133, width, 0.095, 0.147, frame)
    detail.panel(center, 2.55, front + 0.214, width, 0.016, plaster, cream)
    for (const side of [-1, 1]) {
      const jamb = door + side * 0.97
      const border = center + (side * width) / 2
      detail.mullion(jamb, 0.26, glassDepth, 0.088, glassTop - 0.26, 0.121, frame)
      detail.mullion((jamb + border) / 2, 0.26, glassDepth, 0.059, 2.23, 0.084, frame)
      detail.panel((jamb + border) / 2, 0.25, front + 0.18, Math.abs(jamb - border), 0.24, plaster, frame)
      detail.slab(door + side * 0.14, 0.91, front + 0.148, 0.039, 0.55, 0.15, 0xeab879)
    }
    detail.mullion(door, 0.26, glassDepth, 0.063, 2.23, 0.084, frame)
    detail.panel(door, 0.27, front + 0.16, 1.9, 0.085, plaster, bronze)
    detail.panel(center, glassTop, front + 0.086, width, 4.47 - glassTop, plaster, frame)
    if (office) {
      if (i === 1) {
        detail.slab(center, 3.33, front + 1.2, pitch - 0.1, 0.2, 2.41, asphalt)
        detail.panel(center, 3.66, front + 0.141, 5.3, 0.61, label(12), 0xffffff, 2)
      }
    } else {
      if (beach || (id + i) % 3) {
        detail.canopy(
          center,
          3.44,
          front + 0.132,
          pitch - 0.54,
          1.32 + (brand % 3) * 0.13,
          0.46 + (brand % 4) * 0.055,
          brand % 3 || (beach && i === 1) ? stripes : plaster,
          beach ? [accent, cream, 0xf09d4f, 0x388887][i % 4] : accent
        )
      } else detail.slab(center, 3.24, front + 0.54, pitch - 0.62, 0.19, 1.1, asphalt)
      detail.mullion(center, 3.48, front + 0.088, width - 0.1, 0.88, 0.156, frame)
      detail.panel(center, 3.51, front + 0.256, width - 0.17, 0.823, label(brand), 0xffffff, 1.55)
      const card = poster(shopPoster[shopTheme(brand)])
      if (i % 2 === 0 && (beach || brand % 3 === 0)) {
        detail.shopSign(x, front, card)
      } else if (brand % 3 !== 0) {
        const px = center + (brand % 2 ? 1 : -1) * (width / 2 - 0.67)
        detail.panel(px, 0.71, front + 0.189, 0.695, 1.56, plaster, bronze)
        detail.panel(px, 0.75, front + 0.202, 0.63, 1.48, card, 0xffffff, 1.38)
      }
    }
  }
  detail.slab(0, 0.09, front + 0.05, w, 0.22, 0.48, asphalt)
}

// Streamline Moderne hotels on the promenade: wraparound bands, recessed glass
// and fins spanning multiple floors in front of the elevator core.
function resort(
  mesh: DistrictMesh,
  detail: DistrictMesh,
  x: number,
  z: number,
  w: number,
  d: number,
  floors: number,
  id: number,
  rand: () => number
) {
  const signature = id === 10
  const tone = signature ? porcelain : hotels[id % hotels.length]
  const accent = signature ? blush : [ocean, 0xf4a756, 0x5eafc2, blush][id % 4]
  const podium = 4.65,
    floor = 3.18,
    top = podium + floor * floors
  mesh.at(x, z)
  if (id === 9 || id === 4 || id === 14) {
    // Curtain wall hotels alternate with open terraces along the avenue.
    mesh.slab(0, podium, 0, w, top - podium, d, steel[id % 5], 4.4, facade(3), 2.8, floors / 4)
    for (let j = 0; j < floors; j += 3)
      mesh.slab(0, podium + j * floor, 0, w + 0.77, 0.54, d + 0.77, porcelain, 4.7)
    cornice(mesh, w, d, top, accent, 4.7)
    mesh.slab(0, top + 0.6, 0, w * 0.53, 3.3, d * 0.68, cream, 1.8)
    mesh.at(x, z, 1)
    for (let i = -2; i <= 2; i++)
      mesh.slab(i * 2, podium, w / 2, 0.64, top - podium + 3 - i * i * 0.48, 1.68, porcelain)
    const signY = podium + floor * 2.13
    mesh.slab(0, signY - 0.23, w / 2 + 0.94, 13.42, 3.62, 0.48, cream)
    mesh.panel(0, signY, w / 2 + 1.21, 12.99, 3.18, logo(id === 9 ? 1 : 2), 0xffffff, 1.7)
    return
  }
  if (id === 8 || id === 1 || id === 12) {
    lowRise(mesh, w, d, floors, 2, tone, accent, rand)
    mesh.at(x, z, 1)
    mesh.slab(0, podium, w / 2, 9, top - podium + 2.5, 2.15, accent)
    for (let i = -3; i <= 3; i++)
      mesh.slab(i * 1.18, podium, w / 2 + 1.18, 0.36, top - podium + 4.2 - Math.abs(i) * 0.52, 0.39, cream)
    mesh.slab(0, top - 1.36, w / 2 + 1.45, 10.35, 2.89, 0.48, cream)
    mesh.panel(0, top - 1.18, w / 2 + 1.72, 10, 2.48, logo(3), 0xffffff, 1.5)
    blade(mesh, x + w / 2 + 1.52, z + 9, podium + 0.4, id === 8 ? 6 : 4)
    return
  }
  mesh.slab(0, podium, 0, w - 1, floor * floors, d - 1, tone, 3.15, facade(id % 2 ? 6 : 0), 3.75, floors / 4)
  for (let j = 0; j < floors; j++) {
    const y = podium + j * floor
    mesh.slab(0, y, 0, w + 1.65, 0.32, d + 1.65, porcelain, 4.3)
    mesh.slab(0, y + 0.32, 0, w + 1.42, 0.85, d + 1.42, 0xd3f1fa, 4.2, rail, 1.24)
    if (j === 0 || j === floors - 1) mesh.slab(0, y - 0.16, 0, w + 1.46, 0.16, d + 1.46, accent, 4.2)
  }
  cornice(mesh, w + 0.6, d + 0.6, top, accent, 4.5)
  mesh.slab(0, top + 0.6, 0, w * 0.58, 2.7, d * 0.65, tone, 2, facade(1), 2.5, 0.25)
  mesh.slab(0, top + 3.3, 0, w * 0.58 + 0.6, 0.29, d * 0.65 + 0.6, porcelain, 2.1)
  const offset = signature ? -0.8 : d * 0.15 * (id % 2 ? -1 : 1),
    front = w / 2
  mesh.at(x, z, 1)
  mesh.slab(offset, podium, front + 0.66, 6.1, top - podium + 4.1, 1.53, tone)
  mesh.slab(offset, podium + 1, front + 1.46, 4.9, top - podium + 2, 0.16, accent)
  for (let i = -2; i <= 2; i++) {
    const height = top - podium + 5.3 - 0.9 * Math.abs(i)
    mesh.slab(offset + i * 0.83, podium, front + 1.69, 0.38, height, 0.47, porcelain)
  }
  if (signature || id % 3 === 1) {
    const logoY = 6.37
    mesh.slab(offset - 8.5, logoY - 0.16, front + 1.22, 9.72, 2.62, 0.63, cream)
    mesh.panel(offset - 8.5, logoY, front + 1.55, 9.44, 2.3, logo(signature ? 0 : id % 4), 0xffffff, 1.6)
  }
  detail.at(x, z, 1)
  for (let j = 0; j < floors; j++) {
    const y = podium + j * floor + 1.16
    detail.slab(0, y, front + 0.67, d - 7, 0.068, 0.093, porcelain)
    for (const side of [-1, 1])
      detail.slab(d * 0.28 * side, y - 0.86, front + 0.07, 0.21, floor - 0.29, 1.05, porcelain)
  }
  if (id % 2 === 0 || id === 7) {
    blade(mesh, x + front + 2.58, z - offset, podium + 2, signature ? 0 : Math.floor(rand() * 7) + 1)
  }
}

function highRise(mesh: DistrictMesh, w: number, d: number, floors: number, style: number, color: number) {
  const base = 4.61,
    h = floors * 3.62,
    top = base + h
  const tiled = facade([1, 3, 5, 0][style]),
    r = style === 2 ? 4 : 0
  const tw = w - 3,
    td = d - 3
  mesh.slab(0, base, 0, tw, h, td, color, r, tiled, 2.78, floors / 4)
  mesh.slab(0, top, 0, tw + 0.35, 0.63, td + 0.35, porcelain, r)
  if (style === 0) {
    for (const sx of [-1, 1])
      for (const sz of [-1, 1]) mesh.slab((sx * tw) / 2, base, (sz * td) / 2, 1.2, h + 3.05, 1.2, porcelain)
    for (let j = 4; j < floors; j += 5) mesh.slab(0, base + j * 3.62, 0, tw + 0.43, 0.34, td + 0.43, porcelain)
  } else if (style === 1) {
    for (let j = -1; j <= 1; j++) {
      mesh.slab(j * tw * 0.29, base, 0, 0.38, h + 1.94 - j * j, td + 0.86, steel[2])
      mesh.slab(0, base, j * td * 0.29, tw + 0.85, h + 1.94 - j * j, 0.38, steel[2])
    }
  } else if (style === 3) {
    for (let j = 0; j <= floors; j += 2) mesh.slab(0, base + j * 3.62, 0, tw + 1.08, 0.64, td + 1.08, porcelain)
  }
  const setbacks = style === 1 ? 3 : 1
  for (let j = 0; j < setbacks; j++) {
    const k = 0.72 - j * 0.17
    mesh.slab(0, top + j * 6.4, 0, tw * k, 6.4, td * k, color, 0, facade(5), 2.35, 0.5)
    mesh.slab(0, top + j * 6.4 + 6.4, 0, tw * k + 0.62, 0.35, td * k + 0.62, porcelain)
  }
  if (style === 1) {
    mesh.slab(0, top + 19, 0, 1.7, 6, 1.7, steel[0])
    mesh.slab(0, top + 24, 0, 0.37, 10, 0.37, asphalt)
  }
}

function lowRise(
  mesh: DistrictMesh,
  w: number,
  d: number,
  floors: number,
  style: number,
  tone: number,
  accent: number,
  rand: () => number
) {
  const h = floors * 3.23,
    top = h + 4.61
  mesh.slab(0, 4.61, 0, w, h, d, tone, 0, facade([2, 4, 7, 6][style]), 3.43, floors / 4)
  if (style === 0 || style === 2) {
    for (const side of [-1, 1]) {
      mesh.slab(side * (w / 2 - 0.6), 4.61, 0, 0.92, h + 0.45, d + 0.5, tone)
      mesh.slab(0, 4.61, side * (d / 2 - 0.6), w + 0.5, h + 0.45, 0.92, tone)
    }
    if (floors > 3) mesh.slab(0, 7.78, 0, w + 0.36, 0.18, d + 0.36, cream)
  }
  mesh.slab(0, top, 0, w + 0.57, 0.41, d + 0.57, style === 1 ? accent : cream)
  mesh.slab(0, top + 0.41, 0, w - 0.5, 0.32, d - 0.5, tone)
  mesh.slab(0, top + 0.73, 0, w - 1.1, 0.02, d - 1.1, asphalt)
  // Mechanical rooftop huts, lift machinery and ventilation shafts.
  mesh.slab(2, top + 0.65, 0, w * 0.32, 2 + rand() * 1.9, d * 0.39, steel[4])
  mesh.slab(-w * 0.28, top + 0.65, d * 0.13, w * 0.18, 1.84, d * 0.22, steel[0], 0, vents)
  if (rand() > 0.72) mesh.slab(w * 0.1, top + 2, 0, 0.23, 5 + rand() * 8, 0.23, bronze)
}

function district(scene: Scene, mat: Material, obstacles: Obstacle[], ix: number, iz: number) {
  const rand = rng(5013 + ix * 377 + iz * 71)
  const mesh = new DistrictMesh(),
    detail = new DistrictMesh()
  const pick = (a: number[]) => a[Math.floor(rand() * a.length)]
  const cx = X[ix] + BLOCK / 2,
    cz = Z[iz] + BLOCK / 2
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) {
      const beach = ix === 5 && sx === 1
      const center = ix >= 2 && ix <= 4 && iz >= 1 && iz <= 4
      const high = !beach && rand() < (center ? 0.74 : ix === 0 ? 0.09 : 0.21)
      const id = iz * 2 + (sz === 1 ? 1 : 0)
      const w = beach ? 34 : 28 + rand() * 12,
        d = beach ? 38 : 29 + rand() * 11
      const edge = BLOCK / 2 - EDGE
      const x = cx + sx * (edge - w / 2 - (beach ? 1.15 : 0.55 + rand() * 2.4))
      const z = cz + sz * (edge - d / 2 - (beach ? 1.18 : 0.55 + rand() * 2.4))
      obstacles.push({ x, z, hx: w / 2 + 0.27, hz: d / 2 + 0.27 })
      const accent = beach ? (id % 2 ? ocean : blush) : pick(drapes)
      const tone = high ? pick(steel) : pick(masonry)
      const shopId = Math.floor(rand() * 16)
      mesh.at(x, z)
      mesh.slab(0, 0, 0, w, 4.62, d, 0xffffff, 0, high ? lobby : shop, 2.32)
      mesh.slab(0, 4.42, 0, w + 0.92, 0.34, d + 0.92, high ? asphalt : porcelain)
      if (beach) {
        const floors = [13, 4, 21, 16, 10, 18, 9, 7, 3, 9, 5, 4, 4, 6, 12, 8][id]
        resort(mesh, detail, x, z, w, d, floors, id, rand)
      } else if (high) {
        const floors = 6 + Math.floor(rand() * (center ? 24 : 8))
        highRise(mesh, w, d, floors, Math.floor(rand() * 4), tone)
      } else {
        const floors = 1 + Math.floor(rand() * (ix === 0 ? 3 : 7))
        lowRise(mesh, w, d, floors, Math.floor(rand() * 4), tone, accent, rand)
      }
      shops(detail.at(x, z, sx === 1 ? 1 : 3), d, w, shopId, accent, beach, high)
      shops(detail.at(x, z, sz === 1 ? 0 : 2), w, d, (shopId + 7) % 16, accent, beach, high)
    }
  const shell = mesh.finish(mat)
  shell.name = 'Block ' + ix + ',' + iz
  scene.add(shell)
  const trim = detail.finish(mat)
  trim.name = 'Storefronts'
  trim.position.set(-cx, 0, -cz)
  const lod = new LOD()
  lod.position.set(cx, 0, cz)
  lod.addLevel(trim, 0)
  lod.addLevel(new Object3D(), 248, 0.08)
  scene.add(lod)
}

// A continuous horizon beyond the playable streets, with two setbacks to
// break up the silhouette as you turn between downtown and the waterfront.
function horizon(scene: Scene, mat: Material) {
  const rand = rng(971)
  for (const side of [0, 1, 2]) {
    const mesh = new DistrictMesh()
    const count = side === 1 ? 20 : 15
    for (let i = 0; i < count; i++) {
      const x = side === 1 ? -711 - rand() * 4 : -24 - i * 47
      const z = side === 1 ? -446 + i * 47 : (side === 2 ? 1 : -1) * (487 + rand() * 6)
      mesh.at(x, z)
      const floors = 2 + Math.floor(rand() * (side === 0 ? 16 : 10))
      const w = 32 + rand() * 10,
        d = 28 + rand() * 9,
        h = 3.4 * floors
      mesh.slab(0, 0, 0, w, 4.6, d, porcelain, 0, lobby, 2.3)
      mesh.slab(0, 4.5, 0, w, h, d, masonry[i % 7], 0, facade(i % 7), 3.75, floors / 4)
      mesh.slab(0, h + 4.5, 0, w + 0.5, 0.61, d + 0.5, cream)
      mesh.slab(3, h + 5.11, -1, w * 0.48, 3.8, d * 0.5, steel[i % 5], 0, vents)
      const x2 = side === 1 ? x - 50 - rand() * 30 : x + rand() * 23
      const z2 = side === 1 ? z + rand() * 20 : z + Math.sign(z) * (50 + rand() * 45)
      const levels = 4 + Math.floor(rand() * (side === 0 ? 29 : 14))
      mesh.at(x2, z2)
      mesh.slab(0, -1, 0, w, 3.35 * levels + 1, d, steel[i % 5], 0, facade(i % 2 ? 3 : 1), 3, levels / 4)
      mesh.slab(0, 3.35 * levels, 0, w * 0.66, 5.7, d * 0.61, asphalt)
    }
    const rim = mesh.finish(mat)
    rim.name = 'Distant skyline'
    scene.add(rim)
  }
}

function pier(scene: Scene, mat: Material) {
  const shore = new DistrictMesh().at(69, -551)
  shore.slab(0, -2, 0, 242, 4.2, 125, 0xc2a78e, 7)
  shore.slab(0, 2.2, 0, 243, 0.45, 126, cream, 7)
  shore.at(12, -556).slab(0, 2.6, 0, 78, 8.4, 84, porcelain, 0, facade(5), 3, 0.5)
  shore.at(29, -535)
  highRise(shore, 34, 39, 38, 1, steel[0])
  shore.at(68, -548)
  shore.slab(0, 2.65, 0, 38, 3, 39, porcelain)
  highRise(shore, 37, 38, 24, 2, steel[1])
  shore.at(121, -576)
  shore.slab(0, 2.65, 0, 76, 3, 36, porcelain)
  highRise(shore, 73, 34, 10, 3, steel[3])
  shore.at(134, -510)
  shore.slab(0, 2.65, 0, 86, 7, 22, steel[2], 0, facade(1), 2.35, 0.5)
  shore.slab(0, 9.65, 0, 88, 0.48, 23, porcelain)
  // Harbour observation tower. The flared deck and twin rings are legible
  // in silhouette from the far end of the promenade.
  shore.slab(0, 9.9, 0, 10, 97, 10, porcelain, 4.7)
  for (let i = 0; i < 6; i++) {
    const d = 13 + i * 4
    shore.slab(0, 104 + i * 1.4, 0, d, 1.45, d, porcelain, d * 0.49)
  }
  shore.slab(0, 112.4, 0, 37, 1.9, 37, blush, 18)
  shore.slab(0, 114.3, 0, 34, 5.2, 34, steel[0], 16.5, facade(5), 2, 0.25)
  shore.slab(0, 119.5, 0, 38, 1.3, 38, porcelain, 18.5)
  shore.slab(0, 120.8, 0, 25, 4.1, 25, asphalt, 12)
  shore.slab(0, 124.9, 0, 17, 3.8, 17, blush, 8)
  shore.slab(0, 128.7, 0, 6, 9, 6, porcelain, 2.5)
  for (let j = 0; j < 6; j++)
    shore.slab(0, 137.7 + 6 * j, 0, 2.2 - 0.25 * j, 6, 2.2 - 0.25 * j, j % 2 ? blush : porcelain)
  const wharf = shore.finish(mat)
  wharf.name = 'Observatory pier'
  scene.add(wharf)
}

export function buildArchitecture(scene: Scene, mat: Material): Scenery {
  const obstacles: Obstacle[] = []
  for (let ix = 0; ix < X.length - 1; ix++)
    for (let iz = 0; iz < Z.length - 1; iz++) district(scene, mat, obstacles, ix, iz)
  horizon(scene, mat)
  pier(scene, mat)
  return { obstacles }
}

export const buildCity: BuildScene = (scene) => buildArchitecture(scene, cityMaterial())
