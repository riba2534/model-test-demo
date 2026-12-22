/** 金字塔实验页。?view= 机位，?el= ?az= 太阳仰角与方位（弧度），?fire= ?torch= ?crack= 0–1，?men=1 摆放比例尺，?stats=1 */
import { CapsuleGeometry, InstancedMesh, Matrix4, Mesh, PlaneGeometry, Raycaster, Vector3 } from 'three'
import { buildMonument } from '../src/monument/index.ts'
import { BUMP, surfaceMaterial } from '../src/render/lit.ts'
import { Stage } from '../src/render/stage.ts'
import { G } from '../src/render/shared.ts'

const q = new URLSearchParams(location.search), num = (k: string, d: number) => Number(q.get(k) ?? d)
const stage = new Stage({ canvas: document.querySelector('canvas')!, quality: { samples: 4, ao: num('ao', 1) > 0, rays: num('rays', 1) > 0, dof: true } })
const el = num('el', 0.12)
// 首帧先用白天：日影贴图只在太阳升起时分配，一开始就是夜里会缺少深度纹理
stage.setSun(Math.max(el, 0.1), num('az', 1.15))
stage.sky.state.stars = el < -0.05 ? 1 : 0
G.uTorch.value = num('torch', el < 0 ? 1 : 0)

const t0 = performance.now()
const mon = buildMonument()
const ms = performance.now() - t0
stage.scene.add(mon.group)

const ground = new Mesh(new PlaneGeometry(30000, 30000).rotateX(-Math.PI / 2), surfaceMaterial({ name: 'g', fragmentHead: BUMP, surface: 'float px=length(fwidth(P)); s.albedo=vec3(.36,.27,.18)*(.72+.5*fbm(P.xz*.05)); s.rough=.95; s.N=bump(s.N,P,fbm(P.xz*3.)*.12*(1.-smoothstep(.05,.3,px)),1.);' }))
stage.scene.add(ground)

if (num('men', 1)) {
  const a = mon.anchors, men = [...a.signals, ...a.choir, ...a.drums, a.emperor, a.neumann, a.newton, new Vector3(-2.6, 300, -21.6), new Vector3(2.6, 300, -21.6), new Vector3(0, 300, -24.8)]
  const cap = new InstancedMesh(new CapsuleGeometry(0.24, 1.26, 4, 10).translate(0, 0.87, 0), surfaceMaterial({ name: 'men', surface: 's.albedo=vec3(.09,.075,.07); s.rough=.8;' }), men.length)
  men.forEach((p, i) => cap.setMatrixAt(i, new Matrix4().makeTranslation(p)))
  cap.castShadow = true; cap.frustumCulled = false; stage.scene.add(cap)
}

// ?check=1：逐点向下投射，核对站位与 heightAt 是否落在几何表面
if (q.has('check')) {
  mon.group.updateMatrixWorld(true)
  const ray = new Raycaster(), down = new Vector3(0, -1, 0), solid = [...mon.group.getObjectByName('body')!.children, mon.group.getObjectByName('floor')!, mon.group.getObjectByName('top')!]
  const probe = (x: number, z: number) => { const y = mon.heightAt(x, z); ray.set(new Vector3(x, y + 1.9, z), down); ray.far = 6; const h = ray.intersectObjects(solid, false)[0]; return h ? h.point.y - y : NaN }
  const a = mon.anchors, out: Record<string, unknown> = {}
  const sum = (d: number[]) => { const ok = d.filter(v => !Number.isNaN(v)); return { n: d.length, miss: d.length - ok.length, min: +Math.min(...ok).toFixed(3), max: +Math.max(...ok).toFixed(3) } }
  for (const [k, list] of Object.entries({ emperor: [a.emperor], neumann: [a.neumann], newton: [a.newton], drill: [a.drill], signals: a.signals, choir: a.choir.filter((_, i) => i % 9 === 0), drums: a.drums })) out[k] = { ...sum(list.map(p => probe(p.x, p.z))), y: sum(list.map(p => p.y - mon.heightAt(p.x, p.z))) }
  const walk: number[] = [], stair: number[] = [], deck: number[] = []
  for (let i = 0; i < 80; i++) { stair.push(probe(9 + (i % 5), -36.7 - i * 4.5)); walk.push(probe(-60 + (i % 7) * 3, -[70, 106, 140, 163, 200, 240, 290, 340][i % 8])); deck.push(probe(((i * 7.3) % 40) - 20, ((i * 11.7) % 30) + 0)) }
  Object.assign(out, { stair: sum(stair), walk: sum(walk), deck: sum(deck), stairAll: stair.map(v => +v.toFixed(2)).join(' ') })
  ;(window as unknown as { check: unknown }).check = out
}

type View = [pos: [number, number, number], look: [number, number, number], fov?: number]
const VIEWS: Record<string, View> = {
  board: [[0, 301.7, -30], [0, 240, -330], 60],
  boardwide: [[0, 303.6, -13], [0, 292, -60], 62],
  ding: [[20.5, 302.3, -22], [28.4, 304.6, -28.4], 60],
  dingnear: [[24.2, 303.0, -25.6], [28.4, 303.3, -28.4], 40],
  tools: [[0, 302.4, -3], [0, 301.6, 26], 72],
  armillary: [[-12.4, 302.2, 1], [-17.5, 302.4, 6], 55],
  orrery: [[13.4, 302.3, 1.2], [17, 301.4, 4.6], 50],
  herschel: [[9.5, 302.2, 10], [18.6, 303.4, 18.6], 55],
  west: [[-13, 302, 12], [-27, 301.4, 17], 60],
  bells: [[0, 302, 20], [0, 301.4, 28.4], 60],
  throne: [[3.6, 302.2, -15.4], [0, 302, -7.4], 55],
  top: [[0, 348, -44], [0, 300, 0], 55],
  plan: [[0, 392, 0.1], [0, 300, 0], 48],
  far: [[260, 60, -1500], [0, 130, 0], 32],
  farlow: [[-420, 3, -1250], [0, 140, 0], 36],
  mid: [[150, 150, -520], [20, 150, -150], 50],
  road: [[0, 6, -436], [0, 150, -190], 62],
  roadside: [[26, 5, -418], [-20, 40, -360], 60],
  waist: [[70, 200, -196], [10, 214, -150], 55],
  choir: [[52, 214, -190], [28, 212, -140], 45],
  wall: [[96, 197, -158], [120, 210, -140], 60],
  wallnear: [[74, 195.2, -150], [80, 196.4, -145], 55],
  down: [[0, 640, -260], [0, 200, -120], 50],
  east: [[900, 260, -700], [0, 130, 0], 36],
  back: [[500, 200, 900], [0, 140, 0], 40],
  steps: [[10, 262.5, -84], [6, 268, -74], 60],
}
const v = VIEWS[q.get('view') ?? 'far'] ?? VIEWS.far
const list = (k: string) => q.get(k)?.split(',').map(Number)
const pos = list('pos') ?? v[0], look = list('look') ?? v[1]
stage.camera.position.set(pos[0], pos[1], pos[2]); stage.camera.fov = num('fov', v[2] ?? 45)
stage.camera.lookAt(look[0], look[1], look[2])
stage.pipeline.gain = num('gain', 1)
stage.resize(); addEventListener('resize', () => stage.resize())

const state = { fire: num('fire', 1), torch: num('torch', el < 0.02 ? 1 : 0), crack: num('crack', 0) }
let last = 0, frames = 0
const start = num('t', 0)
stage.renderer.setAnimationLoop(now => {
  const t = start + now / 1000, dt = Math.min(t - last, 0.1); last = t
  mon.update(t, dt, state)
  stage.render(t, dt)
  if (frames === 20) { stage.setSun(el, num('az', 1.15)); stage.snapExposure() }
  if (++frames % 40 === 0) {
    let tri = 0, calls = 0
    let shown = 0
    const by: Record<string, number> = {}
    mon.group.traverse(o => { const m = o as InstancedMesh; if (!m.isMesh) return; calls++; const g = m.geometry; const n = ((g.index ? g.index.count : g.attributes.position.count) / 3) * (m.isInstancedMesh ? m.count : 1); tri += n; if (m.visible) shown += n; by[m.name] = Math.round(n) })
    ;(window as unknown as { stats: unknown }).stats = { buildMs: Math.round(ms), triangles: Math.round(tri), shown: Math.round(shown), meshes: calls, frameCalls: stage.renderer.info.render.calls, frameTriangles: stage.renderer.info.render.triangles, choir: mon.anchors.choir.length, by: q.has('by') ? by : undefined }
    document.title = 'ready'
  }
})
