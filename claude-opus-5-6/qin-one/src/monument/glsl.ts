/** 塔身与陈设共用的着色器片段 */
import { DataTexture, type IUniform } from 'three'
import { BLK_RANGE } from './geo.ts'
import { PIER, RE, RF, TY } from './layout.ts'

/** 本模块所有材质共享的状态 */
export const S = {
  uCrack: { value: 0 },
  uFire: { value: 0 },
  uBrazier: { value: 0 },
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

/** 塔腰火盆的位置规则与照明、按剖面求交的远处日影 */
export const TIERS_GLSL = /* glsl */ `
uniform float uBrazier;
${arr('TY', TY)} ${arr('RE', RE)} ${arr('RF', RF)}
/** 每级墙脚前每隔 ${PIER} 米一座火盆 */
vec3 brazierLight(vec3 R, vec3 N){
  if(uBrazier<=0.) return vec3(0);
  bool zf=abs(R.z)>=abs(R.x); float r=zf?abs(R.z):abs(R.x), u=zf?R.x:R.z; vec3 o=zf?vec3(0,0,sign(R.z)):vec3(sign(R.x),0,0), e=zf?vec3(1,0,0):vec3(0,0,1);
  int i=0; for(int k=1;k<9;k++) if(R.y>TY[k]-.6) i=k;
  if(R.y<0.5||R.y>299.||(zf&&R.z>0.&&i<4)) return vec3(0);
  float s=0.; float k0=floor(u/${PIER}.);
  bool front=zf&&R.z<0.; float lim=front?((i==5||i==6)?48.:22.):12.;
  for(int j=0;j<2;j++){ float bu=(k0+float(j))*${PIER}.; if(abs(bu)<lim||abs(bu)>RE[i]-7.) continue;
    vec3 L=o*(RF[i]+2.6)+e*bu+vec3(0,TY[i]+2.7,0)-R; float d2=dot(L,L); float fl=.82+.18*sin(uTime*8.+bu*3.1+float(i)*5.)*sin(uTime*5.1+bu);
    s+=fl*max(dot(N,L)/sqrt(d2)*.8+.2,0.)/(d2+3.); }
  return vec3(1.,.40,.12)*s*uBrazier*70.;
}
/** 沿日光方向与九层台体求交：级联阴影之外的塔身自影 */
float macroShadow(vec3 R, vec3 N, vec3 L){
  vec3 q=R+N*2.; q.xz-=sign(R.xz)*0.; vec3 inv=1./(L+vec3(equal(L,vec3(0)))*1e-5);
  for(int i=0;i<9;i++){ float r=RE[i]-1.; vec3 a=(vec3(-r,-10.,-r)-q)*inv, b=(vec3(r,TY[i+1]-1.,r)-q)*inv; vec3 lo=min(a,b), hi=max(a,b);
    float t0=max(max(lo.x,lo.y),lo.z), t1=min(min(hi.x,hi.y),hi.z); if(t1>max(t0,0.)+.5) return 0.; }
  return 1.;
}
`

export const BLK_GLSL = `#define BLK_RANGE ${BLK_RANGE.toFixed(1)}\n`

/** 由高度的两个屏幕方向差分得到扰动法线；比直接 dFdx 高度更平滑 */
export const BUMP2 = /* glsl */ `
vec3 bump2(vec3 N, vec3 P, float hx, float hy, float k){ vec3 dx=dFdx(P),dy=dFdy(P); vec3 r1=cross(dy,N),r2=cross(N,dx); float d=dot(dx,r1);
  vec3 g=sign(d)*(hx*r1+hy*r2); return normalize(max(abs(d),1e-10)*N-k*g); }
`
