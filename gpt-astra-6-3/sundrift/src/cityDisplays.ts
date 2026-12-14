import { CanvasTexture, SRGBColorSpace } from 'three'
import { rng } from './world'

// Poster slots in the city atlas are shared with the interior themes.
export function shopTheme(index: number) {
  if ([4, 5, 13].includes(index)) return 'surf'
  if ([6, 8].includes(index)) return 'music'
  if ([1, 2, 3, 7, 9, 14, 15].includes(index)) return 'cafe'
  if ([0, 10, 12].includes(index)) return 'lounge'
  return 'retail'
}
export const shopPoster = { surf: 0, music: 1, cafe: 2, lounge: 3, retail: 3 }

// Packed rear walls of the sixteen stores. The actual doorway, glass and trim
// stay in the street mesh while the camera moves relative to the displays.
export function shopInteriors(names: string[]) {
  const c = document.createElement('canvas')
  c.width = 2048
  c.height = 1024
  const g = c.getContext('2d')!,
    random = rng(318)
  const box = (x: number, y: number, w: number, h: number, color: string | CanvasGradient) => {
    g.fillStyle = color
    g.fillRect(x, y, w, h)
  }
  const shade = (x: number, y: number, w: number, h: number, a: string, b: string) => {
    const p = g.createLinearGradient(0, y, 0, y + h)
    p.addColorStop(0, a)
    p.addColorStop(1, b)
    box(x, y, w, h, p)
  }
  const oval = (x: number, y: number, w: number, h: number, color: string, angle = 0) => {
    g.fillStyle = color
    g.beginPath()
    g.ellipse(x, y, w, h, angle, 0, 2 * Math.PI)
    g.fill()
  }
  const paint = ['#d86543', '#bc8d4a', '#386776', '#d7b594', '#477b6e', '#913d37', '#e99c58']
  const item = () => paint[Math.floor(random() * paint.length)]
  for (const [index, name] of names.entries()) {
    g.save()
    g.translate((index % 4) * 512, (index >> 2) * 256)
    g.beginPath()
    g.rect(0, 0, 512, 256)
    g.clip()
    const theme = shopTheme(index)
    const cafe = theme === 'cafe'
    const surf = theme === 'surf'
    const music = theme === 'music'
    const lounge = theme === 'lounge'
    const tone = ['#572a26', '#393035', '#122f38', '#4c3529'][index % 4]
    shade(0, 0, 512, 256, tone, '#cf9065')
    for (let i = 0; i < 512; i += 7) box(i, 0, 1 + random(), 210, '#2b171867')
    box(0, 0, 512, 33, '#231c20')
    shade(0, 30, 512, 68, '#160e18d9', '#492c1800')
    shade(0, 196, 512, 60, '#312228', '#b08d74')
    for (let i = 0; i < 5; i++) box(0, 197 + i * i * 3, 512, 1, '#f2bc9439')
    for (const x of [18, 361]) {
      box(x, 40, 133, 150, '#211d20')
      if (lounge) {
        shade(x + 2, 42, 129, 134, '#473e46', '#cf9660')
        for (let i = 0; i < 16; i++) box(x + 4 + i * 8, 42, 4, 120, '#3f303a88')
        box(x + 19, 53, 95, 67, '#281e24')
        box(x + 21, 55, 91, 63, '#f9c886')
        shade(x + 25, 59, 83, 55, '#213950', '#eb8c57')
        oval(x + 85, 87, 13, 14, '#ffd78f')
        shade(x + 25, 90, 83, 24, '#276473', '#192c3d')
        for (let j = 0; j < 18; j++)
          box(x + 78 + random() * 10, 90 + random() * 18, random() * 11, 1, '#ffc166')
        shade(x + 10, 146, 112, 36, '#b06437', '#59302a')
        shade(x + 6, 159, 120, 14, '#d89a63', '#864833')
        for (const dx of [5, 112]) shade(x + dx, 150, 15, 36, '#c47451', '#683635')
        box(x + 18, 171, 94, 2, '#341e1b')
      } else if (surf) {
        for (let j = 0; j < 4; j++) {
          const cx = x + 21 + j * 30
          oval(cx, 118, 14, 66, item(), 0.065)
          oval(cx, 118, 6, 65, '#ffdba2', 0.065)
          oval(cx, 118, 2, 63, tone, 0.065)
          box(cx - 12, 88, 26, 7, '#fff5dc')
          box(cx - 12, 95, 26, 2, '#da5343')
        }
      } else if (music) {
        for (let i = 0; i < 3; i++)
          for (let j = 0; j < 3; j++) {
            const u = x + 25 + j * 41,
              v = 72 + i * 42
            box(u - 19, v - 19, 38, 38, item())
            oval(u, v, 16, 16, '#221b28')
            oval(u, v, 5, 5, item())
            oval(u, v, 1, 1, '#ffdbac')
          }
      } else
        for (let shelf = 0; shelf < 4; shelf++) {
          const y = 76 + shelf * 32
          shade(x + 2, y - 30, 129, 30, '#29191e', '#ba773f')
          for (let u = x + 5; u < x + 121; u += 9 + random() * 4) {
            const size = 8 + random() * 11,
              color = item()
            box(u, y - size, 8, size, color)
            if (cafe) {
              box(u + 2, y - size - 6, 4, 7, color)
              box(u + 2, y - size - 7, 4, 2, '#fff0b4')
              box(u, y - size + 3, 8, 5, '#f6d29a')
            } else box(u, y - 6, 8, 1, '#f8d593')
            box(u + 1, y - size, 1, size, '#fff3c590')
            box(u + 5, y - size, 3, size, '#110b1544')
          }
          box(x, y, 133, 4, '#3b2720')
          box(x + 1, y, 131, 1, '#ffd896')
        }
    }
    shade(0, 180, 512, 26, '#1b111800', '#180f19bb')
    if (lounge || (cafe && index % 2)) {
      box(166, 50, 180, 91, tone)
      box(169, 53, 174, 85, '#fdd48a')
      box(170, 54, 172, 83, tone)
    } else {
      shade(151, 32, 210, 104, '#1c151d9a', tone)
      box(151, 134, 210, 3, '#eca75e')
    }
    g.textAlign = 'center'
    g.fillStyle = '#fff5c8'
    g.font = 'italic bold 24px Georgia,serif'
    g.fillText(name, 256, 87, 149)
    g.font = 'bold 8px Arial,sans-serif'
    g.fillText(
      cafe ? 'COASTAL KITCHEN' : surf ? 'BOARD COMPANY' : music ? 'VINYL & AUDIO' : 'OCEAN AVENUE',
      256,
      111
    )
    if (lounge || cafe) {
      oval(256, 203, 153, 14, '#1c0f1c88')
      shade(138, 149, 236, 55, '#38211a', '#683c29')
      for (let j = 0; j < 34; j++) box(140 + j * 6.9, 151, 3, 48, '#a87349')
      box(135, 147, 242, 6, '#e9b580')
      shade(138, 153, 236, 26, '#1e1014ba', '#17081100')
      box(138, 199, 236, 5, '#331f17')
      box(193, 127, 35, 18, '#221f24')
      box(207, 144, 7, 3, '#846760')
      box(295, 130, 18, 17, '#ffcb8b')
      oval(304, 130, 9, 4, '#fff7c3')
      if (cafe) {
        for (let i = 0; i < 4; i++) {
          const x = 159 + i * 64
          oval(x, 223, 18, 2, '#160d12c4')
          box(x - 3, 182, 6, 41, '#261922')
          box(x - 15, 217, 30, 4, '#ad8059')
          oval(x, 181, 20, 6, '#331921')
          oval(x, 178, 20, 5, '#b45f36')
        }
      }
    } else
      for (const x of [128, 321]) {
        box(x, 163, 68, 36, '#241a1a')
        for (let k = 0; k < 10; k++) box(x + 3 + k * 6, 163, 4, 32, '#986244')
        box(x - 5, 154, 78, 9, '#dab681')
        box(x + 8, 151, 57, 3, '#513535')
        for (let i = 0; i < 5; i++) oval(x + 14 + i * 10, 147, 6, 5, item())
      }
    for (const x of index % 2 ? [55, 229, 283, 457] : [113, 256, 399]) {
      const y = 33 + random() * 23
      box(x, 0, 1, y, '#9a7656')
      const p = g.createRadialGradient(x, y, 3, x, y, 54)
      p.addColorStop(0, '#ffd195d9')
      p.addColorStop(1, '#ff922400')
      box(x - 54, y - 54, 108, 108, p)
      oval(x, y, 15, 10, '#312325')
      oval(x, y + 6, 16, 4, '#f7b95f')
      oval(x, y + 7, 13, 3, '#ffffde')
    }
    for (const x of lounge ? [45, 468] : index % 2 ? [438] : [60]) {
      oval(x, 210, 24, 6, '#12091980')
      for (let j = 0; j < 26; j++) {
        const a = random() * 2 - 1
        oval(
          x + 19 * a,
          158 + random() * 12,
          1 + random() * 3,
          21 + random() * 23,
          ['#283627', '#60724a', '#244333', '#8a9b5c'][j % 4],
          a
        )
      }
      shade(x - 15, 181, 30, 31, '#fac887', '#7b4435')
      box(x + 6, 181, 9, 31, '#33192369')
      box(x - 16, 180, 32, 4, '#d18858')
    }
    shade(0, 203, 512, 53, '#22172400', '#3d2834bd')
    const light = g.createRadialGradient(256, 117, 34, 256, 117, 267)
    light.addColorStop(0, '#1a0e1600')
    light.addColorStop(1, '#180e2077')
    box(0, 0, 512, 256, light)
    for (let i = 0; i < 4800; i++)
      box(random() * 512, random() * 256, random() * 4, 1, i % 2 ? '#fff7d516' : '#180d2122')
    g.restore()
  }
  const map = new CanvasTexture(c)
  map.colorSpace = SRGBColorSpace
  map.anisotropy = 4
  return map
}

// Intersect the view ray with a shallow display box. The interior gets its
// own lighting so shaded shopfronts and the night pass both stay readable.
export const displayShader = `
  vec2 marker = (vec2(vMapUv.x,1.-vMapUv.y)*2048.-vec2(1088.,256.))/vec2(16.,64.);
  bool storefront = all(greaterThanEqual(marker,vec2(0.))) && all(lessThan(marker,vec2(4.)));
  vec3 displayLight = vec3(0.);
  vec3 faceDir = normalize(cross(dFdx(districtPos), dFdy(districtPos)));
  if(storefront){
    vec2 p = clamp((fract(marker)*vec2(16.,64.)-1.)/vec2(14.,62.),0.,1.);
    vec3 eye = normalize(cameraPosition - districtPos);
    float facing = max(.01,dot(faceDir,eye));
    vec2 ray = vec2(-dot(eye,vec3(faceDir.z,0.,-faceDir.x)),eye.y)/facing * vec2(.225,.56);
    vec2 edge = mix(p,1.-p,step(vec2(0.),ray))/max(abs(ray),vec2(.0001));
    float depth = min(1.,min(edge.x,edge.y));
    vec2 hit = p + ray*depth;
    vec2 uv = hit;
    if(depth < 1.) uv.y = hit.y < .5 ? depth*.09 : 1.-depth*.11;
    vec2 atlas = (floor(marker)+clamp(uv,.008,.992))*.25;
    vec3 inside = texture2D(shopGlass,vec2(atlas.x,1.-atlas.y)).rgb;
    if(depth < 1.){
      if(edge.x < edge.y){
        float timber=.8+.2*cos(depth*62.83);
        inside=mix(vec3(.06,.025,.023),vec3(.27,.11,.04),timber)*(.3+.55*depth);
        inside*=smoothstep(0.,.26,hit.y)*smoothstep(0.,.17,1.-hit.y);
        if(abs(hit.y-.12)<.006) inside=vec3(1.4,.76,.23);
      }else inside *= .72;
    }
    float fresnel = .18+.59*pow(1.-clamp(facing,0.,1.),2.);
    vec3 reflection = mix(vec3(.11,.13,.15),vec3(.44,.67,.88),smoothstep(-.04,.04,-eye.y));
    reflection *= .8+.2*step(.55,fract(p.x*4.+p.y*.19));
    float trim = smoothstep(.0,.1,min(min(p.x,1.-p.x),min(p.y,1.-p.y)));
    displayLight = (1.-fresnel)*inside*(.47+.53*trim);
    diffuseColor = vec4(reflection*fresnel+displayLight*.23,.37);
  }
`
