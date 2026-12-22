/** 火：鼎中烈焰用体积步进，火把与灯苗用公告板，另有火星与浓烟 */
import { BufferAttribute, BufferGeometry, CustomBlending, AddEquation, DoubleSide, GLSL3, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, OneFactor, OneMinusSrcAlphaFactor, ShaderMaterial } from 'three'
import { flux, G, NOISE } from '../render/shared.ts'
import type { V3 } from './geo.ts'
import { S } from './glsl.ts'

const AIR = /* glsl */ `
uniform vec4 uAir; uniform vec3 uCam; uniform float uTime; uniform vec2 uWind; uniform vec2 uRes;
float airT(vec3 b){ vec3 d=b-uCam; float L=length(d), H=uAir.y, k=d.y/H; float e0=exp(-max(uCam.y,0.)/H); float f=abs(k)<1e-3?1.:(1.-exp(-k))/k; return exp(-uAir.x*uAir.w*L*e0*f); }
`
const quad = (): InstancedBufferGeometry => {
  const g = new InstancedBufferGeometry()
  g.setAttribute('position', new BufferAttribute(new Float32Array([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0]), 3))
  g.setIndex([0, 1, 2, 0, 2, 3])
  return g
}
const blend = { transparent: true, depthWrite: false, side: DoubleSide, blending: CustomBlending, blendEquation: AddEquation, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor } as const

function make(name: string, at: Float32Array, vertex: string, fragment: string, order: number, grow?: number): Mesh {
  const g = quad()
  g.setAttribute('aAt', new InstancedBufferAttribute(at, 4))
  g.instanceCount = at.length / 4
  const m = new Mesh(g as BufferGeometry, new ShaderMaterial({
    name, glslVersion: GLSL3, uniforms: { ...G, ...S }, ...blend, ...(grow ? flux(grow) : {}),
    vertexShader: `${NOISE}${AIR} uniform float uFire,uBrazier,uCrack; in vec4 aAt; out vec2 q; out vec3 wp; flat out vec4 at; flat out float k; void main(){ at=aAt; q=position.xy; ${vertex} }`,
    fragmentShader: `precision highp float; ${NOISE}${AIR} uniform float uFire,uBrazier,uGlow; uniform vec3 uAmb[6]; uniform vec3 uSunCol[3]; in vec2 q; in vec3 wp; flat in vec4 at; flat in float k; layout(location=0) out vec4 o; ${fragment}`,
  }))
  m.name = name; m.frustumCulled = false; m.renderOrder = order
  return m
}

/** 鼎火：绕竖轴朝向相机的面片，片元沿视线穿过火柱积分。火由中央一股与周围五股火舌并成 */
function pyres(at: V3[]): Mesh {
  const a = new Float32Array(at.flatMap((p, i) => [...p, i * 7.3]))
  return make('pagoda-pyre', a, /* glsl */ `
    float f=uFire; k=f; vec3 d=uCam-aAt.xyz; vec3 r=normalize(vec3(d.z,0.,-d.x)+vec3(1e-4,0,0)); vec3 u=normalize(cross(normalize(d),r)); if(u.y<0.) u=-u; u=normalize(mix(vec3(0,1,0),u,.65));
    wp=aAt.xyz+r*position.x*5.2+u*(position.y*13.5-1.1); gl_Position=f<.004?vec4(2.,2.,2.,0.):projectionMatrix*viewMatrix*vec4(wp,1.);`, /* glsl */ `
    float smx(float a, float b, float k){ float h=max(k-abs(a-b),0.)/k; return max(a,b)+h*h*k*.25; }
    vec4 tongue[6];
    /** 各股火舌的根部位置、相对高度与粗细，随时间此起彼伏 */
    void ignite(float t){
      for(int i=0;i<6;i++){ float f=float(i), s=at.w*3.1+f*17.7; float a=f*1.2566+at.w+.7*sin(t*.43+s), n=vnoise(vec2(t*(.9+.17*f),s)), g=vnoise(vec2(t*2.7,s+40.));
        tongue[i]=i==0?vec4(.15*sin(t*1.3+s),.15*cos(t*1.1+s),.82+.20*n,1.02):vec4(cos(a)*.98,sin(a)*.98,.24+.56*n*n+.12*g,.58+.18*g); } }
    /** x 为火焰浓度，y 为温度 */
    vec2 flame(vec3 p, float t, float H){
      float h=p.y/H; if(h<-.16||h>1.22) return vec2(0); float hp=max(h,0.);
      float gust=.7+.6*vnoise(vec2(t*.7,at.w)); vec2 w=uWind*gust*(p.y*p.y*.026+p.y*.05)*step(0.,p.y); p.xz-=w;
      float up=t*(2.6+.9*k);
      vec3 a=vec3(p.x*.55,p.y*.34-up*.34,p.z*.55)+at.w; vec2 sw=vec2(vnoise3(a),vnoise3(a+17.))-.5; p.xz+=sw*(.45+3.0*hp);
      vec3 b=vec3(p.x*1.15,p.y*.50-up*.66,p.z*1.15)+at.w*1.7; float n1=vnoise3(b); p.xz+=(vec2(n1,vnoise3(b+31.))-.5)*(.30+.9*hp);
      vec3 b2=vec3(p.x*2.7,p.y*1.05-up*1.7,p.z*2.7)+at.w; float n2=vnoise3(b2), n3=vnoise3(b2*2.2+vec3(0,-up*.9,0));
      float d=-1.; for(int i=0;i<6;i++){ vec4 q=tongue[i]; float y=hp/q.z; vec2 c=q.xy*(1.-.72*smoothstep(0.,.75,h)); float R=q.w*(1.02-.18*h)*pow(max(1.-y,0.),.62)+.02; d=smx(d,(R-length(p.xz-c))/q.w-.55*max(y-1.,0.)*6.,.30); }
      d=mix(-1.,d,smoothstep(-.16,.03,h)); if(d<-.85) return vec2(0);
      float rg=1.-abs(2.*n2-1.), n=rg*.55+n3*.45; float e=d*1.05+(n-.55)*(.75+1.5*hp)-hp*.12; float den=smoothstep(.0,.38,e);
      return vec2(den,clamp(e*.95+.62*(n2-.5)+.20-.58*hp,0.,1.)); }
    void main(){
      vec3 ro=uCam-at.xyz, rd=normalize(wp-uCam); float H=mix(1.6,9.8,smoothstep(0.,1.,k))*(.95+.07*sin(uTime*2.3+at.w));
      // 与竖直圆柱求交，圆心随风偏移
      vec2 c=uWind*1.0; vec2 oc=ro.xz-c; float A=dot(rd.xz,rd.xz), B=dot(oc,rd.xz), D=B*B-A*(dot(oc,oc)-10.); if(D<=0.) discard; D=sqrt(D);
      float t0=max((-B-D)/A,.05), t1=(-B+D)/A; float ya=(-1.0-ro.y)/rd.y, yb=(H*1.2-ro.y)/rd.y; t0=max(t0,min(ya,yb)); t1=min(t1,max(ya,yb)); if(t1<=t0) discard;
      ignite(uTime); const int N=54; float dt=(t1-t0)/float(N); float j=hash12(gl_FragCoord.xy+fract(uTime*3.7)*61.);
      vec3 col=vec3(0); float T=1.;
      for(int i=0;i<N;i++){ vec3 p=ro+rd*(t0+(float(i)+j)*dt); vec2 f=flame(p,uTime,H); if(f.x<=.002) continue;
        float tc=f.y; vec3 e=mix(vec3(.55,.035,.002),vec3(1.05,.20,.016),smoothstep(.05,.38,tc)); e=mix(e,vec3(1.75,.70,.10),smoothstep(.32,.72,tc)); e=mix(e,vec3(2.5,1.45,.42),smoothstep(.72,1.,tc));
        float ab=1.-exp(-f.x*(1.15-.35*tc)*dt); col+=T*ab*e; T*=1.-ab; if(T<.03) break; }
      float a=1.-T; if(a<.003) discard; float air=airT(wp); o=vec4(col*uGlow*mix(.5,1.,k)*air,a*.82*air); }`, 40, 1.35)
}

/** 小火：xyz 为火口，w 为高度；w 取负时为常燃的灯苗 */
function torches(list: [V3, number][]): Mesh {
  const a = new Float32Array(list.flatMap(([p, h]) => [...p, h]))
  return make('pagoda-torch', a, /* glsl */ `
    float h=abs(aAt.w); float on=aAt.w<0.?1.:uBrazier; on*=1.-smoothstep(.0,.3,uCrack)*step(0.,aAt.w)*step(aAt.y,299.); vec3 d=uCam-aAt.xyz; float D=length(d); vec3 r=normalize(vec3(d.z,0.,-d.x)+vec3(1e-4,0,0)); vec3 u=normalize(cross(normalize(d),r)); if(u.y<0.) u=-u; u=normalize(mix(vec3(0,1,0),u,.5));
    float px=2.*D/(projectionMatrix[1][1]*uRes.y), s=max(h,px*3.4); k=on*pow(h/s,1.25); wp=aAt.xyz+r*position.x*s*.42+u*(position.y*1.12-.10)*s+vec3(uWind.x,0,uWind.y)*position.y*position.y*s*.16;
    gl_Position=on<.004||D<.05?vec4(2.,2.,2.,0.):projectionMatrix*viewMatrix*vec4(wp,1.);`, /* glsl */ `
    void main(){ float sd=dot(at.xyz,vec3(1.7,.3,2.9)), h=abs(at.w), t=uTime*(h<.4?1.6:1.1), y=q.y, x=q.x; float fr=h<.4?.6:1.;
      x+=(vnoise(vec2(x*1.3+sd,y*2.2-t*2.4))-.5)*y*1.5*fr+(vnoise(vec2(x*3.4+sd,y*5.-t*4.6))-.5)*y*.7*fr; float w=.62*pow(max(1.-y,0.),.72)*smoothstep(-.02,.20,y);
      float n=vnoise(vec2(x*4.+sd,y*4.2-t*4.))*.6+vnoise(vec2(x*9.,y*8.-t*7.))*.4; float d=1.-abs(x)/max(w,.01); float e=d+(n-.55)*(.5+1.5*y)*fr-y*.25; float den=smoothstep(.02,.45,e); if(den<.004) discard;
      vec3 c=mix(vec3(.9,.07,.006),vec3(1.,.27,.03),smoothstep(.1,.55,e)); c=mix(c,vec3(1.,.56,.17),smoothstep(.5,1.05,e+.12*(1.-y))); float air=airT(wp);
      o=vec4(c*den*(.55+1.75*smoothstep(.2,1.,e))*uGlow*k*air*(.88+.12*sin(uTime*13.+sd)), den*.55*k*air); }`, 41, 1.35)
}

/** 火星 */
function sparks(at: V3[]): Mesh {
  const n = 80, a = new Float32Array(at.flatMap((p, i) => Array.from({ length: n }, (_, k) => [...p, i * n + k]).flat()))
  return make('pagoda-spark', a, /* glsl */ `
    float s=aAt.w; vec3 h=vec3(hash11(s+.5),hash11(s*1.7+3.),hash11(s*2.9+7.)); float L=1.6+2.2*h.x, a=fract(uTime/L+h.y), cyc=floor(uTime/L+h.y); h=fract(h+vec3(hash11(cyc+s),hash11(cyc*3.+s),hash11(cyc*7.+s)));
    #define PATH(q) (vec3((h.x-.5)*2.4,0.,(h.z-.5)*2.4)*(.5+q)+vec3(uWind.x,0,uWind.y)*(q*q*9.)+vec3(sin(q*11.+s)*.6*q,1.2+q*(8.+7.*h.y)-q*q*3.,cos(q*9.+s*2.)*.6*q))
    vec3 p=aAt.xyz+PATH(a), p2=aAt.xyz+PATH((a+.012)); vec3 v=normalize(p2-p), e=normalize(uCam-p), r=normalize(cross(v,e)); float D=length(uCam-p), px=2.*D/(projectionMatrix[1][1]*uRes.y), z=max(.018+.02*h.z,px*.7);
    k=uFire*(1.-a)*smoothstep(0.,.06,a)*min(1.,(.03/z))*(.6+.4*sin(uTime*30.+s)); wp=p+r*position.x*z+v*(position.y-.5)*z*7.; gl_Position=k<.01?vec4(2.,2.,2.,0.):projectionMatrix*viewMatrix*vec4(wp,1.);`, /* glsl */ `
    void main(){ float d=1.-length(vec2(q.x,(q.y-.5)*2.)); if(d<=0.) discard; o=vec4(vec3(1.,.36,.07)*d*k*5.*uGlow*airT(wp),0.); }`, 42, 2)
}

/** 烟柱：由下至上变大变淡的烟团 */
function smoke(at: V3[]): Mesh {
  const n = 16, a = new Float32Array(at.flatMap((p, i) => Array.from({ length: n }, (_, k) => [...p, i * 31 + k]).flat()))
  const m = make('pagoda-smoke', a, /* glsl */ `
    float s=mod(aAt.w,31.), id=aAt.w; float a=fract(uTime*.052+s/${n}.+.03*hash11(id)); vec3 p=aAt.xyz+vec3(0,4.6+a*27.,0)+vec3(uWind.x,0,uWind.y)*(a*a*24.+a*5.)+vec3(sin(id*4.+uTime*.3),0,cos(id*2.3+uTime*.27))*(.3+a*2.2); float z=1.5+a*7.5;
    vec3 e=normalize(uCam-p), r=normalize(cross(vec3(0,1,0),e)), u=cross(e,r); k=a; wp=p+r*position.x*z+u*(position.y*2.-1.)*z; gl_Position=uFire<.02?vec4(2.,2.,2.,0.):projectionMatrix*viewMatrix*vec4(wp,1.);`, /* glsl */ `
    void main(){ vec2 c=vec2(q.x,q.y*2.-1.); float r=length(c); float n=fbm(c*1.5+at.w*3.7+vec2(0.,-uTime*.18))+.35*(fbm(c*4.2-at.w+vec2(uTime*.1,-uTime*.4))-.5); float d=smoothstep(1.,.15,r+(n-.5)*1.25); float near=smoothstep(1.5,7.,length(wp-uCam));
      float al=d*.42*smoothstep(0.,.12,k)*pow(1.-k,1.35)*uFire*near; if(al<.003) discard; vec3 amb=(uAmb[2]*.6+uAmb[0]*.25+uAmb[4]*.25); vec3 col=vec3(.075,.068,.064)*(amb*2.1+uSunCol[0]*.10*(.4+.6*n))+vec3(1.,.30,.06)*.55*exp(-k*9.)*n; float air=airT(wp); o=vec4(col*al*air,al*air); }`, 39)
  return m
}

export function buildFire(mouths: V3[], small: [V3, number][]): Mesh[] {
  return [smoke(mouths), pyres(mouths), torches(small), sparks(mouths)]
}

/** 火焰亮度随画面曝光折算：白昼足以压过天光，夜里又不至于烧成一片白 */
export function fireGlow(torch: number): void {
  const a = G.uAmb.value[2], l = a.x * 0.3 + a.y * 0.59 + a.z * 0.11
  S.uGlow.value = Math.min(6, Math.max(0.35, (l * 1.9 + 0.05 + torch * 0.25) * 4.2))
}

/** 写入共享点光源：0–3 为四鼎，4–7 为塔顶火炬 */
export function fireLights(t: number, mouths: V3[], torchAt: V3[], fire: number, torch: number): void {
  for (let i = 0; i < 4; i++) {
    const m = mouths[i], f = 0.86 + 0.09 * Math.sin(t * 7.3 + i * 2) + 0.07 * Math.sin(t * 12.7 + i * 5) + 0.05 * Math.sin(t * 23.1 + i), e = 0.02 + fire
    G.uLight.value[i].set(m[0] + Math.sin(t * 5.1 + i) * 0.18, m[1] + 0.7 + 2.2 * fire + Math.sin(t * 6.3 + i * 3) * 0.2, m[2] + Math.cos(t * 4.7 + i) * 0.18, 20 + 45 * fire)
    G.uLightCol.value[i].setRGB(1, 0.40, 0.115).multiplyScalar(e * f * 42)
    const p = torchAt[i], q = 0.85 + 0.1 * Math.sin(t * 9.1 + i * 4) + 0.08 * Math.sin(t * 15.3 + i)
    G.uLight.value[4 + i].set(p[0], p[1] + 0.75, p[2], 36)
    G.uLightCol.value[4 + i].setRGB(1, 0.43, 0.13).multiplyScalar(torch * q * 15)
  }
}
