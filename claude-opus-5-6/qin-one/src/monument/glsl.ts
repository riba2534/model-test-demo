/** 塔身与陈设共用的着色器片段 */
import { DataTexture, type IUniform } from 'three'
import { BLK_RANGE } from './geo.ts'
import { CHOIR, CHOIR_FIRE, PIER, PLAZA_FIRE, PLINTH_Y, RAMP, RAMP_FIRE, RE, RF, RS, TOP, TY, rampY } from './layout.ts'

const f1 = (v: number) => v.toFixed(1)
const RAMP_FIRE_U = ((RAMP.stair + RAMP.cheek) / 2).toFixed(1)

/** 本模块所有材质共享的状态 */
export const S = {
  uCrack: { value: 0 },
  uFire: { value: 0 },
  uBrazier: { value: 0 },
  /** 火焰自发光的倍率 */
  uGlow: { value: 1 },
  tCloud: { value: null as DataTexture | null },
  tTile: { value: null as DataTexture | null },
  tMask: { value: null as DataTexture | null },
  tSeal: { value: null as DataTexture | null },
} satisfies Record<string, IUniform>

/** 崩解：石块沿噪声脊线依次脱离，翻转着上浮。uCrack 为 0 时原样返回 */
export const CRACK = /* glsl */ `
uniform float uCrack;
/** 返回该石块的脱离进度 0–1 */
float crackPhase(vec3 C, float seed){
  float ridge=abs(vnoise3(C*vec3(.013,.021,.013)+3.7)-.5)*2.;
  float st=.04+ridge*.62+seed*.16-clamp(C.y/300.,0.,1.)*.2;
  return clamp((uCrack*1.18-st)/.55,0.,1.);
}
void crackMove(inout vec3 P, inout vec3 N, vec3 C, float seed){
  if(uCrack<=0.) return;
  float t=crackPhase(C,seed); if(t<=0.) return;
  vec3 h=vec3(hash13(C+seed*7.),hash13(C.yzx+seed*3.),hash13(C.zxy+seed*5.));
  vec3 ax=normalize(h-.5+vec3(.001,.002,.003)); float a=t*t*(1.6+4.*h.x)+sin(uTime*.35+h.y*20.)*.12*t, c=cos(a), s=sin(a);
  vec3 q=P-C; q=q*c+cross(ax,q)*s+ax*dot(ax,q)*(1.-c); N=N*c+cross(ax,N)*s+ax*dot(ax,N)*(1.-c);
  vec3 o=vec3(C.x,0.,C.z)/max(length(C.xz),1.);
  float rise=t*.8+pow(t,2.6)*(50.+190.*h.z*h.z);
  P=C+q+vec3(0,rise+sin(uTime*.5+h.x*30.)*1.2*t,0)+o*(t*1.1+pow(t,2.)*(6.+26.*h.y));
}
`

const arr = (n: string, a: readonly number[]) => `const float ${n}[${a.length}]=float[${a.length}](${a.map(v => v.toFixed(3)).join(',')});`

/** 塔身火盆的照明 brazierLight(P, N)，返回可直接乘反照率的入射光；需配合 S 中的 uniform */
export const TOWER_LIGHT = /* glsl */ `
uniform float uBrazier, uCrack;
${arr('TY', TY)} ${arr('RE', RE)} ${arr('RF', RF)}
${arr('RS', RS)} ${arr('RFR', RAMP_FIRE)} ${arr('RFY', RAMP_FIRE.map(r => rampY(r)))}
float fireAt(vec3 L, vec3 N, float seed){ float d2=dot(L,L); return (.82+.18*sin(uTime*8.+seed*3.1)*sin(uTime*5.1+seed))*max(dot(N,L)/sqrt(d2)*.8+.2,0.)/(d2+3.); }
/** 塔身火盆的照明：每级墙脚前每隔 ${PIER} 米一座，另有御道垂带、合唱台脚与塔基前沿各一列 */
vec3 brazierLight(vec3 R, vec3 N){
  if(uBrazier<=0.||R.y<.5) return vec3(0);
  if(R.y>299.){ float s=0.; if(max(abs(R.x),abs(R.z))>38.) return vec3(0);
    ${TOP.sconces.map(([x, z], i) => `s+=fireAt(vec3(${f1(x)},302.8,${f1(z)})-R,N,${f1(i * 3)})*1.5;`).join(' ')} ${TOP.lampTrees.map(([x, z], i) => `s+=fireAt(vec3(${f1(x)},302.6,${f1(z)})-R,N,${f1(9 + i * 3)})*.55;`).join(' ')}
    return vec3(1.,.40,.12)*s*uBrazier*70.*(1.-uCrack); }
  bool zf=abs(R.z)>=abs(R.x), front=zf&&R.z<0.; float r=zf?abs(R.z):abs(R.x), u=zf?R.x:R.z, au=abs(u), s=0.; vec3 o=zf?vec3(0,0,sign(R.z)):vec3(sign(R.x),0,0), e=zf?vec3(1,0,0):vec3(0,0,1);
  int i=0; for(int k=1;k<9;k++) if(R.y>TY[k]-.6) i=k;
  if(!(zf&&R.z>0.&&i<4)){ float k0=floor(u/${PIER}.), lim=front?((i==5||i==6)?48.:22.):12.;
    for(int j=0;j<2;j++){ float bu=(k0+float(j))*${PIER}.; if(abs(bu)<lim||abs(bu)>RE[i]-7.) continue; s+=fireAt(o*(RF[i]+2.6)+e*bu+vec3(0,TY[i]+2.7,0)-R,N,bu+float(i)*2.); } }
  if(front){
    if(au<62.){ int k=0; for(int j=1;j<9;j++) if(r<RS[j]) k=j;
      for(int j=max(k*3-1,0);j<min(k*3+3,${RAMP_FIRE.length});j++) for(int q=0;q<2;q++) s+=fireAt(vec3(q==0?-${RAMP_FIRE_U}:${RAMP_FIRE_U},RFY[j]+2.1,-RFR[j])-R,N,float(j*2+q))*.8; }
    for(int k=${CHOIR.tiers[0]};k<=${CHOIR.tiers[1]};k++){ float n=TY[k+1]-TY[k], rc=RE[k]+n+${CHOIR_FIRE.out.toFixed(1)}; if(au<14.||au>66.||r>rc+9.||r<RE[k]-4.) continue;
      ${CHOIR_FIRE.u.map(u => `s+=fireAt(vec3(sign(u)*${u.toFixed(1)},TY[k]+2.4,-rc)-R,N,${u.toFixed(1)}+float(k));`).join(' ')} }
    if(r>362.){ float k0=clamp(floor((au-${PLAZA_FIRE.x0}.)/${PLAZA_FIRE.pitch}.),0.,${PLAZA_FIRE.n - 2}.); for(int j=0;j<2;j++) s+=fireAt(vec3(sign(u)*(${PLAZA_FIRE.x0}.+(k0+float(j))*${PLAZA_FIRE.pitch}.),${(PLINTH_Y + 4.6).toFixed(1)},-${PLAZA_FIRE.r})-R,N,k0+float(j)*7.)*6.; }
  }
  return vec3(1.,.40,.12)*s*uBrazier*70.*(1.-uCrack);
}
`

/** 火光在铜面上的高光。火焰当作竖直的发光线段，取离反射线最近的一点再按 GGX 求值；只列近处看得到铜器的几处火 */
export const FLAME_SPEC = /* glsl */ `
vec3 flameSpec(vec3 a, float h, float w, vec3 P, vec3 N, vec3 V, vec3 F0, float rough, float seed){
  vec3 L=a-P, R=reflect(-V,N); float l=R.y*h; L.y+=h*clamp((dot(R,L)*l-L.y*h)/(h*h-l*l+1e-4),0.,1.); vec3 c=dot(L,R)*R-L; L+=c*min(w/max(length(c),1e-3),1.); float d2=dot(L,L); L/=sqrt(d2);
  float nl=dot(N,L); if(nl<=0.) return vec3(0); float nv=max(dot(N,V),.03), al=max(rough*rough,.03), k=al*.5+.01; vec3 H=normalize(L+V); vec3 F=F0+(1.-F0)*pow(1.-max(dot(V,H),0.),5.);
  float fl=.82+.18*sin(uTime*8.+seed*3.1)*sin(uTime*5.1+seed); return F*(ggx(max(dot(N,H),0.),al)*nl/(nl*(1.-k)+k)/(nv*(1.-k)+k)*.25*nl*fl/(d2+3.)); }
vec3 brazierSpec(vec3 R, vec3 N, vec3 V, vec3 F0, float rough){
  vec3 s=vec3(0);
  if(R.y>299.){ if(max(abs(R.x),abs(R.z))>38.) return s;
    ${TOP.sconces.map(([x, z], i) => `s+=flameSpec(vec3(${f1(x)},302.1,${f1(z)}),1.1,.22,R,N,V,F0,rough,${f1(i * 3)})*1.5;`).join(' ')} ${TOP.lampTrees.map(([x, z], i) => `s+=flameSpec(vec3(${f1(x)},301.9,${f1(z)}),.8,.35,R,N,V,F0,rough,${f1(9 + i * 3)})*.55;`).join(' ')} }
  else if(R.z<-362.&&R.y<34.){ float au=abs(R.x), k0=clamp(floor((au-${PLAZA_FIRE.x0}.)/${PLAZA_FIRE.pitch}.),0.,${PLAZA_FIRE.n - 2}.);
    for(int j=0;j<2;j++) s+=flameSpec(vec3(sign(R.x)*(${PLAZA_FIRE.x0}.+(k0+float(j))*${PLAZA_FIRE.pitch}.),${(PLINTH_Y + 4.2).toFixed(1)},-${PLAZA_FIRE.r}),3.,.7,R,N,V,F0,rough,k0+float(j)*7.)*6.; }
  return vec3(1.,.40,.12)*s*uBrazier*220.*(1.-uCrack);
}
`

/** 沿日光方向与九层台体求交：级联阴影之外的塔身自影 */
export const MACRO_SHADOW = /* glsl */ `
float macroShadow(vec3 R, vec3 N, vec3 L){
  vec3 q=R+N*2.; vec3 inv=1./(L+vec3(equal(L,vec3(0)))*1e-5);
  for(int i=0;i<9;i++){ float r=RE[i]-1.; vec3 a=(vec3(-r,-10.,-r)-q)*inv, b=(vec3(r,TY[i+1]-1.,r)-q)*inv; vec3 lo=min(a,b), hi=max(a,b);
    float t0=max(max(lo.x,lo.y),lo.z), t1=min(min(hi.x,hi.y),hi.z); if(t1>max(t0,0.)+.5) return 0.; }
  return 1.;
}
`

export const BLK_GLSL = `#define BLK_RANGE ${BLK_RANGE.toFixed(1)}\n`

/** 由高度的两个屏幕方向差分得到扰动法线；比直接 dFdx 高度更平滑 */
export const BUMP2 = /* glsl */ `
vec3 bump2(vec3 N, vec3 P, float hx, float hy, float k){ vec3 dx=dFdx(vO),dy=dFdy(vO); vec3 r1=cross(dy,N),r2=cross(N,dx); float d=dot(dx,r1);
  vec3 g=sign(d)*(hx*r1+hy*r2); return normalize(max(abs(d),1e-10)*N-k*g); }
`
