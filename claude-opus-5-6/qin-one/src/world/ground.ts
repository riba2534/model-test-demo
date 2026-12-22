import { BufferAttribute, BufferGeometry, GLSL3, LinearFilter, LinearMipmapLinearFilter, Mesh, OrthographicCamera, PlaneGeometry, Scene, ShaderMaterial, UnsignedByteType, WebGLRenderTarget, type WebGLRenderer } from 'three'
import { BUMP, surfaceMaterial, type LitMaterial } from '../render/lit.ts'
import { NOISE } from '../render/shared.ts'
import { FORMATION, type Formation } from './formation.ts'
import { CPU } from './board.ts'
import { riverX } from './river.ts'

/**
 * 地面与远处的方阵。
 * 方阵先烘焙成两张俯视图（整阵一张、中军一张，中军每个站位一个像素）并生成多级渐远，
 * 地面着色器再按视角把一块地皮上的士兵、旗帜与泥土合成为一个颜色。
 */
export class Ground {
  readonly mesh: Mesh
  readonly material: LitMaterial
  readonly uniforms = {
    gBoard: { value: null as unknown }, gBoardBody: { value: null as unknown }, gChip: { value: null as unknown }, gChipBody: { value: null as unknown },
    /** 实体士兵让位给地面合成的距离区间 */
    gFade: { value: 800 },
    /** 终章：人去阵空后地面上的印痕 */
    gImprint: { value: 0 },
    gRoads: { value: 1 },
  }
  /** 每隔多少帧重烘一次整阵 */
  interval = 1
  private frame = 0
  private board: WebGLRenderTarget
  private chip: WebGLRenderTarget
  private scene = new Scene()
  private cam = new OrthographicCamera(-1, 1, 1, -1, 0, 1)
  private bake: ShaderMaterial

  constructor(renderer: WebGLRenderer, formation: Formation, boardSize = 2048) {
    const make = (n: number) => {
      const t = new WebGLRenderTarget(n, n, { count: 2, type: UnsignedByteType, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter, generateMipmaps: true, depthBuffer: false })
      for (const x of t.textures) x.anisotropy = Math.min(16, renderer.capabilities.getMaxAnisotropy())
      return t
    }
    this.board = make(boardSize)
    this.chip = make(1280)
    this.uniforms.gBoard.value = this.board.textures[0]; this.uniforms.gBoardBody.value = this.board.textures[1]
    this.uniforms.gChip.value = this.chip.textures[0]; this.uniforms.gChipBody.value = this.chip.textures[1]
    // 颜色按平方根存储以保留暗部精度
    this.bake = new ShaderMaterial({
      glslVersion: GLSL3, uniforms: { ...formation.uniforms, uOrigin: { value: [0, 0] }, uScale: { value: 1 } }, depthTest: false, depthWrite: false,
      vertexShader: 'void main(){ gl_Position=vec4(position.xy,0.,1.); }',
      fragmentShader: `precision highp float; layout(location=0) out vec4 oFlag; layout(location=1) out vec4 oBody; uniform vec2 uOrigin; uniform float uScale;
${NOISE}
${FORMATION}
void main(){ ivec2 c=ivec2(uOrigin+floor(gl_FragCoord.xy)*uScale+floor(uScale*.5)); Man m=manAt(c,true); float up=max(m.white,m.black);
  vec3 f; float a; if(m.kind==K_CHIP||m.kind==K_TRACE){ f=vec3(.86,.56,.17)*m.white+vec3(.018,.075,.27)*m.black; a=up; } else { f=m.color*up; a=up*(m.kind==K_SHOW?1.:.85); }
  if(m.glow>0.){ f=mix(f,vec3(1.,.5,.05),m.glow); a=max(a,m.glow); }
  bool on=m.kind!=K_NONE; vec3 r=on?robeOf(c,m):vec3(0); if(on){ float keep=m.kind==K_LEAVING?smoothstep(.96,.86,m.form):1.; r=mix(r,vec3(.05,.037,.03),m.kind==K_SCRIBE?.15:.5)*keep; oBody=vec4(sqrt(r),keep); } else oBody=vec4(0);
  oFlag=vec4(sqrt(f),a); }`,
    })
    const quad = new Mesh(new PlaneGeometry(2, 2), this.bake)
    quad.frustumCulled = false
    this.scene.add(quad)

    this.material = surfaceMaterial({
      name: 'ground', uniforms: { ...formation.uniforms, ...this.uniforms },
      varyings: 'VARY float vFar;',
      vertex: `vFar=length(P.xz-uCam.xz);`,
      fragmentHead: `uniform sampler2D gBoard,gBoardBody,gChip,gChipBody; uniform float gFade,gImprint,gRoads;\n${FORMATION}\n${BUMP}\n${GROUND_FN}`,
      surface: GROUND,
    })
    this.mesh = new Mesh(terrain(), this.material)
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = 5
  }

  /** 重烘俯视图 */
  update(renderer: WebGLRenderer, force = false): void {
    const f = this.frame++
    const prev = renderer.getRenderTarget()
    const draw = (t: WebGLRenderTarget, u: number, v: number, scale: number) => {
      this.bake.uniforms.uOrigin!.value = [u, v]; this.bake.uniforms.uScale!.value = scale
      renderer.setRenderTarget(t); renderer.render(this.scene, this.cam)
    }
    if (force || f % this.interval === 0) draw(this.board, 0, 0, 6144 / this.board.width)
    if (force || f % Math.max(1, this.interval >> 1) === 0) draw(this.chip, CPU.u, CPU.v, 1)
    renderer.setRenderTarget(prev)
  }
}

/** 以方阵为中心的放射网格，近处平坦，十公里外起伏成黄土塬与远山 */
function terrain(): BufferGeometry {
  const rings = [0, 200, 500, 1000, 1800, 2800, 3600, 4400, 5200, 6200, 7400, 8800, 10400, 12400, 14800, 17600, 21000, 25000, 30000, 36000, 44000], seg = 180
  const pos: number[] = [], idx: number[] = [], nor: number[] = []
  const hash = (x: number, y: number) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s) }
  const noise = (x: number, y: number) => { const i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j, u = a * a * (3 - 2 * a), v = b * b * (3 - 2 * b); return (hash(i, j) * (1 - u) + hash(i + 1, j) * u) * (1 - v) + (hash(i, j + 1) * (1 - u) + hash(i + 1, j + 1) * u) * v }
  const cx = 0, cz = -3460
  const height = (x: number, z: number) => {
    const d = Math.hypot(x - cx, z - cz)
    if (d < 5600) return 0
    const k = Math.min(1, (d - 5600) / 9000), far = Math.min(1, Math.max(0, (d - 15000) / 12000))
    let n = 0, a = 1, f = 1 / 5200
    for (let i = 0; i < 6; i++) { n += a * Math.abs(noise(x * f + 31, z * f + 17) * 2 - 1); a *= 0.5; f *= 2.03 }
    const r = Math.max(0, 1.55 - n)
    // 衍河穿过的谷地保持平坦
    const q = Math.min(1, Math.max(0, (Math.abs(x - riverX(z)) - 700) / 2400)), valley = q * q * (3 - 2 * q)
    return valley * (k * k * (r * 150 + noise(x / 900, z / 900) * 50) + far * r * r * 900)
  }
  for (let i = 0; i < rings.length; i++) for (let j = 0; j <= seg; j++) {
    const a = (j / seg) * Math.PI * 2, x = cx + Math.sin(a) * rings[i]!, z = cz + Math.cos(a) * rings[i]!, y = height(x, z)
    pos.push(x, y, z)
    const e = 60 + rings[i]! * 0.02, hx = height(x + e, z) - height(x - e, z), hz = height(x, z + e) - height(x, z - e), l = Math.hypot(hx, 2 * e, hz)
    nor.push(-hx / l, (2 * e) / l, -hz / l)
    if (i && j < seg) { const p = (i - 1) * (seg + 1) + j, q = i * (seg + 1) + j; idx.push(p, q, q + 1, p, q + 1, p + 1) }
  }
  const g = new BufferGeometry()
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3)); g.setIndex(idx)
  return g
}

const GROUND_FN = /* glsl */ `
float riverAt(float z){ return -4200.+260.*sin(z*.00042+.6)+90.*sin(z*.0013); }
/** 夯土：近处有裂纹、脚印与碎石，远处只留色块 */
vec3 loess(vec3 P, float px, out float h){
  float a=fbm(P.xz*.013), b=fbm(P.xz*.21+7.); vec3 c=mix(vec3(.285,.200,.125),vec3(.40,.295,.19),a*1.1); c*=.72+.5*b; h=b*.05;
  float n1=smoothstep(.35,.05,px); if(n1>0.){ float g=fbm(P.xz*2.7); float gr=vnoise(P.xz*31.); h+=(g*.05+gr*.006)*n1; c*=mix(1.,.8+.36*g+.1*gr,n1);
    vec2 sp=P.xz*5.3; vec2 id=floor(sp); vec2 o=hash22(id); float st=length(fract(sp)-.3-.4*o); float r=.06+.16*o.x*o.x; float m=step(.86,hash12(id+3.))*smoothstep(r,r*.6,st); c=mix(c,vec3(.33,.3,.26)*(.7+.6*o.y),m*n1); h+=m*.03*n1; }
  return c;
}
`
const GROUND = /* glsl */ `
  float dist=length(P-uCam); vec3 V=normalize(uCam-P); float px=max(length(fwidth(P.xz)),1e-4);
  float h; vec3 earth=loess(P,px,h); vec2 bc=vec2(P.x/CS+float(CELLS/2),(BZ0-P.z)/CS); vec2 uvB=bc/float(CELLS);
  bool onBoard=all(greaterThan(bc,vec2(0.)))&&all(lessThan(bc,vec2(float(CELLS))));
  s.rough=.94; s.metal=0.; s.albedo=earth; vec3 crowd=vec3(0); float cover=0.; vec3 extra=vec3(0);
  if(onBoard){
    vec2 cuv=(bc-vec2(${CPU.u}.,${CPU.v}.))/${CPU.w}.; bool inChip=all(greaterThan(cuv,vec2(.0005)))&&all(lessThan(cuv,vec2(.9995)));
    vec4 fl, bd; vec2 gx=dFdx(uvB), gy=dFdy(uvB);
    if(inChip){ vec2 k=vec2(float(CELLS)/${CPU.w}.); fl=textureGrad(gChip,cuv,gx*k,gy*k); bd=textureGrad(gChipBody,cuv,gx*k,gy*k); }
    else { fl=textureGrad(gBoard,uvB,gx,gy); bd=textureGrad(gBoardBody,uvB,gx,gy); }
    fl.rgb*=fl.rgb; bd.rgb*=bd.rgb;
    float occ=bd.a; float gone=fLift.y>0.?smoothstep(2.,14.,fLift.x-length(bc-float(CELLS/2))*.0009):0.;
    // 踩实的地面：人站过的地方更暗更紧，留下回路的印痕
    float tread=occ*(.55+.45*smoothstep(.5,0.,px)); float imprint=mix(.2,.62,gImprint); s.albedo*=mix(vec3(1.),vec3(.55,.52,.5),tread*imprint*1.3); if(gImprint>0.) s.albedo=mix(s.albedo,vec3(.045,.036,.03),occ*gImprint*.72);
    float road=(1.-occ); s.albedo*=mix(1.,1.16,road*smoothstep(3.,40.,dist));
    occ*=1.-gone; fl*=1.-gone;
    // 近处：脚下的接触阴影与人影
    ivec2 ci=ivec2(floor(bc)); float near=smoothstep(gFade*.9,gFade*.6,dist)*smoothstep(1.2,.3,px); vec2 fr=fract(bc)-.5;
    if(near>0.&&occ>.02){ Man m=manAt(ci,false); if(m.kind!=K_NONE){ float r=length(fr); s.ao*=1.-near*.72*smoothstep(.62,.08,r)*(1.-gone); } s.ao*=mix(1.,.55,near*occ); }
    // 级联阴影之外：人群遮住低角度的日光
    float el=max(uSunDir[0].y,0.)/max(length(uSunDir[0].xz),.05); float litGround=mix(1.,smoothstep(.0,2.2,el),smoothstep(.02,.4,occ)); s.sunVis=mix(1.,litGround,smoothstep(70.,125.,dist));
    // 远处：把一块地皮上的人与旗合成一个颜色
    float w=smoothstep(gFade*.72,gFade,dist); 
    if(w>0.&&occ>.002){
      float e=max(V.y,.004), cot=sqrt(1.-e*e)/e; float flutter=vnoise(bc*.35+uTime*vec2(1.7,.9))*.6+vnoise(bc*1.3-uTime*vec2(2.1,1.6))*.4;
      cover=1.-exp(-occ*(.34+.72*cot)); vec2 vh=normalize(V.xz+1e-5), sh=normalize(uSunDir[0].xz+1e-5); float ph=acos(clamp(dot(vh,sh),-1.,1.));
      float cyl=((3.14159-ph)*cos(ph)+sin(ph))/3.14159; float vis=clamp(el/max(e/sqrt(1.-e*e),.02)*.9+.12,0.,1.);
      vec3 body=bd.rgb/max(bd.a,.01); body=mix(body,vec3(.21,.13,.085),.10); vec3 up=uAmb[2], sd=.5*(uAmb[4]+.5*(uAmb[0]+uAmb[1]));
      vec3 sun=uSunCol[0]*(cyl*vis*.62+max(uSunDir[0].y,0.)*.35*e)/3.14159; for(int i=1;i<3;i++) sun+=uSunCol[i]*(.35*vis+max(uSunDir[i].y,0.)*.3)/3.14159;
      float torch=1.; vec3 tf=torchField(vec3(P.x,1.4,P.z),normalize(vec3(V.x,.6,V.z)))/3.14159;
      vec3 amb=mix(sd*.62,up*.75,e); if(fSnow>0.) body=mix(body,vec3(.6,.63,.68),fSnow*.5);
      vec3 cb=body*(sun+amb+tf)*1.05;
      float glint=pow(cellHash(ci+ivec2(floor(uTime*3.))),40.)*smoothstep(3.,.5,px); cb+=uSunCol[0]*vis*glint*.05;
      float fa=fl.a; float fcov=1.-exp(-fa*(.32+.30*cot)*(.7+.6*flutter)); vec3 fc=fl.rgb/max(fa,.01);
      float dl=.32+.38*abs(dot(vh,sh)); vec3 fsun=uSunCol[0]*dl/3.14159*(.55+.9*flutter); for(int i=1;i<3;i++) fsun+=uSunCol[i]*.3/3.14159;
      vec3 cf=fc*(fsun+up*.55+sd*.45+tf*4.5);
      crowd=mix(cb,cf,clamp(fcov/max(cover,.02),0.,1.)); cover=max(cover,fcov)*w; 
    }
    // 火炬的光点
    if(uTorch>0.){ vec2 tg=bc/32.-.515; vec2 ti=floor(tg+.5); vec2 td=(tg-ti)*32.; vec2 k=abs(vec2(dFdx(bc.x)+dFdy(bc.x),dFdx(bc.y)+dFdy(bc.y)))+.35; float sp=exp(-dot(td/k,td/k)*1.6)*min(1.,.5/(k.x*k.y)+.05); float on2=smoothstep(gFade*.5,gFade*.8,dist)*(1.-gone);
      extra+=vec3(1.,.42,.1)*sp*uTorch*on2*(2.6+1.2*sin(uTime*11.+hash12(ti)*50.))*min(1.+k.x*.4,2.2); }
  } else {
    float d=length(P.xz-vec2(0.,-3460.)); float slope=1.-s.N.y; vec3 rock=vec3(.26,.2,.145)*(.7+.6*fbm(P.xz*.004)); s.albedo=mix(s.albedo,rock,smoothstep(6000.,9000.,d)*.6);
    float terr=smoothstep(.35,.65,fract(P.y/14.+fbm(P.xz*.002)*.6)); s.albedo*=mix(1.,.82+.3*terr,smoothstep(.02,.12,slope));
    float field=vnoise(floor(P.xz/vec2(90.,55.))*1.7); s.albedo=mix(s.albedo,mix(vec3(.17,.15,.085),vec3(.33,.26,.15),field),.42*smoothstep(3300.,4600.,d)*smoothstep(12000.,6500.,d));
    // 衍河两岸的水田与草坡：田块顺河排开，田埂把水面分成一格一格
    float rd=abs(P.x-riverAt(P.z)); float lush=smoothstep(2600.,700.,rd+500.*(fbm(P.xz*.0011)-.5))*smoothstep(170.,215.,rd);
    if(lush>0.){ vec2 fq=vec2((P.x-riverAt(P.z))/74.,P.z/46.); vec2 fi=floor(fq), ff=abs(fract(fq)-.5); float fw=max(length(fwidth(fq)),1e-4), id=hash12(fi);
      vec3 crop=mix(vec3(.105,.135,.045),vec3(.235,.225,.085),id)*(.75+.5*fbm(P.xz*.35)); float wetf=step(.62,hash12(fi+9.)); crop=mix(crop,vec3(.05,.06,.045),wetf*.75);
      float ridge=smoothstep(.5-.028-fw,.5-.028,max(ff.x,ff.y)); crop=mix(crop,vec3(.27,.21,.13),ridge*min(1.,.09/fw+.15)); s.albedo=mix(s.albedo,crop,lush*.92); s.rough=mix(s.rough,.12,lush*wetf*(1.-ridge)); }
    // 辐射向四方的粮道
    if(gRoads>0.&&d>3000.){ float a=atan(P.x,P.z+3460.); float n=44.; float k=a/6.2831853*n; float id=floor(k+.5); float off=(k-id)*6.2831853/n*d+ (fbm(vec2(id*7.,d*.0007))-.5)*d*.06; float wd=max(7.,length(fwidth(P.xz))*.7); float r=smoothstep(wd,wd*.35,abs(off))*step(hash11(id+4.),.86); s.albedo=mix(s.albedo,vec3(.56,.45,.31),r*.8*gRoads);
      float cart=step(.82,fract(d*.02+uTime*.05*(hash11(id)*.5+.7)+hash11(id+9.)))*r; s.albedo=mix(s.albedo,vec3(.05,.04,.03),cart*.7*smoothstep(12.,2.,px)); }
  }
  if(fSnow>0.) s.albedo=mix(s.albedo,vec3(.72,.76,.82),fSnow*smoothstep(.3,.75,fbm(P.xz*.02)+.35)*(onBoard?.55:.95));
  s.N=bump(s.N,P,h,smoothstep(.6,.05,px)*1.4);
  if(cover>0.||extra.r>0.){ s.albedo*=1.-cover; s.emissive=crowd*cover+extra; }
`
