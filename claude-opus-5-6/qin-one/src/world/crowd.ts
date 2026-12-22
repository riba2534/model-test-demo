import { DataTexture, DoubleSide, Frustum, GLSL3, Group, HalfFloatType, InstancedBufferAttribute, InstancedBufferGeometry, Matrix4, Mesh, NearestFilter, OrthographicCamera, PlaneGeometry, RGIntegerFormat, Scene, ShaderMaterial, Sphere, UnsignedByteType, UnsignedShortType, Vector2, Vector3, WebGLRenderTarget, type BufferGeometry, type Camera, type IUniform, type PerspectiveCamera, type WebGLRenderer } from 'three'
import { BUMP, surfaceMaterial, type LitMaterial } from '../render/lit.ts'
import { FORMATION, type Formation } from './formation.ts'
import { BOARD_Z0, CELLS, DISK, S, worldU, worldV } from './board.ts'

export interface CrowdFigures { soldier: BufferGeometry[]; scribe: BufferGeometry[]; pose: string; surface: string }

/** 各级 LOD 的最远距离（米），与每块的站位边长 */
export interface CrowdRange { lod: [number, number, number, number] }
const TILE = [4, 8, 16, 32] as const
const MAX_TILES = [1200, 1600, 2600, 2400] as const
const ROLL_W = 2048

interface Batch { mesh: Mesh; geometry: InstancedBufferGeometry; tiles: Float32Array; n: number; lod: number; count: number; /** x 为点名册起始行，y 为首块在块表中的序号 */ base: IUniform<Vector2> }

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
  oA=vec4(float(m.kind+(m.block&7)*8)+(m.kind==K_CHIP?0.:float(int(m.hue)*64)), m.kind==K_LEAVING?m.form:m.white, m.black, m.yaw); oB=vec4(sh,moving,clamp(m.busy,0.,.99)+floor(m.glow*7.+.5)); }`,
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

/** 近处的实体士兵：每块 n×n 个站位一批实例，站位的一切由 manAt 决定 */
export class Crowd {
  readonly group = new Group()
  readonly uniforms = {
    cCell: { value: new Vector2() },
    cFrac: { value: new Vector3() },
    cLod: { value: [14, 60, 240, 800] },
  }
  range: CrowdRange = { lod: [14, 60, 240, 800] }
  /** 实体士兵的可见总数（估计），供统计 */
  drawn = 0
  /** 本帧实体士兵的最远距离，地面合成从这里接手 */
  reach = 800
  private main: Batch[] = []
  private scribes: Batch[] = []
  private shadow: Batch[] = []
  private frustum = new Frustum()
  private m4 = new Matrix4()
  private sphere = new Sphere()
  private readonly roll: Roll
  private readonly shadowRoll: Roll
  private readonly renderer: WebGLRenderer
  private readonly formation: Formation
  /** 各级块边长下，成阵后哪些块里有人 */
  private occupied: Uint8Array[] = []
  private surveyIn = 3

  constructor(renderer: WebGLRenderer, formation: Formation, figures: CrowdFigures) {
    this.renderer = renderer; this.formation = formation
    this.roll = new Roll(formation, 2048, 9000); this.shadowRoll = new Roll(formation, 1024, 2000)
    for (let l = 0; l < 4; l++) {
      this.main.push(this.batch(formation, figures.soldier[l]!, figures, l, false, false, MAX_TILES[l]!))
      this.scribes.push(this.batch(formation, figures.scribe[l]!, figures, l, true, false, MAX_TILES[l]!))
    }
    // 投影用更省的网格：第 0 级联用 LOD2，第 1 级联用 LOD3
    for (const l of [2, 3] as const) {
      const b = this.batch(formation, figures.soldier[l]!, figures, l, false, true, 900)
      b.mesh.visible = false
      this.shadow.push(b)
    }
  }

  /** 量出哪些块是空地：每 4×4 个站位一个像素，读回后逐级合并 */
  private survey(): void {
    const w = CELLS / 4, t = new WebGLRenderTarget(w, w, { type: UnsignedByteType, minFilter: NearestFilter, magFilter: NearestFilter, depthBuffer: false })
    const f = this.formation.uniforms, form = f.fForm.value, prev = this.renderer.getRenderTarget()
    const scene = new Scene(), m = new Mesh(new PlaneGeometry(2, 2), new ShaderMaterial({ glslVersion: GLSL3, uniforms: { ...f }, depthTest: false, depthWrite: false,
      vertexShader: 'void main(){ gl_Position=vec4(position.xy,0.,1.); }',
      fragmentShader: `precision highp float; precision highp sampler2D; layout(location=0) out vec4 o; ${FORMATION}
void main(){ ivec2 b=ivec2(gl_FragCoord.xy)*4; float n=0.; for(int i=0;i<16;i++) if(manAt(b+ivec2(i&3,i>>2),false).kind!=K_NONE) n=1.; o=vec4(n); }` }))
    m.frustumCulled = false; scene.add(m)
    f.fForm.value = 1
    this.renderer.setRenderTarget(t); this.renderer.render(scene, new OrthographicCamera(-1, 1, 1, -1, 0, 1))
    const px = new Uint8Array(w * w * 4); this.renderer.readRenderTargetPixels(t, 0, 0, w, w, px)
    this.renderer.setRenderTarget(prev); f.fForm.value = form
    let cur = new Uint8Array(w * w); for (let i = 0; i < cur.length; i++) cur[i] = px[i * 4]! ? 1 : 0
    // 显卡上下文刚恢复时会读回全零，留待稍后重测
    if (!cur.includes(1)) { this.surveyIn = 60; t.dispose(); return }
    this.occupied = [cur]
    for (let n = w; n > CELLS / 32; ) {
      const h = n / 2, next = new Uint8Array(h * h)
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (cur[y * n + x]) next[(y >> 1) * h + (x >> 1)] = 1
      this.occupied.push(next); cur = next; n = h
    }
    t.dispose(); (m.material as ShaderMaterial).dispose()
  }

  private batch(f: Formation, src: BufferGeometry, fig: CrowdFigures, lod: number, scribe: boolean, shadow: boolean, max: number): Batch {
    const n = TILE[lod]!, base = { value: new Vector2() }, mat = this.material(f, fig, lod, scribe, shadow, base)
    const g = new InstancedBufferGeometry()
    for (const k of Object.keys(src.attributes)) g.setAttribute(k, src.attributes[k]!)
    g.setIndex(src.index)
    const tiles = new Float32Array(max * 2)
    g.instanceCount = 0
    const mesh = new Mesh(g, shadow ? mat.depth : mat)
    mesh.frustumCulled = false
    this.group.add(mesh)
    return { mesh, geometry: g, tiles, n, lod, count: 0, base }
  }

  private material(f: Formation, fig: CrowdFigures, lod: number, scribe: boolean, shadow: boolean, base: IUniform<Vector2>): LitMaterial {
    const book = shadow ? this.shadowRoll : this.roll, roll = book.target.textures
    return surfaceMaterial({
      name: `crowd${lod}${scribe ? 's' : ''}`, side: DoubleSide,
      uniforms: { ...f.uniforms, ...this.uniforms, rBase: base, rA: { value: roll[0] }, rB: { value: roll[1] }, rTile: { value: book.blocks } },
      defines: { FIGURE_LOD: lod, FIGURE_KIND: scribe ? 1 : 0, TILE: TILE[lod]!, ...(scribe ? { SCRIBE: 1 } : {}), ...(shadow ? { SHADOW_BATCH: 1 } : {}) },
      varyings: `VARY vec3 vRest; VARY vec3 vRestN; VARY vec4 vPaint; flat VARY int vMat; flat VARY ivec2 vCell; flat VARY vec4 vFlagW; flat VARY vec4 vFlagB; flat VARY vec4 vInfo; VARY float vHigh;`,
      vertexHead: `in uvec4 aRig; in vec4 aPaint; uniform vec2 cCell; uniform vec3 cFrac; uniform float cLod[4]; uniform highp sampler2D rA,rB; uniform highp usampler2D rTile; uniform vec2 rBase;
${FORMATION}
${fig.pose}`,
      vertex: /* glsl */ `
  int who=gl_InstanceID%(TILE*TILE), tid=gl_InstanceID/(TILE*TILE); ivec2 loc=ivec2(who%TILE,who/TILE); int slot=tid+int(rBase.y); ivec2 cell=ivec2(texelFetch(rTile,ivec2(slot&127,slot>>7),0).xy)+loc;
  vec3 rel=vec3((float(cell.x)-cCell.x+.5)*CS-cFrac.x, -cFrac.y, -((float(cell.y)-cCell.y+.5)*CS)-cFrac.z);
  float dist=length(rel); float h0=cellHash(cell), h1=cellHash(cell+ivec2(37,11)), h2=cellHash(cell+ivec2(5,83));
  bool ok;
  #ifdef SHADOW_BATCH
  ok=true;
  #else
  ok=dist<cLod[FIGURE_LOD]${lod > 0 ? '&&dist>=cLod[FIGURE_LOD-1]' : ''};
  #if FIGURE_LOD==3
  ok=ok&&h1>smoothstep(cLod[3]*.72,cLod[3],dist);
  #endif
  #endif
  Man man; man.kind=K_NONE; vec2 shift=vec2(0); float moving=0.;
  if(ok){ const int per=${ROLL_W}/TILE; ivec2 at=ivec2(tid%per*TILE,int(rBase.x)+tid/per*TILE)+loc; vec4 a=texelFetch(rA,at,0); int code=int(a.x+.5); man.kind=code&7; ok=man.kind!=K_NONE;
    if(ok){ vec4 b=texelFetch(rB,at,0); man.block=(code>>3)&7; man.color=fPalette[(code>>6)&15]; man.white=man.kind==K_LEAVING?0.:a.y; man.black=a.z; man.yaw=a.w; man.form=man.kind==K_LEAVING?a.y:1.; shift=b.xy; moving=b.z; man.glow=floor(b.w)/7.; man.busy=fract(b.w); } }
  if(!ok){ gl_Position=vec4(0.,0.,0.,-1.); vP=vec3(0); vN=vec3(0,1,0); vRest=vec3(0); vRestN=vec3(0,1,0); vPaint=vec4(0); vMat=0; vCell=cell; vFlagW=vec4(0); vFlagB=vec4(0); vInfo=vec4(0); vHigh=0.; return; }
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
  bool dual=man.kind==K_CHIP||man.kind==K_TRACE;
  vFlagW=vec4(dual?vec3(.82,.79,.72):man.color,1.); vFlagB=vec4(dual?vec3(.012,.012,.014):man.color,1.);
  if(man.kind==K_RESERVE||man.kind==K_LEAVING||man.kind==K_SCRIBE){ vFlagW.rgb=vec3(.7,.66,.58); vFlagB.rgb=vec3(.015); }
  vInfo=vec4(float(man.kind)+.125*float(man.block),man.busy,man.glow,dist);
  P=off+uCam; N=normalize(n);
  vP=P; vN=N; mat4 vr=viewMatrix; vr[3]=vec4(0,0,0,1);
  #ifdef DEPTH_PASS
  gl_Position=projectionMatrix*viewMatrix*vec4(P,1.); return;
  #else
  gl_Position=projectionMatrix*vr*vec4(off,1.); return;
  #endif`,
      fragmentHead: `${FORMATION}\n${BUMP}\n${fig.surface}`,
      surface: /* glsl */ `
  Man man; man.kind=int(vInfo.x+.01); man.block=int(fract(vInfo.x+.001)*8.+.3); float h=cellHash(vCell+ivec2(13,7));
  FigureTint t; t.robe=robeOf(vCell,man); t.armor=mix(vec3(.040,.030,.024),vec3(.072,.045,.030),h); if(man.kind==K_CHIP) t.armor=mix(vec3(.022,.018,.017),vec3(.04,.028,.022),h);
  t.cord=mix(vec3(.38,.03,.02),vec3(.28,.05,.03),h); t.trouser=mix(vec3(.08,.07,.06),vec3(.05,.07,.09),fract(h*7.)); t.flagR=vFlagW.rgb; t.flagL=vFlagB.rgb; t.skin=fract(h*13.); t.wear=fract(h*29.);
  const float detail=1.;
  figureSurface(vMat,vRest,normalize(vRestN),vPaint,t,detail,s);
  if(fSnow>0.){ float w=fSnow*smoothstep(.45,.8,s.N.y)*smoothstep(.9,1.5,vHigh)*(vMat==8||vMat==9?0.:1.); s.albedo=mix(s.albedo,vec3(.75,.78,.82),w*.8); }
  // 前后左右的袍泽彼此遮挡：级联阴影之外用解析近似
  float el=max(uSunDir[0].y,.0)/max(length(uSunDir[0].xz),.05); float lit=1.68-CS*1.25*el; float dense=man.kind==K_LEAVING?.6:1.;
  float self=smoothstep(lit-.22,lit+.16,vP.y); float farMix=smoothstep(70.,125.,vInfo.w); if(fLift.y<=0.) s.sunVis=mix(1.,mix(1.,self,dense),farMix);
  s.ao*=mix(.32,1.,smoothstep(.0,1.55,vHigh))*mix(1.,.86,dense); 
  if(vInfo.z>0.){ float pulse=.6+.4*sin(uTime*5.); s.emissive+=vec3(1.,.42,.08)*vInfo.z*pulse*(vMat==8||vMat==9?.9:.14)*(.4+dot(uAmb[2],vec3(.33))*3.); }`,
    })
  }

  /** 选出本帧可见的块 */
  update(camera: PerspectiveCamera): void {
    if (!this.occupied.length && --this.surveyIn < 0) this.survey()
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
    this.drawn = 0
    this.roll.begin()
    for (let l = 0; l < 4; l++) {
      const far = lod[l]!, near = l ? lod[l - 1]! : 0
      this.fill(this.main[l]!, camera.position, near, far, false)
      this.fill(this.scribes[l]!, camera.position, near, far, true)
    }
    this.roll.draw(this.renderer)
  }

  private commit(b: Batch, roll: Roll, k: number): void {
    const r = roll.add(b.tiles, k, b.n)
    b.base.value.set(r.row, r.first); b.count = r.count
    b.geometry.instanceCount = r.count * b.n * b.n
    b.mesh.visible = r.count > 0
  }

  private fill(b: Batch, eye: Vector3, near: number, far: number, scribe: boolean): void {
    const n = b.n, w = n * S, half = w * 0.7072 + 3
    const arr = b.tiles, max = arr.length / 2, occ = this.formation.uniforms.fForm.value >= 1 ? this.occupied[b.lod] : undefined, side = CELLS / n
    let k = 0
    const h2 = far * far - eye.y * eye.y, lift = this.formation.uniforms.fLift.value
    if (h2 > 0) {
      const r = Math.sqrt(h2), tmax = CELLS / n - 1
      const vLo = scribe ? Math.floor(DISK.v / n) : 0, vHi = scribe ? tmax : Math.min(tmax, Math.ceil(DISK.v / n))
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
    this.commit(b, this.roll, k)
    this.drawn += b.count * n * n
  }

  /** 日影级联回调：为该级联单独挑选投影块 */
  cascade(c: number, cam: Camera): void {
    this.shadow.forEach((b, i) => { b.mesh.visible = false; if (i !== c) b.geometry.instanceCount = 0 })
    const b = this.shadow[c]
    if (!b) return
    this.m4.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)
    this.frustum.setFromProjectionMatrix(this.m4, cam.coordinateSystem, cam.reversedDepth)
    const n = b.n, w = n * S, arr = b.tiles, max = arr.length / 2, tmax = CELLS / n - 1
    const eye = this.uniforms.cFrac.value, reach = c === 0 ? 70 : 220, occ = this.formation.uniforms.fForm.value >= 1 ? this.occupied[b.lod] : undefined
    if (eye.y > (c === 0 ? 30 : 150)) return
    const cu = this.uniforms.cCell.value.x, cv = this.uniforms.cCell.value.y
    let k = 0
    const r = Math.ceil(reach / w)
    const bu = Math.floor(cu / n), bv = Math.floor(cv / n)
    for (let v = Math.max(0, bv - r); v <= Math.min(tmax, bv + r) && k < max; v++) for (let u = Math.max(0, bu - r); u <= Math.min(tmax, bu + r) && k < max; u++) {
      if (occ && !occ[v * (CELLS / n) + u]) continue
      this.sphere.center.set((u + 0.5) * w - 3000, 1.3, BOARD_Z0 - (v + 0.5) * w); this.sphere.radius = w * 0.7072 + 1.5
      if (!this.frustum.intersectsSphere(this.sphere)) continue
      arr[k * 2] = u; arr[k * 2 + 1] = v; k++
    }
    this.shadowRoll.begin(); this.commit(b, this.shadowRoll, k); this.shadowRoll.draw(this.renderer)
  }

  endShadow(): void { for (const b of this.shadow) b.mesh.visible = false }
}
