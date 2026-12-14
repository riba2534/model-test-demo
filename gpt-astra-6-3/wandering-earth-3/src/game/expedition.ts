import * as T from 'three'
import {buildBase} from './station.ts'
import {buildLandscape} from './frost.ts'
import {createBody} from './parka.ts'
import {props} from './props.ts'
import {blizzard,plasma,groundShadow,orbit} from './effects.ts'
import {type Save,clamp,resolve,wrap,missions,distance} from './mission.ts'
import {type Costume,shaft,type Barrier} from './world.ts'
const {sin,cos,atan2,PI}=Math
const {damp,smoothstep,lerp}=T.MathUtils
const vec=(x:number,y:number,z:number)=>new T.Vector3(x,y,z)
const team:[Costume,number,number,number][]=[
 ['ambassador',-3,-9,.44],['researcher',-4.23,-9.31,.89],['delegate',-4.8,-10.83,1.52],
 ['guard',-2.8,-11.8,-.3],['researcher',-1.67,-11,-.91],['delegate',-5.66,-9,-1.28],
 ['officer',.76,-10.66,2.42],['guard',1.64,-11.32,-2.3],
 ['delegate',3.65,-10.41,2.3],['researcher',-7.59,-13,1],['ambassador',-8.96,-12.8,.4],
 ['guard',8,-18,-2.7],['delegate',-11.6,-17.4,-1.4],['guard',17,-9.3,-2.7],['researcher',-31,-25,.72]
]
export function expedition(canvas:HTMLCanvasElement){
 const lite=matchMedia('(pointer:coarse)').matches||innerWidth<740
 const renderer=new T.WebGLRenderer({canvas,alpha:false,powerPreference:'high-performance',antialias:!lite})
 renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1
 renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFSoftShadowMap
 const scene=new T.Scene(),cam=new T.PerspectiveCamera(53,1,.055,1600)
 scene.background=new T.Color('#a9c0cf')
 scene.fog=new T.FogExp2('#aec3cf',.0031)
 const key=new T.DirectionalLight(0xffeed3,2.55),hem=new T.HemisphereLight(0xd4e7ff,0xb0c3d6,1.48)
 const bounce=new T.DirectionalLight(0xbedcff,.67);bounce.position.set(1,2,4)
 scene.add(hem,key,key.target,bounce)
 key.castShadow=true;const sc=key.shadow.camera
 key.shadow.mapSize.setScalar(lite?1024:2048)
 Object.assign(sc,{near:.5,far:140,left:-22,right:22,top:22,bottom:-22})
 sc.updateProjectionMatrix()
 key.shadow.bias=-.00012;key.shadow.normalBias=.018;key.shadow.radius=2.2
 const frost=buildLandscape(scene),base=buildBase(scene),field=props(scene)
 const player=createBody('officer',0)
 scene.add(player.root);groundShadow(player.root,1.18,.81)
 const actors=team.map(([role,x,z,heading],i)=>{
   const body=createBody(role,i+1,i>1)
   scene.add(body.root);body.root.position.set(x,0,z);body.root.rotation.y=heading
   groundShadow(body.root,1.19,.84)
   return {body,x,z,heading}
 })
 const barriers:Barrier[]=[...field.barriers,...base.barriers,...actors.map(a=>({x:a.x,z:a.z,r:.33}))]
 const storm=blizzard(scene,lite),burn=plasma(scene),space=orbit()
 let ratio=1,time=0,worldClock=0,fireTime=-1,speed=0,phase=0,gesture=0,step=0,az=0,elev=.19,target=.19
 let movement=vec(0,0,0),look=vec(0,0,0),pos=vec(0,0,0),transition=1
 const tmp=vec(0,0,0)
 function resize(){
  const w=innerWidth,h=innerHeight
  cam.aspect=w/h;cam.updateProjectionMatrix()
  ratio=Math.max(.6,Math.min(devicePixelRatio,lite?1.65:1.65,Math.sqrt((lite?1270000:3150000)/(w*h))))
  renderer.setPixelRatio(ratio);renderer.setSize(w,h,false)
 }
 resize();window.addEventListener('resize',resize)
 function place(s:Save){
  player.root.position.set(s.x,0,s.z);player.root.rotation.y=PI-s.yaw
  az=s.yaw;elev=target=.19;phase=speed=gesture=step=0;movement.set(0,0,0)
  fireTime=s.stage>=5?10:-1;transition=0;storm.reset()
 }
 function walk(s:Save,dt:number,dx:number,dz:number,run:boolean,foot:()=>void){
   const l=Math.max(1,Math.hypot(dx,dz)),rate=run?4.8:2.16
   tmp.set(cos(s.yaw)*dx+sin(s.yaw)*dz,0,sin(s.yaw)*dx-cos(s.yaw)*dz).multiplyScalar(rate/l)
   movement.lerp(tmp,1-Math.exp(-14*dt))
   const x=s.x,z=s.z
   s.x+=movement.x*dt;s.z+=movement.z*dt
   resolve(s,barriers)
   const dxp=s.x-x,dzp=s.z-z,delta=Math.hypot(dxp,dzp)
   const rateNow=delta/Math.max(dt,.0001)
   speed=damp(speed,Math.min(1,rateNow/(rateNow>2.2?4.8:4.05)),11,dt)
   if(delta>.001){
    const angle=atan2(dxp,dzp)
    player.root.rotation.y+=wrap(angle-player.root.rotation.y)*(1-Math.exp(-14*dt))
    phase+=delta*2*PI/lerp(1.04,1.98,smoothstep(rateNow,1.65,4.6))
    if(Math.floor(phase/PI)>step){
      storm.step(s.x,0,s.z,player.root.rotation.y);foot();step=Math.floor(phase/PI)
    }
   }
   player.root.position.set(s.x,frost.height(s.x,s.z),s.z)
 }
 function turn(s:Save,x:number,z:number){
   const angle=atan2(x-s.x,z-s.z)
   player.root.rotation.y=angle;movement.set(0,0,0)
 }
 function aim(s:Save){
  const m=missions[s.stage]
  s.yaw=atan2(m.x-s.x,s.z-m.z)
  target=.19
 }
 // Avoid backing the camera through the nearest physical structure.
 function boom(x:number,z:number,dx:number,dz:number,length:number){
   let d=length
   for(const b of barriers){
    const bx=b.x-x,bz=b.z-z
    const f=bx*dx+bz*dz
    if(f<0)continue
    if('r' in b){
     const a=(b.r+.15)**2-(bx*dz-bz*dx)**2
     if(a>0)d=Math.min(d,f-Math.sqrt(a))
    }else{
     const u=dx||1e-7,v=dz||1e-7
     const x1=(bx-b.w/2-.1)/u,x2=(bx+b.w/2+.1)/u
     const z1=(bz-b.d/2-.1)/v,z2=(bz+b.d/2+.1)/v
     const a=Math.max(Math.min(x1,x2),Math.min(z1,z2)),bmax=Math.min(Math.max(x1,x2),Math.max(z1,z2))
     if(a<bmax&&bmax>0)d=Math.min(d,a)
    }
   }
   return clamp(d,.93,length)
 }
 function show(s:Save,dt:number,state:string,elapsed:number){
  time+=dt;worldClock+=dt
  player.root.position.set(s.x,0,s.z)
  const title=state==='home',intro=state==='intro',story=state==='dialogue',end=state==='fly'||state==='end'
  const interacting=['tune','puzzle','choice','burn'].includes(state)
  if(end&&elapsed>8.5){
   space(renderer,elapsed-8.5,cam.aspect);return
  }
  const focus=missions[s.stage]
  if(state!=='walk'){speed=damp(speed,0,10,dt);movement.setScalar(0)}
  gesture=damp(gesture,interacting?1:.0,9,dt)
  player.pose(time,phase,speed,gesture,title?.27:story?.09:wrap(PI-az-player.root.rotation.y)*.32)
  for(const [i,{body,x,z,heading}] of actors.entries()){
   const l=distance(s,{x,z})
   const a=atan2(s.x-x,s.z-z)
   const rel=wrap(a-body.root.rotation.y)
   body.root.rotation.y+=wrap((l<3.86?a:heading)-body.root.rotation.y)*(1-Math.exp(-3.8*dt))
   body.pose(time+i*7.37,0,0,i===0&&story?.44+.23*sin(time*4):.28*Math.max(0,sin(i*2.7+time*.55))**8,l<4?rel*.85:.29*sin(i+time*.42))
  }
  if(fireTime>=0)fireTime+=dt
  if(state==='burn'&&fireTime<0)fireTime=0
  burn(fireTime,ratio)
  field.update(time,s.stage,s.found,dt);base.update(time)
  key.target.position.set(Math.round(s.x*10)/10,0,Math.round(s.z*10)/10)
  key.position.copy(key.target.position).add(vec(-34.3,22.4,-56.7))
  const narrow=cam.aspect<.92
  let fov=53
  if(title){
    const dx=narrow?-1.88:-.39
    pos.set(dx+.09*sin(time*.16),narrow?1.51:1.49+.018*cos(time*.36),narrow?13.88:12.73+.116*cos(time*.2))
    look.set(narrow?6.37:-.18,narrow?4.65:2.7,-12)
    fov=narrow?67:54
    transition=0
  }else if(story){
    // The ambassador is shot past the player's shoulder, looking toward the camera.
    const u=atan2(s.x+3,s.z+9),side=sin(u+.41)
    pos.set(-3+side*2.26,1.58,-9+cos(u+.41)*2.26)
    look.set(-3,1.45,-9);fov=narrow?54:36
  }else if(state==='burn'){
    const a=elapsed*.19
    pos.set(5+3.2*cos(a),1.95+elapsed*.26,-11.5+3.2*sin(a)+1.58)
    look.set(5,1.11,-11.5)
  }else if(end){
    const t=clamp(elapsed/8.5,0,1),f=t*t
    const x=lerp(s.x,shaft.x,smoothstep(t,.05,1.01)),z=lerp(s.z+4.7,shaft.z,smoothstep(t,.03,1.03))
    pos.set(x+sin(t*PI)*26,2.4+f*226,z)
    const h=smoothstep(t,0,.66)
    look.set(lerp(s.x,shaft.x,h),1.36-h*9,lerp(s.z-12,shaft.z-1,h))
    fov=54+12*t
  }else{
    az+=wrap(s.yaw-az)*(1-Math.exp(-19*dt));elev=damp(elev,target,17,dt)
    const dx=-sin(az),dz=cos(az)
    const len=boom(s.x,s.z,dx,dz,narrow?4.35:3.58)
    const shoulder=narrow?.15:.47
    const lift=1.24+len*sin(elev)
    pos.set(s.x+dx*len*cos(elev)+shoulder*dz,Math.max(.42,lift)+.027*speed*sin(phase*2),s.z+dz*len*cos(elev)-shoulder*dx)
    look.set(s.x-dx*4+shoulder*dz,1.28-sin(elev)*2.7,s.z-dz*4-shoulder*dx)
    if(interacting){
      const u=atan2(s.x-focus.x,s.z-focus.z)
      pos.set(focus.x+sin(u+.65)*3.55,2.26,focus.z+cos(u+.65)*3.55)
      look.set(focus.x,Math.min(focus.y,1.6),focus.z)
    }
    fov=(narrow?66:54)+speed*5
    transition=Math.min(1,transition+dt*1.4)
  }
  if(title||end||state==='burn'||intro){
   cam.position.copy(pos);tmp.copy(look)
  }else{
   const factor=1-Math.exp(-dt*(transition<1?5.3:23))
   cam.position.lerp(pos,factor);tmp.copy(look)
  }
  cam.lookAt(tmp);cam.fov=fov;cam.updateProjectionMatrix();cam.updateMatrixWorld()
  storm.tick(worldClock,ratio);frost.update(time,cam)
  renderer.render(scene,cam)
 }
 const project=(x:number,y:number,z:number)=>vec(x,y,z).project(cam)
 return {resize,place,walk,aim,turn,show,project,tilt:(dy:number)=>{target=clamp(target+dy,-.31,.84)},barriers}
}
