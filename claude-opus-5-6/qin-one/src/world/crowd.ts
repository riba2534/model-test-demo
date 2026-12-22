import { BufferGeometry, DataTexture, DoubleSide, Frustum, GLSL3, Group, HalfFloatType, InstancedBufferAttribute, InstancedBufferGeometry, Matrix4, Mesh, NearestFilter, OrthographicCamera, PlaneGeometry, RGIntegerFormat, Scene, ShaderMaterial, Sphere, UnsignedByteType, UnsignedShortType, Vector2, Vector3, WebGLRenderTarget, type IUniform, type PerspectiveCamera, type WebGLRenderer } from 'three'
import { BUMP, surfaceMaterial, type LitMaterial } from '../render/lit.ts'
import type { CastId } from '../figures/catalog.ts'
import { reshape, toGeometry, type FigureLibrary } from '../figures/index.ts'
import type { FigureMesh, Sculpt } from '../figures/types.ts'
import { clerk, CLERK_PIECES, DRESS_GLSL, outfit, PIECES } from '../figures/wardrobe.ts'
import { FORMATION, type Formation } from './formation.ts'
import { BOARD_Z0, CELLS, DISK, S, worldU, worldV } from './board.ts'

interface Glsl { pose: string; surface: string }

/** 各级 LOD 的最远距离（米），与每块的站位边长 */
interface CrowdRange { lod: [number, number, number, number] }
const TILE = [4, 4, 16, 32] as const
const MAX_TILES = [6000, 0, 2600, 2400] as const
const ROLL_W = 2048

/** 中远处：整块站位一批，由着色器查点名册决定谁在 */
interface Batch { mesh: Mesh; geometry: InstancedBufferGeometry; tiles: Float32Array; n: number; lod: number; count: number; /** x 为点名册起始行，y 为首块在块表中的序号 */ base: IUniform<Vector2> }
/** 近处：一件造型的一级精度，逐人列出 */
interface Rail { mesh: Mesh; geometry: InstancedBufferGeometry; men: InstancedBufferAttribute; n: number }
/** 一群可逐人挑选的造型：rails[级][件]，级 0 为特写 */
interface Rack { rails: Rail[][]; scribe: boolean }

/** 与 GLSL 的 cellHash 逐位一致 */
function cellHash(x: number, y: number): number {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263)) >>> 0
  h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0
  return ((h ^ (h >>> 16)) & 0xffffff) / 16777215
}

/**
 * 点名册：每名待画的士兵占一个像素，他站在哪、举什么旗、往哪走，每帧只在这里算一次。
 * 顶点着色器随后只需查表，不必为一个人的几十上千个顶点重算。
 */
class Roll {
  readonly target: WebGLRenderTarget
  /** 块表：每块左下角的站位。不用逐实例属性，因为大步长的属性在部分驱动上由处理器逐个展开，极慢 */
  readonly blocks: DataTexture
  private readonly list: Uint16Array
  private readonly geometry = new InstancedBufferGeometry()
  private readonly cell: InstancedBufferAttribute
  private readonly pix: InstancedBufferAttribute
  private readonly scene = new Scene()
  private readonly cam = new OrthographicCamera(-1, 1, 1, -1, 0, 1)
  private n = 0
  private row = 0

  constructor(f: Formation, height: number, max: number) {
    this.target = new WebGLRenderTarget(ROLL_W, height, { count: 2, type: HalfFloatType, minFilter: NearestFilter, magFilter: NearestFilter, depthBuffer: false })
    const rows = Math.ceil(max / 128)
    this.list = new Uint16Array(128 * rows * 2)
    this.blocks = new DataTexture(this.list, 128, rows, RGIntegerFormat, UnsignedShortType)
    this.blocks.internalFormat = 'RG16UI'; this.blocks.unpackAlignment = 4; this.blocks.needsUpdate = true
    const q = new PlaneGeometry(1, 1).translate(0.5, 0.5, 0)
    this.geometry.setAttribute('position', q.attributes.position!); this.geometry.setIndex(q.index)
    this.cell = new InstancedBufferAttribute(new Float32Array(max * 3), 3); this.pix = new InstancedBufferAttribute(new Float32Array(max * 2), 2)
    this.cell.setUsage(35048); this.pix.setUsage(35048)
    this.geometry.setAttribute('aCell', this.cell); this.geometry.setAttribute('aPix', this.pix)
    const m = new Mesh(this.geometry, new ShaderMaterial({
      glslVersion: GLSL3, uniforms: { ...f.uniforms }, depthTest: false, depthWrite: false,
      vertexShader: `in vec3 aCell; in vec2 aPix; flat out ivec2 vOrg; void main(){ vOrg=ivec2(aCell.xy)-ivec2(aPix); vec2 p=aPix+position.xy*aCell.z; gl_Position=vec4(p/vec2(${ROLL_W}.,${height}.)*2.-1.,0.,1.); }`,
      fragmentShader: `precision highp float; precision highp sampler2D; flat in ivec2 vOrg; layout(location=0) out vec4 oA; layout(location=1) out vec4 oB;
${FORMATION}
void main(){ ivec2 c=ivec2(gl_FragCoord.xy)+vOrg; Man m=manAt(c,true); float moving; vec2 sh=formShift(c,m,moving);
  oA=vec4(float(m.kind+(m.block&7)*8)+(m.kind==K_CHIP?0.:float(int(m.hue)*64)), m.kind==K_LEAVING?m.form:m.white, m.black, m.yaw); oB=vec4(sh,moving,clamp(m.busy,0.,.99)); }`,
    }))
    m.frustumCulled = false
    this.scene.add(m)
  }

  begin(): void { this.n = 0; this.row = 0 }
  /** 给一批站位块分配位置，返回实际容纳的块数 */
  add(tiles: Float32Array, count: number, n: number): { row: number; first: number; count: number } {
    const per = ROLL_W / n, base = this.row, room = Math.floor((this.target.height - base) / n) * per
    const k = Math.min(count, room, this.cell.count - this.n), a = this.cell.array as Float32Array, b = this.pix.array as Float32Array
    for (let i = 0; i < k; i++) {
      const o = this.n + i
      a[o * 3] = this.list[o * 2] = tiles[i * 2]! * n; a[o * 3 + 1] = this.list[o * 2 + 1] = tiles[i * 2 + 1]! * n; a[o * 3 + 2] = n
      b[o * 2] = (i % per) * n; b[o * 2 + 1] = base + Math.floor(i / per) * n
    }
    const first = this.n
    this.n += k; this.row += Math.ceil(k / per) * n
    return { row: base, first, count: k }
  }
  draw(renderer: WebGLRenderer): void {
    this.geometry.instanceCount = this.n
    if (!this.n) return
    for (const [a, z] of [[this.cell, 3], [this.pix, 2]] as const) { a.clearUpdateRanges(); a.addUpdateRange(0, this.n * z); a.needsUpdate = true }
    this.blocks.needsUpdate = true
    const prev = renderer.getRenderTarget()
    renderer.setRenderTarget(this.target); renderer.render(this.scene, this.cam); renderer.setRenderTarget(prev)
  }
}

/** 方阵中心的 z 坐标 */
const MID_Z = BOARD_Z0 - (CELLS / 2) * S

/** 特写级用到第 0 级距离的几成：最高画质下约 6 米，画质越低越近 */
const CLOSE = 0.4

/** 实体士兵。近处逐人挑选衣着、头与精度，中远处按 n×n 个站位一块成批绘制；站位的一切由 manAt 决定 */
export class Crowd {
  readonly group = new Group()
  readonly uniforms = {
    cCell: { value: new Vector2() },
    cFrac: { value: new Vector3() },
    cLod: { value: [14, 60, 240, 800] },
  }
  range: CrowdRange = { lod: [14, 60, 240, 800] }
  /** 本帧实体士兵的最远距离，地面合成从这里接手 */
  reach = 800
  private readonly far: { men: Batch; scribes: Batch }[] = []
  private readonly near: Rack[]
  private readonly shadowFar: { men: Batch; scribes: Batch }[] = []
  private readonly shadowNear: Rack[]
  private frustum = new Frustum()
  private m4 = new Matrix4()
  private sphere = new Sphere()
  private readonly roll: Roll
  private readonly shadowRoll: Roll
  private readonly renderer: WebGLRenderer
  private readonly formation: Formation
  private readonly materials = new Map<string, LitMaterial>()
  private readonly tiles = new Float32Array(MAX_TILES[0] * 2)
  /** 特写级还没到货的件；到齐之前近看也用第 0 级 */
  private readonly awaited: Set<CastId>
  /** 成阵后每 4×4 个站位里哪些有人（16 位），及 4、8、16、32 各级块边长下哪些块里有人 */
  private masks: Uint16Array | null = null
  private occupied: Uint8Array[] = []
  private surveyIn = 3

  constructor(renderer: WebGLRenderer, formation: Formation, lib: FigureLibrary, glsl: Glsl) {
    this.renderer = renderer; this.formation = formation
    this.roll = new Roll(formation, 2048, 12000); this.shadowRoll = new Roll(formation, 1024, 4000)
    const men = PIECES.map(id => lib[id]), clerks = CLERK_PIECES.map(id => lib[id]), geo = new Map<Sculpt, BufferGeometry[]>()
    const at = (s: Sculpt, l: number) => { let g = geo.get(s); if (!g) { g = [s.fine, ...s.lods].map((m, i) => m?.index.length ? toGeometry(m) : i ? new BufferGeometry() : null!); g[0] ??= g[1]!; geo.set(s, g) } return g[l]! }
    const rack = (list: Sculpt[], scribe: boolean, shadow: boolean): Rack => ({ scribe, rails: [0, 1, 2].map(l => shadow && l === 0 ? [] : list.map(s => this.rail(at(s, l), glsl, l, scribe, shadow, [200, 1100, 6000][l]!))) })
    this.awaited = new Set([...PIECES, ...CLERK_PIECES].filter(id => lib[id].late?.includes(-1)))
    this.near = [rack(men, false, false), rack(clerks, true, false)]
    this.shadowNear = [rack(men, false, true), rack(clerks, true, true)]
    for (const l of [2, 3] as const) {
      const pair = (shadow: boolean) => ({ men: this.batch(at(lib.soldier, l + 1), glsl, l, false, shadow, shadow ? 900 : MAX_TILES[l]), scribes: this.batch(at(lib.scribe, l + 1), glsl, l, true, shadow, shadow ? 900 : MAX_TILES[l]) })
      this.far.push(pair(false)); this.shadowFar.push(pair(true))
    }
    this.endShadow()
  }

  /** 特写级到货，换下顶替的第 0 级 */
  refine(id: CastId, mesh: FigureMesh): void {
    if (!this.awaited.delete(id)) return
    const k = (PIECES as readonly CastId[]).indexOf(id), rail = k < 0 ? this.near[1]!.rails[0]![(CLERK_PIECES as readonly CastId[]).indexOf(id)]! : this.near[0]!.rails[0]![k]!
    reshape(rail.geometry, toGeometry(mesh))
  }

  /** 量出哪些块是空地：每 4×4 个站位一个像素，读回后逐级合并 */
  private survey(): void {
    const w = CELLS / 4, t = new WebGLRenderTarget(w, w, { type: UnsignedByteType, minFilter: NearestFilter, magFilter: NearestFilter, depthBuffer: false })
    const f = this.formation.uniforms, form = f.fForm.value, prev = this.renderer.getRenderTarget()
    const scene = new Scene(), m = new Mesh(new PlaneGeometry(2, 2), new ShaderMaterial({ glslVersion: GLSL3, uniforms: { ...f }, depthTest: false, depthWrite: false,
      vertexShader: 'void main(){ gl_Position=vec4(position.xy,0.,1.); }',
      fragmentShader: `precision highp float; precision highp sampler2D; layout(location=0) out vec4 o; ${FORMATION}
void main(){ ivec2 b=ivec2(gl_FragCoord.xy)*4; int n=0; for(int i=0;i<16;i++) if(manAt(b+ivec2(i&3,i>>2),false).kind!=K_NONE) n|=1<<i; o=vec4(float(n&255),float(n>>8),0.,255.)/255.; }` }))
    m.frustumCulled = false; scene.add(m)
    f.fForm.value = 1
    this.renderer.setRenderTarget(t); this.renderer.render(scene, new OrthographicCamera(-1, 1, 1, -1, 0, 1))
    const px = new Uint8Array(w * w * 4); this.renderer.readRenderTargetPixels(t, 0, 0, w, w, px)
    this.renderer.setRenderTarget(prev); f.fForm.value = form
    let cur = new Uint8Array(w * w)
    const masks = new Uint16Array(w * w)
    for (let i = 0; i < cur.length; i++) { masks[i] = px[i * 4]! | px[i * 4 + 1]! << 8; cur[i] = masks[i] ? 1 : 0 }
    // 显卡上下文刚恢复时会读回全零，留待稍后重测
    if (!cur.includes(1)) { this.surveyIn = 60; t.dispose(); return }
    this.masks = masks; this.occupied = [cur]
    for (let n = w; n > CELLS / 32; ) {
      const h = n / 2, next = new Uint8Array(h * h)
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (cur[y * n + x]) next[(y >> 1) * h + (x >> 1)] = 1
      this.occupied.push(next); cur = next; n = h
    }
    t.dispose(); (m.material as ShaderMaterial).dispose()
  }

  private batch(src: BufferGeometry, glsl: Glsl, lod: number, scribe: boolean, shadow: boolean, max: number): Batch {
    const base = { value: new Vector2() }, mat = this.material(this.formation, glsl, lod, false, scribe, shadow, base), g = instanced(src)
    const mesh = new Mesh(g, shadow ? mat.depth : mat)
    mesh.frustumCulled = false
    this.group.add(mesh)
    return { mesh, geometry: g, tiles: new Float32Array(max * 2), n: TILE[lod]!, lod, count: 0, base }
  }
  /** level 0 为特写级，1、2 对应第 0、1 级。材质按级共用 */
  private rail(src: BufferGeometry, glsl: Glsl, level: number, scribe: boolean, shadow: boolean, max: number): Rail {
    const key = `${level}${scribe}${shadow}`
    let mat = this.materials.get(key)
    if (!mat) { mat = this.material(this.formation, glsl, Math.max(0, level - 1), level === 0, scribe, shadow, null); this.materials.set(key, mat) }
    const g = instanced(src), men = new InstancedBufferAttribute(new Uint16Array(max * 4), 4)
    men.gpuType = 1013 as never // IntType：以整数属性上传
    men.setUsage(35048); g.setAttribute('aMan', men)
    const mesh = new Mesh(g, shadow ? mat.depth : mat)
    mesh.frustumCulled = false; mesh.visible = false
    this.group.add(mesh)
    return { mesh, geometry: g, men, n: 0 }
  }

  private material(f: Formation, fig: Glsl, lod: number, fine: boolean, scribe: boolean, shadow: boolean, base: IUniform<Vector2> | null): LitMaterial {
    const book = shadow ? this.shadowRoll : this.roll, roll = book.target.textures
    return surfaceMaterial({
      name: `crowd${fine ? 'F' : lod}${scribe ? 's' : ''}`, side: DoubleSide,
      uniforms: { ...f.uniforms, ...this.uniforms, ...(base ? { rBase: base } : {}), rA: { value: roll[0] }, rB: { value: roll[1] }, rTile: { value: book.blocks } },
      defines: { FIGURE_LOD: lod, FIGURE_KIND: scribe ? 1 : 0, TILE: TILE[lod]!, ...(fine ? { FINE: 1 } : {}), ...(base ? {} : { SINGLE: 1 }), ...(scribe ? { SCRIBE: 1 } : {}), ...(shadow ? { SHADOW_BATCH: 1 } : lod < 2 ? { FLUX: '(fForm>0.&&fForm<1.)||fLift.y>0.?.6:0.' } : {}) }, // 成阵与升空时近处的人都在走动，少用历史画面，脸才不糊
      varyings: `VARY vec3 vRest; VARY vec3 vRestN; VARY vec4 vPaint; flat VARY int vMat; flat VARY ivec2 vCell; flat VARY vec4 vFlagW; flat VARY vec4 vFlagB; flat VARY vec4 vInfo; VARY float vHigh;`,
      vertexHead: `in uvec4 aRig; in vec4 aPaint;
#ifdef SINGLE
in uvec4 aMan;
#endif
 uniform vec2 cCell; uniform vec3 cFrac; uniform float cLod[4]; uniform highp sampler2D rA,rB; uniform highp usampler2D rTile; uniform vec2 rBase;
${FORMATION}
${DRESS_GLSL}
${fig.pose}`,
      vertex: /* glsl */ `
  #ifdef SINGLE
  ivec2 cell=ivec2(aMan.xy), at=ivec2(aMan.zw);
  #else
  int who=gl_InstanceID%(TILE*TILE), tid=gl_InstanceID/(TILE*TILE); ivec2 loc=ivec2(who%TILE,who/TILE); int slot=tid+int(rBase.y); ivec2 cell=ivec2(texelFetch(rTile,ivec2(slot&127,slot>>7),0).xy)+loc;
  const int per=${ROLL_W}/TILE; ivec2 at=ivec2(tid%per*TILE,int(rBase.x)+tid/per*TILE)+loc;
  #endif
  vec3 rel=vec3((float(cell.x)-cCell.x+.5)*CS-cFrac.x, -cFrac.y, -((float(cell.y)-cCell.y+.5)*CS)-cFrac.z);
  float dist=length(rel); float h0=cellHash(cell), h1=cellHash(cell+ivec2(37,11)), h2=cellHash(cell+ivec2(5,83));
  bool ok;
  #if defined(SHADOW_BATCH) || defined(SINGLE)
  ok=true;
  #else
  ok=dist<cLod[FIGURE_LOD]${lod > 0 ? '&&dist>=cLod[FIGURE_LOD-1]' : ''};
  #if FIGURE_LOD==3
  ok=ok&&h1>smoothstep(cLod[3]*.72,cLod[3],dist);
  #endif
  #endif
  Man man; man.kind=K_NONE; vec2 shift=vec2(0); float moving=0.;
  if(ok){ vec4 a=texelFetch(rA,at,0); int code=int(a.x+.5); man.kind=code&7; ok=man.kind!=K_NONE&&(man.kind==K_SCRIBE)==(FIGURE_KIND==1);
    if(ok){ vec4 b=texelFetch(rB,at,0); man.block=(code>>3)&7; man.color=fPalette[(code>>6)&15]; man.white=man.kind==K_LEAVING?0.:a.y; man.black=a.z; man.yaw=a.w; man.form=man.kind==K_LEAVING?a.y:1.; shift=b.xy; moving=b.z; man.busy=b.w; } }
  if(!ok){ gl_Position=vec4(0.,0.,0.,-1.); vP=vec3(0); vO=vec3(0); vN=vec3(0,1,0); vRest=vec3(0); vRestN=vec3(0,1,0); vPaint=vec4(0); vMat=0; vCell=cell; vFlagW=vec4(0); vFlagB=vec4(0); vInfo=vec4(0); vHigh=0.; return; }
  vec3 p=position, n=normal;
  Pose q; q.swayR=sin(uTime*1.7+h0*40.)*.05; q.swayL=sin(uTime*1.5+h1*40.)*.05;
  q.raiseR=man.white*(.93+.07*h1); q.raiseL=man.black*(.93+.07*h2);
  float leave=man.kind==K_LEAVING?1.:0.;
  q.walk=uTime*(9.+h0*2.)+h1*6.283; q.stride=moving*(1.3+leave*.7); q.headYaw=(h2-.5)*.35+sin(uTime*.4+h0*60.)*.08; q.headPitch=(h1-.5)*.12-.05; q.lean=moving*.12; q.breathe=uTime*1.4+h0*6.28; q.kneel=0.; q.wind=length(uWind)*(.75+.5*vnoise(vec2(cell)*.05+uTime*.6)); q.seed=h0;
  #ifdef SCRIBE
  q.kneel=uTime*(3.+7.*man.busy)+h0*50.; q.headYaw*=.4; q.lean=man.busy*.15;
  #endif
  // 引力上托
  float lift=0.; vec3 fly=vec3(0); if(fLift.y>0.){ float t=max(fLift.x-h0*5.-length(vec2(cell-CELLS/2))*.0009,0.); lift=t*t*(.35+.5*h1)*fLift.y; fly=vec3(sin(h1*40.+t*.2),0.,cos(h2*40.+t*.17))*lift*.12; q.raiseR=mix(q.raiseR,.6+.4*sin(uTime*2.+h0*50.),min(t,1.)); q.raiseL=mix(q.raiseL,.6+.4*cos(uTime*2.3+h1*50.),min(t,1.)); q.stride=min(t,1.)*.8; }
  float sc=.95+.1*h1; if(leave>0.) sc*=smoothstep(.96,.86,man.form);
  poseFigure(p,n,aRig,aPaint,q);
  float yaw=man.yaw+(h2-.5)*.16; if(moving>0.) yaw=mix(yaw,atan(shift.x,-shift.y),moving);
  if(lift>0.){ float a=lift*.05*(h1-.5)*4.; float ca=cos(a),sa=sin(a); p.y-=.9; p.yz=mat2(ca,sa,-sa,ca)*p.yz; n.yz=mat2(ca,sa,-sa,ca)*n.yz; p.y+=.9; }
  float cy=cos(yaw),sy=sin(yaw); p.xz=mat2(cy,-sy,sy,cy)*p.xz; n.xz=mat2(cy,-sy,sy,cy)*n.xz; p*=sc;
  vec3 off=rel+p+vec3((h0-.5)*.16+shift.x*CS,lift,(h1-.5)*.16-shift.y*CS)+fly;
  vHigh=position.y; vRest=position; vRestN=normal; vPaint=aPaint; vMat=int(aRig.w); vCell=cell;
  float dress=2.;
  #if FIGURE_KIND == 0
  // 中远处的整人简模按衣着把甲换成袍
  dress=float(dressOf(cellHash(cell+ivec2(61,29))));
  #ifndef SINGLE
  if(vMat==3&&(dress>1.5||(dress>.5&&aPaint.y>.5))) vMat=2;
  #endif
  #endif
  bool dual=man.kind==K_CHIP||man.kind==K_TRACE;
  vFlagW=vec4(dual?vec3(.82,.79,.72):man.color,1.); vFlagB=vec4(dual?vec3(.012,.012,.014):man.color,1.);
  if(man.kind==K_RESERVE||man.kind==K_LEAVING||man.kind==K_SCRIBE){ vFlagW.rgb=vec3(.7,.66,.58); vFlagB.rgb=vec3(.015); }
  vInfo=vec4(float(man.kind)+.125*float(man.block),dist,dress,0.);
  P=off+uCam; N=normalize(n);
  vP=P; vN=N; vO=off; mat4 vr=viewMatrix; vr[3]=vec4(0,0,0,1);
  #ifdef DEPTH_PASS
  gl_Position=projectionMatrix*viewMatrix*vec4(P,1.); return;
  #else
  gl_Position=projectionMatrix*vr*vec4(off,1.); return;
  #endif`,
      fragmentHead: `${FORMATION}\n${BUMP}\n${fig.surface}`,
      surface: /* glsl */ `
  Man man; man.kind=int(vInfo.x+.01); man.block=int(fract(vInfo.x+.001)*8.+.3); float h=cellHash(vCell+ivec2(13,7));
  FigureTint t; t.robe=robeOf(vCell,man); t.armor=mix(vec3(.040,.030,.024),vec3(.072,.045,.030),h); if(man.kind==K_CHIP) t.armor=mix(vec3(.022,.018,.017),vec3(.04,.028,.022),h);
  t.cord=mix(vec3(.38,.03,.02),vec3(.28,.05,.03),h); t.trouser=mix(vec3(.08,.07,.06),vec3(.05,.07,.09),fract(h*7.)); t.flagR=vFlagW.rgb; t.flagL=vFlagB.rgb; t.skin=fract(h*13.); t.wear=fract(h*29.); t.fade=fract(h*53.);
  figureSurface(vMat,vRest,normalize(vRestN),vPaint,t,1.,s);
  if(fSnow>0.){ float w=fSnow*smoothstep(.45,.8,s.N.y)*smoothstep(.9,1.5,vHigh)*(vMat==8||vMat==9?0.:1.); s.albedo=mix(s.albedo,vec3(.75,.78,.82),w*.8); }
  // 入夜后显示旗阵脚下点灯，灯光透过旗面
  if(man.kind==K_SHOW&&(vMat==8||vMat==9)) s.emissive+=vFlagW.rgb*uTorch*LANTERN*2.2;
  // 前后左右的袍泽彼此遮挡：级联阴影之外用解析近似
  float el=max(uSunDir[0].y,.0)/max(length(uSunDir[0].xz),.05); float lit=1.68-CS*1.25*el; float dense=man.kind==K_LEAVING?.6:1.;
  float self=smoothstep(lit-.22,lit+.16,vP.y); float farMix=smoothstep(70.,125.,vInfo.y); if(fLift.y<=0.) s.sunVis=mix(1.,mix(1.,self,dense),farMix);
  s.ao*=mix(.32,1.,smoothstep(.0,1.55,vHigh))*mix(1.,.86,dense);`,
    })
  }

  /** 选出本帧可见的块 */
  update(camera: PerspectiveCamera): void {
    if (!this.occupied.length && --this.surveyIn < 0) this.survey()
    this.eye.copy(camera.position)
    const cu = Math.floor(worldU(camera.position.x)), cv = Math.floor(worldV(camera.position.z))
    this.uniforms.cCell.value.set(cu, cv)
    this.uniforms.cFrac.value.set(camera.position.x - (cu - CELLS / 2) * S, camera.position.y, camera.position.z - (BOARD_Z0 - cv * S))
    // 望远时按放大倍率把实体士兵推远；贴地时远处的人互相遮挡，不必画到最远
    const zoom = Math.min(40, Math.max(0.75, 0.4142 / Math.tan((camera.fov * Math.PI) / 360)))
    const cap = (170 + Math.max(0, camera.position.y - 1.5) * 9) * zoom
    const lod = this.range.lod.map(d => Math.min(d * zoom, cap))
    this.uniforms.cLod.value = lod
    this.reach = lod[3]!
    this.m4.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
    this.frustum.setFromProjectionMatrix(this.m4, camera.coordinateSystem, camera.reversedDepth)
    this.roll.begin()
    // 近处：第 1 级以内逐人挑选
    this.pick(this.near, this.roll, camera.position, [this.awaited.size ? 0 : CLOSE * lod[0]!, lod[0]!, lod[1]!], 0)
    for (const [i, f] of this.far.entries()) for (const [b, scribe] of [[f.men, false], [f.scribes, true]] as const) this.fill(b, camera.position, lod[i + 1]!, lod[i + 2]!, scribe)
    this.roll.draw(this.renderer)
  }

  /**
   * 逐人挑选：先以 16×16 的块、再以 4×4 的块按视锥筛，最后逐人判断距离与视锥，把名字记到所穿各件的名单上。
   * far 为特写级与第 0、1 级的最远距离；from 为起用的级（投影不用特写级）。
   */
  private pick(racks: Rack[], roll: Roll, eye: Vector3, far: readonly [number, number, number], from: 0 | 1): void {
    for (const r of racks) for (const l of r.rails) for (const q of l) q.n = 0
    const max = far[2], h2 = max * max - eye.y * eye.y, F = this.frustum, s = this.sphere, live = this.formation.uniforms.fForm.value >= 1, lift = this.formation.uniforms.fLift.value.y > 0
    if (h2 > 0) {
      const R = Math.sqrt(h2), big = 16 * S, u0 = Math.max(0, Math.floor(worldU(eye.x - R) / 16)), u1 = Math.min(CELLS / 16 - 1, Math.floor(worldU(eye.x + R) / 16)), v0 = Math.max(0, Math.floor(worldV(eye.z + R) / 16)), v1 = Math.min(CELLS / 16 - 1, Math.floor(worldV(eye.z - R) / 16)), side = CELLS / 4
      const occ = live ? this.occupied : [], masks = live ? this.masks : null, tiles = this.tiles
      let k = 0
      const rise = (x: number, z: number, half: number): number => { if (!lift) return 0; const f = this.formation.uniforms.fLift.value, t = Math.max(0, f.x - (Math.hypot(x, z - MID_Z) - half) / S * 0.0009); return t * t * 0.85 * f.y }
      const seen = (x: number, z: number, half: number): boolean => { const top = rise(x, z, half), d = Math.sqrt((x - eye.x) ** 2 + (z - eye.z) ** 2 + eye.y * eye.y); s.center.set(x, 1.35 + top / 2, z); s.radius = half + 1.7 + top * 0.62; return d - half <= max && F.intersectsSphere(s) }
      for (let v = v0; v <= v1; v++) for (let u = u0; u <= u1; u++) {
        if (occ[2] && !occ[2][v * (CELLS / 16) + u]) continue
        if (!seen((u + 0.5) * big - 3000, BOARD_Z0 - (v + 0.5) * big, big * 0.7072)) continue
        for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) {
          const a = u * 4 + i, b = v * 4 + j
          if (masks && !masks[b * side + a]) continue
          if (k < MAX_TILES[0] && seen((a + 0.5) * 4 * S - 3000, BOARD_Z0 - (b + 0.5) * 4 * S, 4 * S * 0.7072)) { tiles[k * 2] = a; tiles[k * 2 + 1] = b; k++ }
        }
      }
      const at = roll.add(tiles, k, 4), per = ROLL_W / 4, cx = this.uniforms.cCell.value.x, cy = this.uniforms.cCell.value.y, fr = this.uniforms.cFrac.value
      for (let t = 0; t < at.count; t++) {
        const a = tiles[t * 2]!, b = tiles[t * 2 + 1]!, m = masks ? masks[b * side + a]! : 0xffff, rx = (t % per) * 4, ry = at.row + Math.floor(t / per) * 4
        for (let i = 0; i < 16; i++) {
          if (!(m >> i & 1)) continue
          const u = a * 4 + (i & 3), v = b * 4 + (i >> 2), x = (u - cx + 0.5) * S - fr.x, z = -((v - cy + 0.5) * S) - fr.z, d = Math.sqrt(x * x + z * z + fr.y * fr.y)
          if (d >= max) continue
          if (!lift) { s.center.set((u + 0.5) * S - 3000, 1.35, BOARD_Z0 - (v + 0.5) * S); s.radius = 1.75; if (!F.intersectsSphere(s)) continue }
          const scribe = v >= DISK.v, level = Math.max(from, d < far[0] ? 0 : d < far[1] ? 1 : 2), rails = racks[scribe ? 1 : 0]!.rails[level]!
          for (const p of (scribe ? clerk : outfit)(cellHash(u + 61, v + 29), cellHash(u + 17, v + 71))) { const r = rails[p]!, o = r.n * 4, q = r.men.array as Uint16Array; if (o >= q.length) continue; q[o] = u; q[o + 1] = v; q[o + 2] = rx + (i & 3); q[o + 3] = ry + (i >> 2); r.n++ }
        }
      }
    }
    for (const r of racks) for (const l of r.rails) for (const q of l) { q.geometry.instanceCount = q.n; q.mesh.visible = q.n > 0; if (q.n) { q.men.clearUpdateRanges(); q.men.addUpdateRange(0, q.n * 4); q.men.needsUpdate = true } }
  }

  private commit(b: Batch, roll: Roll, k: number): void {
    const r = roll.add(b.tiles, k, b.n)
    b.base.value.set(r.row, r.first); b.count = r.count
    b.geometry.instanceCount = r.count * b.n * b.n
    b.mesh.visible = r.count > 0
  }

  private fill(b: Batch, eye: Vector3, near: number, far: number, scribe: boolean, roll = this.roll): void {
    const n = b.n, w = n * S, half = w * 0.7072 + 3
    const arr = b.tiles, max = arr.length / 2, occ = this.formation.uniforms.fForm.value >= 1 ? this.occupied[b.lod] : undefined, side = CELLS / n
    let k = 0
    const h2 = far * far - eye.y * eye.y, lift = this.formation.uniforms.fLift.value
    if (h2 > 0) {
      const r = Math.sqrt(h2), tmax = CELLS / n - 1
      const vLo = scribe ? Math.floor(DISK.v / n) : 0, vHi = scribe ? tmax : Math.min(tmax, Math.ceil(DISK.v / n) - 1)
      const u0 = Math.max(0, Math.floor(worldU(eye.x - r) / n)), u1 = Math.min(tmax, Math.floor(worldU(eye.x + r) / n))
      const v0 = Math.max(vLo, Math.floor(worldV(eye.z + r) / n)), v1 = Math.min(vHi, Math.floor(worldV(eye.z - r) / n))
      const s = this.sphere
      for (let v = v0; v <= v1 && k < max; v++) {
        const z = BOARD_Z0 - (v + 0.5) * w
        for (let u = u0; u <= u1 && k < max; u++) {
          if (occ && !occ[v * side + u]) continue
          const x = (u + 0.5) * w - 3000
          const dx = x - eye.x, dz = z - eye.z, d = Math.sqrt(dx * dx + dz * dz + eye.y * eye.y)
          if (d - half > far || d + half < near) continue
          // 升空时块内的人散布在地面到最高处之间，按整段高度判断（与着色器中的 lift 上限一致）
          let top = 0
          if (lift.y > 0) { const t = Math.max(0, lift.x - (Math.hypot(x, z - MID_Z) - half) / S * 0.0009); top = t * t * 0.85 * lift.y }
          s.center.set(x, 1.3 + top / 2, z); s.radius = half + top * 0.62
          if (!this.frustum.intersectsSphere(s)) continue
          arr[k * 2] = u; arr[k * 2 + 1] = v; k++
        }
      }
    }
    this.commit(b, roll, k)
  }

  /** 日影级联回调：为该级联挑选投影的人。覆盖面小的级联逐人用细模，大的用整块简模 */
  cascade(_c: number, cam: OrthographicCamera): void {
    this.endShadow()
    const width = cam.right - cam.left, eye = this.uniforms.cFrac.value, view = this.eye
    if (eye.y > width * 1.4 + 12) return
    this.m4.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)
    this.frustum.setFromProjectionMatrix(this.m4, cam.coordinateSystem, cam.reversedDepth)
    this.shadowRoll.begin()
    if (width < 26) this.pick(this.shadowNear, this.shadowRoll, view, [0, 8, width * 1.2 + eye.y], 1)
    else { const f = this.shadowFar[width < 110 ? 0 : 1]!, reach = Math.min(420, width * 0.75 + eye.y); this.fill(f.men, view, 0, reach, false, this.shadowRoll); this.fill(f.scribes, view, 0, reach, true, this.shadowRoll) }
    this.shadowRoll.draw(this.renderer)
  }
  private readonly eye = new Vector3()

  /** 收起只供投影的网格 */
  endShadow(): void {
    for (const f of this.shadowFar) f.men.mesh.visible = f.scribes.mesh.visible = false
    for (const r of this.shadowNear) for (const l of r.rails) for (const q of l) q.mesh.visible = false
  }
}
function instanced(src: BufferGeometry): InstancedBufferGeometry {
  const g = new InstancedBufferGeometry()
  reshape(g, src); g.instanceCount = 0
  return g
}
