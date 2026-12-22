import { Frustum, Group, InstancedBufferAttribute, InstancedBufferGeometry, Matrix4, Mesh, Sphere, Vector2, Vector3, type BufferGeometry, type Camera, type PerspectiveCamera } from 'three'
import { BUMP, surfaceMaterial, type LitMaterial } from '../render/lit.ts'
import { FORMATION, type Formation } from './formation.ts'
import { BOARD_Z0, CELLS, DISK, S, worldU, worldV } from './board.ts'

export interface CrowdFigures { soldier: BufferGeometry[]; scribe: BufferGeometry[]; pose: string; surface: string }

/** 各级 LOD 的最远距离（米），与每块的站位边长 */
export interface CrowdRange { lod: [number, number, number, number] }
const TILE = [4, 8, 16, 32] as const
const MAX_TILES = [1200, 1600, 2600, 5000] as const

interface Batch { mesh: Mesh; geometry: InstancedBufferGeometry; tiles: InstancedBufferAttribute; n: number; lod: number }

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

  constructor(formation: Formation, figures: CrowdFigures) {
    const mats = [0, 1, 2, 3].map(l => this.material(formation, figures, l, false))
    const smats = [0, 1, 2, 3].map(l => this.material(formation, figures, l, true))
    for (let l = 0; l < 4; l++) {
      this.main.push(this.batch(figures.soldier[l]!, mats[l]!, l, MAX_TILES[l]!))
      this.scribes.push(this.batch(figures.scribe[l]!, smats[l]!, l, MAX_TILES[l]!))
    }
    // 投影用更省的网格：第 0 级联用 LOD2，第 1 级联用 LOD3
    for (const [c, l] of [[0, 2], [1, 3]] as const) {
      const src = figures.soldier[l]!
      const mat = this.material(formation, figures, l, false, true)
      const b = this.batch(src, mat, l, c === 0 ? 700 : 900)
      b.mesh.material = mat.depth; b.mesh.visible = false
      this.shadow.push(b)
    }
  }

  private batch(src: BufferGeometry, mat: LitMaterial, lod: number, max: number): Batch {
    const n = TILE[lod]!
    const g = new InstancedBufferGeometry()
    for (const k of Object.keys(src.attributes)) g.setAttribute(k, src.attributes[k]!)
    g.setIndex(src.index)
    const tiles = new InstancedBufferAttribute(new Float32Array(max * 2), 2, false, n * n)
    tiles.setUsage(35048)
    g.setAttribute('aTile', tiles)
    g.instanceCount = 0
    const mesh = new Mesh(g, mat)
    mesh.frustumCulled = false
    this.group.add(mesh)
    return { mesh, geometry: g, tiles, n, lod }
  }

  private material(f: Formation, fig: CrowdFigures, lod: number, scribe: boolean, shadow = false): LitMaterial {
    return surfaceMaterial({
      name: `crowd${lod}${scribe ? 's' : ''}`,
      uniforms: { ...f.uniforms, ...this.uniforms },
      defines: { FIGURE_LOD: lod, TILE: TILE[lod]!, ...(scribe ? { SCRIBE: 1 } : {}), ...(shadow ? { SHADOW_BATCH: 1 } : {}) },
      varyings: `VARY vec3 vRest; VARY vec3 vRestN; VARY vec4 vPaint; flat VARY int vMat; flat VARY ivec2 vCell; flat VARY vec4 vFlagW; flat VARY vec4 vFlagB; flat VARY vec4 vInfo; VARY float vHigh;`,
      vertexHead: `in vec2 aTile; in uvec4 aRig; in vec4 aPaint; uniform vec2 cCell; uniform vec3 cFrac; uniform float cLod[4];
${FORMATION}
${fig.pose}`,
      vertex: /* glsl */ `
  ivec2 cell=ivec2(aTile)*TILE+ivec2(gl_InstanceID%(TILE*TILE)%TILE, gl_InstanceID%(TILE*TILE)/TILE);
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
  Man man; if(ok){ man=manAt(cell,true); ok=man.kind!=K_NONE;
  #ifdef SCRIBE
  ok=ok&&man.kind==K_SCRIBE;
  #elif !defined(SHADOW_BATCH)
  ok=ok&&man.kind!=K_SCRIBE;
  #endif
  }
  if(!ok){ gl_Position=vec4(0.,0.,0.,-1.); vP=vec3(0); vN=vec3(0,1,0); vRest=vec3(0); vRestN=vec3(0,1,0); vPaint=vec4(0); vMat=0; vCell=cell; vFlagW=vec4(0); vFlagB=vec4(0); vInfo=vec4(0); vHigh=0.; return; }
  float moving; vec2 shift=formShift(cell,man,moving);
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
  vInfo=vec4(float(man.kind)+.25*float(man.block),man.busy,man.glow,dist);
  P=off+uCam; N=normalize(n);
  vP=P; vN=N; mat4 vr=viewMatrix; vr[3]=vec4(0,0,0,1);
  #ifdef DEPTH_PASS
  gl_Position=projectionMatrix*viewMatrix*vec4(P,1.); return;
  #else
  gl_Position=projectionMatrix*vr*vec4(off,1.); return;
  #endif`,
      fragmentHead: `${FORMATION}\n${BUMP}\n${fig.surface}`,
      surface: /* glsl */ `
  Man man; man.kind=int(vInfo.x+.01); man.block=int(fract(vInfo.x+.001)*4.+.3); float h=cellHash(vCell+ivec2(13,7));
  FigureTint t; t.robe=robeOf(vCell,man); t.armor=mix(vec3(.040,.030,.024),vec3(.072,.045,.030),h); if(man.kind==K_CHIP) t.armor=mix(vec3(.022,.018,.017),vec3(.04,.028,.022),h);
  t.cord=mix(vec3(.38,.03,.02),vec3(.28,.05,.03),h); t.trouser=mix(vec3(.08,.07,.06),vec3(.05,.07,.09),fract(h*7.)); t.flagR=vFlagW.rgb; t.flagL=vFlagB.rgb; t.skin=fract(h*13.); t.wear=fract(h*29.);
  float detail=smoothstep(34.,9.,vInfo.w);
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
    const cu = Math.floor(worldU(camera.position.x)), cv = Math.floor(worldV(camera.position.z))
    this.uniforms.cCell.value.set(cu, cv)
    this.uniforms.cFrac.value.set(camera.position.x - (cu - CELLS / 2) * S, camera.position.y, camera.position.z - (BOARD_Z0 - cv * S))
    // 贴地时远处的人互相遮挡，实体士兵不必画到最远
    const cap = 170 + Math.max(0, camera.position.y - 1.5) * 9
    const lod = this.range.lod.map(d => Math.min(d, cap))
    this.uniforms.cLod.value = lod
    this.reach = lod[3]!
    this.m4.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
    this.frustum.setFromProjectionMatrix(this.m4, camera.coordinateSystem, camera.reversedDepth)
    this.drawn = 0
    for (let l = 0; l < 4; l++) {
      const far = lod[l]!, near = l ? lod[l - 1]! : 0
      this.fill(this.main[l]!, camera.position, near, far, false)
      this.fill(this.scribes[l]!, camera.position, near, far, true)
    }
  }

  private fill(b: Batch, eye: Vector3, near: number, far: number, scribe: boolean): void {
    const n = b.n, w = n * S, half = w * 0.7072 + 3
    const arr = b.tiles.array as Float32Array, max = arr.length / 2
    let k = 0
    const h2 = far * far - eye.y * eye.y
    if (h2 > 0) {
      const r = Math.sqrt(h2), tmax = CELLS / n - 1
      const vLo = scribe ? Math.floor(DISK.v / n) : 0, vHi = scribe ? tmax : Math.min(tmax, Math.ceil(DISK.v / n))
      const u0 = Math.max(0, Math.floor(worldU(eye.x - r) / n)), u1 = Math.min(tmax, Math.floor(worldU(eye.x + r) / n))
      const v0 = Math.max(vLo, Math.floor(worldV(eye.z + r) / n)), v1 = Math.min(vHi, Math.floor(worldV(eye.z - r) / n))
      const s = this.sphere
      for (let v = v0; v <= v1 && k < max; v++) {
        const z = BOARD_Z0 - (v + 0.5) * w
        for (let u = u0; u <= u1 && k < max; u++) {
          const x = (u + 0.5) * w - 3000
          const dx = x - eye.x, dz = z - eye.z, d = Math.sqrt(dx * dx + dz * dz + eye.y * eye.y)
          if (d - half > far || d + half < near) continue
          s.center.set(x, 1.3, z); s.radius = half
          if (!this.frustum.intersectsSphere(s)) continue
          arr[k * 2] = u; arr[k * 2 + 1] = v; k++
        }
      }
    }
    b.geometry.instanceCount = k * n * n
    b.mesh.visible = k > 0
    this.drawn += k * n * n
    if (k) { b.tiles.clearUpdateRanges(); b.tiles.addUpdateRange(0, k * 2); b.tiles.needsUpdate = true }
  }

  /** 日影级联回调：为该级联单独挑选投影块 */
  cascade(c: number, cam: Camera): void {
    this.shadow.forEach((b, i) => { b.mesh.visible = false; if (i !== c) b.geometry.instanceCount = 0 })
    const b = this.shadow[c]
    if (!b) return
    this.m4.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)
    this.frustum.setFromProjectionMatrix(this.m4, cam.coordinateSystem, cam.reversedDepth)
    const n = b.n, w = n * S, arr = b.tiles.array as Float32Array, max = arr.length / 2, tmax = CELLS / n - 1
    const eye = this.uniforms.cFrac.value, reach = c === 0 ? 110 : 330
    if (eye.y > (c === 0 ? 40 : 200)) return
    const cu = this.uniforms.cCell.value.x, cv = this.uniforms.cCell.value.y
    let k = 0
    const r = Math.ceil(reach / w)
    const bu = Math.floor(cu / n), bv = Math.floor(cv / n)
    for (let v = Math.max(0, bv - r); v <= Math.min(tmax, bv + r) && k < max; v++) for (let u = Math.max(0, bu - r); u <= Math.min(tmax, bu + r) && k < max; u++) {
      this.sphere.center.set((u + 0.5) * w - 3000, 1.3, BOARD_Z0 - (v + 0.5) * w); this.sphere.radius = w * 0.7072 + 1.5
      if (!this.frustum.intersectsSphere(this.sphere)) continue
      arr[k * 2] = u; arr[k * 2 + 1] = v; k++
    }
    b.geometry.instanceCount = k * n * n
    b.mesh.visible = k > 0
    if (k) { b.tiles.clearUpdateRanges(); b.tiles.addUpdateRange(0, k * 2); b.tiles.needsUpdate = true }
  }

  endShadow(): void { for (const b of this.shadow) b.mesh.visible = false }
}
