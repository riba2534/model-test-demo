import { Color, HalfFloatType, LinearFilter, Mesh, OrthographicCamera, PlaneGeometry, RepeatWrapping, ClampToEdgeWrapping, Scene, ShaderMaterial, SphereGeometry, BackSide, GLSL3, Vector3, WebGLRenderTarget, type WebGLRenderer } from 'three'
import { G, MAX_SUNS, NOISE } from './shared.ts'
import { SKY_LUT_MAP } from './lit.ts'

const RE = 6.36e6, HR = 8000, HM = 1300
const BR = [5.8e-6, 13.5e-6, 33.1e-6] as const
const BO = [0.65e-6, 1.88e-6, 0.085e-6] as const

/** 太阳：方向由外部给出，angular 为视半径（弧度），power 为相对强度，1 即近日照 */
export interface Sun { dir: Vector3; power: number; angular: number; tint: Color }

export interface SkyState {
  suns: Sun[]
  /** 气溶胶浓度，1 为寻常早晨 */
  haze: number
  /** 云量 0–1 */
  clouds: number
  /** 星空亮度 0–1 */
  stars: number
}

function chapman(h: number, H: number, mu: number): number {
  const c = Math.sqrt((RE / H) * 1.5707963)
  const e = Math.exp(-h / H)
  if (mu >= 0) return (e * c) / ((c - 1) * mu + 1)
  const s = Math.sqrt(1 - mu * mu)
  const x = Math.exp(Math.min((RE + h) * (1 - s) / H, 60)) // 视线低于地平线：绕过切点
  return 2 * c * Math.min(x, 1e6) * e / 1 - (e * c) / ((c - 1) * -mu + 1)
}

/** 地面处朝某仰角的大气透过率 */
export function transmittance(mu: number, haze: number, out = new Color()): Color {
  if (mu < -0.12) return out.setRGB(0, 0, 0)
  const m = Math.max(mu, -0.06)
  const dr = HR * chapman(0, HR, m), dm = HM * chapman(0, HM, m)
  const bm = 9e-6 * haze
  const fade = Math.min(1, Math.max(0, (mu + 0.045) / 0.05))
  return out.setRGB(
    Math.exp(-(BR[0] * dr + bm * 0.9 * dm + BO[0] * dr)) * fade,
    Math.exp(-(BR[1] * dr + bm * 1.05 * dm + BO[1] * dr)) * fade,
    Math.exp(-(BR[2] * dr + bm * 1.3 * dm + BO[2] * dr)) * fade,
  )
}

const SCATTER = /* glsl */ `
uniform vec3 sDir[${MAX_SUNS}]; uniform vec3 sPow[${MAX_SUNS}]; uniform float haze; uniform float stars;
const float RE=6.36e6,HR=8000.,HM=1300.; const vec3 BR=vec3(5.8e-6,13.5e-6,33.1e-6), BO=vec3(.65e-6,1.88e-6,.085e-6);
float chap(float h,float H,float mu){ float c=sqrt(RE/H*1.5707963); float e=exp(-h/H); if(mu>=0.) return e*c/((c-1.)*mu+1.);
  float s=sqrt(1.-mu*mu); float x=exp(min((RE+h)*(1.-s)/H,30.)); return min(2.*c*x*e-e*c/((c-1.)*-mu+1.),1e5); }
vec3 scatter(vec3 rd){
  float mu=max(rd.y,-.02); float b=RE*mu; float L=min(-b+sqrt(b*b+2.*RE*6e4+3.6e9),2.6e5);
  vec3 sum=vec3(0), T=vec3(1); float prev=0.; float bm=9e-6*haze;
  for(int i=0;i<20;i++){
    float f=(float(i)+1.)/20.; float t=L*f*f, dt=t-prev, tm=prev+dt*.5; prev=t;
    float h=max(tm*mu+tm*tm/(2.*RE),0.); float dr=exp(-h/HR), dm=exp(-h/HM);
    vec3 ext=BR*dr+bm*1.1*dm+BO*dr; vec3 Ti=exp(-ext*dt); vec3 up=vec3(0);
    for(int k=0;k<${MAX_SUNS};k++){ if(sPow[k].x+sPow[k].y<=0.) continue;
      vec3 sd=sDir[k]; float smu=sd.y+tm/RE; vec3 To=exp(-(BR*HR*chap(h,HR,smu)+BO*HR*chap(h,HR,smu)+bm*vec3(.9,1.05,1.3)*HM*chap(h,HM,smu)));
      float c=dot(rd,sd); float pr=.0597*(1.+c*c); float g=.78,g2=g*g; float pm=.1194*(1.-g2)*(1.+c*c)/((2.+g2)*pow(1.+g2-2.*g*c,1.5));
      up+=sPow[k]*(To*(BR*dr*pr+bm*dm*pm) + (BR*dr*vec3(.5,.62,.8)+bm*dm*.5)*.028*exp(-3.*max(-sd.y,0.)*12.)*smoothstep(-.2,.1,sd.y)*(To*.6+.4*vec3(.8,.75,.85))); }
    sum+=T*up*(1.-Ti)/max(ext,vec3(1e-9)); T*=Ti;
  }
  return sum+stars*vec3(.0035,.0045,.009)*(1.+.6*exp(-rd.y*4.));
}
`

export class Atmosphere {
  readonly state: SkyState = { suns: [], haze: 1.2, clouds: 0.45, stars: 0 }
  readonly dome: Mesh
  /** 供曝光使用：场景平均照度的估计 */
  luminance = 1
  private lut = new WebGLRenderTarget(256, 160, { type: HalfFloatType, minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer: false })
  private pass: ShaderMaterial
  private scene = new Scene()
  private camera = new OrthographicCamera(-1, 1, 1, -1, 0, 1)
  private domeMat: ShaderMaterial
  private probe = new Float32Array(0)

  constructor() {
    this.lut.texture.wrapS = RepeatWrapping
    this.lut.texture.wrapT = ClampToEdgeWrapping
    const u = {
      sDir: { value: Array.from({ length: MAX_SUNS }, () => new Vector3(0, -1, 0)) },
      sPow: { value: Array.from({ length: MAX_SUNS }, () => new Vector3()) },
      sAng: { value: new Vector3(0.02, 0.02, 0.02) },
      haze: { value: 1 }, stars: { value: 0 }, clouds: { value: 0.4 },
    }
    this.pass = new ShaderMaterial({
      glslVersion: GLSL3, uniforms: u, depthTest: false, depthWrite: false,
      vertexShader: 'out vec2 uvv; void main(){ uvv=uv; gl_Position=vec4(position.xy,0.,1.); }',
      fragmentShader: `precision highp float; in vec2 uvv; layout(location=0) out vec4 o; ${SKY_LUT_MAP} ${SCATTER}
      void main(){ vec3 d=skyLutDir(uvv); o=vec4(scatter(d),1.); }`,
    })
    this.scene.add(new Mesh(new PlaneGeometry(2, 2), this.pass))
    this.domeMat = new ShaderMaterial({
      glslVersion: GLSL3, side: BackSide, depthWrite: false,
      uniforms: { ...G, ...u },
      vertexShader: `out vec3 vD; void main(){ vD=position; vec4 p=projectionMatrix*mat4(mat3(viewMatrix))*vec4(position*1000.,1.); gl_Position=p; }`,
      fragmentShader: `precision highp float; in vec3 vD; layout(location=0) out vec4 o;
      uniform sampler2D uSkyLut; uniform float uTime; uniform vec3 sDir[${MAX_SUNS}]; uniform vec3 sPow[${MAX_SUNS}]; uniform vec3 uSunCol[${MAX_SUNS}]; uniform vec3 sAng; uniform float haze, stars, clouds; uniform vec3 uCam;
      ${NOISE} ${SKY_LUT_MAP}
      float layer(vec2 p){ float n=fbm(p*1.0+vec2(uTime*.004,0.)); n+=.5*fbm(p*3.1-vec2(uTime*.006,uTime*.002))-.25; return n; }
      void main(){
        vec3 d=normalize(vD); vec3 c=texture(uSkyLut,skyLutUv(vec3(d.x,max(d.y,-.01),d.z))).rgb;
        if(stars>0. && d.y>0.){ vec3 q=d*220.; vec3 id=floor(q); float h=hash13(id); vec3 f=fract(q)-.5; float s=smoothstep(.22,.0,length(f))*step(.985,h); float tw=.6+.4*sin(uTime*3.+h*900.);
          c+=stars*s*tw*mix(vec3(1.,.8,.6),vec3(.7,.85,1.),fract(h*77.))*.5*smoothstep(.0,.25,d.y); vec3 mw=d*3.; float band=exp(-pow(dot(d,normalize(vec3(.5,.35,.75)))*3.4,2.)); c+=stars*band*vec3(.016,.014,.02)*fbm3(mw*2.4)*fbm3(mw*6.)*3.*smoothstep(0.,.3,d.y); }
        vec3 disc=vec3(0);
        for(int i=0;i<${MAX_SUNS};i++){ float a=acos(clamp(dot(d,sDir[i]),-1.,1.)); float r=sAng[i]; float e=1.-smoothstep(r*.94,r*1.02,a); float limb=sqrt(max(1.-a*a/(r*r),0.));
          vec3 tr=uSunCol[i]; disc+=tr*(e*mix(.45,1.,limb)*26.+ .55*exp(-max(a-r,0.)*26.)+.10*exp(-max(a-r,0.)*6.)); }
        // 两层云：高空卷云与低空积云，用偏移采样近似受光
        float cov=0.; vec3 cc=vec3(0);
        if(d.y>.005){ vec3 sd=sDir[0];
          vec2 p=d.xz/(d.y+.09)*1.15; vec2 ld=normalize(sd.xz+1e-4)*.16;
          float n=layer(p*vec2(1.,1.9)); float n2=layer((p+ld)*vec2(1.,1.9)); float th=mix(.92,.42,clouds);
          float a1=smoothstep(th,th+.32,n); float lit=clamp(.55+(n-n2)*2.6,0.,1.3); float fwd=pow(max(dot(d,sd),0.),10.);
          vec3 amb=texture(uSkyLut,skyLutUv(normalize(vec3(d.x,.55,d.z)))).rgb;
          cc=uSunCol[0]*(.055*lit+.16*fwd*(1.-a1*.75))+amb*(.75+.3*lit)+uSunCol[1]*.03+uSunCol[2]*.03; cov=a1*smoothstep(.01,.13,d.y)*.88;
          vec2 q=d.xz/(d.y+.16)*.55; float ci=fbm(q*vec2(1.2,6.)+vec2(uTime*.002,3.))*fbm(q*2.2+9.); float a2=smoothstep(.2,.55,ci)*.42*smoothstep(.04,.3,d.y)*(0.35+clouds);
          c=mix(c, uSunCol[0]*.085*(.6+2.*fwd)+amb*1.02, a2); }
        c=mix(c,cc,cov)+disc*(1.-cov*.94);
        if(d.y<0.) c=mix(c, texture(uSkyLut,skyLutUv(normalize(vec3(d.x,.01,d.z)))).rgb*.8, smoothstep(0.,-.05,d.y));
        o=vec4(c,1.); }`,
    })
    this.dome = new Mesh(new SphereGeometry(1, 48, 32), this.domeMat)
    this.dome.frustumCulled = false
    this.dome.renderOrder = -1000
    G.uSkyLut.value = this.lut.texture
  }

  /** 按当前 state 更新查找表、日照与环境光 */
  update(renderer: WebGLRenderer): void {
    const { suns, haze } = this.state
    const u = this.pass.uniforms
    const E0 = 22
    for (let i = 0; i < MAX_SUNS; i++) {
      const s = suns[i]
      const dir = u.sDir!.value[i] as Vector3, pow = u.sPow!.value[i] as Vector3
      if (!s || s.power <= 0) { pow.set(0, 0, 0); G.uSunCol.value[i]!.setRGB(0, 0, 0); G.uSunDir.value[i]!.set(0, -1, 0); dir.set(0, -1, 0); continue }
      dir.copy(s.dir).normalize()
      pow.set(s.tint.r, s.tint.g, s.tint.b).multiplyScalar(E0 * s.power)
      const t = transmittance(dir.y, haze, G.uSunCol.value[i]!)
      t.r *= pow.x; t.g *= pow.y; t.b *= pow.z
      G.uSunDir.value[i]!.copy(dir)
      ;(u.sAng!.value as Vector3).setComponent(i, s.angular)
    }
    u.haze!.value = haze; u.stars!.value = this.state.stars; u.clouds!.value = this.state.clouds
    const prev = renderer.getRenderTarget()
    renderer.setRenderTarget(this.lut); renderer.render(this.scene, this.camera); renderer.setRenderTarget(prev)
    this.ambient()
  }

  /** 在 CPU 上粗略积分天空，得到环境光立方 */
  private ambient(): void {
    const N = 48
    if (!this.probe.length) {
      this.probe = new Float32Array(N * 3)
      for (let i = 0; i < N; i++) { const y = (i + 0.5) / N, a = i * 2.399963, r = Math.sqrt(1 - y * y); this.probe.set([Math.cos(a) * r, y, Math.sin(a) * r], i * 3) }
    }
    const acc = Array.from({ length: 6 }, () => [0, 0, 0]), w = [0, 0, 0, 0, 0, 0]
    let gr = 0, gg = 0, gb = 0
    const c = [0, 0, 0]
    for (let i = 0; i < N; i++) {
      const x = this.probe[i * 3]!, y = this.probe[i * 3 + 1]!, z = this.probe[i * 3 + 2]!
      this.skyCpu(x, y, z, c)
      const dirs = [x, -x, y, -y, z, -z]
      for (let k = 0; k < 6; k++) { const d = Math.max(dirs[k]!, 0); acc[k]![0]! += c[0]! * d; acc[k]![1]! += c[1]! * d; acc[k]![2]! += c[2]! * d; w[k]! += d }
      gr += c[0]! * y; gg += c[1]! * y; gb += c[2]! * y
    }
    // 地面反弹：黄土反照率
    const sc = [0, 0, 0]
    for (let i = 0; i < MAX_SUNS; i++) { const d = Math.max(G.uSunDir.value[i]!.y, 0) / Math.PI, k = G.uSunCol.value[i]!; sc[0]! += k.r * d; sc[1]! += k.g * d; sc[2]! += k.b * d }
    const f = 2 / N
    const bounce = [(gr * f + sc[0]!) * 0.3, (gg * f + sc[1]!) * 0.23, (gb * f + sc[2]!) * 0.15]
    for (let k = 0; k < 6; k++) {
      const v = G.uAmb.value[k]!
      if (k === 3) v.set(bounce[0]! * 0.7, bounce[1]! * 0.7, bounce[2]! * 0.7)
      else {
        const s = k === 2 ? 1 / Math.max(w[k]!, 1e-3) : 0.62 / Math.max(w[k]!, 1e-3)
        const b = k === 2 ? 0 : 0.32
        v.set(acc[k]![0]! * s + bounce[0]! * b, acc[k]![1]! * s + bounce[1]! * b, acc[k]![2]! * s + bounce[2]! * b)
      }
    }
    const up = G.uAmb.value[2]!
    const sun = sc[0]! * 0.3 + sc[1]! * 0.6 + sc[2]! * 0.1
    this.luminance = up.x * 0.3 + up.y * 0.6 + up.z * 0.1 + sun
  }

  private skyCpu(x: number, y: number, z: number, out: number[]): void {
    const { haze, stars } = this.state
    const u = this.pass.uniforms
    out[0] = stars * 0.0045; out[1] = stars * 0.0055; out[2] = stars * 0.011
    const bm = 9e-6 * haze
    let Tr = 1, Tg = 1, Tb = 1, prev = 0
    const b = RE * y, L = Math.min(-b + Math.sqrt(b * b + 2 * RE * 6e4 + 3.6e9), 2.6e5)
    for (let i = 0; i < 8; i++) {
      const f = (i + 1) / 8, t = L * f * f, dt = t - prev, tm = prev + dt * 0.5; prev = t
      const h = Math.max(tm * y + (tm * tm) / (2 * RE), 0), dr = Math.exp(-h / HR), dm = Math.exp(-h / HM)
      const er = BR[0] * dr + bm * 1.1 * dm + BO[0] * dr, eg = BR[1] * dr + bm * 1.1 * dm + BO[1] * dr, eb = BR[2] * dr + bm * 1.1 * dm + BO[2] * dr
      const tr = Math.exp(-er * dt), tg = Math.exp(-eg * dt), tb = Math.exp(-eb * dt)
      let r = 0, g = 0, bl = 0
      for (let k = 0; k < MAX_SUNS; k++) {
        const pw = u.sPow!.value[k] as Vector3, sd = u.sDir!.value[k] as Vector3
        if (pw.x + pw.y <= 0) continue
        const c = x * sd.x + y * sd.y + z * sd.z, smu = sd.y + tm / RE
        const cr = HR * Math.min(chapman(h, HR, smu), 1e5), cm = HM * Math.min(chapman(h, HM, smu), 1e5)
        const pr = 0.0597 * (1 + c * c), g2 = 0.78 * 0.78, pm = Math.min((0.1194 * (1 - g2) * (1 + c * c)) / ((2 + g2) * Math.pow(1 + g2 - 1.56 * c, 1.5)), 1.5)
        const ms = 0.028 * Math.min(1, Math.max(0, (sd.y + 0.2) / 0.3)) * Math.exp(-36 * Math.max(-sd.y, 0))
        const a = Math.exp(-((BR[0] + BO[0]) * cr + bm * 0.9 * cm)), d = Math.exp(-((BR[1] + BO[1]) * cr + bm * 1.05 * cm)), e = Math.exp(-((BR[2] + BO[2]) * cr + bm * 1.3 * cm))
        r += pw.x * (a * (BR[0] * dr * pr + bm * dm * pm) + (BR[0] * dr * 0.5 + bm * dm * 0.5) * ms * (a * 0.6 + 0.32))
        g += pw.y * (d * (BR[1] * dr * pr + bm * dm * pm) + (BR[1] * dr * 0.62 + bm * dm * 0.5) * ms * (d * 0.6 + 0.3))
        bl += pw.z * (e * (BR[2] * dr * pr + bm * dm * pm) + (BR[2] * dr * 0.8 + bm * dm * 0.5) * ms * (e * 0.6 + 0.34))
      }
      out[0]! += (Tr * r * (1 - tr)) / Math.max(er, 1e-9); out[1]! += (Tg * g * (1 - tg)) / Math.max(eg, 1e-9); out[2]! += (Tb * bl * (1 - tb)) / Math.max(eb, 1e-9)
      Tr *= tr; Tg *= tg; Tb *= tb
    }
  }
}
