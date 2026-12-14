import {type Save,clamp,wrap,missions,distance,records,countLogs} from './mission.ts'
import type {Barrier} from './world.ts'
export const el=<E extends HTMLElement=HTMLElement>(id:string)=>document.getElementById(id) as E
export const icon=(path:string)=>'<svg viewBox="0 0 24 24" aria-hidden="true">'+path+'</svg>'
export function headsUp(barriers:Barrier[]){
 const marker=el('marker'),ping=el('ping'),map=el<HTMLCanvasElement>('map'),degrees=el('degrees')
 const use=el('use')
 const ctx=map.getContext('2d')!
 const {sin,cos,PI,atan2}=Math
 let target=-1,lastStage=-1,lastFound=-1
 const labels=['N','NE','E','SE','S','SW','W','NW']
 for(let i=-36;i<36;i++){
  const b=document.createElement('i')
  if(i%3===0){b.className='big';b.textContent=labels[(i/3+16)%8]}
  degrees.append(b)
 }
 function drawMap(s:Save,goal:typeof missions[number]){
  const c=ctx
  c.clearRect(0,0,300,300);c.save();c.translate(150,150)
  const dot=(x:number,z:number,r:number,color:string)=>{c.fillStyle=color;c.beginPath();c.arc(x,z,r,0,2*PI);c.fill()}
  c.beginPath();c.arc(0,0,145,0,2*PI);c.strokeStyle='#fff9';c.lineWidth=2;c.stroke();c.clip()
  dot(0,0,145,'#071d2ccc');c.save();c.rotate(-s.yaw);c.translate(-s.x*5,-s.z*5)
  c.fillStyle='#dbeef511'
  for(let i=-12;i<=12;i++){c.fillRect(i*40,-500,1,1000);c.fillRect(-500,i*40,1000,1)}
  c.fillStyle='#81969d77'
  for(const b of barriers){
   if(distance(s,b)>50)continue
   if('r' in b){if(b.r>.7)dot(b.x*5,b.z*5,b.r*5,'#abc3c6aa');continue}
   c.fillRect((b.x-b.w*.5)*5,(b.z-b.d*.5)*5,b.w*5,b.d*5)
  }
  dot(-255,-760,505,'#0008')
  c.lineWidth=2;c.strokeStyle='#adcadd';c.stroke()
  records.forEach((r,i)=>{if(!(s.found&(1<<i)))dot(r.x*5,r.z*5,5,'#82faf2')})
  c.restore()
  const a=atan2(goal.x-s.x,s.z-goal.z)-s.yaw
  const r=Math.min(129,distance(goal,s)*5)
  c.translate(sin(a)*r,-cos(a)*r);c.rotate(PI/4);c.fillStyle='#ff793e';c.fillRect(-7,-7,14,14);c.strokeStyle='white';c.strokeRect(-7,-7,14,14)
  c.restore();c.save();c.translate(150,150)
  c.beginPath();c.moveTo(0,-18);c.lineTo(11,11);c.lineTo(0,6);c.lineTo(-11,11);c.closePath();c.fillStyle='#fff';c.fill()
  c.font='bold 21px monospace';c.textAlign='center'
  c.fillText('N',-sin(s.yaw)*125,-cos(s.yaw)*125+7);c.restore()
 }
 function update(s:Save,project:(x:number,y:number,z:number)=>{x:number,y:number,z:number}){
  const m=missions[s.stage]
  const l=distance(s,m)
  if(s.stage!==lastStage||s.found!==lastFound){
   el('phase').textContent='03 号站　/　0'+(s.stage+1)+'　·　06'
   el('objective').textContent=m.task
   el('progress').innerHTML=missions.map((_,i)=>'<i class="'+(i<=s.stage?'lit':'')+'"></i>').join('')
   el('logs').querySelector('span')!.textContent='档案 '+countLogs(s.found)+' / 3'
   lastStage=s.stage;lastFound=s.found
  }
  const p=project(m.x,m.y,m.z)
  const angle=wrap(atan2(m.x-s.x,s.z-m.z)-s.yaw)
  const dir=p.z>1||Math.abs(p.x)>.88
  const hint=(dir&&angle<0?'‹　':'')+m.label+'　'+Math.ceil(l)+' m'+(dir&&angle>=0?'　›':'')
  const label=marker.querySelector('span')!
  if(label.textContent!==hint)label.textContent=hint
  const x=dir?(angle<0?.09:.91):clamp(.5+p.x*.5,.09,.91)
  const y=dir?.48:clamp(.5-p.y*.5,x<.32&&innerWidth<=600?.41:.28,.75)
  marker.style.left='clamp(84px, '+x*100+'%, 100% - 84px)';marker.style.top=y*100+'%'
  degrees.style.transform='translateX('+(-876-wrap(s.yaw)*288/PI)+'px)'
  const log=records.findIndex((r,i)=>!(s.found&(1<<i))&&distance(s,r)<2.6)
  target=l<m.r?-2:log
  use.hidden=target===-1
  const action=target===-2?['开始校准','接通屏蔽塔','交谈','开启暗格','查看芯片箱','俯瞰发动机井'][s.stage]:'拾取记录'
  if(use.dataset.action!==action){
   use.innerHTML='<kbd>E</kbd>'+action;use.dataset.action=action
  }
  ping.hidden=true
  for(const [i,r] of records.entries()){
    if(s.found&(1<<i)||distance(r,s)>12)continue
    const q=project(r.x,1.22,r.z)
    if(q.z>1||Math.abs(q.x)>.95||Math.abs(q.y)>.7)continue
    ping.hidden=false;ping.style.left=(q.x+1)*50+'%';ping.style.top=(1-q.y)*50+'%';break
  }
  drawMap(s,m)
 }
 return {update,get target(){return target}}
}
