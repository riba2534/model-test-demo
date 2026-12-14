import {shaft,type Barrier} from './world.ts'
export const missions = [
  {x:-3,z:1,y:3.4,task:'校准第一座屏蔽塔',label:'屏蔽塔 A',r:3.6},
  {x:9,z:-9,y:3.4,task:'接通第二座屏蔽塔',label:'屏蔽塔 B',r:3.6},
  {x:-3,z:-9,y:2.1,task:'与大使会合',label:'大使',r:3.3},
  {x:2.5,z:-15.5,y:2.2,task:'解开纪念碑的暗格',label:'纪念碑',r:3.6},
  {x:5,z:-11.5,y:1.5,task:'处置离线芯片',label:'芯片箱',r:3.2},
  {x:-23,z:-49,y:1.65,task:'前往发动机井边缘',label:'观测点',r:3.6},
] as const
export const records=[
  {x:-12,z:5,id:'01',name:'最后一条简讯',text:'屏幕停在 13:22。信号消失前，所有人的手机都收到了一模一样的极光照片。'},
  {x:15,z:-16,id:'02',name:'离线测试',text:'拔掉网络，摘下耳机。那道声音仍在。有人用铅笔把这句话圈了三遍。'},
  {x:-14,z:-24,id:'03',name:'南极观察日记',text:'这里没有蚂蚁。可从高处向下看，冰原上全是细小的足迹。'}
]
export const clamp=(v:number,l:number,h:number)=>Math.max(l,Math.min(v,h))
export const wrap=(v:number)=>Math.atan2(Math.sin(v),Math.cos(v))
export const distance=(a:{x:number,z:number},b:{x:number,z:number})=>Math.hypot(a.x-b.x,a.z-b.z)
export type Save = {stage:number,found:number,kept:boolean,x:number,z:number,yaw:number}
export const initial:Save={stage:0,found:0,kept:false,x:0,z:10,yaw:0}
export function readProgress(raw:string|null):Save|null{
  if(!raw)return null
  try{
    const s=JSON.parse(raw)
    if(!Number.isInteger(s.stage)||s.stage<0||s.stage>=missions.length||!Number.isInteger(s.found)||s.found<0||s.found>7||typeof s.kept!=='boolean'||![s.x,s.z,s.yaw].every(Number.isFinite)||Math.abs(s.x)>46||s.z< -57||s.z>28)return null
    return s
  }catch{return null}
}
export const countLogs=(bits:number)=>records.filter((_,i)=>bits&(1<<i)).length
export function resolve(p:{x:number,z:number},objects:Barrier[],r=.34){
  p.x=clamp(p.x,-43,45);p.z=clamp(p.z,-56,27)
  for(let j=0;j<2;j++)for(const b of objects){
    let x=p.x-b.x,z=p.z-b.z,d=r
    if('r' in b)d+=b.r
    else{
      const dx=x-clamp(x,-b.w/2,b.w/2),dz=z-clamp(z,-b.d/2,b.d/2)
      if(dx===0&&dz===0){
        if(b.w/2-Math.abs(x)<b.d/2-Math.abs(z))p.x=b.x+Math.sign(x||1)*(b.w/2+r)
        else p.z=b.z+Math.sign(z||1)*(b.d/2+r)
        continue
      }
      x=dx;z=dz
    }
    const len=Math.hypot(x,z)
    if(len<d){
      p.x+=(len>0?x/len:1)*(d-len)
      p.z+=(len>0?z/len:0)*(d-len)
    }
  }
  const l=distance(p,shaft)
  if(l<shaft.r+2.3){
    p.x=shaft.x+(p.x-shaft.x)*(shaft.r+2.3)/l
    p.z=shaft.z+(p.z-shaft.z)*(shaft.r+2.3)/l
  }
}
// The four bits are the copper contacts at north, east, south and west.
export const solved=[6,12,6,9,5,6,6,3,9]
export const turn=(mask:number)=>((mask<<1)|(mask>>3))&15
export function circuit(){
  // Entry on the left of the middle row, output on the right.
  const path=solved
  return path.map((v,i)=>{
    for(let k=0;k<[1,1,2,0,2,1,2,3,1][i];k++)v=turn(v)
    return v
  })
}
export function trace(a:number[]){
  const seen=new Set<number>(),queue:number[]=a[3]&8?[3]:[]
  while(queue.length){
    const n=queue.pop()!
    if(seen.has(n))continue
    seen.add(n)
    ;[-3,1,3,-1].forEach((step,k)=>{
      if(step===1&&n%3===2||step===-1&&n%3===0)return
      if((a[n]&(1<<k))&&(a[n+step]&(1<<((k+2)%4))))queue.push(n+step)
    })
  }
  return {seen,complete:seen.has(5)&&!!(a[5]&2)}
}
export function pulse(time:number,stage:number,round:number,misses:number){
 const center=[.32,.73,.48,.24][(round+stage)%4]
 const half=.107-.015*round-.011*stage+Math.min(.1,.023*misses)
 const pos=.5-Math.cos(time*(1.9+stage*.46+round*.23))*.5
 return {pos,center,half,hit:Math.abs(pos-center)<=half}
}
