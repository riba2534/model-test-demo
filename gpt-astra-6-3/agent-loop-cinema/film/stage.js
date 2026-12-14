import * as T from 'three'
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js'
import {meadow,sky,flight} from './meadow.js'
import {group,contact,pi} from './props.js'
import {makeMascot} from './mascot.js'
import {makeInside} from './inside.js'
import {makeWorkshop} from './workshop.js'
import {inside} from './story.js'
import {paintTitles} from './titles.js'
import {lens} from './grade.js'
import {project} from './webcodec.js'

const width=Number(new URLSearchParams(location.search).get('w'))||1920
const height=width*9/16
const canvas=document.querySelector('#master')
canvas.width=width;canvas.height=height
const c=canvas.getContext('2d',{alpha:false,desynchronized:false})
c.scale(width/1920,width/1920)
const scene=new T.Scene(), camera=new T.PerspectiveCamera(31.5,16/9,.1,70)
const renderer=new T.WebGLRenderer({antialias:true,alpha:false,powerPreference:'high-performance'})
renderer.setSize(width,height,false)
renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFSoftShadowMap
renderer.toneMapping=T.NeutralToneMapping;renderer.toneMappingExposure=.85
const shoot=lens(renderer,width,height,camera)
const pmrem=new T.PMREMGenerator(renderer)
const room=new RoomEnvironment()
scene.environment=pmrem.fromScene(room,.03).texture
pmrem.dispose();room.dispose()
scene.environmentIntensity=.69
const hemi=new T.HemisphereLight(0xfffaf2,0xffdbce,1.53);scene.add(hemi)
const sun=new T.DirectionalLight(0xffedd0,2.16)
sun.position.set(-5,8,4);sun.castShadow=true
sun.shadow.mapSize.set(2048,2048)
Object.assign(sun.shadow.camera,{left:-6,right:6,top:6,bottom:-6,near:.1,far:26})
sun.shadow.normalBias=.014;sun.shadow.bias=-.00025
scene.add(sun)
const rim=new T.DirectionalLight(0xfff5d9,2.3);rim.position.set(4,5,-5);scene.add(rim)
const outdoors=group(scene),earth=meadow(outdoors),plane=flight(outdoors)
const grassSky=sky(),glassSky=sky(true)
const actor=makeMascot();outdoors.add(actor.group)
const grounding=contact(outdoors,0,0,0,3,1.73,.57)
const timeline=await fetch('/web/data/timeline.json').then(r=>r.json())
const {beats,total}=timeline
const clip=(id)=>beats.find(b=>b.id===id)
const artist=(t,x,y,z,s,angle,action)=>{
  const a=actor.group
  a.position.set(x,y,z);a.scale.setScalar(s);a.rotation.y=angle
  actor.pose(t,action)
  grounding.position.set(x,y+.02,z);grounding.scale.setScalar(s)
  grounding.rotation.set(-pi/2,0,-angle)
}
const frame=(x,y,z,tx,ty,tz,fov=31.5)=>{
  camera.fov=fov;camera.updateProjectionMatrix()
  camera.position.set(x,y,z);camera.lookAt(tx,ty,tz)
}
const innerSet=makeInside();scene.add(innerSet.group)
const action=makeWorkshop(outdoors,artist,frame)
function render(time,mode='film'){
  const b=beats.findLast(b=>b.start<=time)||beats[0],id=b.id
  const p=Math.max(0,Math.min(1,(time-b.start)/b.dur))
  const t=id==='cover'?0:time
  const inner=inside.includes(id)
  const cover=id==='cover'
  outdoors.visible=!inner
  scene.background=inner?glassSky:grassSky
  scene.fog=inner?null:new T.FogExp2(0xfff7db,.027)
  plane.visible=cover
  earth.post.visible=cover
  earth.pose(t)
  innerSet.group.visible=inner
  if(inner){
    frame(0,3.35,12,0,.5,0,34)
    innerSet.pose(id,p,t)
    shoot(scene,12,.24)
  }else{
    const [f,strength]=action(id,p,t,t-(b.voice_start||0))
    shoot(scene,f,strength)
  }
  c.drawImage(renderer.domElement,0,0,1920,1080)
  if(mode!=='clean')paintTitles(c,b,time,beats,total,mode)
}
window.render=render;window.timeline=timeline;window.exportFilm=opts=>project(canvas,render,opts)
window.still=(id,p,mode='film')=>{
  const b=clip(id)
  render(b.start+p*b.dur,mode)
  return canvas.toDataURL('image/png').split(',')[1]
}
render(0)
window.ok=true
