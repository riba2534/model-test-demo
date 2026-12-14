import * as T from 'three'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js'
import {missions,records} from './mission.ts'
import type {Barrier} from './world.ts'

type Pt=[number,number,number]
const v=(p:Pt)=>new T.Vector3(...p)
const up=v([0,1,0])
export function texture(w:number,h:number,draw:(c:CanvasRenderingContext2D)=>void){
  const canvas=document.createElement('canvas')
  canvas.width=w;canvas.height=h
  draw(canvas.getContext('2d')!)
  const t=new T.CanvasTexture(canvas)
  t.colorSpace=T.SRGBColorSpace;t.anisotropy=4
  return t
}
const radial=texture(128,128,c=>{
 const g=c.createRadialGradient(64,64,0,64,64,64)
 g.addColorStop(0,'white');g.addColorStop(.08,'#ffffffd7');g.addColorStop(.24,'#ffffff57');g.addColorStop(.6,'#ffffff18');g.addColorStop(1,'#ffffff00')
 c.fillStyle=g;c.fillRect(0,0,128,128)
})
export function shine(parent:T.Object3D,x:number,y:number,z:number,hex:number,diameter:number){
 const s=new T.Sprite(new T.SpriteMaterial({color:hex,map:radial,transparent:true,blending:T.AdditiveBlending,depthWrite:false,toneMapped:false}))
 s.position.set(x,y,z);s.scale.setScalar(diameter);parent.add(s)
 return s
}
function batch(parent:T.Object3D){
 const meshes=new Map<number,T.BufferGeometry[]>()
 const put=(g:T.BufferGeometry,c:number,p:Pt,q?:T.Quaternion)=>{
   const b=g.index?g.toNonIndexed():g
   if(q)b.applyQuaternion(q)
   b.translate(...p)
   const color=new T.Color(c)
   const a=new Float32Array(b.attributes.position.count*3)
   for(let i=0;i<a.length;i+=3)color.toArray(a,i)
   b.setAttribute('color',new T.BufferAttribute(a,3))
   const key=c===ice?0:1
   if(!meshes.has(key))meshes.set(key,[])
   meshes.get(key)!.push(b)
 }
 const rod=(a:Pt,b:Pt,r:number,c:number,n=10)=>{
   const travel=v(b).sub(v(a))
   put(new T.CylinderGeometry(r,r,travel.length(),n),c,v(a).lerp(v(b),.5).toArray(),new T.Quaternion().setFromUnitVectors(up,travel.normalize()))
 }
 const box=(p:Pt,size:Pt,c:number,round=0)=>put(round?new RoundedBoxGeometry(...size,2,round):new T.BoxGeometry(...size),c,p)
 const cable=(points:Pt[],r:number,c:number)=>put(new T.TubeGeometry(new T.CatmullRomCurve3(points.map(v)),18,r,7),c,[0,0,0])
 const finish=()=>{
  for(const [key,list] of meshes){
   const part=new T.Mesh(mergeGeometries(list),new T.MeshStandardMaterial({roughness:key?.56:.83,metalness:key?.22:0,vertexColors:true}))
   part.castShadow=part.receiveShadow=true
   parent.add(part)
  }
 }
 return {box,rod,finish,cable}
}
const alu=0xabbcc0,grey=0x596973,iron=0x273038,dark=0x121c24,ice=0xe0ebef,red=0xb4371d,ochre=0xe4953b
function label(root:T.Object3D,p:Pt,size:[number,number],map:T.Texture){
 const m=new T.Mesh(new T.PlaneGeometry(...size),new T.MeshStandardMaterial({map,roughness:.71,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-2}))
 m.position.set(...p);root.add(m)
 return m
}
function tower(index:number){
 const g=new T.Group()
 const {rod,box,cable,finish}=batch(g)
 for(let i=0;i<3;i++){
   const angle=(i*2/3+.25)*Math.PI,x=Math.sin(angle),z=Math.cos(angle)
   const pt=(u:number,y:number):Pt=>[x*u,y,z*u]
   rod(pt(.06,2.86),pt(1.2,0),.074,iron)
   rod(pt(.098,2.78),pt(.88,.8),.11,alu)
   rod(pt(.53,1.69),pt(.68,1.315),.113,red)
   rod(pt(.025,.85),pt(.87,.85),.026,iron)
   box(pt(1.2,.045),[.47,.08,.36],grey)
   box(pt(1.2,.095),[.48,.025,.38],ice)
   rod(pt(1.2,-.02),pt(1.2,.31),.036,grey)
   cable([pt(.16,2.99),pt(.82,1.8),pt(1.5,.69),pt(2.2,0)],.012,dark)
 }
 rod([0,.86,0],[0,4.74,0],.106,grey)
 for(let j=0;j<9;j++)rod([0,2.24+j*.22,0],[0,2.3+j*.22,0],.147,iron)
 rod([0,3.13,0],[0,3.62,0],.18,alu)
 rod([0,3.2,0],[0,3.37,0],.187,red)
 rod([0,4.71,0],[0,5.64,0],.022,iron)
 box([0,.96,.24],[.65,.82,.41],alu,.042)
 box([0,1.02,.462],[.52,.38,.043],dark,.021)
 box([0,1.39,.23],[.67,.06,.43],ice)
 for(let j=0;j<7;j++)box([-.2+.067*j,.68,.448],[.033,.12,.031],grey)
 cable([[-.38,.77,.15],[-.49,1.4,.2],[-.14,2.4,.18],[-.16,4,0]],.032,dark)
 const arm=new T.Group();g.add(arm);arm.position.y=4.28
 const a=batch(arm)
 a.rod([-1.47,0,0],[1.56,0,0],.059,grey)
 a.rod([0,-.44,0],[1.39,0,0],.029,iron)
 a.box([-.93,.16,0],[1.19,.64,.16],dark,.04)
 a.box([-.93,.5,0],[1.2,.055,.18],ice)
 a.box([-.93,.16,.09],[1.1,.55,.028],grey)
 for(let k=0;k<8;k++)for(let i=0;i<4;i++)
  a.box([-1.402+k*.134,-.032+i*.128,.116],[.115,.113,.048],iron)
 a.rod([1.34,-.41,0],[1.34,.78,0],.031,iron)
 for(let i=0;i<4;i++)a.rod([1.34,.2+i*.16,-.37],[1.34,.2+i*.16,.37],.024,alu)
 a.box([0,0,0],[.41,.38,.4],grey,.03)
 a.finish()
 label(g,[0,1.02,.487],[.47,.34],texture(320,192,c=>{
   c.fillStyle='#14242d';c.fillRect(0,0,320,192);c.fillStyle='#d8ecfa';c.font='bold 28px monospace';c.fillText('UEG / RF-0'+(index+1),19,42)
   for(let i=0;i<37;i++){let h=14+54*Math.pow(Math.sin(i*.21),8);c.fillStyle=i%14==0?'#ff9a47':'#94ffec';c.fillRect(24+i*7.5,150-h,4,h)}
 }))
 finish()
 const led=shine(g,0,5.64,0,0xff3912,.65)
 const ding=shine(g,.215,1.29,.475,0xff5b18,.26)
 const pin=new T.Mesh(new T.SphereGeometry(.05,10,8),new T.MeshBasicMaterial({color:0xff4916}))
 pin.position.copy(led.position);g.add(pin)
 return {g,tick:(t:number,online:boolean)=>{
   arm.rotation.y=.52*Math.sin(t*.23+index*2.2)+(index===1?-.45:.11)
   const color=online?0x51ffcb:0xff4313
   led.material.color.setHex(color);ding.material.color.setHex(color);pin.material.color.setHex(color)
   led.material.opacity=online?.75:.4+.6*Math.pow(Math.sin(t*3.2+index),8)
 }}
}
function monument(){
 const g=new T.Group(),{rod,box,finish}=batch(g)
 box([0,.1,.9],[9,.24,4.24],grey,.05)
 box([0,.23,.9],[9.08,.026,4.26],ice)
 box([0,1.88,.02],[8.14,3.53,.58],iron,.044)
 box([0,3.66,.02],[8.22,.07,.6],ice,.012)
 for(let i=-4;i<=4;i++){
  box([i*.916,.28,1.48],[.8,.16,1.73],alu,.018)
  box([i*.916,.37,1.48],[.73,.042,1.53],i===0?iron:ice,.012)
  if(i!==0)box([i*.916,.401,1.73],[.31,.008,.57],0xc3d0dc)
 }
 for(const x of [-4.05,1.83,3.99])box([x,1.95,.323],[.034,3.35,.024],grey)
 for(let y=.39;y<3.54;y+=.36){
  box([2.9,y,.331],[1.94,.33,.043],dark)
  for(const dx of [-.82,.82])rod([2.9+dx,y,.352],[2.9+dx,y,.378],.025,alu)
  box([2.9,y,.37],[.49,.038,.07],grey)
 }
 finish()
 label(g,[-1.06,1.931,.322],[5.73,3.32],texture(1536,886,c=>{
  c.fillStyle='#212d34';c.fillRect(0,0,1536,886)
  c.strokeStyle='#829097';c.lineWidth=4
  for(let i=0;i<4;i++){
    c.beginPath();c.ellipse(768,165,106-i*29,106,0,0,Math.PI*2);c.stroke()
  }
  for(let i=-3;i<=3;i++){
   const w=Math.sqrt(106*106-i*i*29*29)
   c.beginPath();c.moveTo(768-w,165+29*i);c.lineTo(768+w,165+29*i);c.stroke()
  }
  for(const dx of [-1,1])for(let i=0;i<16;i++){
    c.save();c.translate(768,165);c.rotate(dx*(.14*i+.085));c.beginPath();c.ellipse(0,124,14,4,.52*dx,0,2*Math.PI);c.fillStyle='#b1bec4';c.fill();c.restore()
  }
  c.fillStyle='#bdc7cb';c.textAlign='center';c.font='bold 55px sans-serif';c.fillText('联 合 政 府 永 久 纪 念 碑',768,377)
  c.font='bold 44px sans-serif';c.fillText('PERMANENT MEMORIAL OF THE UEG',768,448)
  c.fillStyle='#8e9ca0';c.font='24px sans-serif';c.fillText('IN MEMORY OF THOSE WHO GAVE THEIR LIVES FOR THE WANDERING EARTH PROJECT',768,521)
  c.fillRect(101,563,1334,2)
  for(let k=0;k<3;k++){
    c.font='500 29px sans-serif';c.fillText(['致先行者','致守望者','致后来者'][k],287+k*480,678)
    c.font='18px monospace';c.fillText(['FOR THE PIONEERS','FOR THE WATCHERS','FOR THOSE TO COME'][k],287+k*480,726)
    for(let j=0;j<5;j++)c.fillRect(123+k*480,754+j*10,329-(k*73+j*111)%64,2)
  }
 }))
 const drawer=new T.Group();g.add(drawer);drawer.position.set(2.9,1.16,.4)
 const d=batch(drawer)
 d.box([0,0,0],[1.7,.28,1.2],dark,.03)
 for(let i=0;i<10;i++)d.box([i*.15-.69,.16,.22],[.11,.03,.43],alu)
 d.box([0,0,.6],[1.78,.315,.05],grey)
 d.box([0,0,.65],[.49,.038,.07],alu)
 d.finish()
 return {g,drawer}
}
function caseKit(){
 const g=new T.Group(),a=batch(g)
 a.box([0,.38,0],[1.52,.74,.92],iron,.07)
 for(let i=0;i<4;i++)a.box([-.68+.45*i,.38,0],[.07,.78,.95],grey)
 a.box([0,.8,0],[1.49,.09,.94],alu,.026)
 for(let i=0;i<10;i++)for(let j=0;j<6;j++){
  const x=i*.139-.625,z=j*.139-.347
  a.box([x,.86,z],[.125,.074,.125],grey,.009)
  a.rod([x,.899,z],[x,.92,z],.043,iron)
 }
 a.rod([.094,.915,0],[.094,1.216,0],.083,red,18)
 a.rod([.094,1.21,0],[.094,1.254,0],.087,dark,18)
 for(const x of [-.57,.57]){
  a.box([x,.717,.5],[.136,.2,.04],dark)
  a.box([x,.718,.522],[.071,.12,.023],ochre)
 }
 a.finish()
 label(g,[0,.448,.474],[.4,.19],texture(512,220,c=>{
  c.fillStyle='#bd401d';c.fillRect(0,0,512,220);c.font='bold 67px monospace';c.fillStyle='white';c.fillText('OFFLINE',29,102);c.font='41px monospace';c.fillText('UEG   /   550W',28,175)
 }))
 return g
}
export function props(scene:T.Scene){
 const barriers:Barrier[]=[]
 const towers=[[-3,1],[9,-9],[-14,-21]].map(([x,z],i)=>{
   const t=tower(i);t.g.position.set(x,0,z);scene.add(t.g);barriers.push({x,z,r:1.2});return t
 })
 const memorial=monument();scene.add(memorial.g);memorial.g.position.z=-16
 barriers.push({x:0,z:-15.3,w:8.5,d:3.5})
 const kit=caseKit();scene.add(kit);kit.position.set(5,0,-11.5)
 barriers.push({x:5,z:-11.5,w:1.56,d:.93})
 const stamps=records.map(r=>{
  const obj=new T.Group(),a=batch(obj)
  obj.position.set(r.x,0,r.z)
  a.box([0,.22,0],[.79,.45,.59],grey,.028)
  a.box([0,.45,0],[.8,.11,.6],red,.027)
  a.box([0,.515,0],[.81,.032,.6],ice)
  for(let i of [-1,1])a.box([.24*i,.27,0],[.066,.54,.62],dark)
  a.box([0,.56,0],[.21,.083,.33],iron,.024)
  a.finish();scene.add(obj)
  barriers.push({x:r.x,z:r.z,r:.49})
  return shine(obj,0,.63,.09,0x7bffed,.6)
 })
 const stakes=new T.Group(),b=batch(stakes)
 for(let i=-4;i<=4;i++){
   const x=missions[5].x+i*3,z=-53+(x+23)*-.31
   b.rod([x,0,z],[x,1.64,z],.051,alu)
   b.rod([x,1.28,z],[x,1.57,z],.055,red)
   if(i!==4)b.cable([[x,1,z],[x+1.5,.58,z-.47],[x+3,1,z-.93]],.022,dark)
   if(i%2===0)shine(stakes,x,1.67,z,0xff4009,.89)
 }
 b.finish();scene.add(stakes)
 return {barriers, update:(t:number,stage:number,found:number,dt:number)=>{
  towers.forEach((s,i)=>s.tick(t,stage>i||i===2))
  stamps.forEach((s,i)=>{s.visible=!(found&(1<<i));s.material.opacity=.7+Math.sin(t*3)*.29})
  memorial.drawer.position.z=T.MathUtils.damp(memorial.drawer.position.z,stage>=4?.99:-.28,4,dt)
 }}
}
