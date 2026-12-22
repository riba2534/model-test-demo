import { AddEquation, CustomBlending, CylinderGeometry, GLSL3, Group, InstancedBufferGeometry, Mesh, OneFactor, PlaneGeometry, ShaderMaterial, type IUniform } from 'three'
import { surfaceMaterial } from '../render/lit.ts'
import { flux, G, NOISE } from '../render/shared.ts'

/** 阵中的火炬：以相机为中心的一片网格，位置与 torchField、地面光点一致 */
export class Torches {
  readonly group = new Group()
  private readonly flame: Mesh
  constructor(shared: Record<string, IUniform>) {
    const head = `ivec2 torchCell(int id,int n){ vec2 c=vec2(uCam.x,-460.-uCam.z)/31.25; return ivec2(floor(c))+ivec2(id%n,id/n)-n/2; }
bool torchOk(ivec2 t){ return t.x>=-96&&t.x<96&&t.y>=0&&t.y<192; }`
    const pole = new InstancedBufferGeometry(), c = new CylinderGeometry(0.035, 0.05, 3, 7).translate(0, 1.5, 0), n1 = 14
    pole.setAttribute('position', c.attributes.position!); pole.setAttribute('normal', c.attributes.normal!); pole.setIndex(c.index); pole.instanceCount = n1 * n1
    const pm = new Mesh(pole, surfaceMaterial({ name: 'torch-pole', vertexHead: head, varyings: 'VARY float vY;', vertex: `ivec2 t=torchCell(gl_InstanceID,${n1}); vY=position.y; P=position+vec3((float(t.x)+.515)*31.25,torchOk(t)?0.:-50.,-460.-(float(t.y)+.515)*31.25);`, surface: `s.albedo=vY>2.7?vec3(.02):vec3(.13,.075,.04)*(.7+.5*vnoise(vec2(vY*3.,P.x*60.))); s.rough=.8;` }))
    pm.frustumCulled = false; pm.castShadow = true
    const f = new InstancedBufferGeometry(), q = new PlaneGeometry(1, 1).translate(0, 0.5, 0), n2 = 56
    f.setAttribute('position', q.attributes.position!); f.setAttribute('uv', q.attributes.uv!); f.setIndex(q.index); f.instanceCount = n2 * n2
    this.flame = new Mesh(f, new ShaderMaterial({
      glslVersion: GLSL3, uniforms: { ...G, ...shared }, transparent: true, depthWrite: false, blending: CustomBlending, blendEquation: AddEquation, blendSrc: OneFactor, blendDst: OneFactor, ...flux(),
      vertexShader: `uniform float uTime,uTorch; uniform vec3 uCam; uniform vec2 uWind; uniform vec2 fLift; ${head} ${NOISE} out vec2 vUv; out float vSeed; out float vD;
        void main(){ ivec2 t=torchCell(gl_InstanceID,${n2}); if(!torchOk(t)||uTorch<=.01||fLift.y>0.){ gl_Position=vec4(0.,0.,0.,-1.); return; } vSeed=hash12(vec2(t)); vUv=uv; vec3 b=vec3((float(t.x)+.515)*31.25,2.9,-460.-(float(t.y)+.515)*31.25);
        float d=length(b-uCam); vD=d; float s=(.9+.25*vSeed)*max(1.,d*.0022); vec3 r=normalize(vec3(viewMatrix[0][0],0.,viewMatrix[2][0])); vec3 up=normalize(vec3(uWind.x*.35,1.,uWind.y*.35)); b+=r*position.x*s*.62+up*position.y*s*1.5; gl_Position=projectionMatrix*viewMatrix*vec4(b,1.); }`,
      fragmentShader: `precision highp float; uniform float uTime,uTorch; in vec2 vUv; in float vSeed; in float vD; layout(location=0) out vec4 o; ${NOISE}
        void main(){ vec2 p=vUv; float t=uTime*2.2+vSeed*40.; float n=vnoise(vec2(p.x*4.,p.y*3.-t*2.4))*.6+vnoise(vec2(p.x*9.,p.y*6.-t*4.))*.4; float x=(p.x-.5+ (n-.5)*.5*p.y)*2.; float w=mix(.62,.06,pow(p.y,.8)); float b=smoothstep(w,w*.2,abs(x))*smoothstep(0.,.08,p.y)*smoothstep(1.,.45,p.y+n*.35);
        vec3 c=mix(vec3(1.,.16,.02),vec3(1.,.72,.28),b*smoothstep(.75,.1,p.y)); o=vec4(c*b*uTorch*9.*(.6+.6*n),b*uTorch); }`,
    }))
    this.flame.frustumCulled = false; this.flame.renderOrder = 21
    this.group.add(pm, this.flame)
  }
}
