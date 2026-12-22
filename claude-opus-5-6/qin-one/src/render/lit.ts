import { DoubleSide, FrontSide, GLSL3, ShaderMaterial, type IUniform, type Side } from 'three'
import { CASCADES, G, MAX_LIGHTS, MAX_SUNS, NOISE } from './shared.ts'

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
uniform highp sampler2DShadow uShadowMap; uniform highp sampler2D uShadowRaw; uniform mat4 uShadowMat[${CASCADES}]; uniform vec4 uShadowTexel, uShadowSpan; uniform float uShadowOn, uShadowSoft, uFrame;
uniform vec4 uLight[${MAX_LIGHTS}]; uniform vec3 uLightCol[${MAX_LIGHTS}]; uniform float uTorch; uniform vec2 uWind; uniform vec2 uRes;
`

/** 光照与空气透视。任何自定义着色器都可以拼入本段（片元阶段） */
export const LIGHTING = /* glsl */ `
/** G 为几何法线，N 可带凹凸；skin 为皮下散射的程度，fuzz 为布面绒毛的程度，均为 0–1 */
struct Surf { vec3 albedo; float rough; float metal; vec3 N; float ao; vec3 emissive; float trans; float sunVis; float skin; float fuzz; vec3 G; };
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

// 深度图没有多级渐远，指明取第 0 级：循环里不必求导，Windows 上的编译器就不会把整个循环展开
float shadowTap(vec2 uv, int c, float z){ return textureLod(uShadowMap, vec3((clamp(uv,.0012,.9988)+vec2(c&1,c>>1))*.5, z), 0.); }
/** 圆盘上均匀铺开的第 i 个采样点，首个在圆心 */
vec2 vogel(int i, float n, float a){ float t=a+float(i)*2.39996; return vec2(cos(t),sin(t))*sqrt(float(i)/n); }
/** 日影。N 为几何法线；reach 把受影点朝太阳推出一段：皮肤透光，薄布不被自己的褶皱挡住。blur 为半影的最小宽度（米），皮下散射会把影缘晕开。其余按遮挡物的远近放宽 */
float sunShadow(vec3 P, vec3 N, float reach, float blur){
  if(uShadowOn<.5) return 1.;
  vec3 S=uSunDir[0], X=normalize(cross(abs(S.y)>.98?vec3(0.,0.,1.):vec3(0.,1.,0.),S)), Y=cross(S,X);
  float nl=dot(N,S); if(nl<0.&&blur<=0.){ N=-N; nl=-nl; } // 薄布背光时从向阳的那一面算起
  // 受影面本身的斜率：采样点挪开多少，比较深度就跟着变多少，宽半影也不会自己遮自己
  vec2 slope=blur>0.?vec2(0.):-vec2(dot(N,X),dot(N,Y))/max(nl,.1);
  float n=dither(gl_FragCoord.xy,uFrame), a=6.2831853*n;
  for(int c=0;c<${CASCADES};c++){
    float tx=uShadowTexel[c], span=uShadowSpan[c], side=1./(tx*float(textureSize(uShadowMap,0).x>>1));
    vec3 q=(uShadowMat[c]*vec4(P+N*tx*(1.1+1.6*(1.-max(nl,0.)))+S*reach,1.)).xyz; float e=min(min(q.x,1.-q.x),min(q.y,1.-q.y));
    // 级联交界处按噪声择一，过渡没有接缝
    if(e<=(c==${CASCADES - 1}?.004:.012+.05*n)||q.z<=0.||q.z>=1.) continue;
    float r=tx*(c==0?1.4:1.25), s=0.;
    if(uShadowSoft>0.&&c<2){
      float R=max(uShadowSoft*(c==0?12.:18.),tx*2.5), up=0., k=0.;
      for(int i=0;i<6;i++){ vec2 d=vogel(i,5.5,a)*R; float z=q.z+dot(d,slope)*span, h=(textureLod(uShadowRaw,(clamp(q.xy+d*side,.0012,.9988)+vec2(c&1,c>>1))*.5,0.).r-(span>0.?z:1.-z))/abs(span); if(h>.004){ up+=h; k++; } }
      if(k<.5) return 1.;
      r=clamp(uShadowSoft*up/k,tx*.95,R);
    }
    r=max(r,blur);
    int m=c<2?9:6; float w=float(m)-.5;
    for(int i=0;i<m;i++){ vec2 d=vogel(i,w,a+1.7)*r; s+=shadowTap(q.xy+d*side,c,q.z+dot(d,slope)*span); }
    s/=float(m);
    return c==${CASCADES - 1}?mix(1.,s,smoothstep(.004,.08,e)):s;
  }
  return 1.;
}

float ggx(float nh,float a){ float a2=a*a, d=nh*nh*(a2-1.)+1.; return a2/(3.14159*d*d); }
/** 绒面的反光色：比布色浅，略带布色 */
vec3 nap(vec3 c){ return mix(sqrt(c),vec3(sqrt(dot(c,vec3(.33)))),.35)*.6; }
vec3 brdf(Surf s, vec3 V, vec3 L, vec3 E){
  float nl=dot(s.N,L), nv=max(dot(s.N,V),.03);
  vec3 F0=mix(vec3(s.skin>0.?.028:.04),s.albedo,s.metal), dif=s.albedo*(1.-s.metal)/3.14159;
  vec3 o=vec3(0);
  if(s.skin>0.){
    // 红光在皮下走得最远：明暗交界按通道放软，细小的凹凸对红光也最不明显
    vec3 w=s.skin*vec3(.25,.11,.065); float g=dot(s.G,L); vec3 d=clamp((mix(vec3(nl),vec3(g),s.skin*vec3(.75,.4,.25))+w)/(1.+w),0.,1.);
    o+=dif*pow(d,1.+w*1.6)*E;
  }
  if(nl>0.){ vec3 H=normalize(L+V); float nh=max(dot(s.N,H),0.),vh=max(dot(V,H),0.),a=max(s.rough*s.rough,.02),k=a*.5+.01;
    vec3 F=F0+(1.-F0)*pow(1.-vh,5.); float G1=nl/(nl*(1.-k)+k)*nv/(nv*(1.-k)+k);
    float D=s.skin>0.?mix(ggx(nh,a),mix(ggx(nh,min(a*1.7,1.)),ggx(nh,a*.45),.22),s.skin):ggx(nh,a);
    o+=((s.skin>0.?vec3(0):dif*(1.-F))+F*D*G1/(4.*nl*nv+.02)*(1.-.8*s.fuzz))*nl*E;
    // 绒毛在掠射角散光（Charlie 分布）
    if(s.fuzz>0.) o+=nap(s.albedo)*s.fuzz*(.637*pow(max(1.-nh*nh,0.),1.)/(4.*(nl+nv-nl*nv)))*nl*E;
  }
  // 染得越深透光越少，黑旗逆光时仍是黑的
  if(s.trans>0.) o+=dif*s.trans*min(1.,.2+2.*dot(s.albedo,vec3(.33)))*max(-nl,0.)*E*vec3(1.05,.98,.88);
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
/** 浅色表面的缝隙里光会多次反弹，不至于发黑，且染上自身的颜色 */
vec3 cavity(float a, vec3 c){ return max(vec3(a),((a*(2.0404*c-.3324)+(.6417-4.7951*c))*a+(2.7552*c+.6903))*a); }
vec3 shade(Surf s, vec3 P){
  vec3 V=normalize(uCam-P), c=s.emissive;
  // 皮肤的明暗交界越过背光面一小段，头颈自身的厚度不算遮挡：按半径八厘米的球折算要让开多远
  float g=dot(s.G,uSunDir[0]), vis=g>0.||s.trans>0.||s.skin>0.?s.sunVis:0.; if(vis>0.) vis*=sunShadow(P,s.G,s.skin*(.008+.2*max(.08-g,0.))+s.trans*.035,s.skin*.009);
  // 皮肤的影缘泛红
  vec3 sun=uSunCol[0]*(s.skin>0.?mix(vec3(vis),vec3(sqrt(vis),vis,vis*vis),.2*s.skin):vec3(vis));
  c+=brdf(s,V,uSunDir[0],sun);
  // 平日只有一颗太阳，另两颗亮度为零
  for(int i=1;i<${MAX_SUNS};i++) if(uSunCol[i].r+uSunCol[i].g>0.) c+=brdf(s,V,uSunDir[i],uSunCol[i]*s.sunVis);
  for(int i=0;i<${MAX_LIGHTS};i++){ vec3 L=uLight[i].xyz-P; float d2=dot(L,L), r=uLight[i].w; if(d2<r*r){ float w=1.-d2/(r*r); c+=brdf(s,V,L/sqrt(d2),uLightCol[i]*w*w/(d2*.08+1.)); } }
  vec3 F0=mix(vec3(.04),s.albedo,s.metal); float nv=max(dot(s.N,V),0.);
  vec3 F=F0+(max(vec3(1.-s.rough),F0)-F0)*pow(1.-nv,5.);
  vec3 R=reflect(-V,s.N); vec3 env=mix(skyLut(normalize(vec3(R.x,max(R.y,.03),R.z)))*smoothstep(-.35,.15,R.y)+uAmb[3]*(1.-smoothstep(-.35,.15,R.y)), ambientCube(R), smoothstep(.15,.65,s.rough));
  vec3 torch=torchField(P,s.N)/3.14159, dif=s.albedo*(1.-s.metal), amb=ambientCube(s.N)+torch;
  // 被挡住的那部分天空换成周围黄土与人群的反光；凹处的高光一并压暗
  float so=clamp(pow(nv+s.ao,exp2(-16.*s.rough-1.))-1.+s.ao,0.,1.);
  vec3 fill=mix(uAmb[3],vec3(dot(uAmb[3],vec3(.3,.6,.1))),.35);
  c+=dif*(1.-F)*(amb*cavity(s.ao,s.albedo)+fill*.55*(1.-s.ao)) + F*env*(mix(1.,.55,s.rough)*so*(1.-.7*s.fuzz));
  if(s.fuzz>0.) c+=nap(s.albedo)*amb*(s.fuzz*s.ao*.6*pow(1.-nv,3.));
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
  /** 填写 `Surf s`：albedo（线性）、rough、metal、N、ao、emissive、trans（布料透光）、sunVis、skin、fuzz。可用 `P`（世界坐标）与内建噪声 */
  surface: string
  side?: Side
  /** 投影材质里需要丢弃片元时填写，例如旗面镂空；同一段也会拼到主材质前 */
  cutout?: string
}

export interface LitMaterial extends ShaderMaterial { depth: ShaderMaterial }

/**
 * 建立受统一光照、阴影与空气透视影响的材质，附带同一套顶点变形的投影材质。
 * 自身在快速移动的物体可给 defines 加上 FLUX：顶点阶段的表达式，0–1，越大跨帧累积时越少沿用历史，免得拖影。
 */
export function surfaceMaterial(spec: SurfaceSpec): LitMaterial {
  const vary = spec.varyings ?? ''
  const vertexShader = /* glsl */ `
${COMMON_UNIFORMS}
${NOISE}
#define VARY out
${vary}
out vec3 vP; out vec3 vN; out vec3 vO;
#ifdef FLUX
flat out float vFlux;
#endif
${spec.vertexHead ?? ''}
void main(){
  #ifdef FLUX
  vFlux=float(FLUX);
  #endif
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
#ifdef FLUX
flat in float vFlux;
#else
const float vFlux=0.;
#endif
${LIGHTING}
${spec.fragmentHead ?? ''}
void main(){
  vec3 P=vP; ${spec.cutout ?? ''}
  Surf s; s.albedo=vec3(.5); s.rough=.8; s.metal=0.; s.N=normalize(vN)*(gl_FrontFacing?1.:-1.); s.ao=1.; s.emissive=vec3(0); s.trans=0.; s.sunVis=1.; s.skin=0.; s.fuzz=0.; s.G=s.N;
  ${spec.surface}
  // 一个像素里法线变化越大，高光越散，细碎反光不再闪烁
  { vec3 u=dFdx(s.N), v=dFdy(s.N); s.rough=sqrt(sqrt(min(s.rough*s.rough*s.rough*s.rough+min(.5*(dot(u,u)+dot(v,v)),.16),1.))); }
  outColor=vec4(applyAir(shade(s,P),P),1.+vFlux);
}`,
  }) as LitMaterial
  material.depth = new ShaderMaterial({
    name: spec.name + '-depth', glslVersion: GLSL3, uniforms, defines: { ...(spec.defines ?? {}), DEPTH_PASS: 1 }, side: DoubleSide,
    vertexShader,
    fragmentShader: /* glsl */ `
${head}
layout(location=0) out vec4 outColor;
${spec.cutout ? (spec.fragmentHead ?? '') : ''}
void main(){ vec3 P=vP; ${spec.cutout ?? ''} outColor=vec4(uShadowSpan.x>0.?gl_FragCoord.z:1.-gl_FragCoord.z); }`,
  })
  return material
}

/** 法线扰动，用于程序化凹凸。relief 取高度沿屏幕两个方向的差分，较平滑；bump 直接取高度的屏幕导数 */
export const BUMP = /* glsl */ `
vec3 relief(vec3 N, float hx, float hy){ vec3 dx=dFdx(vO), dy=dFdy(vO), r1=cross(dy,N), r2=cross(N,dx); float d=dot(dx,r1); return normalize(max(abs(d),1e-12)*N-sign(d)*(hx*r1+hy*r2)); }
vec3 bump(vec3 N, vec3 P, float h, float k){ return relief(N,dFdx(h)*k,dFdy(h)*k); }
`
