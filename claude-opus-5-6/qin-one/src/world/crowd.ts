import { DataTexture, DoubleSide, Frustum, GLSL3, Group, HalfFloatType, InstancedBufferAttribute, InstancedBufferGeometry, Matrix4, Mesh, NearestFilter, OrthographicCamera, PlaneGeometry, RGIntegerFormat, Scene, ShaderMaterial, Sphere, UnsignedByteType, UnsignedShortType, Vector2, Vector3, WebGLRenderTarget, type IUniform, type PerspectiveCamera, type WebGLRenderer } from 'three'
import { BUMP, surfaceMaterial, type LitMaterial } from '../render/lit.ts'
import { CASCADES } from '../render/shared.ts'
import type { Programs } from '../render/programs.ts'
import type { FigureLibrary } from '../figures/library.ts'
import { costume, DRESS_GLSL, type Costume } from '../figures/wardrobe.ts'
import { FORMATION, type Formation } from './formation.ts'
import { BOARD_Z0, CELLS, DISK, S, worldU, worldV } from './board.ts'

interface Glsl { pose: string; surface: string }

/** 各级 LOD 的最远距离（米），与每块的站位边长 */
interface CrowdRange { lod: [number, number, number, number] }
const TILE = [4, 4, 16, 32] as const
/** 近处逐人挑选时最多的 4×4 块数；第 2、3 级各自最多的块数 */
const NEAR_TILES = 6000, FAR_TILES = [2600, 2400] as const
const ROLL_W = 2048
/** 成阵途中一个人最多离开站位多远（米） */
const STRAY = 14 * 1.6 * S

/** 中远处：整块站位一批，由着色器查点名册决定谁在 */
interface Batch { mesh: Mesh; geometry: InstancedBufferGeometry; tiles: Float32Array; n: number; lod: number; /** x 为点名册起始行，y 为首块在块表中的序号 */ base: IUniform<Vector2> }
/** 近处：一件造型的一级精度，逐人列出 */
interface Rail { mesh: Mesh; geometry: InstancedBufferGeometry; men: InstancedBufferAttribute; n: number }
/** 一群可逐人挑选的造型：rails[级][件]，级 0 为特写 */
interface Rack { rails: Rail[][]; costume: Costume }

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
  readonly mesh: Mesh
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
    const m = this.mesh = new Mesh(this.geometry, new ShaderMaterial({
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
/** 决定衣着的散列所用的站位偏移，处理器与着色器共用 */
const DRESS_AT = [61, 29] as const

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
  private readonly programs: Programs
  private readonly formation: Formation
  private readonly materials = new Map<string, LitMaterial>()
  private readonly tiles = new Float32Array(NEAR_TILES * 2)
  private readonly lib: FigureLibrary
  /** 成阵后每 4×4 个站位里哪些有人（16 位），及 4、8、16、32 各级块边长下哪些块里有人 */
  private masks: Uint16Array | null = null
  private occupied: Uint8Array[] = []
  private surveyIn = 3
  /** 量空地用：每 4×4 个站位一个像素，16 位各记一人 */
  private readonly surveyor: Mesh

  constructor(renderer: WebGLRenderer, programs: Programs, formation: Formation, lib: FigureLibrary, glsl: Glsl) {
    this.renderer = renderer; this.programs = programs; this.formation = formation; this.lib = lib
    this.roll = new Roll(formation, 2048, 12000); this.shadowRoll = new Roll(formation, 1024, 4000)
    const rack = (kind: 'soldier' | 'scribe', shadow: boolean): Rack => { const c = costume(kind); return { costume: c, rails: [0, 1, 2].map(l => shadow && l === 0 ? [] : c.pieces.map(id => this.rail(lib.instance(id, l - 1), glsl, l, kind === 'scribe', shadow, [200, 1100, 6000][l]!))) } }
    this.surveyor = new Mesh(new PlaneGeometry(2, 2), new ShaderMaterial({ glslVersion: GLSL3, uniforms: { ...formation.uniforms }, depthTest: false, depthWrite: false,
      vertexShader: 'void main(){ gl_Position=vec4(position.xy,0.,1.); }',
      fragmentShader: `precision highp float; precision highp sampler2D; layout(location=0) out vec4 o; ${FORMATION}
void main(){ ivec2 b=ivec2(gl_FragCoord.xy)*4; int n=0; for(int i=0;i<16;i++) if(manAt(b+ivec2(i&3,i>>2),false).kind!=K_NONE) n|=1<<i; o=vec4(float(n&255),float(n>>8),0.,255.)/255.; }` }))
    this.surveyor.frustumCulled = false
    this.near = [rack('soldier', false), rack('scribe', false)]
    this.shadowNear = [rack('soldier', true), rack('scribe', true)]
    for (const l of [2, 3] as const) {
      const pair = (shadow: boolean) => ({ men: this.batch(lib.instance('soldier', l), glsl, l, false, shadow, shadow ? 900 : FAR_TILES[l - 2]!), scribes: this.batch(lib.instance('scribe', l), glsl, l, true, shadow, shadow ? 900 : FAR_TILES[l - 2]!) })
      this.far.push(pair(false)); this.shadowFar.push(pair(true))
    }
    this.endShadow()
  }

  /** 量出哪些块是空地：每 4×4 个站位一个像素，读回后逐级合并 */
  private survey(): void {
    const w = CELLS / 4, t = new WebGLRenderTarget(w, w, { type: UnsignedByteType, minFilter: NearestFilter, magFilter: NearestFilter, depthBuffer: false })
    const f = this.formation.uniforms, form = f.fForm.value, prev = this.renderer.getRenderTarget(), scene = new Scene().add(this.surveyor)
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
    t.dispose()
  }

  private batch(g: InstancedBufferGeometry, glsl: Glsl, lod: number, scribe: boolean, shadow: boolean, max: number): Batch {
    const base = { value: new Vector2() }, mat = this.material(this.formation, glsl, lod, lod + 1, scribe, shadow, base)
    const mesh = new Mesh(g, shadow ? mat.depth : mat)
    mesh.frustumCulled = false
    this.group.add(mesh)
    return { mesh, geometry: g, tiles: new Float32Array(max * 2), n: TILE[lod]!, lod, base }
  }
  /** level 0 为特写级，1、2 对应第 0、1 级。材质按级共用，三级共用同一个程序 */
  private rail(g: InstancedBufferGeometry, glsl: Glsl, level: number, scribe: boolean, shadow: boolean, max: number): Rail {
    const key = `${level}${scribe}${shadow}`
    let mat = this.materials.get(key)
    if (!mat) { mat = this.material(this.formation, glsl, 0, level, scribe, shadow, null); this.materials.set(key, mat) }
    const men = new InstancedBufferAttribute(new Uint16Array(max * 4), 4)
    men.gpuType = 1013 as never // IntType：以整数属性上传
    men.setUsage(35048); g.setAttribute('aMan', men)
    const mesh = new Mesh(g, shadow ? mat.depth : mat)
    mesh.frustumCulled = false; mesh.visible = false
    this.group.add(mesh)
    return { mesh, geometry: g, men, n: 0 }
  }

  private material(f: Formation, fig: Glsl, lod: number, grade: number, scribe: boolean, shadow: boolean, base: IUniform<Vector2> | null): LitMaterial {
    const book = shadow ? this.shadowRoll : this.roll, roll = book.target.textures
    return surfaceMaterial({
      name: `crowd${base ? lod : ''}${scribe ? 's' : ''}`, side: DoubleSide,
      uniforms: { ...f.uniforms, ...this.uniforms, uGrade: { value: grade }, ...(base ? { rBase: base } : {}), rA: { value: roll[0] }, rB: { value: roll[1] }, rTile: { value: book.blocks } },
      defines: { FIGURE_LOD: lod, FIGURE_KIND: scribe ? 1 : 0, TILE: TILE[lod]!, ...(base ? {} : { SINGLE: 1 }), ...(shadow ? { SHADOW_BATCH: 1 } : lod < 2 ? { FLUX: '(fForm>0.&&fForm<1.)||fLift.y>0.?.6:0.' } : {}) }, // 成阵与升空时近处的人都在走动，少用历史画面，脸才不糊
      varyings: `VARY vec3 vRest; VARY vec3 vRestN; VARY vec4 vPaint; flat VARY int vMat; flat VARY ivec2 vCell; flat VARY vec3 vFlagW; flat VARY vec3 vFlagB; flat VARY vec2 vInfo;`,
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
  ok=dist<cLod[FIGURE_LOD]&&dist>=cLod[FIGURE_LOD-1];
  #if FIGURE_LOD==3
  ok=ok&&h1>smoothstep(cLod[3]*.72,cLod[3],dist);
  #endif
  #endif
  Man man; man.kind=K_NONE; vec2 shift=vec2(0); float moving=0.;
  if(ok){ vec4 a=texelFetch(rA,at,0); int code=int(a.x+.5); man.kind=code&7; ok=man.kind!=K_NONE&&(man.kind==K_SCRIBE)==(FIGURE_KIND==1);
    if(ok){ vec4 b=texelFetch(rB,at,0); man.block=(code>>3)&7; man.color=fPalette[(code>>6)&15]; man.white=man.kind==K_LEAVING?0.:a.y; man.black=a.z; man.yaw=a.w; man.form=man.kind==K_LEAVING?a.y:1.; shift=b.xy; moving=b.z; man.busy=b.w; } }
  if(!ok){ gl_Position=vec4(0.,0.,0.,-1.); vP=vec3(0); vO=vec3(0); vN=vec3(0,1,0); vRest=vec3(0); vRestN=vec3(0,1,0); vPaint=vec4(0); vMat=0; vCell=cell; vFlagW=vec3(0); vFlagB=vec3(0); vInfo=vec2(0); return; }
  vec3 p=position, n=normal;
  Pose q; q.swayR=sin(uTime*1.7+h0*40.)*.05; q.swayL=sin(uTime*1.5+h1*40.)*.05;
  q.raiseR=man.white*(.93+.07*h1); q.raiseL=man.black*(.93+.07*h2);
  float leave=man.kind==K_LEAVING?1.:0.;
  q.walk=uTime*(9.+h0*2.)+h1*6.283; q.stride=moving*(1.3+leave*.7); q.headYaw=(h2-.5)*.35+sin(uTime*.4+h0*60.)*.08; q.headPitch=(h1-.5)*.12-.05; q.lean=moving*.12; q.breathe=uTime*1.4+h0*6.28; q.write=0.; q.wind=length(uWind)*(.75+.5*vnoise(vec2(cell)*.05+uTime*.6)); q.seed=h0;
  #if FIGURE_KIND == 1
  q.write=uTime*(3.+7.*man.busy)+h0*50.; q.headYaw*=.4; q.lean=man.busy*.15;
  #endif
  // 引力上托
  float lift=0.; vec3 fly=vec3(0); if(fLift.y>0.){ float t=max(fLift.x-h0*5.-length(vec2(cell-CELLS/2))*.0009,0.); lift=t*t*(.35+.5*h1)*fLift.y; fly=vec3(sin(h1*40.+t*.2),0.,cos(h2*40.+t*.17))*lift*.12; q.raiseR=mix(q.raiseR,.6+.4*sin(uTime*2.+h0*50.),min(t,1.)); q.raiseL=mix(q.raiseL,.6+.4*cos(uTime*2.3+h1*50.),min(t,1.)); q.stride=min(t,1.)*.8; }
  float sc=.95+.1*h1; if(leave>0.) sc*=smoothstep(.96,.86,man.form);
  poseFigure(p,n,aRig,aPaint,q);
  float yaw=man.yaw+(h2-.5)*.16; if(moving>0.) yaw=mix(yaw,atan(shift.x,-shift.y),moving);
  if(lift>0.){ float a=lift*.05*(h1-.5)*4.; float ca=cos(a),sa=sin(a); p.y-=.9; p.yz=mat2(ca,sa,-sa,ca)*p.yz; n.yz=mat2(ca,sa,-sa,ca)*n.yz; p.y+=.9; }
  float cy=cos(yaw),sy=sin(yaw); p.xz=mat2(cy,-sy,sy,cy)*p.xz; n.xz=mat2(cy,-sy,sy,cy)*n.xz; p*=sc;
  vec3 off=rel+p+vec3((h0-.5)*.16+shift.x*CS,lift,(h1-.5)*.16-shift.y*CS)+fly;
  vRest=position; vRestN=normal; vPaint=aPaint; vMat=int(aRig.w); vCell=cell;
  #if FIGURE_KIND == 0 && !defined(SINGLE)
  vMat=worn(vMat,aPaint.y,dressOf(cellHash(cell+ivec2(${DRESS_AT}))));
  #endif
  bool dual=man.kind==K_CHIP||man.kind==K_TRACE;
  vFlagW=dual?vec3(.82,.79,.72):man.color; vFlagB=dual?vec3(.012,.012,.014):man.color;
  if(man.kind==K_RESERVE||man.kind==K_LEAVING||man.kind==K_SCRIBE){ vFlagW=vec3(.7,.66,.58); vFlagB=vec3(.015); }
  vInfo=vec2(float(man.kind)+.125*float(man.block),dist);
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
  t.cord=mix(vec3(.38,.03,.02),vec3(.28,.05,.03),h); t.trouser=mix(vec3(.08,.07,.06),vec3(.05,.07,.09),fract(h*7.)); t.flagR=vFlagW; t.flagL=vFlagB; t.skin=fract(h*13.); t.wear=fract(h*29.); t.fade=fract(h*53.);
  figureSurface(vMat,vRest,normalize(vRestN),vPaint,t,s);
  if(fSnow>0.){ float w=fSnow*smoothstep(.45,.8,s.N.y)*smoothstep(.9,1.5,vRest.y)*(vMat==8||vMat==9?0.:1.); s.albedo=mix(s.albedo,vec3(.75,.78,.82),w*.8); }
  // 入夜后显示旗阵脚下点灯，灯光透过旗面
  if(man.kind==K_SHOW&&(vMat==8||vMat==9)) s.emissive+=vFlagW*uTorch*LANTERN*2.2;
  // 前后左右的袍泽彼此遮挡：级联阴影之外用解析近似
  float el=max(uSunDir[0].y,.0)/max(length(uSunDir[0].xz),.05); float lit=1.68-CS*1.25*el; float dense=man.kind==K_LEAVING?.6:1.;
  float self=smoothstep(lit-.22,lit+.16,vP.y); float farMix=smoothstep(70.,125.,vInfo.y); if(fLift.y<=0.) s.sunVis=mix(1.,mix(1.,self,dense),farMix);
  s.ao*=mix(.32,1.,smoothstep(.0,1.55,vRest.y))*mix(1.,.86,dense);`,
    })
  }

  /** 最远一级的网格 */
  get coarse(): Mesh[] { return [this.far[1]!.men.mesh, this.far[1]!.scribes.mesh] }
  /** 不在场景里、每帧或开演时要用的网格：点名与量空地 */
  get tools(): Mesh[] { return [this.roll.mesh, this.shadowRoll.mesh, this.surveyor] }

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
    const lod = this.range.lod.map(d => Math.min(d * zoom, cap)), far = [this.near.every(r => this.lib.ready(r.costume.pieces, -1)) ? CLOSE * lod[0]! : 0, ...lod]
    this.m4.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
    this.frustum.setFromProjectionMatrix(this.m4, camera.coordinateSystem, camera.reversedDepth)
    this.place(camera.position, far)
    // 着色器还没编译好的那一级，地盘让给粗一级的；最粗的也没好，就由地面合成代替
    for (let l = 0; l < far.length && this.programs.busy; l++) if (!this.usable(l)) { far[l] = far[l - 1] ?? 0; this.place(camera.position, far) }
    this.uniforms.cLod.value = far.slice(1)
    this.reach = far[4]!
    this.roll.draw(this.renderer)
  }
  /** 按各级的最远距离（特写级、第 0 至 3 级）安排谁由哪一级画 */
  private place(eye: Vector3, far: number[]): void {
    this.roll.begin()
    // 近处：第 1 级以内逐人挑选
    this.pick(this.near, this.roll, eye, [far[0]!, far[1]!, far[2]!], 0)
    for (const [i, f] of this.far.entries()) for (const [b, scribe] of [[f.men, false], [f.scribes, true]] as const) this.fill(b, eye, far[i + 2]!, far[i + 3]!, scribe)
  }
  /** 第 l 级里安排了人的网格是不是都能画。l 从特写级算起 */
  private usable(l: number): boolean {
    const f = this.far[l - 3], used = (f ? [f.men.mesh, f.scribes.mesh] : this.near.flatMap(r => r.rails[l]!.map(q => q.mesh))).filter(m => m.visible)
    return used.map(m => this.programs.want(m)).every(Boolean)
  }

  /**
   * 逐人挑选：先以 16×16 的块、再以 4×4 的块按视锥筛，最后逐人判断距离与视锥（按人此刻的位置，不是站位），把名字记到所穿各件的名单上。
   * far 为特写级与第 0、1 级的最远距离；from 为起用的级（投影不用特写级）。
   */
  private pick(racks: Rack[], roll: Roll, eye: Vector3, far: readonly [number, number, number], from: 0 | 1): void {
    for (const r of racks) for (const l of r.rails) for (const q of l) q.n = 0
    const max = far[2], h2 = max * max - eye.y * eye.y, F = this.frustum, s = this.sphere, live = this.formation.uniforms.fForm.value >= 1, astray = !live || this.formation.uniforms.fLift.value.y > 0, slack = live ? 0 : STRAY, o = this.off.set(0, 0, 0), reach = astray ? 2.7 : 1.75 // 升空时人在翻转，旗梢扫得更远
    if (h2 > 0) {
      const R = Math.sqrt(h2), big = 16 * S, u0 = Math.max(0, Math.floor(worldU(eye.x - R) / 16)), u1 = Math.min(CELLS / 16 - 1, Math.floor(worldU(eye.x + R) / 16)), v0 = Math.max(0, Math.floor(worldV(eye.z + R) / 16)), v1 = Math.min(CELLS / 16 - 1, Math.floor(worldV(eye.z - R) / 16)), side = CELLS / 4
      const occ = live ? this.occupied : [], masks = live ? this.masks : null, tiles = this.tiles
      let k = 0
      const seen = (x: number, z: number, half: number): boolean => { const top = this.rise(x, z, half), d = Math.sqrt((x - eye.x) ** 2 + (z - eye.z) ** 2 + eye.y * eye.y); s.center.set(x, 1.35 + top / 2, z); s.radius = half + 1.7 + slack + top * 0.62; return d - half <= max && F.intersectsSphere(s) }
      for (let v = v0; v <= v1; v++) for (let u = u0; u <= u1; u++) {
        if (occ[2] && !occ[2][v * (CELLS / 16) + u]) continue
        if (!seen((u + 0.5) * big - 3000, BOARD_Z0 - (v + 0.5) * big, big * 0.7072)) continue
        for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) {
          const a = u * 4 + i, b = v * 4 + j
          if (masks && !masks[b * side + a]) continue
          if (k < NEAR_TILES && seen((a + 0.5) * 4 * S - 3000, BOARD_Z0 - (b + 0.5) * 4 * S, 4 * S * 0.7072)) { tiles[k * 2] = a; tiles[k * 2 + 1] = b; k++ }
        }
      }
      const at = roll.add(tiles, k, 4), per = ROLL_W / 4, cx = this.uniforms.cCell.value.x, cy = this.uniforms.cCell.value.y, fr = this.uniforms.cFrac.value
      for (let t = 0; t < at.count; t++) {
        const a = tiles[t * 2]!, b = tiles[t * 2 + 1]!, m = masks ? masks[b * side + a]! : 0xffff, rx = (t % per) * 4, ry = at.row + Math.floor(t / per) * 4
        for (let i = 0; i < 16; i++) {
          if (!(m >> i & 1)) continue
          const u = a * 4 + (i & 3), v = b * 4 + (i >> 2), x = (u - cx + 0.5) * S - fr.x, z = -((v - cy + 0.5) * S) - fr.z, d = Math.sqrt(x * x + z * z + fr.y * fr.y)
          if (d >= max) continue
          if (astray) this.stray(u, v)
          s.center.set((u + 0.5) * S - 3000 + o.x, 1.35 + o.y, BOARD_Z0 - (v + 0.5) * S + o.z); s.radius = reach
          if (!F.intersectsSphere(s)) continue
          const near = astray ? s.center.distanceTo(eye) : d, scribe = v >= DISK.v, level = Math.max(from, near < far[0] ? 0 : near < far[1] ? 1 : 2), { costume, rails: { [level]: rails } } = racks[scribe ? 1 : 0]!
          const worn = costume.pick(cellHash(u + DRESS_AT[0], v + DRESS_AT[1]), cellHash(u + 17, v + 71))
          // 名单满了就整个人不画，免得缺手少脚
          if (worn.some(p => rails![p]!.n >= rails![p]!.men.count)) continue
          for (const p of worn) { const r = rails![p]!; r.men.setXYZW(r.n++, u, v, rx + (i & 3), ry + (i >> 2)) }
        }
      }
    }
    for (const r of racks) for (const l of r.rails) for (const q of l) { q.geometry.instanceCount = q.n; q.mesh.visible = q.n > 0; if (q.n) { q.men.clearUpdateRanges(); q.men.addUpdateRange(0, q.n * 4); q.men.needsUpdate = true } }
  }

  private readonly off = new Vector3()
  /** 成阵、升空途中，这个站位上的人离开站位多远。与着色器里的 formShift、fly 是同一套算式 */
  private stray(u: number, v: number): void {
    const f = this.formation.uniforms, form = f.fForm.value, rise = f.fLift.value, o = this.off.set(0, 0, 0)
    if (form < 1) {
      const k = Math.min(1, Math.max(0, (form * 1.32 - Math.hypot(u - CELLS / 2, v) / 6870) / 0.32 + (cellHash(u, v) - 0.5) * 0.05))
      if (k > 0 && k < 1) {
        const gu = u >> 4, gv = v >> 4, a = cellHash(gu, gv) * Math.PI * 2, stays = this.masks && this.masks[(v >> 2) * (CELLS / 4) + (u >> 2)]! >> ((v & 3) * 4 + (u & 3)) & 1
        const far = (5 + 9 * cellHash(gu + 7, gv + 7)) * (stays ? Math.sin(k * Math.PI) : 1.6 * k) * S
        if (Math.abs(Math.cos(a)) > 0.7) o.x = Math.sign(Math.cos(a)) * far; else o.z = -Math.sign(Math.sin(a)) * far
      }
    }
    if (rise.y > 0) {
      const h1 = cellHash(u + 37, v + 11), t = Math.max(0, rise.x - cellHash(u, v) * 5 - Math.hypot(u - CELLS / 2, v - CELLS / 2) * 0.0009), y = t * t * (0.35 + 0.5 * h1) * rise.y
      o.x += Math.sin(h1 * 40 + t * 0.2) * y * 0.12; o.y = y; o.z += Math.cos(cellHash(u + 5, v + 83) * 40 + t * 0.17) * y * 0.12
    }
  }

  /** 升空时一块站位里的人散布在地面到这个高度之间（与着色器中 lift 的上限一致） */
  private rise(x: number, z: number, half: number): number { const f = this.formation.uniforms.fLift.value; if (f.y <= 0) return 0; const t = Math.max(0, f.x - (Math.hypot(x, z - MID_Z) - half) / S * 0.0009); return t * t * 0.85 * f.y }
  private commit(b: Batch, roll: Roll, k: number): void {
    const r = roll.add(b.tiles, k, b.n)
    b.base.value.set(r.row, r.first)
    b.geometry.instanceCount = r.count * b.n * b.n
    b.mesh.visible = r.count > 0
  }

  private fill(b: Batch, eye: Vector3, near: number, far: number, scribe: boolean, roll = this.roll): void {
    const n = b.n, w = n * S, half = w * 0.7072 + 3
    const live = this.formation.uniforms.fForm.value >= 1, arr = b.tiles, max = arr.length / 2, occ = live ? this.occupied[b.lod] : undefined, slack = live ? 0 : STRAY, side = CELLS / n
    let k = 0
    const h2 = far * far - eye.y * eye.y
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
          const top = this.rise(x, z, half)
          s.center.set(x, 1.3 + top / 2, z); s.radius = half + slack + top * 0.62
          if (!this.frustum.intersectsSphere(s)) continue
          arr[k * 2] = u; arr[k * 2 + 1] = v; k++
        }
      }
    }
    this.commit(b, roll, k)
  }

  /** 日影级联回调：为该级联挑选投影的人。覆盖面小的级联逐人用细模，大的用整块简模。最远一级的一个像素比人还宽，人群在那里另按疏密压暗，不投影 */
  cascade(c: number, cam: OrthographicCamera): void {
    this.endShadow()
    if (c === CASCADES - 1) return
    const width = cam.right - cam.left, eye = this.uniforms.cFrac.value, view = this.eye
    if (eye.y > width * 1.4 + 12) return
    this.m4.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)
    this.frustum.setFromProjectionMatrix(this.m4, cam.coordinateSystem, cam.reversedDepth)
    this.shadowRoll.begin()
    if (width < 26) this.pick(this.shadowNear, this.shadowRoll, view, [0, 8, width * 1.2 + eye.y], 1)
    else { const f = this.shadowFar[width < 110 ? 0 : 1]!, reach = Math.min(420, width * 0.75 + eye.y); this.fill(f.men, view, 0, reach, false, this.shadowRoll); this.fill(f.scribes, view, 0, reach, true, this.shadowRoll) }
    this.shadowRoll.draw(this.renderer)
    if (this.programs.busy) for (const m of [...this.shadowFar.flatMap(f => [f.men.mesh, f.scribes.mesh]), ...this.shadowNear.flatMap(r => r.rails.flat().map(q => q.mesh))]) if (m.visible && !this.programs.want(m)) m.visible = false
  }
  private readonly eye = new Vector3()

  /** 收起只供投影的网格 */
  endShadow(): void {
    for (const f of this.shadowFar) f.men.mesh.visible = f.scribes.mesh.visible = false
    for (const r of this.shadowNear) for (const l of r.rails) for (const q of l) q.mesh.visible = false
  }
}
