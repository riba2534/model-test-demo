import { InstancedBufferAttribute, InstancedBufferGeometry, Mesh, PlaneGeometry, ShaderMaterial, GLSL3, CustomBlending, OneFactor, OneMinusSrcAlphaFactor } from 'three'
import { G, MAX_LIGHTS, NOISE } from '../render/shared.ts'
import { LIGHTING } from '../render/lit.ts'

const LIT_UNIFORMS = `uniform float uTime; uniform vec3 uCam; uniform vec3 uSunDir[3]; uniform vec3 uSunCol[3]; uniform vec3 uAmb[6]; uniform sampler2D uSkyLut; uniform vec4 uAir; uniform vec3 uDust; uniform highp sampler2DShadow uShadowMap; uniform mat4 uShadowMat[3]; uniform vec3 uShadowTexel; uniform float uShadowOn; uniform vec4 uLight[${MAX_LIGHTS}]; uniform vec3 uLightCol[${MAX_LIGHTS}]; uniform float uTorch; uniform vec2 uWind;`

/** 扬尘：环形缓冲的公告板粒子，受日光与天光照亮 */
export class Dust {
  readonly mesh: Mesh
  private readonly a: InstancedBufferAttribute
  private readonly b: InstancedBufferAttribute
  private head = 0
  private readonly capacity: number

  constructor(capacity = 4000) {
    this.capacity = capacity
    const g = new InstancedBufferGeometry(), q = new PlaneGeometry(1, 1)
    g.setAttribute('position', q.attributes.position!); g.setIndex(q.index)
    this.a = new InstancedBufferAttribute(new Float32Array(capacity * 4), 4); this.b = new InstancedBufferAttribute(new Float32Array(capacity * 4).fill(-1000), 4)
    this.a.setUsage(35048); this.b.setUsage(35048)
    g.setAttribute('iA', this.a); g.setAttribute('iB', this.b)
    g.instanceCount = capacity
    this.mesh = new Mesh(g, new ShaderMaterial({
      glslVersion: GLSL3, uniforms: { ...G }, transparent: true, depthWrite: false, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor,
      vertexShader: `uniform float uTime; uniform vec3 uCam; uniform vec2 uWind; in vec4 iA; in vec4 iB; out vec2 vUv; out float vA; out vec3 vW; out float vS;
        void main(){ float age=(uTime-iB.x)/iB.y; vUv=position.xy*2.; vA=0.; vS=iB.z; if(age<0.||age>1.){ gl_Position=vec4(0.,0.,0.,-1.); return; }
        float s=iA.w*(.6+2.4*sqrt(age)); vec3 c=iA.xyz+vec3(uWind.x,0.,uWind.y)*age*iB.y*1.1+vec3(0.,s*.32+age*iA.w*.7,0.); vec3 r=vec3(viewMatrix[0][0],viewMatrix[1][0],viewMatrix[2][0]),u=vec3(viewMatrix[0][1],viewMatrix[1][1],viewMatrix[2][1]);
        float a=iB.z*6.28+age*.7; vec2 q=mat2(cos(a),sin(a),-sin(a),cos(a))*position.xy; vW=c+(r*q.x+u*q.y)*s; float d=length(c-uCam); vA=smoothstep(0.,.08,age)*pow(1.-age,1.6)*iB.w*smoothstep(1.5,5.,d); gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.); }`,
      fragmentShader: `precision highp float; precision highp sampler2D; ${LIT_UNIFORMS} ${NOISE} ${LIGHTING} in vec2 vUv; in float vA; in vec3 vW; in float vS; layout(location=0) out vec4 o;
        void main(){ float r=dot(vUv,vUv); if(r>1.) discard; float n=fbm(vUv*1.7+vS*37.+vW.xz*.02); float a=vA*smoothstep(1.,.1,r)*smoothstep(.22,.62,n+.2*(1.-r)); a*=smoothstep(-.1,.8,vW.y); if(a<.003) discard;
        vec3 V=normalize(uCam-vW); float f=max(dot(-V,uSunDir[0]),0.); vec3 c=vec3(.52,.39,.26)*(ambientCube(vec3(0,1,0))*.8+uAmb[4]*.4+uSunCol[0]*(.12+.35*pow(f,5.))+uSunCol[1]*.1+uSunCol[2]*.1+torchField(vW,vec3(0,1,0))*.3); o=vec4(applyAir(c,vW)*a,a); }`,
    }))
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 20
  }

  emit(x: number, y: number, z: number, size: number, life: number, alpha = 0.42): void {
    const i = this.head
    this.a.setXYZW(i, x, y, z, size); this.b.setXYZW(i, G.uTime.value, life, Math.random(), alpha)
    this.head = (i + 1) % this.capacity
    this.a.needsUpdate = true; this.b.needsUpdate = true
  }
}
