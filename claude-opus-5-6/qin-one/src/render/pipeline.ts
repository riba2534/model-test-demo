import { DepthTexture, FloatType, GLSL3, HalfFloatType, LinearFilter, Matrix4, Mesh, NearestFilter, OrthographicCamera, PlaneGeometry, RGFormat, Scene, ShaderMaterial, Vector2, Vector3, Vector4, WebGLRenderTarget, type IUniform, type PerspectiveCamera, type Texture, type WebGLRenderer } from 'three'
import { G, NOISE } from './shared.ts'

export interface PipelineQuality { samples: number; ao: boolean; rays: boolean; dof: boolean; /** 跨帧抗锯齿 */ taa: boolean }

const VERT = 'out vec2 uvv; void main(){ uvv=uv; gl_Position=vec4(position.xy,0.,1.); }'
const QUAD = new PlaneGeometry(2, 2)

/** 全屏着色：片元阶段写 `o`，画面坐标为 `uvv` */
export class Pass {
  readonly mat: ShaderMaterial
  readonly mesh: Mesh
  private scene = new Scene()
  private cam = new OrthographicCamera(-1, 1, 1, -1, 0, 1)
  constructor(frag: string, uniforms: Record<string, IUniform>) {
    this.mat = new ShaderMaterial({ glslVersion: GLSL3, vertexShader: VERT, uniforms, depthTest: false, depthWrite: false,
      fragmentShader: `precision highp float; precision highp sampler2D; in vec2 uvv; layout(location=0) out vec4 o;\n${frag}` })
    this.mesh = new Mesh(QUAD, this.mat); this.scene.add(this.mesh)
  }
  render(r: WebGLRenderer, target: WebGLRenderTarget | null): void { r.setRenderTarget(target); r.render(this.scene, this.cam) }
}

const DEPTH = /* glsl */ `
uniform sampler2D tDepth; uniform vec4 uProj; // near, far, tan(fov/2)*aspect, tan(fov/2)
float viewZ(float d){
  #if REVERSED
  return uProj.x*uProj.y/(uProj.x+d*(uProj.y-uProj.x));
  #else
  float n=d*2.-1.; return 2.*uProj.x*uProj.y/(uProj.y+uProj.x-n*(uProj.y-uProj.x));
  #endif
}
float zAt(vec2 uv){ return viewZ(texture(tDepth,uv).x); }
vec3 posAt(vec2 uv){ float z=zAt(uv); return vec3((uv*2.-1.)*uProj.zw*z,-z); }
`

/** 上一帧同一处在画面的哪里。mv 为当前相机坐标到上一帧裁剪坐标的变换，jit 为本帧抖动（画面坐标） */
const REPROJECT = /* glsl */ `
uniform mat4 mv; uniform vec2 jit;
/** xy 为画面位移，z 为该点在上一帧的视距 */
vec3 motion(vec2 uv, float z){ vec2 q=uv-jit; vec4 c=mv*vec4((q*2.-1.)*uProj.zw*z,-z,1.); return vec3(c.xy/c.w*.5+.5-q,c.w); }
`
/** 抖动序列的长度 */
const STEPS = 16
const halton = (i: number, b: number): number => { let f = 1, r = 0; for (; i > 0; i = Math.floor(i / b)) { f /= b; r += f * (i % b) } return r }

/** 半浮点 HDR 主缓冲，多重采样；其后依次为环境光遮蔽、跨帧累积、日芒、景深、泛光与合成 */
export class Pipeline {
  exposure = 1
  /** 1 为全黑。每一幕都从黑场淡入，开场也是 */
  fade = 1
  /** 望远镜视野 0–1 */
  scope = 0
  /** 景深强度与焦距（米） */
  dof = 0
  focus = 10
  saturation = 1
  /** 白场闪光 */
  flash = 0
  quality: PipelineQuality
  scale = 1
  private hdr!: WebGLRenderTarget
  private post!: WebGLRenderTarget
  private half: WebGLRenderTarget[] = []
  private aoT: WebGLRenderTarget[] = []
  /** 遮蔽与画面的历史，两张轮换 */
  private aoPast: WebGLRenderTarget[] = []
  private past: WebGLRenderTarget[] = []
  private frame = 0
  /** 历史可用。切镜头、换尺寸或黑场之后从头累积 */
  private fresh = true
  private readonly lastVP = new Matrix4()
  private readonly lastPos = new Vector3()
  private readonly lastDir = new Vector3()
  private lastFov = 0
  private raysT: WebGLRenderTarget[] = []
  private down: WebGLRenderTarget[] = []
  private size = new Vector2()
  private readonly ao: Pass
  private readonly aoBlur: Pass
  private readonly aoHold: Pass
  private readonly taa: Pass
  private readonly raysMask: Pass
  private readonly raysBlur: Pass
  private readonly dofPass: Pass
  private readonly downPass: Pass
  private readonly upPass: Pass
  private readonly final: Pass
  private readonly proj = new Vector4()
  private readonly renderer: WebGLRenderer

  constructor(renderer: WebGLRenderer, quality: PipelineQuality) {
    this.renderer = renderer
    this.quality = quality
    const rev = `#define REVERSED ${renderer.capabilities.reversedDepthBuffer ? 1 : 0}\n`
    const P = { value: this.proj }, MV = { value: new Matrix4() }, J = { value: new Vector2() }, KEEP = { value: 0 }
    this.ao = new Pass(rev + DEPTH + NOISE + `uniform vec2 px; uniform float uFrame; void main(){ vec3 p=posAt(uvv); if(-p.z>1500.){ o=vec4(1.); return; }
      vec3 r=posAt(uvv+vec2(px.x,0.)),l=posAt(uvv-vec2(px.x,0.)),u=posAt(uvv+vec2(0.,px.y)),d=posAt(uvv-vec2(0.,px.y));
      vec3 dx=abs(r.z-p.z)<abs(l.z-p.z)?r-p:p-l, dy=abs(u.z-p.z)<abs(d.z-p.z)?u-p:p-d; vec3 n=normalize(cross(dx,dy));
      float R=clamp(-p.z*.05,.35,14.); float a=6.283*dither(gl_FragCoord.xy,uFrame); float s=0.;
      for(int i=0;i<12;i++){ float f=(float(i)+.5)/12.; float t=a+float(i)*2.4; vec2 q=uvv+vec2(cos(t),sin(t))*sqrt(f)*R/(-p.z)/uProj.zw*.5; vec3 v=posAt(q)-p; float L=length(v); s+=max(dot(n,v)/(L+1e-4)-.12,0.)*smoothstep(R*1.6,R*.3,L); }
      o=vec4(clamp(1.-s/12.*2.1,0.,1.)); }`, { tDepth: { value: null }, uProj: P, px: { value: new Vector2() }, uFrame: G.uFrame })
    this.aoBlur = new Pass(rev + DEPTH + `uniform sampler2D t; uniform vec2 dir; void main(){ float z=zAt(uvv),w=0.,s=0.; for(int i=-3;i<=3;i++){ vec2 q=uvv+dir*float(i); float k=exp(-abs(zAt(q)-z)/(z*.02+.05))*exp(-float(i*i)*.12); s+=texture(t,q).r*k; w+=k; } o=vec4(s/w); }`, { tDepth: { value: null }, uProj: P, t: { value: null }, dir: { value: new Vector2() } })
    this.aoHold = new Pass(rev + DEPTH + REPROJECT + `uniform sampler2D t,past; uniform float keep; void main(){ float z=zAt(uvv), a=texture(t,uvv).r; vec3 m=motion(uvv,z); vec2 q=uvv+m.xy; vec2 h=texture(past,q).rg;
      float ok=keep*step(abs(h.g/m.z-1.),.08)*step(max(abs(q.x-.5),abs(q.y-.5)),.5); o=vec4(mix(a,clamp(h.r,a-.2,a+.2),ok*.9),z,0.,1.); }`, { tDepth: { value: null }, uProj: P, mv: MV, jit: J, t: { value: null }, past: { value: null }, keep: KEEP })
    // 跨帧累积：按深度找回上一帧的同一处，历史色裁剪到邻域的均值与方差之内；视距对不上的（走开的人、飘过的旗）直接丢弃
    this.taa = new Pass(rev + DEPTH + REPROJECT + `layout(location=1) out vec4 info; uniform sampler2D t,past,pastInfo,tAo; uniform vec2 px; uniform float keep,exposure,aoOn;
      vec3 enc(vec3 c){ c=max(c,vec3(0))*exposure; c/=1.+max(c.r,max(c.g,c.b)); return vec3(dot(c,vec3(.25,.5,.25)),.5*(c.r-c.b),dot(c,vec3(-.25,.5,-.25))); }
      vec3 dec(vec3 y){ float k=y.x-y.z; vec3 c=clamp(vec3(k+y.y,y.x+y.z,k-y.y),0.,.998); return c/(1.-max(c.r,max(c.g,c.b)))/exposure; }
      /** 双三次取样，运动时不发糊 */
      vec3 cubic(vec2 uv){ vec2 s=uv/px, c=floor(s-.5)+.5, f=s-c, f2=f*f, f3=f2*f; vec2 w0=-.5*f3+f2-.5*f, w1=1.5*f3-2.5*f2+1., w2=-1.5*f3+2.*f2+.5*f, w3=.5*f3-.5*f2, w=w1+w2, a=(c-1.)*px, b=(c+w2/w)*px, d=(c+2.)*px;
        vec4 r=vec4(texture(past,b).rgb,1.)*w.x*w.y+vec4(texture(past,vec2(b.x,a.y)).rgb,1.)*w.x*w0.y+vec4(texture(past,vec2(a.x,b.y)).rgb,1.)*w0.x*w.y+vec4(texture(past,vec2(d.x,b.y)).rgb,1.)*w3.x*w.y+vec4(texture(past,vec2(b.x,d.y)).rgb,1.)*w.x*w3.y; return max(r.rgb/r.a,vec3(0)); }
      void main(){
        float ao=aoOn>.5?mix(1.,texture(tAo,uvv).r,.8):1., ws=0., best=REVERSED==1?-1.:2., hot=0.; vec3 m1=vec3(0), m2=vec3(0), cur=vec3(0); vec2 at=vec2(0);
        for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ vec2 i=vec2(x,y), q=uvv+i*px; vec4 r=texture(t,q); vec3 c=enc(r.rgb*ao); m1+=c; m2+=c*c; vec2 e=i-jit/px; float w=exp(-4.6*dot(e,e)); cur+=c*w; ws+=w; hot=max(hot,(r.a-1.)*w);
          float d=texture(tDepth,q).x; if(REVERSED==1?d>best:d<best){ best=d; at=i; } }
        cur/=ws; m1/=9.; vec3 sd=sqrt(max(m2/9.-m1*m1,vec3(0)));
        float z=viewZ(best); vec3 m=motion(uvv+at*px,z); vec2 q=uvv+m.xy; float age=0., a=1.; vec3 c=cur;
        if(keep>.5&&max(abs(q.x-.5),abs(q.y-.5))<.5){
          // 四邻里挑视距最接近的一个，容忍轮廓上一个像素的错位
          float near=1e9; for(int i=0;i<4;i++){ vec2 h=texture(pastInfo,q+(vec2(i&1,i>>1)-.5)*px*1.2).rg; float d=abs(h.x/m.z-1.); if(d<near){ near=d; age=h.y; } }
          // 容差只比该面本身的纵深变化略宽：马腿与它身后几步的地面也分得开
          vec2 c0=uvv+at*px; float l=zAt(c0-vec2(px.x,0.)), r=zAt(c0+vec2(px.x,0.)), d=zAt(c0-vec2(0.,px.y)), u=zAt(c0+vec2(0.,px.y)), lean=min(abs(l-z),abs(r-z))+min(abs(d-z),abs(u-z));
          if(near<min(.005+1.5*lean/z,.08)){
            vec3 h=enc(cubic(q)), box=sd*1.2+.0015, off=(h-m1)/box; float k=max(abs(off.x),max(abs(off.y),abs(off.z))); if(k>1.) h=m1+off/k*box;
            // 历史偏出邻域越远越不可信；火焰一类没有深度的东西多取当前帧
            age=mix(age,min(age,3.),smoothstep(1.2,3.5,k)); float lag=abs(cur.x-h.x)/max(max(cur.x,h.x),.15);
            a=max(1./(age+1.),mix(.055,.16,lag*lag)); a=max(a,max(.5*smoothstep(1.5,4.,k),clamp(hot,0.,.85))); c=mix(h,cur,a);
          } else { age=0.; c=mix(cur,m1,.75*(1.-min(hot*2.,1.))); } // 刚露出来的地方还没有历史，先用邻域均值，免得冒出碎点；自身在动的物体常落到这里，仍取当前帧
        }
        o=vec4(dec(c),1.); info=vec4(z,min(age+1.,24.),0.,1.); }`,
      { tDepth: { value: null }, uProj: P, mv: MV, jit: J, t: { value: null }, past: { value: null }, pastInfo: { value: null }, tAo: { value: null }, px: { value: new Vector2() }, keep: KEEP, exposure: { value: 1 }, aoOn: { value: 0 } })
    this.raysMask = new Pass(rev + DEPTH + `uniform sampler2D t; uniform vec3 sun; void main(){ float z=zAt(uvv); vec3 c=max(min(texture(t,uvv).rgb,vec3(30.))-2.4,vec3(0.)); vec2 a=(uvv-sun.xy)*vec2(uProj.z/uProj.w,1.); o=vec4(c*step(uProj.y*.6,z)*exp(-dot(a,a)*7.),1.); }`, { tDepth: { value: null }, uProj: P, t: { value: null }, sun: { value: new Vector3() } })
    this.raysBlur = new Pass(`uniform sampler2D t; uniform vec3 sun; uniform float k; void main(){ vec2 d=(sun.xy-uvv)*k/12.; vec3 s=vec3(0); float w=0.,g=1.; float j=.5; for(int i=0;i<12;i++){ s+=texture(t,uvv+d*(float(i)+j)).rgb*g; w+=g; g*=.94; } o=vec4(s/w,1.); }`, { t: { value: null }, sun: { value: new Vector3() }, k: { value: 1 } })
    this.dofPass = new Pass(rev + DEPTH + `uniform sampler2D t; uniform vec2 px; uniform float focus,amount; float coc(float z){ return clamp(abs(z-focus)/z*amount,0.,1.)*sign(z-focus); }
      void main(){ float z=zAt(uvv); float c0=coc(z); vec3 s=texture(t,uvv).rgb; float w=1.; float R=14.; float a=6.283*fract(52.98*fract(dot(gl_FragCoord.xy,vec2(.0671,.00584))));
      for(int i=0;i<28;i++){ float f=sqrt((float(i)+.5)/28.); float t2=a+float(i)*2.39996; vec2 q=uvv+vec2(cos(t2),sin(t2))*f*R*px; float zq=zAt(q), cq=coc(zq); float m=zq>z?min(abs(cq),abs(c0)):abs(cq); float k=smoothstep(f-.12,f+.06,m); vec3 c=texture(t,q).rgb; s+=min(c,vec3(24.))*k; w+=k; } o=vec4(s/w,1.); }`,
      { tDepth: { value: null }, uProj: P, t: { value: null }, px: { value: new Vector2() }, focus: { value: 10 }, amount: { value: 0 } })
    this.downPass = new Pass(`uniform sampler2D t; uniform vec2 px; uniform float first; vec3 S(vec2 q){ vec3 c=texture(t,uvv+q*px).rgb; return first>.5? c/(1.+max(c.r,max(c.g,c.b))*.08):c; }
      void main(){ vec3 a=S(vec2(-1,-1))+S(vec2(1,-1))+S(vec2(-1,1))+S(vec2(1,1)); vec3 b=S(vec2(-2,-2))+S(vec2(2,-2))+S(vec2(-2,2))+S(vec2(2,2)); vec3 c=S(vec2(0,-2))+S(vec2(0,2))+S(vec2(-2,0))+S(vec2(2,0)); o=vec4(a*.125+b*.03125+c*.0625+S(vec2(0))*.125,1.); }`, { t: { value: null }, px: { value: new Vector2() }, first: { value: 0 } })
    this.upPass = new Pass(`uniform sampler2D t,b; uniform vec2 px; uniform float k; void main(){ vec3 s=texture(t,uvv).rgb*4.; s+=(texture(t,uvv+px*vec2(1,0)).rgb+texture(t,uvv-px*vec2(1,0)).rgb+texture(t,uvv+px*vec2(0,1)).rgb+texture(t,uvv-px*vec2(0,1)).rgb)*2.; s+=texture(t,uvv+px).rgb+texture(t,uvv-px).rgb+texture(t,uvv+px*vec2(1,-1)).rgb+texture(t,uvv+px*vec2(-1,1)).rgb; o=vec4(mix(texture(b,uvv).rgb,s/16.,k),1.); }`, { t: { value: null }, b: { value: null }, px: { value: new Vector2() }, k: { value: 0.6 } })
    this.final = new Pass(NOISE + `uniform sampler2D t,bloom,tAo,rays; uniform vec2 px; uniform float exposure,fade,scope,uTime,aoOn,raysOn,sat,flash,aspect,crisp;
      vec3 tone(vec3 x){ // AgX 近似
        const mat3 A=mat3(.842479,.0423282,.0423756,.0784336,.878468,.0784336,.0792237,.0791661,.879142); const mat3 B=mat3(1.19687900,-.0528968,-.0529716,-.0980208,1.15190300,-.0980434,-.0990297,-.0989611,1.15107300);
        x=A*max(x,vec3(1e-6)); x=clamp((log2(x)+12.47393)/16.5,0.,1.); vec3 x2=x*x,x4=x2*x2; x=15.5*x4*x2-40.14*x4*x+31.96*x4-6.868*x2*x+.4298*x2+.1191*x-.00232;
        x=pow(max(x,vec3(0)),vec3(1.18)); float l=dot(x,vec3(.2126,.7152,.0722)); x=l+(x-l)*1.28*sat; x=B*x; return pow(max(x,vec3(0)),vec3(2.2)); }
      void main(){ vec2 c=uvv-.5; vec2 q=uvv; float r2=dot(c*vec2(aspect,1.),c*vec2(aspect,1.));
        if(scope>0.) q=.5+c*(1.-scope*.10*r2);
        vec3 h; float ca=.0003+.0035*scope; h.r=texture(t,q+c*r2*ca*4.).r; h.g=texture(t,q).g; h.b=texture(t,q-c*r2*ca*4.).b;
        // 轻微锐化，不越过四邻的明暗范围
        if(crisp>0.){ const vec3 Y=vec3(.25,.5,.25); float c0=dot(h,Y)*exposure, n=dot(texture(t,q+vec2(0.,px.y)).rgb,Y)*exposure, e=dot(texture(t,q+vec2(px.x,0.)).rgb,Y)*exposure, w=dot(texture(t,q-vec2(px.x,0.)).rgb,Y)*exposure, s=dot(texture(t,q-vec2(0.,px.y)).rgb,Y)*exposure;
          c0/=1.+c0; n/=1.+n; e/=1.+e; w/=1.+w; s/=1.+s; float lo=min(c0,min(min(n,e),min(w,s))), hi=max(c0,max(max(n,e),max(w,s))), k=clamp(c0+(c0-.25*(n+e+w+s))*crisp,lo,hi); h*=k/max(c0,1e-4)*(1.-c0)/max(1.-k,1e-3); }
        if(aoOn>.5) h*=mix(1.,texture(tAo,q).r,.8);
        vec3 b=texture(bloom,q).rgb; h=mix(h,b,.055)+b*.012; if(raysOn>.5) h+=texture(rays,q).rgb*.075;
        h*=exposure; vec3 l=tone(h);
        // 冷暗部、暖亮部
        float y=dot(l,vec3(.2126,.7152,.0722)); l*=mix(vec3(.975,1.,1.035),vec3(1.04,1.,.94),smoothstep(.0,.55,y));
        l*=mix(1.,smoothstep(1.25,.2,length(c*vec2(1.05,1.15))*1.15),.42);
        if(scope>0.){ float d=length(c*vec2(aspect,1.)); float m=smoothstep(.475,.462,d); float rim=smoothstep(.02,.0,abs(d-.47)); l=mix(l,l*m*(1.-.35*smoothstep(.3,.47,d))+vec3(.32,.2,.08)*rim*.35,scope); }
        l=mix(l,vec3(1.,.97,.9),flash); l*=1.-fade;
        l=pow(max(l,vec3(0)),vec3(1./2.2)); l+=(hash12(gl_FragCoord.xy+fract(uTime)*91.)-.5)*.007; o=vec4(l,1.); }`,
      { t: { value: null }, bloom: { value: null }, tAo: { value: null }, rays: { value: null }, exposure: { value: 1 }, fade: { value: 0 }, scope: { value: 0 }, uTime: G.uTime, aoOn: { value: 0 }, raysOn: { value: 0 }, sat: { value: 1 }, flash: { value: 0 }, aspect: { value: 1 }, px: { value: new Vector2() }, crisp: { value: 0 } })
  }

  resize(width: number, height: number): void {
    const q = this.quality
    const w = Math.max(2, Math.round(width * this.scale)), h = Math.max(2, Math.round(height * this.scale))
    if (this.size.x === w && this.size.y === h && this.hdr.samples === q.samples && this.past.length > 0 === q.taa && this.aoPast.length > 0 === (q.taa && q.ao)) return
    this.size.set(w, h)
    this.dispose(); this.cut()
    const depth = new DepthTexture(w, h, FloatType)
    depth.minFilter = depth.magFilter = NearestFilter
    const opt = { type: HalfFloatType, minFilter: LinearFilter, magFilter: LinearFilter } as const
    this.hdr = new WebGLRenderTarget(w, h, { ...opt, samples: q.samples, depthTexture: depth, resolveDepthBuffer: true })
    this.post = new WebGLRenderTarget(w, h, { ...opt, depthBuffer: false })
    const hw = w >> 1, hh = h >> 1
    this.aoT = [0, 1].map(() => new WebGLRenderTarget(hw, hh, { minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer: false }))
    if (q.taa) {
      // 第二张记视距与已累积的帧数
      this.past = [0, 1].map(() => { const t = new WebGLRenderTarget(w, h, { ...opt, count: 2, depthBuffer: false }), i = t.textures[1]!; i.format = RGFormat; i.minFilter = i.magFilter = NearestFilter; return t })
      if (q.ao) this.aoPast = [0, 1].map(() => new WebGLRenderTarget(hw, hh, { ...opt, format: RGFormat, depthBuffer: false }))
    }
    this.raysT = [0, 1].map(() => new WebGLRenderTarget(w >> 2, h >> 2, { ...opt, depthBuffer: false }))
    let bw = hw, bh = hh
    for (let i = 0; i < 6 && bw > 4 && bh > 4; i++) {
      this.down.push(new WebGLRenderTarget(bw, bh, { ...opt, depthBuffer: false })); this.half.push(new WebGLRenderTarget(bw, bh, { ...opt, depthBuffer: false }))
      bw >>= 1; bh >>= 1
    }
    G.uRes.value.set(w, h)
  }

  /** 按现行画质，画到中间缓冲的各步与画到屏幕的末一步 */
  get passes(): { inner: Pass[]; last: Pass } {
    const q = this.quality
    return { inner: [this.downPass, this.upPass, ...(q.ao ? [this.ao, this.aoBlur] : []), ...(q.taa ? [this.taa] : []), ...(q.ao && q.taa ? [this.aoHold] : []), ...(q.rays ? [this.raysMask, this.raysBlur] : []), ...(q.dof ? [this.dofPass] : [])], last: this.final }
  }

  /** 丢弃历史，下一帧从头累积。切镜头或画面整体突变时调用 */
  cut(): void { this.fresh = true }

  render(scene: Scene, camera: PerspectiveCamera): void {
    const r = this.renderer, taa = this.quality.taa, f = this.frame++, P = camera.projectionMatrix.elements, now = this.past[f & 1], old = this.past[1 - (f & 1)]
    const t = Math.tan((camera.fov * Math.PI) / 360) / camera.zoom
    this.proj.set(camera.near, camera.far, t * camera.aspect, t)
    G.uFrame.value = taa ? f % 64 : 0
    const hold = this.taa.mat.uniforms, jit = hold.jit!.value as Vector2
    if (taa) {
      // 镜头跳切：位置、朝向或焦距突变。黑场中也一直清空，淡入时不带上一镜的残影
      const dir = camera.getWorldDirection(new Vector3()), gap = camera.position.distanceTo(this.lastPos), zoom = camera.fov / (this.lastFov || 1)
      if (gap > Math.max(3, camera.position.y * 0.12) || dir.dot(this.lastDir) < 0.98 || zoom > 1.2 || zoom < 0.83 || this.fade > 0.985) this.cut()
      this.lastPos.copy(camera.position); this.lastDir.copy(dir); this.lastFov = camera.fov
      hold.keep!.value = this.fresh ? 0 : 1; this.fresh = false
      const vp = new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      (hold.mv!.value as Matrix4).multiplyMatrices(this.lastVP, camera.matrixWorld); this.lastVP.copy(vp)
      jit.set((halton((f % STEPS) + 1, 2) - 0.5) / this.size.x, (halton((f % STEPS) + 1, 3) - 0.5) / this.size.y)
    } else jit.set(0, 0)
    // 只在画主缓冲时偏移投影，拾取、投影与界面都用不带抖动的相机
    const x = P[8]!, y = P[9]!
    P[8] = x - jit.x * 2; P[9] = y - jit.y * 2
    r.setRenderTarget(this.hdr); r.clear(); r.render(scene, camera)
    P[8] = x; P[9] = y
    const depth = this.hdr.depthTexture
    let color: Texture = this.hdr.texture
    const u = this.final.mat.uniforms
    if (this.quality.ao) {
      this.ao.mat.uniforms.tDepth!.value = depth; (this.ao.mat.uniforms.px!.value as Vector2).set(1 / this.size.x, 1 / this.size.y)
      this.ao.render(r, this.aoT[0]!)
      const b = this.aoBlur.mat.uniforms; b.tDepth!.value = depth
      for (let i = 0; i < 2; i++) { b.t!.value = this.aoT[i]!.texture; (b.dir!.value as Vector2).set(i ? 0 : 2 / this.size.x, i ? 2 / this.size.y : 0); this.aoBlur.render(r, this.aoT[1 - i]!) }
      u.tAo!.value = this.aoT[0]!.texture
      if (taa) {
        const h = this.aoHold.mat.uniforms, to = this.aoPast[f & 1]!
        h.tDepth!.value = depth; h.t!.value = this.aoT[0]!.texture; h.past!.value = this.aoPast[1 - (f & 1)]!.texture
        this.aoHold.render(r, to); hold.tAo!.value = to.texture
      }
    }
    // 累积画面时已乘入遮蔽
    u.aoOn!.value = this.quality.ao && !taa ? 1 : 0; u.crisp!.value = taa ? 0.6 : 0; (u.px!.value as Vector2).set(1 / this.size.x, 1 / this.size.y)
    if (taa) {
      hold.tDepth!.value = depth; hold.t!.value = color; hold.past!.value = old!.textures[0]; hold.pastInfo!.value = old!.textures[1]; hold.aoOn!.value = this.quality.ao ? 1 : 0; hold.exposure!.value = this.exposure
      ;(hold.px!.value as Vector2).set(1 / this.size.x, 1 / this.size.y)
      this.taa.render(r, now!); color = now!.textures[0]!
    }
    // 日芒
    const s = G.uSunDir.value[0]!, sp = new Vector3().copy(camera.position).addScaledVector(s, 1000).project(camera)
    const facing = s.dot(camera.getWorldDirection(new Vector3()))
    const raysOn = this.quality.rays && facing > 0.05 && Math.abs(sp.x) < 1.6 && Math.abs(sp.y) < 1.6
    if (raysOn) {
      const m = this.raysMask.mat.uniforms; m.tDepth!.value = depth; m.t!.value = color; (m.sun!.value as Vector3).set(sp.x * 0.5 + 0.5, sp.y * 0.5 + 0.5, 0)
      this.raysMask.render(r, this.raysT[0]!)
      const b = this.raysBlur.mat.uniforms; (b.sun!.value as Vector3).copy(m.sun!.value as Vector3)
      ;[0.9, 0.075, 0.00625].forEach((k, i) => { b.k!.value = k; b.t!.value = this.raysT[i & 1]!.texture; this.raysBlur.render(r, this.raysT[1 - (i & 1)]!) })
      u.rays!.value = this.raysT[1]!.texture
    }
    u.raysOn!.value = raysOn ? 1 : 0
    if (this.quality.dof && this.dof > 0.01) {
      const d = this.dofPass.mat.uniforms; d.tDepth!.value = depth; d.t!.value = color; (d.px!.value as Vector2).set(1 / this.size.x, 1 / this.size.y).multiplyScalar(this.size.y / 1080); d.focus!.value = this.focus; d.amount!.value = this.dof
      this.dofPass.render(r, this.post); color = this.post.texture
    }
    // 泛光
    let src = color, sw = this.size.x, sh = this.size.y
    for (let i = 0; i < this.down.length; i++) {
      const d = this.downPass.mat.uniforms; d.t!.value = src; (d.px!.value as Vector2).set(1 / sw, 1 / sh); d.first!.value = i ? 0 : 1
      this.downPass.render(r, this.down[i]!); src = this.down[i]!.texture; sw = this.down[i]!.width; sh = this.down[i]!.height
    }
    for (let i = this.down.length - 2; i >= 0; i--) {
      const d = this.upPass.mat.uniforms, low = i === this.down.length - 2 ? this.down[i + 1]! : this.half[i + 1]!
      d.t!.value = low.texture; d.b!.value = this.down[i]!.texture; (d.px!.value as Vector2).set(1 / low.width, 1 / low.height); d.k!.value = 0.62
      this.upPass.render(r, this.half[i]!)
    }
    u.t!.value = color; u.bloom!.value = this.half[0]!.texture; u.exposure!.value = this.exposure; u.fade!.value = this.fade; u.scope!.value = this.scope
    u.sat!.value = this.saturation; u.flash!.value = this.flash; u.aspect!.value = camera.aspect
    this.final.render(r, null)
  }

  dispose(): void {
    for (const t of [this.hdr, this.post, ...this.half, ...this.down, ...this.aoT, ...this.aoPast, ...this.past, ...this.raysT]) t?.dispose()
    this.half = []; this.down = []; this.aoT = []; this.aoPast = []; this.past = []; this.raysT = []
  }
}
