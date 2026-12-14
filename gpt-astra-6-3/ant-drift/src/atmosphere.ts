import * as T from 'three'
import { floorY, smooth, type Frame, type Layer } from './film.ts'
import { travel } from './director.ts'

export function studio(renderer:T.WebGLRenderer,scene:T.Scene) {
  // Directional soft boxes paint long reflections across the carapace.
  const room=new T.Scene()
  room.background=new T.Color(.034,.053,.081)
  for(const [x,y,z,w,h,r,g,b] of [
    [-3,3,-5,7,2,8,3.7,1.4], [3,5,2,6,1.6,1.6,2.4,3.7],
    [0,1,-5,10,.55,4,6,9],[-5,1,4,1.7,5,.55,1.1,1.7],
    [6,.5,-1,1,4,2,1.3,.75],[1,2,6,5,2,.22,.38,.51]
  ]){
    const strip=new T.Mesh(new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({color:new T.Color(r,g,b)}))
    strip.position.set(x,y,z); strip.lookAt(0,0,0); room.add(strip)
  }
  const pm=new T.PMREMGenerator(renderer)
  const result=pm.fromScene(room,.025,.1,24)
  scene.environment=result.texture
  pm.dispose()
  for(const o of room.children)if(o instanceof T.Mesh){o.geometry.dispose();o.material.dispose()}
}

export const lighting:Layer=(scene,low)=>{
  const key=new T.DirectionalLight(0xffb369,4.5)
  const rim=new T.DirectionalLight(0x8de2ff,2.3)
  const fill=new T.HemisphereLight(0xa5dcff,0x453325,1)
  const fog=new T.FogExp2(0x537387,.038)
  scene.fog=fog
  key.castShadow=!low
  key.shadow.mapSize.set(1536,1536)
  Object.assign(key.shadow.camera,{left:-5.6,right:5.6,top:4,bottom:-4,near:.1,far:22})
  key.shadow.normalBias=.012
  key.shadow.bias=-.0002
  key.shadow.radius=2
  scene.add(key,rim,fill,key.target,rim.target)
  const warm=new T.Color(0xffb265), moon=new T.Color(0x92dfff), ice=new T.Color(0xbbd6dd)
  const horizon=new T.Color(0x7197ab),night=new T.Color(0x25405c), squall=new T.Color(0x98acb9)
  return ({t,x,storm,dawn})=>{
    const dark=smooth(21,95,t)*(1-dawn)
    const flash=[172,183.5,194.3,204.5,213].reduce((v,a)=>v+(t<a?0:Math.exp(-5*(t-a))*(.9+.3*Math.cos(32*(t-a)))),0)
    const y=floorY(x,0)
    key.position.set(x-3.7,y+4.6,-6.8)
    key.target.position.set(x,y,0)
    key.color.copy(warm).lerp(moon,dark).lerp(ice,storm)
    key.intensity=(5.2-1.8*dark)*(1-.65*storm)+flash*4
    rim.position.set(x+5,y+2,-2)
    rim.target.position.set(x,y,0)
    rim.color.copy(moon).lerp(warm,dark*.26+dawn*.68)
    rim.intensity=2.35-.55*dark
    fill.intensity=1.16-.55*dark+storm*.73+flash*1.4
    scene.environmentIntensity=.8-.29*dark
    fog.density=.034+.058*storm
    fog.color.copy(horizon).lerp(night,dark).lerp(squall,storm).multiplyScalar(1+flash*.8)
  }
}
export const motes:Layer=(scene,low)=>{
  let seed=2341
  const rnd=()=>((seed=Math.imul(16807,seed)>>>0)/4294967296)
  const size=low?1800:4200
  const points=new T.BufferGeometry()
  const data=Array.from({length:size*3},rnd)
  points.setAttribute('position',new T.Float32BufferAttribute(data,3))
  const material=new T.ShaderMaterial({transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    uniforms:{t:{value:0},travel:{value:0},storm:{value:0},height:{value:0},dawn:{value:0}},
    vertexShader:`
    uniform float t,travel,storm,height,dawn;
    varying vec3 light;
    varying float wind;
    void main(){
      float id=fract(position.x*43.53);
      float live=1.-smoothstep(.15+storm,.23+storm,id);
      float phase=position.y*196.41;
      vec3 pos=position*vec3(23.,10.,16.);
      float drift=t*.23+4.*clamp(t-165.,0.,64.)*(.8+.4*id);
      pos.x=mod(pos.x-travel-drift+sin(phase+t*.6)*.32,23.)-11.5;
      pos.y=mod(pos.y-t*(.15+id*.18)+sin(phase+t*.4)*.36,10.)-2.;
      pos.z-=10.;
      float fade=smoothstep(0.,.09,pos.y)*(1.-smoothstep(8.5,11.5,abs(pos.x)));
      vec4 p=modelViewMatrix*vec4(pos+vec3(travel,height,0.),1.);
      float d=-p.z;
      light=mix(vec3(1.5,.55,.12),vec3(.37,.72,1.),step(.48,fract(phase))*.9+storm*.1);
      light=mix(light,vec3(.7,.9,1.),storm);
      wind=storm;
      light*=live*fade*(.2+.8*pow(.5+.5*sin(t*1.98+phase),3.))*smoothstep(.38,2.3,d);
      gl_PointSize=clamp((.003+.011*fract(phase*4.))*(1.+3.6*storm)*1000./max(d,.01),1.,34.);
      gl_Position=projectionMatrix*p;
    }`,
    fragmentShader:`
    varying vec3 light; varying float wind;
    void main(){
      vec2 q=gl_PointCoord-.5;
      q.y-=q.x*.19*wind;
      q.y*=1.+3.*wind;
      float s=1.-smoothstep(.045,.5,length(q));
      gl_FragColor=vec4(light,s*s);
    }`})
  const cloud=new T.Points(points,material); cloud.frustumCulled=false
  scene.add(cloud)
  return ({t,x,storm,dawn})=>{
    const u=material.uniforms
    u.t.value=t;u.travel.value=x;u.storm.value=storm;u.height.value=floorY(x,0);u.dawn.value=dawn
  }
}

export const sprout:Layer=scene=>{
  const root=new T.Group()
  const x=travel(335)+1.67
  root.position.set(x,floorY(x,0)+.21,0)
  scene.add(root)
  const glow=new T.PointLight(0xffb64b,0,6)
  root.add(glow)
  const leaves:T.Mesh[]=[]
  for(let i=0;i<17;i++){
    const g=new T.PlaneGeometry(1,1,10,36)
    const p=g.getAttribute('position')
    const shape=i/16
    for(let j=0;j<p.count;j++){
      const v=p.getY(j)+.5, u=p.getX(j), edge=Math.sin(v*Math.PI)
      const height=1.4+shape*.75
      p.setXYZ(j, u*edge*(.62-.42*shape), v*height*(.52+.48*shape)+edge*.34,
        v*v*(1.31-shape*1.18)+edge*u*u*.32)
    }
    g.computeVertexNormals()
    const petal=new T.Mesh(g,new T.MeshStandardMaterial({
      color:new T.Color(0xffbf3c).lerp(new T.Color(0xfff0c5),shape),
      emissive:new T.Color(0xff7920).lerp(new T.Color(0xffedb1),shape),
      emissiveIntensity:.35+.88*shape,roughness:.38,side:T.DoubleSide
    }))
    petal.rotation.y=i*2.4
    leaves.push(petal);root.add(petal)
  }
  return ({t}:Frame)=>{
    root.visible=t>=344
    if(!root.visible)return
    const f=smooth(344.5,353,t)
    glow.position.y=.1+f;glow.intensity=f*4
    leaves.forEach((leaf,i)=>{
      const v=smooth(344.7+i*.16,351+i*.17,t)
      leaf.scale.set(v**1.15,v,v*v);leaf.rotation.x=(1-v)*-.4+Math.sin(t*1.53+i)*v*.036
    })
  }
}
