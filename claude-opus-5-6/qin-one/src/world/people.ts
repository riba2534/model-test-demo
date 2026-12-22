import { Color, DoubleSide, Group, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, Vector3, type BufferGeometry, type IUniform, type PerspectiveCamera } from 'three'
import { BUMP, surfaceMaterial } from '../render/lit.ts'
import { FIGURE_KIND } from '../figures/tint.ts'
import type { FigureKind } from '../figures/types.ts'

/** 单个人物。pose 与 figures 的 Pose 一一对应，未列出的由着色器按 seed 推得 */
export interface Person {
  x: number; y: number; z: number; yaw: number
  raiseR: number; raiseL: number; walk: number; stride: number
  headYaw: number; headPitch: number; lean: number; kneel: number
  seed: number; tint: number
  /** 旗色编号（PALETTE） */
  flagR: number; flagL: number
  scale: number
  glow: number
}

export function person(p: Partial<Person>): Person {
  return { x: 0, y: 0, z: 0, yaw: 0, raiseR: 0, raiseL: 0, walk: 0, stride: 0, headYaw: 0, headPitch: 0, lean: 0, kneel: 0, seed: Math.random(), tint: 0, flagR: 1, flagL: 2, scale: 1, glow: 0, ...p }
}

/** 服色：袍、甲、绦、袴 */
export const TINTS: { robe: string; armor: string; cord: string; trouser: string }[] = [
  { robe: '#8a5a2c', armor: '#1c3444', cord: '#b9793a', trouser: '#4a4538' }, // 0 步卒
  { robe: '#2f4a52', armor: '#22323a', cord: '#c08a4a', trouser: '#3f4644' }, // 1 合唱
  { robe: '#7d7365', armor: '#4a4036', cord: '#5b5146', trouser: '#54504a' }, // 2 文吏
  { robe: '#6d5230', armor: '#24404c', cord: '#b9793a', trouser: '#4a4030' }, // 3 轻骑
  { robe: '#3d5a58', armor: '#6b5a3a', cord: '#b98a4a', trouser: '#3a3d38' }, // 4 水正陆衡
  { robe: '#a9824a', armor: '#5d4a2e', cord: '#2f5a6a', trouser: '#4a4a40' }, // 5 算师阿筹
  { robe: '#c9c0a8', armor: '#8a8068', cord: '#2f5a6a', trouser: '#77705e' }, // 6 沧君
  { robe: '#24566a', armor: '#2a3a40', cord: '#d09a42', trouser: '#2f3432' }, // 7 旗官
  { robe: '#7a4e28', armor: '#2c3c40', cord: '#c08a4a', trouser: '#40403a' }, // 8 鼓手
]

interface Bucket { mesh: Mesh; geometry: InstancedBufferGeometry; pos: InstancedBufferAttribute; pose: InstancedBufferAttribute; poseB: InstancedBufferAttribute; misc: InstancedBufferAttribute; count: number }

/** 成群人物：每帧按距离分配到各级 LOD */
export class Troupe {
  readonly group = new Group()
  people: Person[] = []
  /** 各级 LOD 的最远距离，长度与网格级数一致 */
  ranges: number[]
  private buckets: Bucket[] = []

  constructor(kind: FigureKind, geoms: BufferGeometry[], glsl: { pose: string; surface: string }, capacity: number, ranges: number[], shared: Record<string, IUniform>) {
    this.ranges = ranges
    geoms.forEach((src, l) => {
      const g = new InstancedBufferGeometry()
      for (const k of Object.keys(src.attributes)) g.setAttribute(k, src.attributes[k]!)
      g.setIndex(src.index)
      const make = (name: string, size: number) => { const a = new InstancedBufferAttribute(new Float32Array(capacity * size), size); a.setUsage(35048); g.setAttribute(name, a); return a }
      const b: Bucket = { geometry: g, pos: make('iPos', 4), pose: make('iPose', 4), poseB: make('iPoseB', 4), misc: make('iMisc', 4), count: 0, mesh: null as never }
      const lod = geoms.length > 2 ? l : l * 2
      const mat = surfaceMaterial({
        name: `people-${kind}${l}`, side: DoubleSide, defines: { FIGURE_LOD: lod, FIGURE_KIND: FIGURE_KIND[kind] },
        uniforms: { ...shared, pTint: { value: TINTS.flatMap(t => [t.robe, t.armor, t.cord, t.trouser].map(c => new Color(c))) } },
        varyings: 'VARY vec3 vRest; VARY vec3 vRestN; VARY vec4 vPaint; flat VARY int vMat; flat VARY vec4 vMisc; flat VARY float vGlow;',
        vertexHead: `in uvec4 aRig; in vec4 aPaint; in vec4 iPos; in vec4 iPose; in vec4 iPoseB; in vec4 iMisc;\n${glsl.pose}`,
        vertex: /* glsl */ `
  Pose q; float seed=fract(iMisc.x); q.raiseR=iPose.x; q.raiseL=iPose.y; q.walk=iPose.z; q.stride=iPose.w; q.headYaw=iPoseB.x+sin(uTime*.5+seed*40.)*.05; q.headPitch=iPoseB.y; q.lean=iPoseB.z; q.kneel=iPoseB.w;
  q.swayR=sin(uTime*1.7+seed*40.)*.05; q.swayL=sin(uTime*1.5+seed*70.)*.05; q.breathe=uTime*1.4+seed*6.28; q.wind=length(uWind)*(.8+.4*vnoise(vec2(seed*90.,uTime*.7))); q.seed=seed;
  vec3 p=position,n=normal; poseFigure(p,n,aRig,aPaint,q); float sc=floor(iMisc.x)*.01; float c=cos(iPos.w),sn=sin(iPos.w); p.xz=mat2(c,-sn,sn,c)*p.xz; n.xz=mat2(c,-sn,sn,c)*n.xz;
  P=p*sc+iPos.xyz; N=normalize(n); vRest=position; vRestN=normal; vPaint=aPaint; vMat=int(aRig.w); vMisc=iMisc; vGlow=fract(iMisc.y)*2.;
  #ifndef DEPTH_PASS
  mat4 vr=viewMatrix; vr[3]=vec4(0,0,0,1); vP=P; vN=N; gl_Position=projectionMatrix*vr*vec4(p*sc+(iPos.xyz-uCam),1.); return;
  #endif`,
        fragmentHead: `uniform vec3 pTint[${TINTS.length * 4}]; uniform vec3 fPalette[16];\n${BUMP}\n${glsl.surface}`,
        surface: /* glsl */ `
  FigureTint t; int k=int(vMisc.y)*4; float h=fract(vMisc.x*7.3); t.robe=pTint[k]*(.8+.4*h); t.armor=pTint[k+1]*(.85+.3*fract(h*9.)); t.cord=pTint[k+2]; t.trouser=pTint[k+3]*(.8+.4*fract(h*5.)); t.flagR=fPalette[int(vMisc.z)]; t.flagL=fPalette[int(vMisc.w)]; t.skin=fract(h*13.); t.wear=fract(h*29.);
  figureSurface(vMat,vRest,normalize(vRestN),vPaint,t,1.,s);
  if(vGlow>0.) s.emissive+=vec3(1.,.45,.1)*vGlow*pow(1.-max(dot(s.N,normalize(uCam-P)),0.),2.5)*.8;`,
      })
      b.mesh = new Mesh(g, mat); b.mesh.frustumCulled = false; b.mesh.castShadow = l <= 2
      g.instanceCount = 0
      this.buckets.push(b); this.group.add(b.mesh)
    })
  }

  update(camera: PerspectiveCamera): void {
    for (const b of this.buckets) b.count = 0
    const e = camera.position, d = this.forward
    camera.getWorldDirection(d)
    const n = this.buckets.length, last = this.ranges[n - 1]!
    for (const p of this.people) {
      const dx = p.x - e.x, dy = p.y + 1 - e.y, dz = p.z - e.z, r = Math.sqrt(dx * dx + dy * dy + dz * dz)
      if (r > last || dx * d.x + dy * d.y + dz * d.z < -25) continue
      let l = 0
      while (l < n - 1 && r > this.ranges[l]!) l++
      const b = this.buckets[l]!, i = b.count
      if (i >= b.pos.count) continue
      b.count++
      ;(b.pos.array as Float32Array).set([p.x, p.y, p.z, p.yaw], i * 4)
      ;(b.pose.array as Float32Array).set([p.raiseR, p.raiseL, p.walk, p.stride], i * 4)
      ;(b.poseB.array as Float32Array).set([p.headYaw, p.headPitch, p.lean, p.kneel], i * 4)
      ;(b.misc.array as Float32Array).set([Math.round(p.scale * 100) + Math.min(p.seed, 0.999), p.tint + Math.min(p.glow, 1) * 0.49, p.flagR, p.flagL], i * 4)
    }
    for (const b of this.buckets) {
      b.geometry.instanceCount = b.count; b.mesh.visible = b.count > 0
      if (b.count) for (const a of [b.pos, b.pose, b.poseB, b.misc]) { a.clearUpdateRanges(); a.addUpdateRange(0, b.count * 4); a.needsUpdate = true }
    }
  }
  private readonly forward = new Vector3()
}
