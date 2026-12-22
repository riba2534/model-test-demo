import { Color, DoubleSide, Group, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, Vector3, type IUniform, type PerspectiveCamera } from 'three'
import { BUMP, surfaceMaterial } from '../render/lit.ts'
import type { Programs } from '../render/programs.ts'
import { FIGURE_KIND, TINTS } from '../figures/tint.ts'
import type { CastId } from '../figures/catalog.ts'
import type { FigureLibrary } from '../figures/library.ts'
import type { FigureKind } from '../figures/types.ts'
import { costume, DRESS_GLSL, type Costume } from '../figures/wardrobe.ts'
import { TOWER_GLSL, TOWER_UNIFORMS } from '../monument/index.ts'

/** 单个人物。pose 与 figures 的 Pose 一一对应，未列出的由着色器按 seed 推得 */
export interface Person {
  x: number; y: number; z: number; yaw: number
  raiseR: number; raiseL: number; walk: number; stride: number
  headYaw: number; headPitch: number; lean: number
  seed: number; tint: number
  /** 旗色编号（PALETTE） */
  flagR: number; flagL: number
  scale: number
}

export function person(p: Partial<Person>): Person {
  return { x: 0, y: 0, z: 0, yaw: 0, raiseR: 0, raiseL: 0, walk: 0, stride: 0, headYaw: 0, headPitch: 0, lean: 0, seed: Math.random(), tint: 0, flagR: 1, flagL: 2, scale: 1, ...p }
}

/** 服色编号对应的人物：0 步卒、1 合唱、2 文吏、3 轻骑、4 始皇、5 冯·诺伊曼、6 牛顿、7 信号官、8 鼓手。颜色以 figures 的 TINTS 为准（线性值） */
const WEAR: readonly FigureKind[] = ['soldier', 'soldier', 'scribe', 'rider', 'emperor', 'neumann', 'newton', 'officer', 'drummer']

interface Bucket { mesh: Mesh; geometry: InstancedBufferGeometry; pos: InstancedBufferAttribute; pose: InstancedBufferAttribute; poseB: InstancedBufferAttribute; misc: InstancedBufferAttribute; count: number }

/** 特写级的最远距离（米） */
const CLOSE = 6
/** 成群人物：每帧按距离分配到各级 LOD */
export class Troupe {
  readonly group = new Group()
  people: Person[] = []
  /** 各级 LOD 的最远距离，长度与网格级数一致。特写级另算，不在其中 */
  ranges: number[]
  /** [级][件]，第 0 级为特写 */
  private readonly racks: Bucket[][]
  private readonly costume: Costume
  private readonly lib: FigureLibrary
  private readonly programs: Programs
  /** 有特写级的造型各件；到齐之前近看也用第 0 级 */
  private readonly close: readonly CastId[]

  constructor(kind: FigureKind, lib: FigureLibrary, programs: Programs, glsl: { pose: string; surface: string }, capacity: number, ranges: number[], shared: Record<string, IUniform>) {
    this.ranges = ranges; this.lib = lib; this.programs = programs; this.costume = costume(kind)
    const { pieces } = this.costume, idsAt = (l: number): readonly CastId[] => pieces.length && l < 2 ? pieces : lib.has(kind, l) ? [kind] : [], levels = [3, 2, 1, 0].find(l => idsAt(l).length)! + 1
    this.close = idsAt(-1)
    this.racks = Array.from({ length: levels + 1 }, (_, i) => {
      const l = i - 1, ids = idsAt(l)
      if (!ids.length) return []
      const mat = this.material(kind, levels > 2 ? l : l * 2, glsl, shared)
      return ids.map(id => {
        const g = lib.instance(id, l)
        const make = (name: string, size: number) => { const a = new InstancedBufferAttribute(new Float32Array(capacity * size), size); a.setUsage(35048); g.setAttribute(name, a); return a }
        const b: Bucket = { geometry: g, pos: make('iPos', 4), pose: make('iPose', 4), poseB: make('iPoseB', 3), misc: make('iMisc', 4), count: 0, mesh: new Mesh(g, mat) }
        b.mesh.frustumCulled = false; b.mesh.castShadow = l <= 2
        this.group.add(b.mesh)
        return b
      })
    })
  }

  /** 特写级、第 0 与第 1 级共用同一个程序 */
  private material(kind: FigureKind, lod: number, glsl: { pose: string; surface: string }, shared: Record<string, IUniform>) {
    return surfaceMaterial({
      name: `people-${kind}${lod < 2 ? '' : lod}`, side: DoubleSide, defines: { FIGURE_LOD: lod < 2 ? 0 : lod, FIGURE_KIND: FIGURE_KIND[kind], FLUX: 'min(iPose.w*.25,.7)' }, // 奔马的四肢一帧能移开好几个像素，按步幅少用历史画面
      uniforms: { ...shared, ...TOWER_UNIFORMS, uGrade: { value: lod + 1 }, pTint: { value: WEAR.flatMap(k => [TINTS[k].robe, TINTS[k].armor, TINTS[k].cord, TINTS[k].trouser].map(c => new Color().setRGB(c[0], c[1], c[2]))) } },
      varyings: 'VARY vec3 vRest; VARY vec3 vRestN; VARY vec4 vPaint; flat VARY int vMat; flat VARY vec4 vMisc;',
      vertexHead: `in uvec4 aRig; in vec4 aPaint; in vec4 iPos; in vec4 iPose; in vec3 iPoseB; in vec4 iMisc;\n${DRESS_GLSL}\n${glsl.pose}`,
      vertex: /* glsl */ `
  Pose q; float seed=fract(iMisc.x); q.raiseR=iPose.x; q.raiseL=iPose.y; q.walk=iPose.z; q.stride=iPose.w; q.headYaw=iPoseB.x+sin(uTime*.5+seed*40.)*.05; q.headPitch=iPoseB.y; q.lean=iPoseB.z; q.write=0.;
  q.swayR=sin(uTime*1.7+seed*40.)*.05; q.swayL=sin(uTime*1.5+seed*70.)*.05; q.breathe=uTime*1.4+seed*6.28; q.wind=length(uWind)*(.8+.4*vnoise(vec2(seed*90.,uTime*.7))); q.seed=seed;
  vec3 p=position,n=normal; poseFigure(p,n,aRig,aPaint,q); float sc=floor(iMisc.x)*.01; float c=cos(iPos.w),sn=sin(iPos.w); p.xz=mat2(c,-sn,sn,c)*p.xz; n.xz=mat2(c,-sn,sn,c)*n.xz;
  P=p*sc+iPos.xyz; N=normalize(n); vRest=position; vRestN=normal; vPaint=aPaint; vMat=int(aRig.w); vMisc=iMisc;
  #if FIGURE_KIND == 0 && FIGURE_LOD >= 2
  vMat=worn(vMat,aPaint.y,dressOf(fract(seed*57.31)));
  #endif
  #ifndef DEPTH_PASS
  mat4 vr=viewMatrix; vr[3]=vec4(0,0,0,1); vP=P; vN=N; vO=p*sc+(iPos.xyz-uCam); gl_Position=projectionMatrix*vr*vec4(vO,1.); return;
  #endif`,
      fragmentHead: `uniform vec3 pTint[${WEAR.length * 4}]; uniform vec3 fPalette[16];\n${BUMP}\n${TOWER_GLSL}\n${glsl.surface}`,
      surface: /* glsl */ `
  FigureTint t; int k=int(vMisc.y)*4; float h=fract(vMisc.x*7.3); t.robe=pTint[k]*(.8+.4*h); t.armor=pTint[k+1]*(.85+.3*fract(h*9.)); t.cord=pTint[k+2]; t.trouser=pTint[k+3]*(.8+.4*fract(h*5.)); t.flagR=fPalette[int(vMisc.z)]; t.flagL=fPalette[int(vMisc.w)]; t.skin=fract(h*13.); t.wear=fract(h*29.); t.fade=fract(h*53.);
  figureSurface(vMat,vRest,normalize(vRestN),vPaint,t,s); s.emissive+=s.albedo*brazierLight(P,s.N);`,
    })
  }

  /** 最粗一级的网格。别的级还没编译好时由它顶替 */
  get coarse(): Mesh { return this.racks.at(-1)![0]!.mesh }

  update(camera: PerspectiveCamera): void {
    for (const l of this.racks) for (const b of l) b.count = 0
    const e = camera.position, d = this.forward
    camera.getWorldDirection(d)
    const n = this.ranges.length, last = this.ranges[n - 1]!, close = this.close.length && this.lib.ready(this.close, -1) ? CLOSE : 0
    for (const p of this.people) {
      const dx = p.x - e.x, dy = p.y + 1 - e.y, dz = p.z - e.z, r = Math.sqrt(dx * dx + dy * dy + dz * dz)
      if (r > last || dx * d.x + dy * d.y + dz * d.z < -25) continue
      let l = 0
      while (l < n - 1 && r > this.ranges[l]!) l++
      const rack = this.racks[this.usable(r < close ? 0 : l + 1)]
      if (!rack) continue
      const seed = Math.min(p.seed, 0.999)
      for (const k of rack.length > 1 ? this.costume.pick((seed * 57.31) % 1, (seed * 23.17) % 1) : ONE) {
        const b = rack[k]!, i = b.count
        if (i >= b.pos.count) continue
        b.count++
        b.pos.setXYZW(i, p.x, p.y, p.z, p.yaw)
        b.pose.setXYZW(i, p.raiseR, p.raiseL, p.walk, p.stride)
        b.poseB.setXYZ(i, p.headYaw, p.headPitch, p.lean)
        b.misc.setXYZW(i, Math.round(p.scale * 100) + seed, p.tint, p.flagR, p.flagL)
      }
    }
    for (const l of this.racks) for (const b of l) {
      b.geometry.instanceCount = b.count; b.mesh.visible = b.count > 0
      if (b.count) for (const a of [b.pos, b.pose, b.poseB, b.misc]) { a.clearUpdateRanges(); a.addUpdateRange(0, b.count * a.itemSize); a.needsUpdate = true }
    }
  }
  private readonly forward = new Vector3()
  /** 第 i 组的着色器还没编译好时，换成就近的一组，先找粗的。都没有则为 -1 */
  private usable(i: number): number {
    if (!this.programs.busy || this.programs.want(this.racks[i]![0]!.mesh)) return i
    const can = (k: number) => { const b = this.racks[k]?.[0]; return b && this.programs.has(b.mesh) }
    for (let k = i + 1; k < this.racks.length; k++) if (can(k)) return k
    for (let k = i - 1; k >= 0; k--) if (can(k)) return k
    return -1
  }
}
const ONE = [0] as const
