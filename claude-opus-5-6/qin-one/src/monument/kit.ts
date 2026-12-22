/** 陈设材质：青铜、黄铜、漆木、皮鼓、丝绸等共用一个材质，以顶点里的编号区分 */
import { DoubleSide, FrontSide, Matrix4 } from 'three'
import { BUMP, surfaceMaterial, type LitMaterial } from '../render/lit.ts'
import { BUMP2, CRACK, FLAME_SPEC, S, TOWER_LIGHT } from './glsl.ts'

/** 陈设材质编号 */
export const C = {
  /** 青铜：暗金底色、铜绿、烟熏 */
  BRONZE: 0,
  /** 带饕餮纹的青铜，uv 为纹样坐标 */
  MASK: 1,
  BRASS: 2,
  /** 黑漆朱绘，uv 为米 */
  LACQUER: 3,
  VERMILION: 4,
  WOOD: 5,
  OAK: 6,
  /** 鼓面，uv 为以鼓心为原点、半径归一的坐标 */
  HIDE: 7,
  STONE: 8,
  GOLD: 9,
  BAMBOO: 10,
  SILK: 11,
  /** 地球仪表面，uv 为经纬比例 */
  GLOBE: 12,
  COAL: 13,
  TILE: 14,
  ROPE: 15,
  IRON: 16,
  GLASS: 17,
  /** 三球仪上的小太阳 */
  SUN: 18,
  PLASTER: 19,
  /** 带刻度的铜环，uv.x 为圆周比例 */
  SCALE: 20,
  /** 长幡，uv 为幡面比例 */
  BANNER: 21,
  FLAME_CUP: 22,
} as const

/** 活动部件的变换，编号 0 为静止 */
export const PARTS = 16
export const parts = Array.from({ length: PARTS }, () => new Matrix4())

const KIT_GLSL = /* glsl */ `
uniform sampler2D tCloud, tMask, tSeal; uniform float uFire;
float PX; float fil(float l){ return 1.-smoothstep(.16,.5,PX/l); }
/** 青铜本色随起伏、朝向与遮蔽生出铜绿和烟垢 */
void patina(inout Surf s, vec3 R, float ao, float sd, float soot){
  float n=fbm3(R*1.7+sd*20.), n2=vnoise3(R*9.+sd*7.), n3=vnoise3(R*41.);
  float g=smoothstep(.36,.66,n*.75+(1.-ao)*.55+.16*(n2-.5)+.10*(1.-abs(s.N.y))); g*=smoothstep(.2,.6,n2+.35);
  vec3 metal=mix(vec3(.105,.066,.036),vec3(.285,.180,.086),smoothstep(.3,.9,ao*.7+.45*n2)); vec3 green=mix(vec3(.055,.115,.088),vec3(.135,.215,.165),n3*.6+.4*n2);
  metal*=.82+.36*n3*fil(.05)+.18*(1.-fil(.05));
  s.albedo=mix(metal,green,g*.82); s.metal=mix(1.,.10,g); s.rough=mix(.36+.22*n2,.86,g);
  float k=clamp(soot,0.,1.)*(.55+.45*n); s.albedo*=mix(1.,.16,k); s.rough=mix(s.rough,.9,k); s.metal*=1.-.7*k;
}
/** 木纹：长向沿 uv.y */
vec3 grain(vec2 uv, vec3 a, vec3 b, float sd){ float w=vnoise(vec2(uv.x*7.+sd*30.,uv.y*.5)); float r=vnoise(vec2(uv.x*46.+w*5.,uv.y*1.6+sd*9.)); float f=vnoise(vec2(uv.x*170.,uv.y*7.)); return mix(a,b,.55*w+.45*r)*(1.+(f-.5)*.4*fil(.02)); }
void kit(inout Surf s, vec3 P){
  vec3 R=vR; vec2 uv=vUv; int k=int(vK.x+.5); float ao=clamp(vK.y,0.,1.), sd=clamp(vK.z,0.,1.); vec3 N=s.N;
  vec3 fw=fwidth(R); PX=max(max(fw.x,fw.y),fw.z); s.ao=ao; s.sunVis=mix(1.,ao,.35); vec2 dx=dFdx(uv), dy=dFdy(uv);
  if(k==0||k==22){ float h=(vnoise3(R*23.)-.5)*.0016*fil(.05)+(vnoise3(R*5.)-.5)*.004*fil(.2); s.N=bump(N,P,h,1.); patina(s,R,ao,sd,k==22?.9:0.); if(k==22) s.emissive=vec3(1.,.28,.05)*uTorchGlow*.6*(1.-ao); }
  else if(k==1){ float h=texture(tMask,uv).r, hx=textureGrad(tMask,uv+dx,dx,dy).r, hy=textureGrad(tMask,uv+dy,dx,dy).r;
    s.N=bump2(N,P,hx-h,hy-h,vBump*fil(.09)); float cv=mix(.34,1.,smoothstep(.05,.75,h)); patina(s,R,ao*mix(1.,cv,fil(.4)),sd,smoothstep(.62,.95,uv.y)*.55+.25*vnoise3(R*1.3)); s.albedo*=mix(.7,mix(.42,1.2,h),fil(.3)); s.ao=ao*cv; s.rough=mix(s.rough,.32,smoothstep(.6,.95,h)*.6); }
  else if(k==2||k==20){ float n=vnoise3(R*3.+sd*9.), n2=vnoise3(R*31.); s.albedo=mix(vec3(.50,.335,.150),vec3(.25,.160,.076),smoothstep(.45,.85,n+.25*(1.-ao))); s.metal=1.; s.rough=.24+.26*n+.08*n2;
    if(k==20){ float a=uv.x*360.; float t1=1.-smoothstep(.0,.05,abs(fract(a+.5)-.5)-PX*2.), t10=1.-smoothstep(.0,.02,abs(fract(a/10.+.5)-.5)-PX*.3); float t=max(t1*.55*fil(.05),t10); s.albedo*=1.-.6*t; s.rough=mix(s.rough,.7,t); }
    s.albedo*=.72+.28*ao; }
  else if(k==3){ float t=texture(tCloud,uv*.95).r; float line=smoothstep(.50,.74,t); float n=vnoise(uv*5.); vec3 blk=vec3(.0125,.0105,.0100); s.albedo=mix(blk,mix(vec3(.135,.013,.008),vec3(.20,.030,.012),n),line*(.72+.28*smoothstep(.25,.4,n))); s.rough=mix(.24,.40,line)+.14*vnoise(uv*2.3); float wear=smoothstep(.74,.9,vnoise(uv*3.1)+.25*(1.-ao)); s.albedo=mix(s.albedo,vec3(.075,.05,.035),wear*.6); s.rough+=wear*.3; }
  else if(k==4){ float n=vnoise(uv*4.+sd*7.); s.albedo=mix(vec3(.115,.012,.008),vec3(.175,.022,.012),n)*(.75+.25*ao); s.rough=.34+.2*n; float w=smoothstep(.76,.92,vnoise(uv*6.)); s.albedo=mix(s.albedo,vec3(.05,.03,.022),w*.7); }
  else if(k==5){ s.albedo=grain(uv,vec3(.040,.022,.015),vec3(.115,.066,.040),sd); s.rough=.62; s.N=bump(N,P,vnoise(vec2(uv.x*60.,uv.y*2.))*.0015*fil(.03),1.); }
  else if(k==6){ s.albedo=grain(uv,vec3(.135,.078,.036),vec3(.30,.19,.095),sd); s.rough=.55; s.N=bump(N,P,vnoise(vec2(uv.x*60.,uv.y*2.))*.0015*fil(.03),1.); }
  else if(k==7){ float r=length(uv), a=atan(uv.y,uv.x), n=vnoise(uv*7.+sd*9.), n2=vnoise(uv*37.); s.albedo=mix(vec3(.40,.29,.17),vec3(.54,.42,.27),n)*(1.+(n2-.5)*.16); float w=fwidth(r);
    float ring=smoothstep(.70-w,.70,r)*smoothstep(.93+w,.93,r); vec2 q=vec2(a/6.2831853*6.,(r-.70)/.23*.5+.2); float t=texture(tCloud,q).r; vec3 ink=mix(vec3(.022,.018,.016),vec3(.17,.02,.011),smoothstep(.4,.7,t)); s.albedo=mix(s.albedo,ink,ring*.93);
    float l=max(smoothstep(.012+w,.012,abs(r-.66)),smoothstep(.006+w,.006,abs(r-.62))); float t2=smoothstep(.35,.6,texture(tCloud,vec2(a/6.2831853*3.,r*.9)).r)*smoothstep(.10,.14,r)*smoothstep(.36,.32,r); l=max(l,max(t2*.85,smoothstep(.012+w,.012,abs(r-.38)))); s.albedo=mix(s.albedo,vec3(.14,.018,.011),l*.9);
    float hit=smoothstep(.34,.0,length(uv-vec2(.08,-.05))); s.albedo*=1.-.35*hit*(.6+.4*n2); s.rough=.62; s.trans=.25; }
  else if(k==8){ float n=vnoise3(R*1.9+sd*9.), n2=vnoise3(R*13.), n3=vnoise3(R*47.); s.albedo=mix(vec3(.115,.118,.112),vec3(.225,.215,.19),.55*n+.45*sd)*(1.+(n2-.5)*.3*fil(.1)+(n3-.5)*.3*fil(.03)); s.albedo=mix(s.albedo,vec3(.26,.205,.142),smoothstep(.55,.95,N.y)*.45*n); s.rough=.88; s.N=bump(N,P,(n2-.5)*.005*fil(.1)+(n3-.5)*.002*fil(.03),1.); s.albedo*=.6+.4*ao; }
  else if(k==9){ float n=vnoise3(R*6.+sd*9.); s.albedo=mix(vec3(.83,.55,.19),vec3(.55,.33,.11),n*.7); s.metal=1.; s.rough=.26+.2*n; }
  else if(k==10){ float st=floor(uv.x/.012), e=abs(fract(uv.x/.012)-.5); s.albedo=mix(vec3(.31,.235,.125),vec3(.43,.34,.20),hash11(st)); s.albedo*=mix(1.,.35+.65*smoothstep(.5,.4,e),fil(.012)); float ch=step(.52,vnoise(vec2(st*7.3,uv.y*130.)))*step(abs(uv.x/.012-st-.5),.22); s.albedo*=1.-.75*ch*fil(.012); s.rough=.6; }
  else if(k==11){ float t=smoothstep(.50,.74,texture(tCloud,uv*1.05).r); s.albedo=mix(vec3(.012,.0105,.0125),vec3(.135,.014,.010),t*.85); s.rough=.55; s.trans=.35; }
  else if(k==12){ float lon=uv.x, lat=uv.y; vec3 d=vec3(cos(lon*6.2831853)*sin(lat*3.14159),cos(lat*3.14159),sin(lon*6.2831853)*sin(lat*3.14159)); float c=fbm3(d*2.1+4.7)+.12*(vnoise3(d*13.)-.5); float land=smoothstep(.485,.495,c); s.albedo=mix(vec3(.23,.255,.21),mix(vec3(.42,.30,.15),vec3(.30,.27,.13),vnoise3(d*7.)),land); s.albedo*=1.-.6*(1.-smoothstep(.0,.006,abs(c-.49)));
    float g=max(1.-smoothstep(.0,.03,abs(fract(lon*24.+.5)-.5)-PX*3.),1.-smoothstep(.0,.03,abs(fract(lat*12.+.5)-.5)-PX*2.)); s.albedo*=1.-.35*g; s.rough=.35; }
  else if(k==13){ float n=vnoise3(R*7.), n2=vnoise3(R*19.+vec3(0,uTime*.3,0)); float hot=smoothstep(.42,.8,n*.6+n2*.5-(ao-.5)*.4); s.albedo=mix(vec3(.02),vec3(.10,.09,.085),smoothstep(.6,.8,n2)); s.rough=.95; s.N=bump(N,P,(n-.5)*.12,1.); s.emissive=mix(vec3(.9,.10,.012),vec3(3.2,.95,.17),hot)*hot*(.05+uFire*1.9)*(.75+.25*sin(uTime*3.+n*30.)); }
  else if(k==14){ float x=uv.x/.36, f=(fract(x)-.5)*2., kr=fil(.36), ri=min(abs(f)/.62,1.), rib=sqrt(max(1.-ri*ri,0.)), row=fract(uv.y/.34), lip=smoothstep(.0,.12,row); s.albedo=mix(vec3(.045,.048,.048),vec3(.10,.098,.09),hash12(vec2(floor(x),floor(uv.y/.34)))*fil(.5)+.5*(1.-fil(.5))); s.albedo*=mix(.62,(.3+.7*rib)*(.7+.3*lip),kr); s.ao*=mix(.8,.35+.65*rib,kr); s.rough=.8; vec3 T=normalize(cross(vec3(0,1,0),N)+vec3(1e-4)); s.N=normalize(mix(N,normalize(N+T*(-f/.62)*step(abs(f),.62)*1.1),kr*.85)); }
  else if(k==15){ float a=uv.x*6.2831853+uv.y*60.; s.albedo=mix(vec3(.17,.115,.06),vec3(.33,.245,.145),.5+.5*sin(a*3.)); s.rough=.9; }
  else if(k==16){ float n=vnoise3(R*8.+sd); s.albedo=mix(vec3(.045,.043,.043),vec3(.12,.062,.034),smoothstep(.5,.8,n)); s.metal=.7; s.rough=.55+.3*n; }
  else if(k==17){ s.albedo=vec3(.012,.016,.022); s.rough=.05; }
  else if(k==18){ float n=vnoise3(R*17.+uTime*.2); s.albedo=vec3(.9,.55,.16); s.metal=1.; s.rough=.18; s.emissive=vec3(1.,.46,.10)*(.16+.12*n)*(.6+.4*uTorchGlow); }
  else if(k==19){ float n=fbm(uv*.7+sd*9.), n2=vnoise(uv*6.); s.albedo=mix(vec3(.30,.265,.205),vec3(.42,.385,.32),n)*(1.+(n2-.5)*.14); float dr=smoothstep(.55,.85,vnoise(vec2(uv.x*1.6,uv.y*.12))); s.albedo*=1.-.34*dr; float fall=smoothstep(.60,.64,n+.2*n2); s.albedo=mix(s.albedo,vec3(.21,.145,.092),fall); s.rough=.93; s.albedo*=.6+.4*ao; }
  else if(k==21){ banner(s,uv,sd); }
  s.rough=clamp(s.rough,.05,1.);
  if(uBrazier>0.){ // 金属没有漫反射：宽的一层按反射方向取火光，窄的一层是火焰的倒影
    vec3 V=normalize(uCam-P), W=normalize(mix(s.N,reflect(-V,s.N),.72*s.metal)); vec3 E=brazierLight(P,W); if(s.trans>0.) E+=s.trans*brazierLight(P,-s.N);
    s.emissive+=s.albedo*mix(1.,.42,s.metal)*s.ao*E; if(s.metal>.05) s.emissive+=brazierSpec(P,s.N,V,mix(vec3(.04),s.albedo,s.metal),s.rough)*s.ao; }
}
`

const BANNER_GLSL = /* glsl */ `
/** 玄色长幡：朱缘、云气边，中列小篆 */
void banner(inout Surf s, vec2 uv, float sd){
  if(!gl_FrontFacing) uv.x=1.-uv.x; vec2 m=vec2((uv.x-.5)*2.,uv.y); float weave=vnoise(uv*vec2(260.,1300.));
  vec3 c=vec3(.0135,.0125,.0155); float ex=1.-abs(m.x); float edge=smoothstep(.15,.13,ex); float t=smoothstep(.34,.6,texture(tCloud,vec2(uv.x*.7+sd,uv.y*4.2)).r);
  vec3 red=vec3(.125,.012,.009); c=mix(c,red,edge); c=mix(c,vec3(.20,.125,.05),smoothstep(.02,.0,abs(ex-.17))*.8); c=mix(c,red*.55,(1.-edge)*t*.42*step(.2,ex));
  // 上下各一字
  for(int i=0;i<2;i++){ float y0=i==0?.735:.455; vec2 q=vec2(m.x*.5/.72+.5,(uv.y-y0)/.17+.5); if(q.x>0.&&q.x<1.&&q.y>0.&&q.y<1.){ float g=smoothstep(.35,.6,texture(tSeal,q).r); c=mix(c,vec3(.40,.31,.19),g*.92); } }
  s.albedo=c*(.82+.36*weave*fil(.01)+.18*(1.-fil(.01))); s.rough=.72; s.trans=.32; s.ao=1.;
}
`

export function kitMaterial(cloth = false): LitMaterial {
  return surfaceMaterial({
    name: cloth ? 'pagoda-cloth' : 'pagoda-kit',
    side: cloth ? DoubleSide : FrontSide,
    uniforms: { ...S, uPart: { value: parts } },
    varyings: 'VARY vec2 vUv; VARY vec3 vK; VARY vec3 vR; VARY float vBump;',
    vertexHead: /* glsl */ `in vec2 aUv; in vec4 aKey; uniform mat4 uPart[${PARTS}];\n${CRACK}`,
    vertex: /* glsl */ `
      vUv=aUv; vK=vec3(aKey.x,aKey.y/255.,aKey.z/255.); int pt=int(aKey.w+.5);
      #ifdef USE_INSTANCING
      vec3 C=(M*vec4(0.,4.,0.,1.)).xyz; float sd=hash13(C); vK.z=fract(vK.z+sd); vR=position+C*.13; vBump=.075*length(M[0].xyz);
      if(int(aKey.x+.5)==21){ // 幡面：上端系于横担，顺风展开，越往下越松
        float z=length(M[0].xyz), sp=length(uWind); vec3 F=normalize(vec3(uWind.x,0.,uWind.y)+vec3(.12*sin(uTime*.6+sd*20.),0.,.22*sin(uTime*.47+sd*31.))), Sd=vec3(-F.z,0.,F.x); float x=position.x, dn=1.-aUv.y, ph=sd*40.;
        float k1=2.6, k2=.75, w1=uTime*4.6*(.5+sp*.6)+ph, amp=(.05+.17*sp)*(.35+.65*dn), a1=x*k1+dn*6.1*k2-w1, a2=x*4.7-dn*6.1*1.35-w1*1.37, e=x/1.4;
        float lat=amp*e*(sin(a1)+.35*sin(a2)), dx=amp*e*(k1*cos(a1)+.35*4.7*cos(a2))+amp/1.4*(sin(a1)+.35*sin(a2)), dy=-amp*e*(k2*cos(a1)-.35*1.35*cos(a2)); float bow=dn*dn*(.45+.35*sin(uTime*.9+ph))*sp;
        P=C-vec3(0,4.*z,0)+z*(F*(x+bow)+Sd*lat+vec3(0,position.y-.10*x*dn*(1.-sp*.4),0)); N=normalize(Sd-F*dx-vec3(0,1,0)*dy); }
      if(aKey.w<14.5) crackMove(P,N,C,sd*.9);
      #else
      if(pt>0){ mat4 A=uPart[pt]; P=(A*vec4(position,1.)).xyz; N=normalize(mat3(A)*normal); }
      vR=position; vBump=.075;
      #endif`,
    fragmentHead: TOWER_LIGHT + FLAME_SPEC + '#define uTorchGlow uBrazier\n' + BUMP + BUMP2 + KIT_GLSL.replace('void kit(', BANNER_GLSL + 'void kit('),
    surface: 'kit(s,P);',
  })
}
