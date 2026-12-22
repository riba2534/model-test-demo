import { DepthTexture, FloatType, GLSL3, HalfFloatType, LinearFilter, Mesh, NearestFilter, OrthographicCamera, PlaneGeometry, Scene, ShaderMaterial, Vector2, Vector3, Vector4, WebGLRenderTarget, type IUniform, type PerspectiveCamera, type Texture, type WebGLRenderer } from 'three'
import { G, NOISE } from './shared.ts'

export interface PipelineQuality { samples: number; ao: boolean; rays: boolean; dof: boolean }

const VERT = 'out vec2 uvv; void main(){ uvv=uv; gl_Position=vec4(position.xy,0.,1.); }'
const QUAD = new PlaneGeometry(2, 2)

class Pass {
  readonly mat: ShaderMaterial
  private scene = new Scene()
  private cam = new OrthographicCamera(-1, 1, 1, -1, 0, 1)
  constructor(frag: string, uniforms: Record<string, IUniform>) {
    this.mat = new ShaderMaterial({ glslVersion: GLSL3, vertexShader: VERT, uniforms, depthTest: false, depthWrite: false,
      fragmentShader: `precision highp float; precision highp sampler2D; in vec2 uvv; layout(location=0) out vec4 o;\n${frag}` })
    this.scene.add(new Mesh(QUAD, this.mat))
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

/** 半浮点 HDR 主缓冲，多重采样；其后依次为环境光遮蔽、日芒、景深、泛光与合成 */
export class Pipeline {
  exposure = 1
  /** 目标曝光的额外倍率，供导演微调 */
  gain = 1
  fade = 0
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
  private raysT: WebGLRenderTarget[] = []
  private down: WebGLRenderTarget[] = []
  private size = new Vector2()
  private readonly ao: Pass
  private readonly aoBlur: Pass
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
    const P = { value: this.proj }
    this.ao = new Pass(rev + DEPTH + NOISE + `uniform vec2 px; void main(){ vec3 p=posAt(uvv); if(-p.z>1500.){ o=vec4(1.); return; }
      vec3 r=posAt(uvv+vec2(px.x,0.)),l=posAt(uvv-vec2(px.x,0.)),u=posAt(uvv+vec2(0.,px.y)),d=posAt(uvv-vec2(0.,px.y));
      vec3 dx=abs(r.z-p.z)<abs(l.z-p.z)?r-p:p-l, dy=abs(u.z-p.z)<abs(d.z-p.z)?u-p:p-d; vec3 n=normalize(cross(dx,dy));
      float R=clamp(-p.z*.05,.35,14.); float a=6.283*fract(52.98*fract(dot(gl_FragCoord.xy,vec2(.0671,.00584)))); float s=0.;
      for(int i=0;i<12;i++){ float f=(float(i)+.5)/12.; float t=a+float(i)*2.4; vec2 q=uvv+vec2(cos(t),sin(t))*sqrt(f)*R/(-p.z)/uProj.zw*.5; vec3 v=posAt(q)-p; float L=length(v); s+=max(dot(n,v)/(L+1e-4)-.12,0.)*smoothstep(R*1.6,R*.3,L); }
      o=vec4(clamp(1.-s/12.*2.1,0.,1.)); }`, { tDepth: { value: null }, uProj: P, px: { value: new Vector2() } })
    this.aoBlur = new Pass(rev + DEPTH + `uniform sampler2D t; uniform vec2 dir; void main(){ float z=zAt(uvv),w=0.,s=0.; for(int i=-3;i<=3;i++){ vec2 q=uvv+dir*float(i); float k=exp(-abs(zAt(q)-z)/(z*.02+.05))*exp(-float(i*i)*.12); s+=texture(t,q).r*k; w+=k; } o=vec4(s/w); }`, { tDepth: { value: null }, uProj: P, t: { value: null }, dir: { value: new Vector2() } })
    this.raysMask = new Pass(rev + DEPTH + `uniform sampler2D t; uniform vec3 sun; void main(){ float z=zAt(uvv); vec3 c=min(texture(t,uvv).rgb,vec3(30.)); vec2 a=(uvv-sun.xy)*vec2(uProj.z/uProj.w,1.); o=vec4(c*step(uProj.y*.6,z)*exp(-dot(a,a)*7.),1.); }`, { tDepth: { value: null }, uProj: P, t: { value: null }, sun: { value: new Vector3() } })
    this.raysBlur = new Pass(`uniform sampler2D t; uniform vec3 sun; uniform float k; void main(){ vec2 d=(sun.xy-uvv)*k/12.; vec3 s=vec3(0); float w=0.,g=1.; float j=fract(52.98*fract(dot(gl_FragCoord.xy,vec2(.0671,.00584)))); for(int i=0;i<12;i++){ s+=texture(t,uvv+d*(float(i)+j)).rgb*g; w+=g; g*=.94; } o=vec4(s/w,1.); }`, { t: { value: null }, sun: { value: new Vector3() }, k: { value: 1 } })
    this.dofPass = new Pass(rev + DEPTH + `uniform sampler2D t; uniform vec2 px; uniform float focus,amount; float coc(float z){ return clamp(abs(z-focus)/z*amount,0.,1.)*sign(z-focus); }
      void main(){ float z=zAt(uvv); float c0=coc(z); vec3 s=texture(t,uvv).rgb; float w=1.; float R=14.; float a=6.283*fract(52.98*fract(dot(gl_FragCoord.xy,vec2(.0671,.00584))));
      for(int i=0;i<28;i++){ float f=sqrt((float(i)+.5)/28.); float t2=a+float(i)*2.39996; vec2 q=uvv+vec2(cos(t2),sin(t2))*f*R*px; float zq=zAt(q), cq=coc(zq); float m=zq>z?min(abs(cq),abs(c0)):abs(cq); float k=smoothstep(f-.12,f+.06,m); vec3 c=texture(t,q).rgb; s+=min(c,vec3(24.))*k; w+=k; } o=vec4(s/w,1.); }`,
      { tDepth: { value: null }, uProj: P, t: { value: null }, px: { value: new Vector2() }, focus: { value: 10 }, amount: { value: 0 } })
    this.downPass = new Pass(`uniform sampler2D t; uniform vec2 px; uniform float first; vec3 S(vec2 q){ vec3 c=texture(t,uvv+q*px).rgb; return first>.5? c/(1.+max(c.r,max(c.g,c.b))*.08):c; }
      void main(){ vec3 a=S(vec2(-1,-1))+S(vec2(1,-1))+S(vec2(-1,1))+S(vec2(1,1)); vec3 b=S(vec2(-2,-2))+S(vec2(2,-2))+S(vec2(-2,2))+S(vec2(2,2)); vec3 c=S(vec2(0,-2))+S(vec2(0,2))+S(vec2(-2,0))+S(vec2(2,0)); o=vec4(a*.125+b*.03125+c*.0625+S(vec2(0))*.125,1.); }`, { t: { value: null }, px: { value: new Vector2() }, first: { value: 0 } })
    this.upPass = new Pass(`uniform sampler2D t,b; uniform vec2 px; uniform float k; void main(){ vec3 s=texture(t,uvv).rgb*4.; s+=(texture(t,uvv+px*vec2(1,0)).rgb+texture(t,uvv-px*vec2(1,0)).rgb+texture(t,uvv+px*vec2(0,1)).rgb+texture(t,uvv-px*vec2(0,1)).rgb)*2.; s+=texture(t,uvv+px).rgb+texture(t,uvv-px).rgb+texture(t,uvv+px*vec2(1,-1)).rgb+texture(t,uvv+px*vec2(-1,1)).rgb; o=vec4(mix(texture(b,uvv).rgb,s/16.,k),1.); }`, { t: { value: null }, b: { value: null }, px: { value: new Vector2() }, k: { value: 0.6 } })
    this.final = new Pass(NOISE + `uniform sampler2D t,bloom,tAo,rays; uniform float exposure,fade,scope,uTime,aoOn,raysOn,sat,flash,aspect; uniform vec2 px;
      vec3 tone(vec3 x){ // AgX 近似
        const mat3 A=mat3(.842479,.0423282,.0423756,.0784336,.878468,.0784336,.0792237,.0791661,.879142); const mat3 B=mat3(1.19687900,-.0528968,-.0529716,-.0980208,1.15190300,-.0980434,-.0990297,-.0989611,1.15107300);
        x=A*max(x,vec3(1e-6)); x=clamp((log2(x)+12.47393)/16.5,0.,1.); vec3 x2=x*x,x4=x2*x2; x=15.5*x4*x2-40.14*x4*x+31.96*x4-6.868*x2*x+.4298*x2+.1191*x-.00232;
        float l=dot(x,vec3(.2126,.7152,.0722)); x=pow(max(x,vec3(0)),vec3(1.18)); l=dot(x,vec3(.2126,.7152,.0722)); x=l+(x-l)*1.28*sat; x=B*x; return pow(max(x,vec3(0)),vec3(2.2)); }
      void main(){ vec2 c=uvv-.5; vec2 q=uvv; float r2=dot(c*vec2(aspect,1.),c*vec2(aspect,1.));
        if(scope>0.) q=.5+c*(1.-scope*.10*r2);
        vec3 h; float ca=.0006+.0035*scope; h.r=texture(t,q+c*r2*ca*4.).r; h.g=texture(t,q).g; h.b=texture(t,q-c*r2*ca*4.).b;
        if(aoOn>.5) h*=mix(1.,texture(tAo,q).r,.8);
        vec3 b=texture(bloom,q).rgb; h=mix(h,b,.055)+b*.012; if(raysOn>.5) h+=texture(rays,q).rgb*.16;
        h*=exposure; vec3 l=tone(h);
        // 冷暗部、暖亮部
        float y=dot(l,vec3(.2126,.7152,.0722)); l*=mix(vec3(.95,1.,1.07),vec3(1.04,1.,.94),smoothstep(.0,.55,y));
        l*=mix(1.,smoothstep(1.25,.2,length(c*vec2(1.05,1.15))*1.15),.42);
        if(scope>0.){ float d=length(c*vec2(aspect,1.)); float m=smoothstep(.475,.462,d); float rim=smoothstep(.02,.0,abs(d-.47)); l=mix(l,l*m*(1.-.35*smoothstep(.3,.47,d))+vec3(.32,.2,.08)*rim*.35,scope); }
        l=mix(l,vec3(1.,.97,.9),flash); l*=1.-fade;
        l=pow(max(l,vec3(0)),vec3(1./2.2)); l+=(hash12(gl_FragCoord.xy+fract(uTime)*91.)-.5)*.016; o=vec4(l,1.); }`,
      { t: { value: null }, bloom: { value: null }, tAo: { value: null }, rays: { value: null }, exposure: { value: 1 }, fade: { value: 0 }, scope: { value: 0 }, uTime: G.uTime, aoOn: { value: 0 }, raysOn: { value: 0 }, sat: { value: 1 }, flash: { value: 0 }, aspect: { value: 1 }, px: { value: new Vector2() } })
  }

  resize(width: number, height: number): void {
    const w = Math.max(2, Math.round(width * this.scale)), h = Math.max(2, Math.round(height * this.scale))
    if (this.size.x === w && this.size.y === h) return
    this.size.set(w, h)
    this.dispose()
    const depth = new DepthTexture(w, h, FloatType)
    depth.minFilter = depth.magFilter = NearestFilter
    const opt = { type: HalfFloatType, minFilter: LinearFilter, magFilter: LinearFilter } as const
    this.hdr = new WebGLRenderTarget(w, h, { ...opt, samples: this.quality.samples, depthTexture: depth, resolveDepthBuffer: true })
    this.post = new WebGLRenderTarget(w, h, { ...opt, depthBuffer: false })
    const hw = w >> 1, hh = h >> 1
    this.aoT = [0, 1].map(() => new WebGLRenderTarget(hw, hh, { minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer: false }))
    this.raysT = [0, 1].map(() => new WebGLRenderTarget(w >> 2, h >> 2, { ...opt, depthBuffer: false }))
    let bw = hw, bh = hh
    for (let i = 0; i < 6 && bw > 4 && bh > 4; i++) {
      this.down.push(new WebGLRenderTarget(bw, bh, { ...opt, depthBuffer: false })); this.half.push(new WebGLRenderTarget(bw, bh, { ...opt, depthBuffer: false }))
      bw >>= 1; bh >>= 1
    }
    G.uRes.value.set(w, h)
  }

  render(scene: Scene, camera: PerspectiveCamera): void {
    const r = this.renderer
    r.setRenderTarget(this.hdr); r.clear(); r.render(scene, camera)
    const t = Math.tan((camera.fov * Math.PI) / 360) / camera.zoom
    this.proj.set(camera.near, camera.far, t * camera.aspect, t)
    const depth = this.hdr.depthTexture
    let color: Texture = this.hdr.texture
    const u = this.final.mat.uniforms
    if (this.quality.ao) {
      this.ao.mat.uniforms.tDepth!.value = depth; (this.ao.mat.uniforms.px!.value as Vector2).set(1 / this.size.x, 1 / this.size.y)
      this.ao.render(r, this.aoT[0]!)
      const b = this.aoBlur.mat.uniforms; b.tDepth!.value = depth
      for (let i = 0; i < 2; i++) { b.t!.value = this.aoT[i]!.texture; (b.dir!.value as Vector2).set(i ? 0 : 2 / this.size.x, i ? 2 / this.size.y : 0); this.aoBlur.render(r, this.aoT[1 - i]!) }
      u.tAo!.value = this.aoT[0]!.texture
    }
    u.aoOn!.value = this.quality.ao ? 1 : 0
    // 日芒
    const s = G.uSunDir.value[0]!, sp = new Vector3().copy(camera.position).addScaledVector(s, 1000).project(camera)
    const facing = s.dot(camera.getWorldDirection(new Vector3()))
    const raysOn = this.quality.rays && facing > 0.05 && Math.abs(sp.x) < 1.6 && Math.abs(sp.y) < 1.6
    if (raysOn) {
      const m = this.raysMask.mat.uniforms; m.tDepth!.value = depth; m.t!.value = color; (m.sun!.value as Vector3).set(sp.x * 0.5 + 0.5, sp.y * 0.5 + 0.5, 0)
      this.raysMask.render(r, this.raysT[0]!)
      const b = this.raysBlur.mat.uniforms; (b.sun!.value as Vector3).copy(m.sun!.value as Vector3)
      ;[0.12, 0.45, 0.95].forEach((k, i) => { b.k!.value = k; b.t!.value = this.raysT[i & 1]!.texture; this.raysBlur.render(r, this.raysT[1 - (i & 1)]!) })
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
    u.t!.value = color; u.bloom!.value = this.half[0]!.texture; u.exposure!.value = this.exposure * this.gain; u.fade!.value = this.fade; u.scope!.value = this.scope
    u.sat!.value = this.saturation; u.flash!.value = this.flash; u.aspect!.value = camera.aspect
    this.final.render(r, null)
  }

  dispose(): void {
    for (const t of [this.hdr, this.post, ...this.half, ...this.down, ...this.aoT, ...this.raysT]) t?.dispose()
    this.half = []; this.down = []; this.aoT = []; this.raysT = []
  }
}
