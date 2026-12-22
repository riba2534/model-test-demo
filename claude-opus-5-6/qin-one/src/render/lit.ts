import { DoubleSide, FrontSide, GLSL3, ShaderMaterial, type IUniform, type Side } from 'three'
import { G, MAX_LIGHTS, MAX_SUNS, NOISE } from './shared.ts'

/** 天光查找表的方向映射：x 为方位角，y 为仰角（地平线附近加密） */
export const SKY_LUT_MAP = /* glsl */ `
vec2 skyLutUv(vec3 d){ float el=asin(clamp(d.y,-1.,1.))/1.5707963; return vec2(atan(d.x,-d.z)/6.2831853+.5, .5+.5*sign(el)*sqrt(abs(el))); }
vec3 skyLutDir(vec2 uv){ float t=uv.y*2.-1.; float el=sign(t)*t*t*1.5707963; float az=(uv.x-.5)*6.2831853; return vec3(sin(az)*cos(el),sin(el),-cos(az)*cos(el)); }
`

/** 声明 G 里供光照使用的全局 uniform，拼在 LIGHTING 之前 */
export const COMMON_UNIFORMS = /* glsl */ `
uniform float uTime; uniform vec3 uCam;
uniform vec3 uSunDir[${MAX_SUNS}]; uniform vec3 uSunCol[${MAX_SUNS}]; uniform vec3 uAmb[6];
uniform sampler2D uSkyLut; uniform vec4 uAir; uniform vec3 uDust;
uniform highp sampler2DShadow uShadowMap; uniform mat4 uShadowMat[3]; uniform vec3 uShadowTexel; uniform float uShadowOn;
uniform vec4 uLight[${MAX_LIGHTS}]; uniform vec3 uLightCol[${MAX_LIGHTS}]; uniform float uTorch; uniform vec2 uWind; uniform vec2 uRes;
`

/** 光照与空气透视。任何自定义着色器都可以拼入本段（片元阶段） */
export const LIGHTING = /* glsl */ `
/** skin 为皮下散射的程度，fuzz 为布面绒毛的程度，均为 0–1 */
struct Surf { vec3 albedo; float rough; float metal; vec3 N; float ao; vec3 emissive; float trans; float sunVis; float skin; float fuzz; };
${SKY_LUT_MAP}
vec3 skyLut(vec3 d){ return texture(uSkyLut, skyLutUv(d)).rgb; }
vec3 ambientCube(vec3 n){ vec3 q=n*n; return q.x*(n.x>0.?uAmb[0]:uAmb[1])+q.y*(n.y>0.?uAmb[2]:uAmb[3])+q.z*(n.z>0.?uAmb[4]:uAmb[5]); }

/** 沿视线的空气光学厚度（指数尘层的解析积分） */
float airDepth(vec3 a, vec3 b){ vec3 d=b-a; float L=length(d), H=uAir.y, k=d.y/H; float e0=exp(-max(a.y,0.)/H);
  float f=abs(k)<1e-3?1.:(1.-exp(-k))/k; return uAir.x*uAir.w*L*e0*f; }
vec3 airLight(vec3 dir){ vec3 h=normalize(vec3(dir.x,max(dir.y,.015),dir.z)); vec3 c=skyLut(h);
  float m=0.; vec3 sun=vec3(0); for(int i=0;i<${MAX_SUNS};i++){ m=max(dot(dir,uSunDir[i]),0.); sun+=uSunCol[i]*(.055*pow(m,6.)+.02); }
  float dusk=dot(sun,vec3(.33)); return mix(c, uDust*(dot(c,vec3(.33))*1.15)+uDust*sun, uAir.z); }
vec3 applyAir(vec3 c, vec3 P){ float t=exp(-airDepth(uCam,P)); return mix(airLight(normalize(P-uCam)), c, t); }

float shadowTap(vec3 q, int c){ return texture(uShadowMap, vec3((q.x+float(c))/3., q.y, q.z)); }
float sunShadow(vec3 P, vec3 N){
  if(uShadowOn<.5) return 1.;
  float ndl=clamp(dot(N,uSunDir[0]),0.,1.);
  for(int c=0;c<3;c++){
    float tx=uShadowTexel[c];
    vec3 q=(uShadowMat[c]*vec4(P+N*tx*(1.2+2.2*(1.-ndl)),1.)).xyz;
    vec3 m=min(q,1.-q);
    if(min(m.x,m.y)>.004 && m.z>0.){
      vec2 t=vec2(1./3.,1.)/vec2(textureSize(uShadowMap,0))*vec2(3.,1.);
      float a=6.2831853*fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
      mat2 r=mat2(cos(a),sin(a),-sin(a),cos(a)); float s=0.;
      vec2 o[6]=vec2[6](vec2(.0,.0),vec2(.9,.3),vec2(-.6,.8),vec2(-.7,-.7),vec2(.3,-1.),vec2(1.5,-.4));
      float w=c==0?1.7:1.25;
      for(int i=0;i<6;i++) s+=shadowTap(vec3(q.xy+r*o[i]*w*t,q.z),c);
      s/=6.;
      float edge=c==2?smoothstep(.004,.08,min(m.x,m.y)):1.;
      return mix(1.,s,edge);
    }
  }
  return 1.;
}

float ggx(float nh,float a){ float a2=a*a, d=nh*nh*(a2-1.)+1.; return a2/(3.14159*d*d); }
vec3 brdf(Surf s, vec3 V, vec3 L, vec3 E){
  float nl=dot(s.N,L), nv=max(dot(s.N,V),.03);
  vec3 F0=mix(vec3(.04),s.albedo,s.metal), dif=s.albedo*(1.-s.metal)/3.14159;
  vec3 o=vec3(0);
  if(nl>0.){ vec3 H=normalize(L+V); float nh=max(dot(s.N,H),0.),vh=max(dot(V,H),0.),a=max(s.rough*s.rough,.02),k=a*.5+.01;
    vec3 F=F0+(1.-F0)*pow(1.-vh,5.); float G1=nl/(nl*(1.-k)+k)*nv/(nv*(1.-k)+k);
    o+=(dif*(1.-F)+F*ggx(nh,a)*G1/(4.*nl*nv+.02))*nl*E; }
  if(s.trans>0.) o+=dif*s.trans*max(-nl,0.)*E*vec3(1.05,.98,.88);
  return o;
}
/** 方阵火炬：每 32 个站位一支，按最近四支解析求和，与火炬模型的位置一致 */
vec3 torchField(vec3 P, vec3 N){
  if(uTorch<=0.) return vec3(0);
  const float G=31.25; vec2 g=vec2(P.x, -460.-P.z)/G; if(g.x<-96.||g.x>96.||g.y<0.||g.y>192.) return vec3(0);
  vec2 b=floor(g-.5)+.5; float s=0.;
  for(int j=0;j<2;j++) for(int i=0;i<2;i++){ vec2 c=b+vec2(i,j); vec3 L=vec3(c.x*G,3.2,-460.-c.y*G)-P; float d2=dot(L,L);
    float fl=.8+.2*sin(uTime*9.+hash12(c)*40.)*sin(uTime*5.3+hash12(c+3.)*40.); s+=fl*max(dot(N,L)/sqrt(d2)*.75+.25,0.)/(d2+6.); }
  return vec3(1.,.42,.13)*s*uTorch*46.;
}
vec3 shade(Surf s, vec3 P){
  vec3 V=normalize(uCam-P), c=s.emissive;
  float vis=s.sunVis*sunShadow(P,s.N);
  c+=brdf(s,V,uSunDir[0],uSunCol[0]*vis);
  for(int i=1;i<${MAX_SUNS};i++) c+=brdf(s,V,uSunDir[i],uSunCol[i]*s.sunVis);
  for(int i=0;i<${MAX_LIGHTS};i++){ vec3 L=uLight[i].xyz-P; float d2=dot(L,L), r=uLight[i].w; if(d2<r*r){ float w=1.-d2/(r*r); c+=brdf(s,V,L/sqrt(d2),uLightCol[i]*w*w/(d2*.08+1.)); } }
  vec3 F0=mix(vec3(.04),s.albedo,s.metal); float nv=max(dot(s.N,V),0.);
  vec3 F=F0+(max(vec3(1.-s.rough),F0)-F0)*pow(1.-nv,5.);
  vec3 R=reflect(-V,s.N); vec3 env=mix(skyLut(normalize(vec3(R.x,max(R.y,.03),R.z)))*smoothstep(-.35,.15,R.y)+uAmb[3]*(1.-smoothstep(-.35,.15,R.y)), ambientCube(R), smoothstep(.15,.65,s.rough));
  vec3 amb=ambientCube(s.N)+torchField(P,s.N)/3.14159;
  c+=(s.albedo*(1.-s.metal)*(1.-F)*amb + F*env*mix(1.,.55,s.rough))*s.ao;
  return c;
}
`

interface SurfaceSpec {
  name: string
  uniforms?: Record<string, IUniform>
  defines?: Record<string, string | number>
  /** 顶点阶段的全局声明：attribute、函数。可以用 VARY 声明与片元共享的插值量，例如 `VARY vec2 vUv;` 需写在 varyings 里 */
  vertexHead?: string
  /** 顶点主体。可改写世界坐标 `P` 与世界法线 `N`；静止坐标为 `position`、`normal` */
  vertex?: string
  /** 顶点与片元共用的插值量声明，写成 `VARY vec2 vUv;` */
  varyings?: string
  fragmentHead?: string
  /** 填写 `Surf s`：albedo（线性）、rough、metal、N、ao、emissive、trans（布料透光）、sunVis。可用 `P`（世界坐标）与内建噪声 */
  surface: string
  side?: Side
  /** 投影材质里需要丢弃片元时填写，例如旗面镂空；同一段也会拼到主材质前 */
  cutout?: string
}

export interface LitMaterial extends ShaderMaterial { depth: ShaderMaterial }

/** 建立受统一光照、阴影与空气透视影响的材质，附带同一套顶点变形的投影材质 */
export function surfaceMaterial(spec: SurfaceSpec): LitMaterial {
  const vary = spec.varyings ?? ''
  const vertexShader = /* glsl */ `
${COMMON_UNIFORMS}
${NOISE}
#define VARY out
${vary}
out vec3 vP; out vec3 vN; out vec3 vO;
${spec.vertexHead ?? ''}
void main(){
  mat4 M=modelMatrix;
  #ifdef USE_INSTANCING
  M=modelMatrix*instanceMatrix;
  #endif
  vec3 P=(M*vec4(position,1.)).xyz; vec3 N=normalize(mat3(M)*normal);
  ${spec.vertex ?? ''}
  vP=P; vN=N; vO=P-uCam; gl_Position=projectionMatrix*viewMatrix*vec4(P,1.);
}`
  const head = /* glsl */ `
precision highp float; precision highp int; precision highp sampler2D;
${COMMON_UNIFORMS}
${NOISE}
#define VARY in
${vary}
in vec3 vP; in vec3 vN; in vec3 vO; // vO 为相对镜头的坐标，求导一律用它：阵地离原点数公里，世界坐标的精度只有四分之一毫米
`
  const uniforms = { ...G, ...(spec.uniforms ?? {}) }
  const material = new ShaderMaterial({
    name: spec.name, glslVersion: GLSL3, uniforms, defines: spec.defines ?? {}, side: spec.side ?? FrontSide,
    vertexShader,
    fragmentShader: /* glsl */ `
${head}
layout(location=0) out vec4 outColor;
${LIGHTING}
${spec.fragmentHead ?? ''}
void main(){
  vec3 P=vP; ${spec.cutout ?? ''}
  Surf s; s.albedo=vec3(.5); s.rough=.8; s.metal=0.; s.N=normalize(vN)*(gl_FrontFacing?1.:-1.); s.ao=1.; s.emissive=vec3(0); s.trans=0.; s.sunVis=1.; s.skin=0.; s.fuzz=0.;
  ${spec.surface}
  outColor=vec4(applyAir(shade(s,P),P),1.);
}`,
  }) as LitMaterial
  material.depth = new ShaderMaterial({
    name: spec.name + '-depth', glslVersion: GLSL3, uniforms, defines: { ...(spec.defines ?? {}), DEPTH_PASS: 1 }, side: DoubleSide,
    vertexShader, colorWrite: false,
    fragmentShader: /* glsl */ `
${head}
layout(location=0) out vec4 outColor;
${spec.cutout ? (spec.fragmentHead ?? '') : ''}
void main(){ vec3 P=vP; ${spec.cutout ?? ''} outColor=vec4(1.); }`,
  })
  return material
}

/** 法线扰动：由高度函数的屏幕空间导数得到，适合程序化凹凸 */
export const BUMP = /* glsl */ `
vec3 bump(vec3 N, vec3 P, float h, float k){ vec3 dx=dFdx(vO),dy=dFdy(vO); float hx=dFdx(h),hy=dFdy(h); vec3 r1=cross(dy,N),r2=cross(N,dx); float d=dot(dx,r1);
  vec3 g=sign(d)*(hx*r1+hy*r2); return normalize(max(abs(d),1e-9)*N-k*g); }
`
