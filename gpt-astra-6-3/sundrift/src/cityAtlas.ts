import { CanvasTexture, MeshStandardMaterial, SRGBColorSpace } from 'three'
import { rng } from './world'
import { displayShader, shopInteriors } from './cityDisplays'

// Alpha encodes the amount of polished glass. A small range of UVs addresses
// the separate parallax display atlas via displayShader.
export const SIZE = 2048
export type Patch = [number, number, number, number]
export const plaster: Patch = [0, 0, 512, 512]
export const shop: Patch = [512, 0, 512, 256]
export const lobby: Patch = [512, 256, 512, 256]
export const rail: Patch = [1024, 0, 512, 128]
export const stripes: Patch = [1024, 128, 512, 128]
export const vents: Patch = [1024, 256, 64, 256]
export const display = (i: number): Patch => [1088 + (i % 4) * 16, 256 + (i >> 2) * 64, 16, 64]
export const poster = (i: number): Patch => [1152 + i * 96, 256, 96, 256]
export const facade = (i: number): Patch => [(i % 4) * 512, 512 + (i >> 2) * 512, 512, 512]
export const hotel = (i: number): Patch => [i * 128, 1536, 128, 512]
export const label = (i: number): Patch => [1024 + (i % 2) * 512, 1536 + (i >> 1) * 64, 512, 64]
export const logo = (i: number): Patch => [1536, 128 * i, 512, 128]

export function cityMaterial() {
  const rand = rng(521)
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = SIZE
  const g = canvas.getContext('2d')!
  const rect = (x: number, y: number, w: number, h: number, color: string) => {
    g.fillStyle = color
    g.fillRect(x, y, w, h)
  }
  function shade(x: number, y: number, w: number, h: number, ...colors: string[]) {
    const gradient = g.createLinearGradient(x, y, x, y + h)
    colors.forEach((color, i) => gradient.addColorStop(i / (colors.length - 1), color))
    g.fillStyle = gradient
    g.fillRect(x, y, w, h)
  }
  function glass(x: number, y: number, w: number, h: number) {
    g.globalCompositeOperation = 'destination-out'
    rect(x, y, w, h, 'rgba(0,0,0,.65)')
    g.globalCompositeOperation = 'source-over'
  }
  const paint = ([x, y, w, h]: Patch, fn: () => void) => {
    g.save()
    g.translate(x, y)
    g.beginPath()
    g.rect(0, 0, w, h)
    g.clip()
    fn()
    g.restore()
  }
  rect(0, 0, SIZE, SIZE, '#fff')
  paint(plaster, () => {
    rect(0, 0, 512, 512, '#faf9f7')
    for (let n = 0; n < 17000; n++) rect(rand() * 512, rand() * 512, rand() * 3, rand() * 2, '#70544616')
    for (let n = 0; n < 50; n++) rect(rand() * 512, 0, rand() * 7, 512, '#7048460a')
    const grain = rng(448)
    for (let n = 0; n < 120; n++) {
      const x = grain() * 512
      shade(x, 0, grain() * 5, 28 + grain() * 240, '#4937311d', '#4c3a3000')
      shade(x, 465, grain() * 8, 47, '#5d453400', '#70452e1b')
    }
    shade(0, 0, 512, 74, '#4934342b', '#55372800')
    shade(0, 428, 512, 84, '#5d453400', '#6438212b')
  })
  // Each upper facade contains four by four modules with independent curtains,
  // mullions, ventilation panels, sills and projected lintel shadows.
  for (let i = 0; i < 8; i++)
    paint(facade(i), () => {
      const curtainWall = i === 1 || i === 3 || i === 5
      for (let x = 0; x < 512; x += 128)
        for (let y = 0; y < 512; y += 128) {
          const inset = [9, 1, 21, 2, 12, 1, 8, 18][i]
          const top = [13, 4, 18, 3, 24, 2, 11, 23][i]
          const w = 128 - 2 * inset,
            h = [101, 97, 78, 121, 77, 111, 104, 69][i]
          shade(x, y, 128, 128, '#a39f9e', '#fefefc', '#fff', '#f5f2eb')
          if (i === 4 || i === 6) rect(x, y, 128, 13, '#e0e0dd')
          if (i === 7) for (let row = 0; row < 128; row += 8) rect(x, y + row, 128, 1, '#ddd4c9')
          const a = x + inset,
            b = y + top
          rect(a - 2, b - 2, w + 4, h + 4, '#ded4cb')
          rect(a - 1, b - 1, w + 2, h + 2, '#182e39')
          const sky = curtainWall ? ['#405e77', '#79acc4', '#a6ced7'] : ['#1c394c', '#376678', '#618792']
          const parts = i === 2 || i === 7 ? 2 : i === 6 ? 4 : 3
          for (let k = 0; k < parts; k++) {
            const u = a + (k * w) / parts,
              v = w / parts - 2
            shade(u, b, v, h, ...sky)
            if (rand() < 0.18) rect(u, b, v, h, '#ebddbc59')
            if (rand() < 0.45) rect(u, b, v, h, '#0a243934')
            if (!curtainWall && rand() < 0.53) {
              const curtain = rand() * v * 0.79 + 3
              shade(u, b, curtain, h, '#70666a', '#abc0bd', '#dad6d2')
              for (let p = 1; p < curtain; p += 3) rect(u + p, b, 1, h, '#39434944')
            }
            if (rand() < 0.3) {
              const blinds = Math.floor(rand() * h * 0.7)
              rect(u, b, v, blinds, '#d4e1da77')
              for (let l = 0; l < blinds; l += 4) rect(u, b + l, v, 1, '#2f3c5544')
            }
            shade(u, b, v, h * 0.26, '#08141cbb', '#08141c00')
            rect(u + 1, b + 1, 1.5, h - 2, '#f6f4db55')
            rect(u + v - 3, b + 1, 3, h - 1, '#15253455')
            if (curtainWall) {
              shade(u, b + h * 0.43, v, h * 0.44, '#a9d7ed00', '#def3fb36', '#d2f3fa00')
              rect(u, b + h * 0.82, v, h * 0.18, '#244b6120')
            }
            rect(u, b, v, 2, '#1c2e3f')
            if (i !== 3 && i !== 6) rect(u, b + Math.floor(h * 0.28), v, 2, '#293c47')
            glass(u, b + 2, v, h - 2)
            rect(u + v, b, 0.8, h, '#b5ced6')
          }
          if (curtainWall) {
            const z = b + h
            shade(x, z, 128, 128 - top - h, '#264458', '#3d5a67', '#26394a')
            rect(x, z, 128, 1, '#c3d2d4')
            rect(x, y, 128, top - 1, '#436572')
          } else {
            rect(a - 4, b + h, w + 8, 3, '#fff')
            shade(a - 3, b + h + 3, w + 8, 7, '#53474a82', '#53474a00')
            if (i === 6 || i === 2) {
              shade(x + 4, y + 92, 120, 27, '#bfedf09f', '#57878c99', '#38666eab')
              rect(x + 2, y + 91, 124, 3, '#344d53')
              for (let j = 6; j <= 122; j += 29) rect(x + j, y + 91, 2, 29, '#c9d4ce')
            }
          }
        }
    })
  for (const tile of [shop, lobby])
    paint(tile, () => {
      shade(0, 0, 512, 256, '#0e1825', '#253b49', '#b6724b', '#3d4550')
      for (let i = 0; i < 4; i++) {
        const x = i * 134 + 9
        shade(x, 62, 102, 122, '#ffd69c33', '#f7d79966', '#ffc27019')
        rect(x + 4, 69, 7, 130, '#17273199')
        rect(x + 6, 70, 1.5, 127, '#fcd29f')
        if (tile === lobby) {
          rect(x + 18, 105, 75, 44, '#574334')
          rect(x + 21, 108, 69, 38, '#a89b85')
          rect(x + 54, 117, 36, 26, '#cb613a')
          rect(x + 8, 163, 95, 29, '#5a423499')
          rect(x + 8, 180, 98, 8, '#7b5946')
        }
      }
      for (let i = 0; i < 10; i++) {
        const x = i * 55
        rect(x, 0, 1, 70, '#858076')
        shade(x - 13, 60 + rand() * 14, 26, 7, '#ffb25b', '#fffad4')
        if (tile === shop && i !== 4 && i !== 5 && i !== 1 && i !== 8) {
          rect(x, 80, 19, 110, '#142234')
          for (let y = 0; y < 4; y++) {
            rect(x + 2, 96 + y * 24, 39, 4, '#dda878')
            for (let j = 0; j < 7; j++) {
              const h = 6 + rand() * 9
              rect(
                x + 2 + 5 * j,
                96 + 24 * y - h,
                3.8,
                h,
                ['#594750', '#e79056', '#859778'][Math.floor(rand() * 3)]
              )
            }
          }
        }
      }
      for (const x of [74, 401]) {
        rect(x - 8, 161, 32, 27, '#9f6952')
        for (let j = 0; j < 14; j++) {
          g.fillStyle = j % 2 ? '#536643' : '#284f46'
          g.beginPath()
          g.ellipse(
            x + 5 + rand() * 12,
            155 - rand() * 10,
            5,
            16 + rand() * 24,
            (rand() - 0.5) * 2.5,
            0,
            Math.PI * 2
          )
          g.fill()
        }
      }
      rect(196, 67, 120, 164, '#192f34c0')
      for (let j = 0; j < 4; j++) rect(200, 181 + j * 10, 114, 2, '#ca9b6e55')
      for (let x = 0; x < 512; x += 64) {
        shade(x, 0, 64, 256, '#395a6a44', '#6bb0ce26', '#28467566', '#cf88933f')
        rect(x, 116 + rand() * 11, 64, 115, '#a3afa818')
        glass(x, 0, 64, 246)
        rect(x, 0, 5, 256, '#15222a')
        rect(x + 5, 0, 1.4, 256, '#9f9a83')
      }
      for (const x of [247, 267]) rect(x, 108, 3, 43, '#ead8b5')
      rect(0, 48, 512, 6, '#1f2b2f')
      rect(0, 237, 512, 19, '#232b30')
      shade(0, 0, 512, 45, '#060f19e6', '#060f1900')
      shade(0, 210, 512, 46, '#0e142300', '#0e1423bb')
    })
  paint(rail, () => {
    shade(0, 0, 512, 128, '#9bced1', '#6fa5b2', '#62808c')
    glass(0, 0, 512, 128)
    for (let x = 2; x <= 510; x += 127) {
      rect(x - 2, 0, 4, 128, '#304348')
      rect(x, 0, 2, 128, '#e6eaec')
    }
    rect(0, 0, 512, 5, '#344951')
    rect(0, 6, 512, 3, '#d2dce2')
  })
  paint(stripes, () => {
    for (let x = 0; x < 512; x += 64) {
      rect(x, 0, 32, 128, '#65505b')
      rect(x + 1, 0, 1, 128, '#ffe3bc99')
      rect(x + 33, 0, 2, 128, '#432c2e66')
      rect(x + 36, 0, 1, 128, '#7a495655')
    }
    for (let y = 0; y < 128; y += 3) rect(0, y, 512, 1, '#64383315')
    rect(0, 121, 512, 2, '#fff8da')
    shade(0, 0, 512, 128, '#55212255', '#ffffff00', '#f2e6d600', '#2e111937')
  })
  paint(vents, () => {
    rect(0, 0, 512, 256, '#767a82')
    for (let i = 4; i < 256; i += 7) rect(0, i, 512, 4, '#2d343e')
    for (let i = 0; i < 512; i += 127) rect(i, 0, 6, 256, '#cac3b0')
  })
  // Window cards are shared by the small shops. The artwork is drawn at
  // runtime to keep the street free of external images and font requests.
  for (let i = 0; i < 4; i++)
    paint(poster(i), () => {
      const dark = ['#183447', '#492f51', '#77392a', '#134043'][i]
      const accent = ['#fb8457', '#f590a0', '#ffa460', '#5ac8af'][i]
      const disk = (x: number, y: number, r: number, c: string) => {
        g.fillStyle = c
        g.beginPath()
        g.arc(x, y, r, 0, Math.PI * 2)
        g.fill()
      }
      rect(0, 0, 96, 256, dark)
      rect(4, 4, 88, 248, '#fff4d8')
      rect(6, 6, 84, 244, dark)
      disk(48, 115, 36, accent)
      if (i === 0) {
        for (let j = 0; j < 8; j++) {
          rect(8, 114 + j * 5, 80, 1 + j / 3, dark)
          rect(36 + j, 114 + j * 5, 24 - j * 2, 1, '#fff7d0')
        }
      } else if (i === 1) {
        for (let r = 30; r >= 9; r -= 6) disk(48, 115, r, r % 12 ? dark : accent)
        disk(48, 115, 6, '#ffebaa')
      } else if (i === 2) {
        disk(68, 117, 11, '#ffeac9')
        disk(68, 117, 7, accent)
        disk(47, 119, 21, '#ffeac9')
        rect(26, 100, 42, 18, '#ffeac9')
        rect(26, 100, 42, 4, dark)
      } else {
        for (let j = 0; j < 4; j++) rect(18 + j * 14, 72 + j * 9, 6, 76, dark)
      }
      g.fillStyle = '#fff5e0'
      g.textAlign = 'center'
      g.font = 'bold 20px Arial'
      g.fillText(['SURF', 'VINYL', 'CAFE', 'VISTA'][i], 48, 53, 70)
      g.font = 'bold 13px Arial'
      g.fillText(['CLUB', 'NIGHTS', 'BAR', 'STUDIO'][i], 48, 188, 67)
      for (let j = 0; j < 3; j++) rect(20 + j * 4, 215 + j * 5, 56 - j * 8, 1, accent)
    })
  const signs = ['HOTEL', 'LUNA', 'CLUB', 'MARINA', 'SURF', 'CAFE', 'PALMS', 'OASIS']
  signs.forEach((title, i) =>
    paint(hotel(i), () => {
      const c = ['#df3551', '#168b91', '#154067', '#b15c43'][i % 4]
      rect(0, 0, 128, 512, c)
      g.strokeStyle = '#ffe9bf'
      g.lineWidth = 3
      g.strokeRect(7, 7, 114, 498)
      g.fillStyle = '#fff4d6'
      g.textAlign = 'center'
      g.textBaseline = 'middle'
      g.shadowColor = '#ffd880'
      g.shadowBlur = 11
      g.font = '900 ' + Math.min(90, 406 / title.length) + 'px Arial, sans-serif'
      for (let j = 0; j < title.length; j++) g.fillText(title[j], 64, 30 + (456 * (j + 0.5)) / title.length)
    })
  )
  const stores = [
    'R I V A',
    'SOL & SAL',
    'COFFEE',
    'THE SOCIAL',
    'LAGUNA',
    'HORIZON',
    'STUDIO 84',
    'BAYSIDE',
    'SPIN',
    'LA VITA',
    'PARADISO',
    'DOWNTOWN',
    'LOBBY',
    'SURF SHOP',
    'SALT + LIME',
    'MERCATO',
  ]
  stores.forEach((text, i) =>
    paint(label(i), () => {
      const ink = [
        '#143c40',
        '#c54c43',
        '#232229',
        '#0f2738',
        '#efc37d',
        '#263456',
        '#68435f',
        '#135f68',
        '#41223e',
        '#fae4be',
        '#1d5861',
        '#282832',
        '#253034',
        '#b94644',
        '#195746',
        '#d46d41',
      ][i]
      const letter = [4, 9].includes(i) ? '#42261c' : i === 8 ? '#ffa2c8' : '#fff3d1'
      rect(0, 0, 512, 64, ink)
      shade(0, 0, 512, 64, '#13081c4a', '#ffffff05', '#170b1828')
      const style = i % 4
      if (style === 0) {
        for (const x of [49, 463]) {
          g.fillStyle = letter
          for (let j = 0; j < 7; j++) {
            g.beginPath()
            g.ellipse(x, 32, 14, 1.7, (j * Math.PI) / 7, 0, 2 * Math.PI)
            g.fill()
          }
        }
      } else if (style === 1) {
        for (const x of [18, 426]) {
          for (let j = 0; j < 3; j++) rect(x + j * 7, 26 + j * 5, 68 - j * 14, 2, letter)
        }
      } else if (style === 2) {
        for (let x = 10; x <= 502; x += 12)
          for (const y of [5, 57]) {
            rect(x, y, 3, 3, letter)
          }
      } else {
        g.strokeStyle = letter
        g.strokeRect(7, 5, 498, 54)
        g.strokeRect(10, 8, 492, 48)
      }
      g.fillStyle = letter
      g.shadowColor = '#150d18ac'
      g.shadowOffsetY = 2
      g.shadowBlur = 3
      g.font = [
        'bold 40px Georgia,serif',
        'italic bold 43px Georgia,serif',
        '900 40px Arial,sans-serif',
        'bold 36px Arial,sans-serif',
      ][style]
      g.textAlign = 'center'
      g.textBaseline = 'middle'
      g.fillText(style === 3 ? text.split('').join(' ') : text, 256, 34, 345)
    })
  )
  ;['Solara', 'Eden', 'Oceana', 'Lido'].forEach((text, i) =>
    paint(logo(i), () => {
      rect(0, 0, 512, 128, i % 2 ? '#1b7e87' : '#c13c54')
      g.fillStyle = '#fff1d0'
      g.font = 'italic bold 101px Georgia, serif'
      g.textAlign = 'center'
      g.textBaseline = 'middle'
      g.shadowColor = '#ffbf93'
      g.shadowBlur = 15
      g.fillText(text, 256, 69, 447)
      for (let j = 0; j < 3; j++) rect(9, 10 + j * 5, 494, 1, '#ffd2b3')
    })
  )
  const map = new CanvasTexture(canvas)
  map.colorSpace = SRGBColorSpace
  map.anisotropy = 4
  const mat = new MeshStandardMaterial({ vertexColors: true, map, roughness: 0.91, envMapIntensity: 0.65 })
  const night = (mat.userData.night = { value: 0 })
  const interiors = shopInteriors(stores)
  mat.addEventListener('dispose', () => interiors.dispose())
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.night = night
    shader.uniforms.shopGlass = { value: interiors }
    shader.fragmentShader =
      'uniform float night;\nuniform sampler2D shopGlass;\n' +
      shader.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\n' + displayShader)
    shader.vertexShader =
      'varying vec3 districtPos;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\n districtPos = position;'
      )
    shader.fragmentShader =
      'varying vec3 districtPos;\n' +
      shader.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        `
      #include <emissivemap_fragment>
      if(storefront){
        totalEmissiveRadiance+=displayLight*(.57+.72*night);
      }else if(night>.0){
        vec3 panel=floor(districtPos*vec3(.24,.29,.24));
        float lit=fract(sin(dot(panel,vec3(17.,71.,44.)))*15731.13);
        if(diffuseColor.a < .8 && lit>.56) {
          vec3 tint=lit>.71 ? vec3(1.,.55,.22):vec3(.16,.67,1.);
          totalEmissiveRadiance+=night*tint*(.25+diffuseColor.r)*smoothstep(.0,.28,diffuseColor.g);
        }
        bool printedCard=vMapUv.x>.5625 && vMapUv.x<.75 && vMapUv.y>.75 && vMapUv.y<.875;
        if(vMapUv.y<.25 || vMapUv.x>.751 && vMapUv.y>.75 || printedCard)
          totalEmissiveRadiance+=night*diffuseColor.rgb*1.13;
      }`
      )
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <roughnessmap_fragment>',
        '#include <roughnessmap_fragment>\nroughnessFactor = mix(.15, roughnessFactor, smoothstep(.32, .96, diffuseColor.a));'
      )
      .replace(
        '#include <metalnessmap_fragment>',
        '#include <metalnessmap_fragment>\nmetalnessFactor = .62 * (1. - diffuseColor.a);'
      )
  }
  return mat
}
