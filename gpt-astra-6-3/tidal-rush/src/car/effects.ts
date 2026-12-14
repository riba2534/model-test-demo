import {
  AdditiveBlending, BufferGeometry, DoubleSide, Float32BufferAttribute, Mesh,
  MeshBasicMaterial, ShaderMaterial,
} from 'three'
import { exhaustX, exhaustY, exhaustZ } from './fascia'
import type { Point } from './geometry'

export function contactShadow() {
  const geometry = new BufferGeometry()
  const position:number[] = [], rgba:number[] = [], index:number[] = []
  // A soft footprint under the diffuser, denser below the wheel patches.
  const xs = [-1.38,-1.16,-1.045,-.79,0,.79,1.045,1.16,1.38]
  const zs = [-2.56,-2.27,-2,-1.61,-1.21,-.92,0,.92,1.21,1.61,2,2.27,2.56]
  zs.forEach((z,i)=>xs.forEach((x,j)=>{
    const atWheel = Math.abs(Math.abs(z)-1.41)<.22
    position.push(x,.026,z)
    rgba.push(.001,.003,.013,
      Math.min(1, Math.max(0, (2.55-Math.abs(z)) * 1.84)) *
      Math.min(atWheel ? .98 : .9, Math.max(0, (1.38-Math.abs(x)) * (atWheel ? 4 : 2.29))))
    const k=i*xs.length+j
    if(i && j) index.push(k-xs.length-1,k-xs.length,k-1,k-1,k-xs.length,k)
  }))
  geometry.setAttribute('position', new Float32BufferAttribute(position,3))
  geometry.setAttribute('color', new Float32BufferAttribute(rgba,4))
  geometry.setIndex(index)
  return new Mesh(geometry,new MeshBasicMaterial({
    side:DoubleSide, vertexColors:true, transparent:true, depthWrite:false, forceSinglePass:true,
  }))
}

// Light spill is a single translucent mesh, even with both headlights,
// taillights and both pools of light on the tarmac. Brake intensity changes
// the red channel, leaving the ice-blue headlights untouched.
export function lampGlow() {
  const positions:number[] = [], colors:number[] = [], indices:number[] = []
  function glow([x,y,z]:Point,w:number,h:number,strength:number,front:boolean,road=false) {
    const start=colors.length/4
    for(const [r,opacity] of [[0,1],[.35,.34],[1,0]]) {
      for (let i=0;i<=16;i++) {
        // Face only the lamp's viewing side so a high chase camera cannot
        // see the headlights bleeding through the front fenders.
        const u=w*Math.cos(i*Math.PI/8)*r*(front || road ? 1 : -1)
        const v=h*Math.sin(i*Math.PI/8)*r
        const k=colors.length/4
        positions.push(x+u,road?y:y+v,road?z+v:z)
        if (front) colors.push(0,.68,1,strength*opacity)
        else colors.push(1,.002,.008,strength*opacity)
        if(i && k>start+16) indices.push(k-18,k-17,k-1,k-1,k-17,k)
      }
    }
  }
  for (const s of [-1,1]) {
    glow([s*.72,.548,-2.316],.434,.167,.66,true)
    glow([s*.69,.751,2.286],.542,.244,.62,false)
    glow([s*.758,.037,-2.42],.67,.87,.129,true,true)
    glow([s*.648,.037,2.32],.637,.61,.197,false,true)
  }
  const geometry=new BufferGeometry()
  geometry.setAttribute('position',new Float32BufferAttribute(positions,3))
  geometry.setAttribute('color',new Float32BufferAttribute(colors,4))
  geometry.setIndex(indices)
  return new Mesh(geometry,new MeshBasicMaterial({
    vertexColors:true, blending:AdditiveBlending, transparent:true, depthWrite:false,
    fog:false,
  }))
}

// Two tapered, crossed light sheets and one soft radial emitter per pipe,
// batched into a single draw. Local +Z trails the vehicle, including drift.
export function jets() {
  const geometry=new BufferGeometry()
  const positions:number[]=[], uvs:number[]=[], indices:number[]=[]
  function sheet(x:number,dx:number,dy:number,flare:boolean) {
    const first=positions.length/3
    for(const t of [0,1]) {
      for(const s of [-1,1]) {
        if(flare) positions.push(x+s*.44,(t-.5)*.82,.025)
        else positions.push(x+s*dx,s*dy,t*3.08)
        uvs.push(s,flare?t+2:t)
      }
    }
    indices.push(first,first+1,first+2,first+1,first+3,first+2)
  }
  for(const sign of [-1,1]) {
    sheet(sign*exhaustX,.34,0,false)
    sheet(sign*exhaustX,0,.29,false)
    sheet(sign*exhaustX,0,0,true)
  }
  geometry.setAttribute('position',new Float32BufferAttribute(positions,3))
  geometry.setAttribute('uv',new Float32BufferAttribute(uvs,2))
  geometry.setIndex(indices)
  const mesh=new Mesh(geometry,new ShaderMaterial({
    side:DoubleSide,transparent:true,depthWrite:false,blending:AdditiveBlending,forceSinglePass:true,
    uniforms:{ time:{value:0}, power:{value:0} },
    vertexShader:`
      varying vec2 v;
      void main(){
        v=uv;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec2 v;
      uniform float time;
      uniform float power;
      void main(){
        float t=v.y;
        if(t>1.5){
          float r=length(vec2(v.x,2.*t-5.));
          gl_FragColor=vec4(.25,.82,1.,pow(max(0.,1.-r),2.)*power);
        }else{
          float x=abs(v.x);
          float wobble=.062*sin(t*25.-time*32.)+.048*sin(v.x*12.+time*46.);
          float taper=(.48+min(t*3.,.24)+wobble)*(1.-t*t);
          float falloff=1.-smoothstep(.60,1.,t);
          float halo=1.-smoothstep(taper*.57,taper+.36,x);
          float core=1.-smoothstep(taper*.07,taper*.86+.02,x+t*.74);
          vec3 rgb=mix(vec3(.002,.02,1.),vec3(.016,.82,1.),halo*falloff);
          rgb=mix(rgb,vec3(1.),core);
          gl_FragColor=vec4(rgb, power*halo*falloff);
        }
        #include <colorspace_fragment>
      }`,
  }))
  mesh.visible=false
  mesh.position.set(0,exhaustY,exhaustZ+.009)
  return mesh
}
