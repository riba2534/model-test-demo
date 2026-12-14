import * as T from 'three'
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
export const v=(...xyz)=>new T.Vector3(...xyz)
export const clamp=x=>Math.min(1,Math.max(0,x)), ease=x=>(x=clamp(x),x*x*(3-2*x))
export const step=(x,a,b)=>ease((x-a)/(b-a))
export const mix=(a,b,p)=>a+(b-a)*p
export const pi=Math.PI
export const pal={ink:0x24354b,cream:0xffedcb,orange:0xf56129,mint:0x42c6af,blue:0x3996c1,brass:0xffb24e}
export function seed(n=34){return ()=>((n=Math.imul(1664525,n)+1013904223|0)>>>0)/4294967296}
const mats=new Map()
export function mat(c,options={}){
  if(c?.isMaterial)return c
  const key=c+'|'+JSON.stringify(options)
  if(!mats.has(key))mats.set(key,new T.MeshStandardMaterial({color:c,roughness:.55,envMapIntensity:.32,...options}))
  return mats.get(key)
}
export function group(parent,x=0,y=0,z=0){
  const g=new T.Group()
  g.position.set(x,y,z);parent?.add(g);return g
}
export function mesh(g,geometry,color,x=0,y=0,z=0){
  const ob=new T.Mesh(geometry,mat(color))
  ob.position.set(x,y,z);ob.castShadow=ob.receiveShadow=true;g.add(ob);return ob
}
const sphere=new T.SphereGeometry(1,32,20)
export function ball(g,c,x,y,z,a,b=a,d=a){
  const o=mesh(g,sphere,c,x,y,z);o.scale.set(a,b,d);return o
}
export function box(g,c,x,y,z,w,h,d,r=.05){
  return mesh(g,new RoundedBoxGeometry(w,h,d,4,Math.min(r,w/2,h/2,d/2)),c,x,y,z)
}
export function tube(g,c,points,r,steps=40){
  return mesh(g,new T.TubeGeometry(new T.CatmullRomCurve3(points.map(p=>v(...p))),steps,r,12,false),c)
}
export function ring(g,c,x,y,z,r,width){
  return mesh(g,new T.TorusGeometry(r,width,14,72),c,x,y,z)
}
export function plate(g,c,x,y,z,r,h){
  return mesh(g,new T.CylinderGeometry(r,r,h,72),c,x,y,z)
}
// Batch fixed scenery into one draw per material. All vertices stay in parent space.
export function bake(g,cast=false,receive=true){
  const buckets=new Map()
  g.updateWorldMatrix(true,true)
  const inv=g.matrixWorld.clone().invert()
  g.traverse(o=>{
    if(!o.isMesh)return
    const geo=o.geometry.index?o.geometry.toNonIndexed():o.geometry.clone()
    geo.applyMatrix4(new T.Matrix4().multiplyMatrices(inv,o.matrixWorld))
    if(!buckets.has(o.material))buckets.set(o.material,[])
    buckets.get(o.material).push(geo)
  })
  g.clear()
  for(const [m,items] of buckets){
    const o=mesh(g,mergeGeometries(items),m)
    o.castShadow=cast;o.receiveShadow=receive
    for(const i of items)i.dispose()
  }
  return g
}
export function paint(w,h,draw){
  const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h
  const ctx=canvas.getContext('2d')
  draw?.(ctx,w,h)
  const tex=new T.CanvasTexture(canvas)
  tex.anisotropy=8;tex.colorSpace=T.SRGBColorSpace
  return [tex,ctx]
}
export function panel(g,x,y,z,w,h,texture){
  const m=new T.MeshBasicMaterial({map:texture,transparent:true,depthWrite:false})
  const a=mesh(g,new T.PlaneGeometry(w,h),m,x,y,z)
  a.receiveShadow=a.castShadow=false
  return a
}
let shadeTex
export function contact(g,x,y,z,w,d,strength=.38){
  shadeTex??=paint(256,256,c=>{
    const grad=c.createRadialGradient(128,128,1,128,128,128)
    for(const [p,o] of [[0,1],[.35,.76],[.65,.3],[1,0]])grad.addColorStop(p,'rgba(32,18,10,'+o+')')
    c.fillStyle=grad;c.fillRect(0,0,256,256)
  })[0]
  const o=panel(g,x,y,z,w,d,shadeTex);o.rotation.x=-pi/2;o.material.opacity=strength;return o
}
export function text(c,str,x,y,size,color,weight=700,align='left',family='"PingFang SC", sans-serif'){
  c.fillStyle=color;c.font=weight+' '+size+'px '+family;c.textAlign=align;c.textBaseline='middle';c.fillText(str,x,y)
}
export function rect(c,x,y,w,h,r,col){
  c.fillStyle=col;c.beginPath();c.roundRect(x,y,w,h,r);c.fill()
}
export function label(g,str,x,y,z,w,h,color='#fff6dc',font='"Avenir Next","PingFang SC"'){
  const [tex]=paint(Math.round(256*w/h),256,(c,W)=>text(c,str,W/2,132,182,color,800,'center',font))
  return panel(g,x,y,z,w,h,tex)
}
export function envelope(g,x=0,y=0,z=0){
  const a=group(g,x,y,z)
  box(a,0xfff9e6,0,0,0,1.55,1,.19,.095)
  for(const s of [-1,1]){
    box(a,0xe4b687,s*.365,.198,.102,.85,.038,.03,.014).rotation.z=s*.63
    box(a,0xe4b687,s*.489,-.29,.101,.61,.028,.023,.01).rotation.z=-s*.56
  }
  ball(a,0xe34225,0,-.056,.115,.171,.171,.052)
  ring(a,0xff9172,0,-.056,.153,.113,.009)
  ball(a,0xff9372,0,-.05,.162,.055,.052,.008)
  return a
}
