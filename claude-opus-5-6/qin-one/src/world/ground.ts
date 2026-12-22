import { BufferAttribute, BufferGeometry, GLSL3, LinearFilter, LinearMipmapLinearFilter, Mesh, OrthographicCamera, PlaneGeometry, Scene, ShaderMaterial, UnsignedByteType, Vector2, WebGLRenderTarget, type WebGLRenderer } from 'three'
import { surfaceMaterial, type LitMaterial } from '../render/lit.ts'
import { NOISE } from '../render/shared.ts'
import { FORMATION, type Formation } from './formation.ts'
import { CELLS, CPU, DISPLAY } from './board.ts'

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
    /** 镜头位置对 64 米取余。近处的砂石纹路按它定位，阵地离原点再远也有毫米级精度 */
    gLocal: { value: new Vector2() },
  }
  /** 每隔多少帧重烘一次整阵 */
  interval = 1
  private frame = 0
  private board: WebGLRenderTarget
  private chip: WebGLRenderTarget
  private scene = new Scene()
  private cam = new OrthographicCamera(-1, 1, 1, -1, 0, 1)
  private bake: ShaderMaterial
  /** 烘焙俯视图用的网格 */
  readonly baker: Mesh

  constructor(renderer: WebGLRenderer, formation: Formation, boardSize: number) {
    const make = (n: number) => {
      const t = new WebGLRenderTarget(n, n, { count: 2, type: UnsignedByteType, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter, generateMipmaps: true, depthBuffer: false })
      for (const x of t.textures) x.anisotropy = Math.min(16, renderer.capabilities.getMaxAnisotropy())
      return t
    }
    this.board = make(boardSize)
    this.chip = make(CPU.w)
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
  vec3 f; float a; if(m.kind==K_CHIP||m.kind==K_TRACE){ f=vec3(.82,.79,.72)*m.white+vec3(.012)*m.black; a=up; } else { f=m.color*up; a=up*(m.kind==K_SHOW?1.:.85); }
  bool on=m.kind!=K_NONE; vec3 r=on?robeOf(c,m):vec3(0); if(on){ float keep=m.kind==K_LEAVING?smoothstep(.96,.86,m.form):1.; r=mix(r,vec3(.05,.037,.03),m.kind==K_SCRIBE?.15:m.kind==K_CHIP?.25:.5)*keep; oBody=vec4(sqrt(r),keep); } else oBody=vec4(0);
  oFlag=vec4(sqrt(f),a); }`,
    })
    this.baker = new Mesh(new PlaneGeometry(2, 2), this.bake)
    this.baker.frustumCulled = false
    this.scene.add(this.baker)

    this.material = surfaceMaterial({
      name: 'ground', uniforms: { ...formation.uniforms, ...this.uniforms },
      varyings: 'VARY float vFar;',
      vertex: `vFar=length(P.xz-uCam.xz);`,
      fragmentHead: `uniform sampler2D gBoard,gBoardBody,gChip,gChipBody; uniform float gFade,gImprint; uniform vec2 gLocal;\n${FORMATION}\n${GROUND_FN}`,
      surface: GROUND,
    })
    this.mesh = new Mesh(terrain(), this.material)
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = 5
    this.mesh.onBeforeRender = (_r, _s, cam) => { const w = (v: number) => v - Math.floor(v / 64) * 64; this.uniforms.gLocal.value.set(w(cam.position.x), w(cam.position.z)) }
  }

  /** 重烘俯视图 */
  update(renderer: WebGLRenderer): void {
    const f = this.frame++
    const prev = renderer.getRenderTarget()
    const draw = (t: WebGLRenderTarget, u: number, v: number, scale: number) => {
      this.bake.uniforms.uOrigin!.value = [u, v]; this.bake.uniforms.uScale!.value = scale
      renderer.setRenderTarget(t); renderer.render(this.scene, this.cam)
    }
    if (f % this.interval === 0) draw(this.board, 0, 0, CELLS / this.board.width)
    if (f % Math.max(1, this.interval >> 1) === 0) draw(this.chip, CPU.u, CPU.v, 1)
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
    return k * k * (r * 150 + noise(x / 900, z / 900) * 50) + far * r * r * 900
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
/** 黄土的大片色调 */
vec3 loess(vec3 P, out float broad){ float a=fbm(P.xz*.013); broad=fbm(P.xz*.21+7.); return mix(vec3(.285,.200,.125),vec3(.40,.295,.19),a*1.1)*(.72+.5*broad); }

/** 近处的土面以 64 米为一个周期，格子数一律取二的幂。散列用整数算，走到哪里都不丢精度 */
vec3 rnd(ivec2 c, int n, uint k){ uvec3 v=uvec3(uvec2(c&(n-1)),k)*1664525u+1013904223u; v.x+=v.y*v.z; v.y+=v.z*v.x; v.z+=v.x*v.y; v^=v>>16u; v.x+=v.y*v.z; v.y+=v.z*v.x; v.z+=v.x*v.y; return vec3(v>>8u)*(1./16777216.); }
float lump(vec2 q, float f, uint k){ q*=f; int n=int(f*64.); vec2 i=floor(q), t=q-i; t=t*t*(3.-2.*t); ivec2 c=ivec2(i); return mix(mix(rnd(c,n,k).x,rnd(c+ivec2(1,0),n,k).x,t.x),mix(rnd(c+ivec2(0,1),n,k).x,rnd(c+ivec2(1,1),n,k).x,t.x),t.y); }
/** 尺寸为 s 米的纹路在一个像素覆盖 px 米时还剩多少，随距离淡出而不闪烁 */
float seen(float s, float px){ return smoothstep(s*.62,s*.2,px); }
/** 碎石：f 为每米格数，keep 为有石头的格子比例。返回高度，tone 为石色，lap 为覆盖，shut 为石脚周围的暗圈 */
float stones(vec2 q, float f, uint k, float keep, inout vec3 tone, inout float lap, inout float shut){
  vec2 g=q*f; int n=int(f*64.); ivec2 c=ivec2(floor(g)); vec3 a=rnd(c,n,k); if(a.z>keep) return 0.;
  vec3 b=rnd(c,n,k+1u); float r=.09+.17*b.x*b.x*b.x+.05*b.y; vec2 d=g-vec2(c)-.36-.28*a.xy; float t=b.y*6.283, cs=cos(t), sn=sin(t); d=mat2(cs,sn,-sn,cs)*d; d.y*=1.1+.35*b.z;
  float w=atan(d.y,d.x), l=length(d)/r*(1.+.07*sin(w*3.+t)+.045*sin(w*5.+a.x*9.)); if(l>1.7) return 0.; shut=max(shut,smoothstep(1.7,.8,l)); if(l>1.) return 0.;
  float m=smoothstep(1.,.85,l); tone=mix(tone,mix(vec3(.30,.255,.205),vec3(.20,.175,.155),b.z)*(.75+.5*a.x),m); lap=max(lap,m); return r/f*.7*sqrt(1.-l*l);
}
/** 干裂：到最近裂缝的距离，以格为单位 */
float crack(vec2 q, float f, uint k){ vec2 g=q*f; int n=int(f*64.); ivec2 c=ivec2(floor(g)); vec2 t=g-vec2(c), mr=vec2(0); float md=9.; ivec2 mb=ivec2(0);
  for(int j=-1;j<=1;j++) for(int i=-1;i<=1;i++){ ivec2 b=ivec2(i,j); vec2 r=vec2(b)+.12+.76*rnd(c+b,n,k).xy-t; float d=dot(r,r); if(d<md){ md=d; mr=r; mb=b; } }
  md=9.; for(int j=-1;j<=1;j++) for(int i=-1;i<=1;i++){ ivec2 b=mb+ivec2(i,j); vec2 r=vec2(b)+.12+.76*rnd(c+b,n,k).xy-t, d=r-mr; if(dot(d,d)>1e-4) md=min(md,dot(.5*(mr+r),normalize(d))); }
  return md; }
/** 履印：平底麻履，前掌略宽、足弓略收。返回凹下的深浅，rim 为挤起的边 */
float sole(vec2 q, uint k, float keep, out float rim){ rim=0.; float sum=0.; vec2 g=q*2.;
  ivec2 c0=ivec2(floor(g-.5)); for(int j=0;j<2;j++) for(int i=0;i<2;i++){ ivec2 c=c0+ivec2(i,j); vec3 a=rnd(c,128,k), b=rnd(c,128,k+1u); if(b.z>keep) continue;
    vec2 d=(g-vec2(c)-.25-.5*a.xy)*.5; float t=(b.x-.5)*1.1+step(.72,a.z)*3.1416, cs=cos(t), sn=sin(t); d=mat2(cs,sn,-sn,cs)*d; d.x+=.012*sign(b.y-.5)*cos(d.y*14.);
    float wide=mix(.036,.047,smoothstep(-.06,.05,d.y))-.007*exp(-(d.y+.015)*(d.y+.015)*900.); vec2 z=pow(abs(d/vec2(wide,.132)),vec2(2.5)); float e=pow(z.x+z.y,.4); if(e>1.6) continue;
    float w=.35+.65*b.y; sum=max(sum,smoothstep(1.12,.72,e)*w); rim=max(rim,smoothstep(1.6,1.2,e)*smoothstep(.95,1.2,e)*w); }
  return sum; }

/** 近看的土面：返回高度（米）。tint 乘到底色上，rock 为碎石的颜色与覆盖，worn 为踩实的程度 */
float soil(vec2 q, float px, float worn, out vec3 tint, out vec4 rock){
  tint=vec3(1.); rock=vec4(0.); float h=0., loose=1.-.75*worn, s;
  s=seen(.5,px); if(s<=0.) return 0.;
  vec2 bend=vec2(lump(q,2.,3u),lump(q,2.,4u))-.5; float mound=lump(q+bend*.3,2.,1u), clod=lump(q+bend*.12,8.,2u), patchy=lump(q,.5,9u);
  h+=s*(.020*mound+.007*clod)*loose; tint*=1.+s*(.16*(mound-.5)+.12*(clod-.5));
  s=seen(.09,px); if(s>0.){
    float n1=lump(q+bend*.05,32.,5u), n2=lump(q,64.,6u); h+=s*(.0027*n1+.0013*n2)*mix(.45,1.,loose); tint*=1.+s*(.13*(n1-.5)+.1*(n2-.5));
    float rim, p=sole(q,20u,.3+.5*worn,rim)*s; h+=.0009*rim*s-.0052*p; tint*=1.-.24*p+.04*rim*s;
    // 裂纹只出现在踩硬又晒干的地块，边缘参差
    float dry=smoothstep(.55,.75,patchy)*(1.-p); if(dry>0.){ vec2 z=q+bend*.16+.012*(vec2(n1,clod)-.5); float w=crack(z,4.,30u)/4., v=crack(z+.37,16.,34u)/16.; float a=smoothstep(.0052+px*.6,.0012,w)*seen(.012,px*.55), b=smoothstep(.0021+px*.5,.0004,v)*.55*seen(.006,px*.5); float k=max(a*(.35+.65*smoothstep(.25,.6,lump(q,4.,11u))),b)*dry; h-=.0018*k; tint*=1.-.8*k; }
  }
  vec3 tone=vec3(0.); float lap=0., shut=0., few=mix(1.,.45,worn)*(.5+patchy);
  s=seen(.045,px); if(s>0.) h+=s*stones(q,4.,40u,.045*few,tone,lap,shut);
  s=seen(.016,px); if(s>0.) h+=s*stones(q+.11,16.,44u,.12*few,tone,lap,shut);
  s=seen(.009,px); if(s>0.){ float l2=0.; h+=s*stones(q+.07,64.,48u,.3*few,tone,l2,shut); lap=max(lap,l2*s);
    float n3=lump(q,128.,7u), n4=lump(q,256.,8u); s=seen(.011,px); h+=s*(.0009*n3+.0005*n4)*(1.-.4*worn); tint*=1.+s*(.2*(n3-.5)+.24*(n4-.5)); }
  tint*=1.-.25*shut; rock=vec4(tone,lap); return h;
}
`
const GROUND = /* glsl */ `
  float dist=length(P-uCam); vec3 V=normalize(uCam-P); float px=max(length(fwidth(P.xz)),1e-4);
  float broad, worn=.25; vec3 earth=loess(P,broad); vec2 bc=vec2(P.x/CS+float(CELLS/2),(BZ0-P.z)/CS); vec2 uvB=bc/float(CELLS);
  bool onBoard=all(greaterThan(bc,vec2(0.)))&&all(lessThan(bc,vec2(float(CELLS))));
  s.rough=.94; s.metal=0.; s.albedo=earth; vec3 crowd=vec3(0); float cover=0.; vec3 extra=vec3(0);
  if(onBoard){
    vec2 cuv=(bc-vec2(${CPU.u}.,${CPU.v}.))/${CPU.w}.; bool inChip=all(greaterThan(cuv,vec2(.0005)))&&all(lessThan(cuv,vec2(.9995)));
    vec4 fl, bd; vec2 gx=dFdx(uvB), gy=dFdy(uvB);
    if(inChip){ vec2 k=vec2(float(CELLS)/${CPU.w}.); fl=textureGrad(gChip,cuv,gx*k,gy*k); bd=textureGrad(gChipBody,cuv,gx*k,gy*k); }
    else { fl=textureGrad(gBoard,uvB,gx,gy); bd=textureGrad(gBoardBody,uvB,gx,gy); }
    fl.rgb*=fl.rgb; bd.rgb*=bd.rgb;
    // 中军脚下铺五色土，与各军团服色相应。近看只是土里掺了色
    if(inChip){ vec2 l=cuv*${CPU.w}.; float near2=step(l.y,624.); vec3 soil=l.x<400.?mix(vec3(.60,.55,.45),vec3(.60,.36,.075),near2):l.x<880.?vec3(.062,.055,.055):mix(vec3(.055,.17,.25),vec3(.46,.085,.045),near2);
      s.albedo=mix(s.albedo,soil*(.7+.5*fbm(P.xz*.09)),mix(.3,.8,smoothstep(30.,420.,dist))*smoothstep(0.,6.,min(min(l.x,l.y),${CPU.w}.-max(l.x,l.y)))); }
    vec2 sq=(bc-vec2(${DISPLAY.u}.,${DISPLAY.v}.))/vec2(${DISPLAY.w}.,${DISPLAY.h}.); float show=step(0.,min(sq.x,sq.y))*step(max(sq.x,sq.y),1.);
    float occ=bd.a; float gone=fLift.y>0.?smoothstep(2.,14.,fLift.x-length(bc-float(CELLS/2))*.0009):0.;
    // 踩实的地面：人站过的地方更暗更紧，留下回路的印痕
    float tread=occ*(.55+.45*smoothstep(.5,0.,px)); float imprint=mix(.2,.62,gImprint); worn=.2+.8*bd.a; s.albedo*=mix(vec3(1.),vec3(.55,.52,.5),tread*imprint*1.3); if(gImprint>0.) s.albedo=mix(s.albedo,vec3(.045,.036,.03),occ*gImprint*.72);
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
      vec3 tf=torchField(vec3(P.x,1.4,P.z),normalize(vec3(V.x,.6,V.z)))/3.14159;
      vec3 amb=mix(sd*.62,up*.75,e); if(fSnow>0.) body=mix(body,vec3(.6,.63,.68),fSnow*.5);
      vec3 cb=body*(sun+amb+tf)*1.05;
      float glint=pow(cellHash(ci+ivec2(floor(uTime*3.))),40.)*smoothstep(3.,.5,px); cb+=uSunCol[0]*vis*glint*.05;
      float fa=fl.a; float fcov=1.-exp(-fa*(.32+.30*cot)*(.7+.6*flutter)); vec3 fc=fl.rgb/max(fa,.01);
      float dl=.32+.38*abs(dot(vh,sh)); vec3 fsun=uSunCol[0]*dl/3.14159*(.55+.9*flutter); for(int i=1;i<3;i++) fsun+=uSunCol[i]*.3/3.14159;
      vec3 cf=fc*(fsun+up*.55+sd*.45+tf*4.5+show*uTorch*LANTERN);
      crowd=mix(cb,cf,clamp(fcov/max(cover,.02),0.,1.)); cover=max(cover,fcov)*w; 
    }
    // 火炬的光点
    if(uTorch>0.){ vec2 tg=bc/32.-.515; vec2 ti=floor(tg+.5); vec2 td=(tg-ti)*32.; vec2 k=abs(vec2(dFdx(bc.x)+dFdy(bc.x),dFdx(bc.y)+dFdy(bc.y)))+.35; float sp=exp(-dot(td/k,td/k)*1.6)*min(1.,.5/(k.x*k.y)+.05); float on2=smoothstep(gFade*.5,gFade*.8,dist)*(1.-gone);
      extra+=vec3(1.,.42,.1)*sp*uTorch*on2*(1.-.8*show)*(2.6+1.2*sin(uTime*11.+hash12(ti)*50.))*min(1.+k.x*.4,2.2); }
  } else {
    float d=length(P.xz-vec2(0.,-3460.)); float slope=1.-s.N.y; vec3 rock=vec3(.26,.2,.145)*(.7+.6*fbm(P.xz*.004)); s.albedo=mix(s.albedo,rock,smoothstep(6000.,9000.,d)*.6);
    float terr=smoothstep(.35,.65,fract(P.y/14.+fbm(P.xz*.002)*.6)); s.albedo*=mix(1.,.82+.3*terr,smoothstep(.02,.12,slope));
    float field=vnoise(floor(P.xz/vec2(90.,55.))*1.7); s.albedo=mix(s.albedo,mix(vec3(.17,.15,.085),vec3(.33,.26,.15),field),.42*smoothstep(3300.,4600.,d)*smoothstep(12000.,6500.,d));
    // 辐射向四方的粮道
    if(d>3000.){ float a=atan(P.x,P.z+3460.); float n=44.; float k=a/6.2831853*n; float id=floor(k+.5); float off=(k-id)*6.2831853/n*d+ (fbm(vec2(id*7.,d*.0007))-.5)*d*.06; float wd=max(7.,length(fwidth(P.xz))*.7); float r=smoothstep(wd,wd*.35,abs(off))*step(hash11(id+4.),.86); s.albedo=mix(s.albedo,vec3(.56,.45,.31),r*.8);
      float cart=step(.82,fract(d*.02+uTime*.05*(hash11(id)*.5+.7)+hash11(id+9.)))*r; s.albedo=mix(s.albedo,vec3(.05,.04,.03),cart*.7*smoothstep(12.,2.,px)); }
  }
  // 近处的土面：细砂、履印、碎石与裂纹。高度在相邻三点各取一次，得到不受像素块影响的法线
  { vec2 q=vO.xz+gLocal, u=dFdx(vO.xz), v=dFdy(vO.xz); float lo=min(length(u),length(v)), hi=max(length(u),length(v)), fp=max(lo*pow(hi/max(lo,1e-6),.55),1e-5);
    if(fp<.31){ vec3 k, t; vec4 rock, r; float e=max(fp*.8,.0005), h=soil(q,fp,worn,k,rock); vec2 g=vec2(soil(q+vec2(e,0.),fp,worn,t,r),soil(q+vec2(0.,e),fp,worn,t,r))-h;
      s.albedo=mix(s.albedo*k,mix(rock.rgb*(.6+.8*broad),s.albedo*1.12,.5),rock.a); s.rough=mix(s.rough,.8,rock.a); s.N=normalize(s.N-vec3(g.x,0.,g.y)/e); s.ao*=clamp(1.+h*14.*(1.-rock.a),.62,1.); } }
  if(fSnow>0.) s.albedo=mix(s.albedo,vec3(.72,.76,.82),fSnow*smoothstep(.3,.75,fbm(P.xz*.02)+.35)*(onBoard?.55:.95));
  if(cover>0.||extra.r>0.){ s.albedo*=1.-cover; s.emissive=crowd*cover+extra; }
`
