/**
 * 人物实验页。参数：
 * kind=soldier|scribe|…　view=face|eye|half|full|back|side|top|squad|lods|phases　lod=0–3　raise=右,左　stride、walk、kneel、lean、yaw、pitch、wind、seed、t（冻结时间）、
 * shade（着色器级别，缺省随 lod）、el、az（日高与方位）、detail、fov、cam=x,y,z,tx,ty,tz、anim=1
 */
import { Color, DoubleSide, InstancedBufferAttribute, InstancedMesh, Matrix4, Mesh, PlaneGeometry, Vector3 } from 'three'
import { FIGURE_KIND, FIGURE_POSE, FIGURE_SURFACE, sculpt, TINTS, toGeometry, type FigureKind, type FigureMesh } from '../src/figures/index.ts'
import { BUMP, surfaceMaterial } from '../src/render/lit.ts'
import { Stage } from '../src/render/stage.ts'

const q = new URLSearchParams(location.search), num = (k: string, d: number) => Number(q.get(k) ?? d)
const kind = (q.get('kind') ?? 'soldier') as FigureKind, view = q.get('view') ?? 'full', lod = num('lod', 0)
const stage = new Stage({ canvas: document.querySelector('canvas')!, shadowSize: 4096 }), info = document.querySelector('#i')!
stage.setSun(num('el', 0.42), num('az', 2.2))
const ground = new Mesh(new PlaneGeometry(4000, 4000).rotateX(-Math.PI / 2), surfaceMaterial({ name: 'g', fragmentHead: BUMP, surface: 's.albedo=vec3(.3,.225,.15)*(.75+.4*fbm(P.xz*.8)); s.rough=.95; s.N=bump(s.N,P,fbm(P.xz*5.)*.05,1.);' }))
stage.scene.add(ground)

interface One { x: number; z: number; ry?: number; r: number; l: number; walk?: number; stride?: number; seed?: number; robe?: number }
const [r0, l0] = (q.get('raise') ?? '0,0').split(',').map(Number) as [number, number]

function material(k: FigureKind, level: number) {
  const t = TINTS[k], v = (c: readonly number[]) => `vec3(${c.map(n => n.toFixed(4)).join(',')})`
  return surfaceMaterial({
    name: `figure-${k}-${level}`, side: DoubleSide, defines: { FIGURE_LOD: num('shade', level), FIGURE_KIND: FIGURE_KIND[k] },
    uniforms: { uPose: { value: [num('kneel', 0), num('lean', 0), num('yaw', 0), num('pitch', 0)] }, uWindy: { value: num('wind', 0.6) }, uDetail: { value: num('detail', level < 2 ? 1 : 0) }, uSway: { value: num('sway', 0) } },
    varyings: 'VARY vec3 vRest; VARY vec3 vRestN; VARY vec4 vPaint; flat VARY int vMat; flat VARY vec4 vWho;',
    vertexHead: `in uvec4 aRig; in vec4 aPaint; in vec4 aWho; in vec4 aGait; uniform vec4 uPose; uniform float uWindy,uSway;${FIGURE_POSE}`,
    vertex: `Pose q; q.raiseR=aWho.x; q.raiseL=aWho.y; q.seed=aWho.z; q.walk=aGait.x; q.stride=aGait.y; q.swayR=uSway; q.swayL=uSway; q.kneel=uPose.x; q.lean=uPose.y; q.headYaw=uPose.z; q.headPitch=uPose.w; q.breathe=uTime*1.6+q.seed*20.; q.wind=uWindy;
      vec3 p=position,n=normal; poseFigure(p,n,aRig,aPaint,q); P=(M*vec4(p,1.)).xyz; N=normalize(mat3(M)*n); vRest=position; vRestN=normal; vPaint=aPaint; vMat=int(aRig.w); vWho=aWho;`,
    fragmentHead: `uniform float uDetail;${FIGURE_SURFACE}`,
    surface: `FigureTint t; float h=fract(vWho.z*17.3); t.robe=${v(t.robe)}*mix(vec3(1.),vec3(.8+.5*h,.85+.35*fract(h*7.),.8+.6*fract(h*13.)),vWho.w); t.armor=${v(t.armor)}; t.cord=${v(t.cord)}; t.trouser=${v(t.trouser)}; t.flagR=${v(t.flagR)}; t.flagL=${v(t.flagL)}; t.skin=${t.skin.toFixed(2)}+(h-.5)*.4*vWho.w; t.wear=${t.wear.toFixed(2)};
      figureSurface(vMat,vRest,normalize(vRestN),vPaint,t,uDetail,s);`,
  })
}
function place(k: FigureKind, mesh: FigureMesh, level: number, list: One[]) {
  const g = toGeometry(mesh), m = new InstancedMesh(g, material(k, level), list.length), who = new Float32Array(list.length * 4), gait = new Float32Array(list.length * 4), M = new Matrix4()
  list.forEach((o, i) => { m.setMatrixAt(i, M.makeRotationY(o.ry ?? 0).setPosition(o.x, 0, o.z)); who.set([o.r, o.l, o.seed ?? num('seed', 0.5), o.robe ?? 0], i * 4); gait.set([o.walk ?? num('walk', 0), o.stride ?? num('stride', 0)], i * 4) })
  g.setAttribute('aWho', new InstancedBufferAttribute(who, 4)); g.setAttribute('aGait', new InstancedBufferAttribute(gait, 4))
  m.frustumCulled = false; m.castShadow = true; stage.scene.add(m)
}

const t0 = performance.now(), kinds = view === 'cast' ? (['soldier', 'scribe', 'rider', 'emperor', 'neumann', 'newton', 'officer', 'drummer'] as FigureKind[]) : [kind]
const lib = await sculpt(kinds), ms = performance.now() - t0, L = lib[kind]
const tris = kinds.map(k => `${k} ${lib[k].map(m => m.index.length / 3).join(' / ')}`).join('\n')
info.textContent = `${ms.toFixed(0)} ms\n${tris}`
console.info(info.textContent)

const cams: Record<string, number[]> = {
  face: [0.16, 1.69, 0.78, 0, 1.665, 0, 24], eye: [0.05, 1.67, 0.42, 0.02, 1.655, 0.05, 20], side: [1, 1.68, 0.02, 0, 1.67, 0, 24], nape: [-0.5, 1.8, -0.7, 0, 1.68, 0, 26],
  half: [0.55, 1.5, 1.75, 0, 1.28, 0, 34], full: [0.9, 1.35, 3.3, 0, 0.98, 0, 40], back: [-1, 1.5, -3.1, 0, 1, 0, 40], right: [-3.3, 1.2, 0.4, 0, 1, 0, 40], legs: [0.5, 0.6, 1.5, 0, 0.35, 0, 34],
  up: [0.8, 1.5, 4.2, 0, 1.4, 0, 42], top: [1.6, 4.6, 6.4, 0, 1.2, 0, 30], squad: [2.2, 3.4, 7.2, 0, 1.2, -0.6, 40], lods: [0, 1.6, 6.4, 0, 1.2, 0, 40], phases: [0, 1.4, 11, 0, 1.2, 0, 34], cast: [0, 2.0, 12, 0, 1.2, 0, 38],
}
const one: One = { x: 0, z: 0, r: r0, l: l0 }
if (view === 'squad' || view === 'top') {
  const n = view === 'squad' ? 5 : 5, list: One[] = []
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const w = (i * 3 + j * 5 + (i * j)) % 3 !== 0; list.push({ x: (i - 2) * 0.977, z: -(j - 1) * 0.977, r: w ? 1 : 0, l: w ? 0 : 1, seed: (i * 0.37 + j * 0.61) % 1, robe: 1 }) }
  place(kind, L[lod]!, lod, list)
} else if (view === 'lods') {
  L.forEach((m, i) => { place(kind, m, i, [{ x: (i - (L.length - 1) / 2) * 1.7 - 0.4, z: 0, r: 0, l: 0 }, { x: (i - (L.length - 1) / 2) * 1.7 + 0.4, z: -1, r: 1, l: 0 }]) })
} else if (view === 'phases') {
  const n = num('n', 6), gap = num('gap', 1.1), s = num('stride', 1)
  place(kind, L[lod]!, lod, Array.from({ length: n }, (_, i) => ({ x: (i % Math.ceil(n / num('rows', 1)) - (Math.ceil(n / num('rows', 1)) - 1) / 2) * gap, z: -Math.floor(i / Math.ceil(n / num('rows', 1))) * 2.2, ry: num('ry', 1.57), r: q.has('raise') ? r0 : 0, l: q.has('raise') ? l0 : 0, walk: i / n * Math.PI * 2, stride: s })))
} else if (view === 'raises') {
  place(kind, L[lod]!, lod, Array.from({ length: 7 }, (_, i) => ({ x: (i - 3) * 1.1, z: 0, ry: num('ry', 0), r: i / 6, l: 0 })))
} else if (view === 'cast') {
  kinds.forEach((k, i) => place(k, lib[k][Math.min(lod, lib[k].length - 1)]!, lod, [{ x: (i - 3.5) * 1.6, z: 0, r: 0, l: 0 }]))
} else place(kind, L[lod]!, lod, [one])

if (kind === 'scribe') { for (const k in cams) if (!['squad', 'top', 'lods', 'phases', 'cast'].includes(k)) { cams[k]![1]! -= 0.62; cams[k]![4]! -= 0.62 } cams.full = [0.95, 1.15, 2.1, 0, 0.5, 0.05, 36]; cams.half = [0.4, 1.35, 1.3, 0, 0.65, 0.1, 36]; cams.desk = [-0.15, 1.35, 0.95, 0, 0.35, 0.25, 36] }
if (kind === 'rider') Object.assign(cams, { full: [2.6, 1.9, 4.2, 0, 1.35, 0.1, 42], side: [6, 1.6, 0.1, 0, 1.4, 0.1, 36], face: [0.9, 2.3, 1.6, 0, 2.2, 0, 24], half: [1.3, 2.2, 3.2, 0, 1.75, 0.3, 36], phases: [0, 2, 17, 0, 1.3, 0, 34], horse: [1.2, 1.75, 2.9, 0, 1.55, 0.9, 30], back: [-2.8, 2.2, -4.2, 0, 1.3, 0, 42] })
const c = (q.get('cam')?.split(',').map(Number) ?? cams[view] ?? cams.full)!
stage.camera.position.set(c[0]!, c[1]!, c[2]!); stage.camera.fov = num('fov', c[6] ?? 40); stage.camera.near = 0.05; stage.camera.lookAt(new Vector3(c[3], c[4], c[5]))
if (q.has('dof')) { stage.pipeline.dof = num('dof', 0); stage.pipeline.focus = stage.camera.position.distanceTo(new Vector3(c[3], c[4], c[5])) }
stage.resize(); addEventListener('resize', () => stage.resize())
stage.renderer.setClearColor(new Color(0, 0, 0))
let last = 0, start = 0
stage.renderer.setAnimationLoop(ms2 => { const t = ms2 / 1000; start ||= t; stage.snapExposure(); stage.render(q.has('t') ? num('t', 0) : t - start, Math.min(t - last, 0.1)); last = t; if (t - start > 0.4) document.title = 'ready' })
