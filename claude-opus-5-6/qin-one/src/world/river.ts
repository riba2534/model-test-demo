import { AdditiveBlending, BoxGeometry, BufferAttribute, BufferGeometry, GLSL3, Group, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, PlaneGeometry, ShaderMaterial, Vector3 } from 'three'
import { BUMP, surfaceMaterial } from '../render/lit.ts'
import { G } from '../render/shared.ts'

/** 衍河：阵西一条筑堤的大河，西堤上五座水闸通向泄洪渠 */
export const HALF = 150
const CREST = 9, Z0 = 9000, Z1 = -16000, SPILL = 1500
export const riverX = (z: number) => -4200 + 260 * Math.sin(z * 0.00042 + 0.6) + 90 * Math.sin(z * 0.0013)
export const SLUICE_Z = [-1200, -2300, -3400, -4500, -5600] as const
const slope = (z: number) => (riverX(z + 5) - riverX(z - 5)) / 10

/** 沿河放样：profile 为（离中线距离，高度），side 取 -1 西、1 东 */
function sweep(profile: readonly (readonly [number, number])[], side: number, step: number): BufferGeometry {
  const pos: number[] = [], idx: number[] = [], n = profile.length, rows = Math.round((Z0 - Z1) / step)
  for (let i = 0; i <= rows; i++) { const z = Z0 + ((Z1 - Z0) * i) / rows, x = riverX(z), m = slope(z), l = Math.hypot(1, m); for (const [d, y] of profile) pos.push(x + (side * d) / l, y, z - (side * d * m) / l) }
  for (let i = 0; i < rows; i++) for (let j = 0; j < n - 1; j++) { const a = i * n + j, b = a + n; if (side > 0) idx.push(a, a + 1, b, b, a + 1, b + 1); else idx.push(a, b, a + 1, b, b + 1, a + 1) }
  const g = new BufferGeometry()
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setIndex(idx)
  const flat = g.toNonIndexed(); flat.computeVertexNormals()
  return flat
}

/** 闸体：石墩、闸板、绞架与顶棚。aPart：x 材质（0 石 1 木 2 铜 3 闸板），y 闸号 */
function sluices(): BufferGeometry {
  const pos: number[] = [], nor: number[] = [], part: number[] = []
  SLUICE_Z.forEach((z, k) => {
    const cx = riverX(z) - HALF - 27, yaw = Math.atan(slope(z)), c = Math.cos(yaw), s = Math.sin(yaw)
    const box = (x: number, y: number, w: number, a: number, b: number, d: number, kind: number) => {
      const g = new BoxGeometry(a, b, d).toNonIndexed(), p = g.attributes.position!, q = g.attributes.normal!
      for (let i = 0; i < p.count; i++) {
        const u = p.getX(i) + x, v = p.getZ(i) + w
        pos.push(cx + u * c + v * s, p.getY(i) + y, z - u * s + v * c); nor.push(q.getX(i) * c + q.getZ(i) * s, q.getY(i), -q.getX(i) * s + q.getZ(i) * c); part.push(kind, k)
      }
    }
    for (let i = 0; i < 5; i++) box(0, 6.5, (i - 2) * 11, 46, 13, 3, 0)
    for (let i = 0; i < 4; i++) { box(-20, 4.4, (i - 1.5) * 11, 0.7, 8.8, 8.2, 3); for (const y of [1.6, 4.4, 7.2]) box(-20.5, y, (i - 1.5) * 11, 0.3, 0.35, 8, 3) }
    box(0, 13.5, 0, 48, 1, 49, 0)
    for (let i = 0; i < 5; i++) for (const x of [-20, -6]) box(x, 18, (i - 2) * 11, 0.7, 8, 0.7, 1)
    box(-20, 21.8, 0, 0.8, 0.8, 48, 1); box(-6, 21.8, 0, 0.8, 0.8, 48, 1)
    for (let i = 0; i < 4; i++) { box(-20, 16, (i - 1.5) * 11, 1.5, 1.5, 7.6, 1); for (const o of [-3.9, 3.9]) box(-20, 16, (i - 1.5) * 11 + o, 2.6, 2.6, 0.3, 2) }
    for (let i = 0; i < 7; i++) { const t = i / 6 - 0.5; box(-13 + t * 24, 24.6 - Math.abs(t) * 5, 0, 4.4, 0.45, 53, 1) }
  })
  const g = new BufferGeometry()
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3)); g.setAttribute('aPart', new BufferAttribute(new Float32Array(part), 2))
  return g
}

/** 每座闸外的跌水与泄洪渠。aFlow：x 沿程 0–1，y 横向 -1–1，z 闸号 */
function spill(): BufferGeometry {
  const pos: number[] = [], flow: number[] = [], idx: number[] = []
  SLUICE_Z.forEach((z, k) => {
    const x0 = riverX(z) - HALF - 47, rows = 60, base = pos.length / 3
    for (let i = 0; i <= rows; i++) {
      const t = i / rows, d = i < 6 ? i * 1.6 : 9.6 + ((i - 6) / (rows - 6)) * SPILL, y = i < 6 ? 5.4 * (1 - (i / 6) ** 2) + 0.5 : 0.5, w = 21 + 26 * Math.min(1, d / 400), bend = 90 * Math.sin(d * 0.0026 + k)
      for (let j = 0; j <= 4; j++) { const v = j / 2 - 1; pos.push(x0 - d, y, z + bend * Math.min(1, d / 300) + v * w); flow.push(t, v, k) }
    }
    for (let i = 0; i < rows; i++) for (let j = 0; j < 4; j++) { const a = base + i * 5 + j, b = a + 5; idx.push(a, b, a + 1, b, b + 1, a + 1) }
  })
  const g = new BufferGeometry()
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('aFlow', new BufferAttribute(new Float32Array(flow), 3)); g.setIndex(idx); g.computeVertexNormals()
  return g
}

const WATER = /* glsl */ `
float ripple(vec2 q, float t, float rough){ return fbm(q*vec2(.09,.035)+vec2(0.,t*.35))*1.3+vnoise(q*vec2(.5,.22)+vec2(t*.3,t*1.5))*.35*rough+vnoise(q*1.7+vec2(-t*.8,t*2.6))*.08*rough; }
`

export class River {
  readonly group = new Group()
  readonly uniforms = {
    /** 水位 0–1，1 时将与堤顶齐平 */
    rLevel: { value: 0.3 },
    /** 五座闸的开度 0–1 */
    rOpen: { value: [0, 0, 0, 0, 0] },
    /** 水流已沿渠推进的程度 0–1 */
    rRun: { value: [0, 0, 0, 0, 0] },
    rRain: { value: 0 },
    /** 堤上守夜灯火 */
    rLamp: { value: 0 },
  }
  private readonly goal = [0, 0, 0, 0, 0]
  private readonly rain: Mesh
  private readonly lamps: Mesh

  constructor() {
    const u = this.uniforms
    const water = new Mesh(sweep([[0, 0], [HALF * 0.5, 0], [HALF + 9, 0]], 1, 60), surfaceMaterial({
      name: 'river', uniforms: u, vertexHead: 'uniform float rLevel;', vertex: 'P.y=1.2+7.*rLevel; N=vec3(0.,1.,0.);', fragmentHead: `uniform float rLevel,rRain;\n${BUMP}\n${WATER}`, surface: WATER_SURFACE,
    }))
    const west = water.clone(); west.geometry = sweep([[0, 0], [HALF * 0.5, 0], [HALF + 9, 0]], -1, 60)
    const bankMat = surfaceMaterial({
      name: 'levee', uniforms: u, fragmentHead: `uniform float rLevel;\n${BUMP}`,
      surface: /* glsl */ `
  float a=fbm(P.xz*.03), b=fbm(P.xz*.6), px=length(fwidth(P.xz)); float course=smoothstep(.42,.5,abs(fract(P.y*1.4)-.5))*smoothstep(.5,.1,px);
  vec3 soil=mix(vec3(.24,.17,.105),vec3(.37,.28,.18),a)*(.75+.45*b); vec3 grass=mix(vec3(.10,.115,.045),vec3(.19,.18,.075),b);
  float g=smoothstep(.45,.62,a+.25*b)*smoothstep(8.6,7.,P.y); s.albedo=mix(soil*(1.-.25*course),grass,g*.8);
  float wet=smoothstep(.9,0.,P.y-(1.2+7.*rLevel)); s.albedo*=1.-.45*wet; s.rough=mix(.95,.5,wet); s.N=bump(s.N,P,b*.12+course*.03,smoothstep(.8,.05,px));`,
    })
    const profile = [[HALF - 4, 0], [HALF + 10, CREST], [HALF + 28, CREST], [HALF + 52, 0]] as const
    const banks = [1, -1].map(side => { const m = new Mesh(sweep(profile, side, 40), bankMat); m.castShadow = true; return m })
    const gates = new Mesh(sluices(), surfaceMaterial({
      name: 'sluice', uniforms: u, varyings: 'flat VARY float vKind;', vertexHead: 'in vec2 aPart; uniform float rOpen[5];', vertex: 'vKind=aPart.x; if(aPart.x>2.5) P.y+=rOpen[int(aPart.y)]*7.6;', fragmentHead: BUMP,
      surface: /* glsl */ `
  float n=fbm(P.xz*.9+P.y*1.3), px=length(fwidth(P)); int k=int(vKind+.5);
  if(k==0){ vec2 q=vec2(P.x+P.z,P.y); float row=floor(q.y/1.1); vec2 j=abs(fract(vec2(q.x/2.6+.5*mod(row,2.),q.y/1.1))-.5); float seam=max(smoothstep(.47,.5,j.x),smoothstep(.44,.5,j.y))*smoothstep(.6,.1,px); s.albedo=vec3(.30,.285,.25)*(.65+.6*n)*(1.-.5*seam); s.rough=.88; s.N=bump(s.N,P,n*.08-seam*.05,1.); }
  else if(k==2){ s.albedo=mix(vec3(.55,.30,.14),vec3(.14,.30,.26),smoothstep(.5,.75,n)); s.metal=.8; s.rough=.45; }
  else { float grain=vnoise(vec2((P.x+P.z)*7.,P.y*.8)); s.albedo=(k==3?vec3(.15,.105,.065):vec3(.055,.11,.135))*(.6+.6*grain+.2*n); s.rough=.72; s.N=bump(s.N,P,grain*.02,1.); }`,
    }))
    gates.castShadow = true
    const fall = new Mesh(spill(), surfaceMaterial({
      name: 'spill', uniforms: u, varyings: 'VARY vec3 vFlow;', vertexHead: 'in vec3 aFlow;', vertex: 'vFlow=aFlow;', fragmentHead: `uniform float rRun[5]; uniform float rOpen[5];\n${BUMP}\n${WATER}`,
      cutout: 'float run=rRun[int(vFlow.z+.5)]; if(run<=.002||vFlow.x>run*1.02+.03*vnoise(P.xz*.12)-.03||abs(vFlow.y)>.72+.28*vnoise(P.xz*.05)) discard;',
      surface: /* glsl */ `
  float t=uTime*2.4, h=ripple(P.zx,t,1.4), drop=smoothstep(.11,.02,vFlow.x), front=smoothstep(.07,0.,run*1.02-vFlow.x);
  float foam=clamp(drop*(.45+.7*vnoise(vec2(P.z*1.3,P.y*.8+t*3.)))+front*.7+smoothstep(.62,.9,abs(vFlow.y))*.35*vnoise(P.xz*.6+t)+smoothstep(.72,.95,h)*.3*smoothstep(.5,.1,vFlow.x),0.,1.);
  s.albedo=mix(vec3(.16,.115,.07),vec3(.62,.58,.5),foam); s.rough=mix(.12,.8,foam); s.N=bump(s.N,P,h*.35,1.);`,
    }))
    this.rain = rainMesh(u); this.lamps = lampMesh(u)
    for (const m of [water, west, ...banks, gates, fall]) { m.frustumCulled = false; this.group.add(m) }
    this.group.add(this.rain, this.lamps)
  }

  /** 闸前观察点（闸顶中央） */
  sluice(i: number): Vector3 { const z = SLUICE_Z[i]!; return new Vector3(riverX(z) - HALF - 27, 14, z) }
  open(i: number, v = 1): void { this.goal[i] = v }
  reset(): void { this.goal.fill(0); this.uniforms.rOpen.value.fill(0); this.uniforms.rRun.value.fill(0); this.uniforms.rLevel.value = 0.3; this.uniforms.rLamp.value = 0 }

  update(dt: number, rain: number): void {
    const { rOpen, rRun, rRain, rLamp } = this.uniforms
    rRain.value = rain
    for (let i = 0; i < 5; i++) {
      const d = this.goal[i]! - rOpen.value[i]!
      rOpen.value[i] = rOpen.value[i]! + Math.sign(d) * Math.min(Math.abs(d), dt / 2)
      const to = rOpen.value[i]! > 0.08 ? 1 : 0
      rRun.value[i] = rRun.value[i]! + Math.sign(to - rRun.value[i]!) * Math.min(Math.abs(to - rRun.value[i]!), dt / (rRun.value[i]! < 0.12 ? 9 : 6))
    }
    this.rain.visible = rain > 0.01; this.lamps.visible = rLamp.value > 0.01
  }
}

const WATER_SURFACE = /* glsl */ `
  float t=uTime*(1.+1.6*rLevel), px=length(fwidth(P.xz)), h=ripple(P.xz,t,1.+rLevel); float churn=smoothstep(.55,1.,rLevel);
  float foam=smoothstep(.98-.16*churn,1.24-.1*churn,h)*(.25+.6*churn); s.albedo=mix(mix(vec3(.105,.095,.06),vec3(.17,.12,.07),rLevel),vec3(.55,.5,.42),foam);
  if(rRain>0.&&px<.25){ vec2 q=P.xz*1.6, id=floor(q); float ph=fract(uTime*1.7+hash12(id)); float r=length(fract(q)-.5); h+=rRain*.05*sin((r-ph*.5)*50.)*smoothstep(.08,0.,abs(r-ph*.5))*(1.-ph); }
  s.rough=mix(mix(.07,.2,smoothstep(.2,4.,px)),.75,foam); s.N=bump(s.N,P,h*(.28+.5*rLevel),smoothstep(5.,.2,px));`

/** 雨丝：在镜头周围循环的细长片 */
function rainMesh(u: River['uniforms']): Mesh {
  const g = new InstancedBufferGeometry(), q = new PlaneGeometry(1, 1), n = 7000, a = new Float32Array(n * 4)
  for (let i = 0; i < a.length; i++) a[i] = Math.random()
  g.setAttribute('position', q.attributes.position!); g.setIndex(q.index); g.setAttribute('iR', new InstancedBufferAttribute(a, 4)); g.instanceCount = n
  const m = new Mesh(g, new ShaderMaterial({
    glslVersion: GLSL3, uniforms: { ...G, ...u }, transparent: true, depthWrite: false, blending: AdditiveBlending,
    vertexShader: `uniform float uTime,rRain; uniform vec3 uCam; uniform vec2 uWind; in vec4 iR; out float vA; out vec2 vU;
      void main(){ vU=position.xy; if(iR.w>rRain){ gl_Position=vec4(0.,0.,0.,-1.); return; } vec3 b=vec3(56.,34.,56.), v=vec3(uWind.x*2.4,-19.-5.*iR.w,uWind.y*2.4); vec3 p=mod(iR.xyz*b+v*uTime-uCam,b)-b*.5; vec3 d=normalize(v), s=normalize(cross(d,normalize(p)));
      float l=length(p); vA=smoothstep(1.2,4.,l)*smoothstep(28.,10.,l); gl_Position=projectionMatrix*viewMatrix*vec4(uCam+p+s*position.x*(.006+.0011*l)+d*position.y*1.05,1.); }`,
    fragmentShader: `precision highp float; uniform vec3 uAmb[6]; uniform vec3 uSunCol[3]; uniform float uTorch; in float vA; in vec2 vU; layout(location=0) out vec4 o;
      void main(){ float e=(1.-4.*vU.x*vU.x)*(1.-4.*vU.y*vU.y); o=vec4((uAmb[2]*.55+uSunCol[0]*.06+vec3(.05,.04,.028)*uTorch)*vA*e,1.); }`,
  }))
  m.frustumCulled = false; m.renderOrder = 24
  return m
}

/** 堤上每隔二十米一名守夜人的灯 */
function lampMesh(u: River['uniforms']): Mesh {
  const g = new InstancedBufferGeometry(), q = new PlaneGeometry(1, 1), at: number[] = []
  for (let z = 1500; z > -8200; z -= 20) for (const side of [-1, 1]) at.push(riverX(z) + side * (HALF + 13), CREST + 1.5, z + side * 6, Math.abs(Math.sin(z * 12.9)))
  g.setAttribute('position', q.attributes.position!); g.setIndex(q.index); g.setAttribute('iL', new InstancedBufferAttribute(new Float32Array(at), 4)); g.instanceCount = at.length / 4
  const m = new Mesh(g, new ShaderMaterial({
    glslVersion: GLSL3, uniforms: { ...G, ...u }, transparent: true, depthWrite: false, blending: AdditiveBlending,
    vertexShader: `uniform float uTime; uniform vec3 uCam; in vec4 iL; out vec2 vU; out float vB; void main(){ vU=position.xy*2.; vec3 c=iL.xyz+vec3(0.,.12*sin(uTime*1.3+iL.w*40.),0.); float d=length(c-uCam), s=max(1.7,d*.0042); vB=(.8+.2*sin(uTime*7.+iL.w*60.))*min(1.,2.9/s+.12); vec3 r=vec3(viewMatrix[0][0],viewMatrix[1][0],viewMatrix[2][0]),t=vec3(viewMatrix[0][1],viewMatrix[1][1],viewMatrix[2][1]); gl_Position=projectionMatrix*viewMatrix*vec4(c+(r*position.x+t*position.y)*s,1.); }`,
    fragmentShader: `precision highp float; uniform float rLamp; in vec2 vU; in float vB; layout(location=0) out vec4 o; void main(){ float r=dot(vU,vU); if(r>1.) discard; o=vec4((vec3(1.,.46,.14)*pow(1.-r,3.)*1.4+vec3(1.,.8,.5)*smoothstep(.06,.0,r)*3.)*vB*rLamp,1.); }`,
  }))
  m.frustumCulled = false; m.renderOrder = 22
  return m
}
