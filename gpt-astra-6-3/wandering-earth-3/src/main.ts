import {expedition} from './game/expedition.ts'
import {paths} from './game/navigation.ts'
import {el,icon,headsUp} from './game/hud.ts'
import {Soundscape} from './game/sound.ts'
import {type Save,missions,records,countLogs,initial,readProgress,circuit,turn,trace,pulse,clamp,wrap} from './game/mission.ts'

type Mode='home'|'guide'|'walk'|'tune'|'dialogue'|'puzzle'|'choice'|'burn'|'fly'|'end'|'pause'|'log'|'archive'|'restart'
const game=el('game'),canvas=el<HTMLCanvasElement>('world'),panel=el('panel'),say=el('say')
const key='ueg03-ants-game-v1'
const audio=new Soundscape()
const keys=new Set<string>()
let mode:Mode='home',parent:Mode='home',last:Mode='home'
let state:Save={...initial},saved:Save|null=null,elapsed=0,tick=0,noticeTime=0,talk=0,run=false
let world:ReturnType<typeof expedition>,hud:ReturnType<typeof headsUp>
let joy={x:0,y:0,id:-1},pan={x:0,y:0,id:-1}
let selected=0,board=circuit(),round=0,misses=0,stamp=0,locked=false,confirmAt=0
let findPath:ReturnType<typeof paths>,trail:{x:number,z:number}[]=[],trailStarted=0
try{saved=readProgress(localStorage.getItem(key));audio.muted=localStorage.getItem(key+'-muted')==='1'}catch{}
function persist(checkpoint:Save=state){
 saved={...checkpoint}
 try{localStorage.setItem(key,JSON.stringify(saved))}catch{}
}
function soundIcon(){
 const b=el('sound')
 b.innerHTML=icon('<path d="M3 9h4l5-4v14l-5-4H3z"/>'+(audio.muted?'<path d="m16 9 6 6m0-6-6 6"/>':'<path d="M16 8q3 4 0 8m3-11q5 7 0 14"/>'))
 b.setAttribute('aria-label',audio.muted?'开启声音':'关闭声音');b.title=b.getAttribute('aria-label')+' · M'
}
function fullscreenIcon(){
 el('full').innerHTML=icon(document.fullscreenElement?'<path d="M3 8h5V3m8 0v5h5M3 16h5v5m8 0v-5h5"/>':'<path d="M3 8V3h5m8 0h5v5M3 16v5h5m8 0h5v-5"/>')
 el('full').setAttribute('aria-label',document.fullscreenElement?'退出全屏':'全屏')
}
function tell(text:string,len=3.1){
 el('notice').textContent=text;el('notice').hidden=false
 noticeTime=tick+len
}
function release(){
 keys.clear();joy={x:0,y:0,id:-1};pan.id=-1
 el('stick').firstElementChild!.setAttribute('style','')
}
function setMode(m:Mode){
 mode=m;game.dataset.state=m;elapsed=0
 el('backdrop').hidden=true;el('hud').hidden=m!=='walk';say.hidden=true
 el('skip').hidden=m!=='fly';el('toolbar').hidden=!['home','walk'].includes(m)
 el('notice').hidden=true;el('cut').style.opacity='0'
 release();trail=[]
 audio.paused=m==='pause'||m==='guide'||m==='archive'||m==='restart'
 audio.sync()
}
function home(){
 state={...initial};world.place(state)
 el('start').querySelector('span')!.textContent=saved?'继续行动':'开始行动'
 el('fresh').hidden=!saved;run=false;el('run').classList.remove('on')
 setMode('home')
}
function begin(resume:boolean){
 audio.init();audio.confirm()
 state=resume&&saved?{...saved}:{...initial}
 world.place(state);world.aim(state);setMode('walk');persist()
 tell(state.stage===0?'信号已中断。前往橙色标记，建立屏蔽区。':'行动已恢复　·　'+missions[state.stage].task)
}
function advance(){
 state.stage++;world.aim(state);persist();setMode('walk');audio.confirm()
 tell(['','一号塔已上线，前往第二座屏蔽塔。','屏蔽区已建立。去听听大使带来的消息。','用离线电路打开纪念碑的暗格。','暗格已打开。前往芯片箱。','前往井边，查看最后一次传输。'][state.stage])
}
function modal(m:Mode,code:string,title:string,body:string,actions:[string,()=>void][],close? :()=>void){
 setMode(m)
 panel.innerHTML='<small>'+code+'</small><h2 id="headline">'+title+'</h2>'+body
 for(const [i,[text,fn]] of actions.entries()){
  const b=document.createElement('button');b.className=i?'soft':'primary'
  b.textContent=text;b.onclick=fn;panel.append(b)
 }
 if(close){
  const b=document.createElement('button');b.className='close';b.textContent='×'
  b.setAttribute('aria-label','关闭');b.onclick=close;panel.append(b)
 }
 el('backdrop').hidden=false;panel.scrollTop=0
}
function dismiss(){setMode('walk')}
function pause(){
 if(mode==='walk')persist()
 modal('pause','UEG   /   03','行动暂停','<p>当前目标　'+missions[state.stage].task+'</p>',[
  ['继续行动',dismiss],['操作指南',guide],['查看档案',archive],['保存并返回标题',()=>{persist();home()}]
 ],dismiss)
}
function guide(){
 parent=mode
 const back=()=>parent==='pause'?pause():home()
 const mobile=matchMedia('(pointer:coarse)').matches||innerWidth<=850
 modal('guide','FIELD MANUAL','操作指南',
 '<p>点击橙色标记可自动前往目标，手动移动即可中断。雷达上的青色圆点是散落的记录。进度会在本机自动保存。</p>'+
 (mobile?'<h3>行走与观察</h3><p>拖动左下摇杆移动，滑动画面转动镜头。触碰右下角的奔跑图标切换速度。靠近目标后，点击出现的橙色按钮。</p>':
 '<h3>行走与观察</h3><p>W A S D 或方向键移动，按住 Shift 奔跑。拖动画面转动镜头，按 R 对准目标，E 或空格交互。</p><h3>控制</h3><p>Esc 暂停或返回，M 切换声音，F 切换全屏。</p>')+
 '<h3>调频与解锁</h3><p>游标到达青色区时锁定。点击电路块顺时针旋转，让电流从左侧流向右侧。</p>',[['返回',back]],back)
}
function archive(){
 last=mode
 const back=()=>last==='pause'?pause():dismiss()
 modal('archive','ARCHIVE   /   '+countLogs(state.found)+' OF 3','雪地档案',records.map((r,i)=>
  '<h3>'+r.id+'　'+((state.found&(1<<i))?r.name:'尚未找到')+'</h3><p>'+((state.found&(1<<i))?r.text:['在起点西边的车辙旁。','在雷达球前的补给区。','在西北方的备用屏蔽塔附近。'][i])+'</p>').join(''),[['返回',back]],back)
}
function collect(i:number){
 state.found|=1<<i;persist();audio.confirm()
 const r=records[i]
 modal('log','ARCHIVE   /   '+r.id,r.name,'<p>'+r.text+'</p>',[['收好记录',dismiss]],dismiss)
}
function tune(){
 round=misses=0;locked=false;stamp=tick
 modal('tune','SIGNAL   /   0'+(state.stage+1),'同步屏蔽频率',
 '<p>橙色游标进入青色区时，点击锁定或按空格。</p><div id="meter"><i></i><b></b></div><div id="result">已锁定　0 / 3</div>',[['锁定频率',lock]],dismiss)
}
function lock(){
 if(locked||mode!=='tune')return
 const p=pulse(tick-stamp,state.stage,round,misses)
 const text=el('result')
 if(p.hit){
  round++;misses=0;audio.chime(480+round*210,.35)
  text.style.color='var(--aqua)';text.textContent='已锁定　'+round+' / 3'
  stamp=tick
  if(round===3){locked=true;confirmAt=tick+.47;text.textContent='频率同步完成'}
 }else{
  misses++;text.textContent='偏离频段，请重试　'+round+' / 3';text.style.color='#ff955f'
  audio.chime(150,.18,.13,0,85)
 }
}
const lines=[
 ['大使','你也看见了吧？同一片天空，同一道光。'],
 ['联合政府代表','那是感官投影。只要还在联网，就分不清是谁在说话。'],
 ['大使','纪念碑里留着一套离线芯片。你来决定它们的命运。']
]
function subtitle(name:string,line:string,next=false){
 say.hidden=false;say.querySelector('b')!.textContent=name;say.querySelector('span')!.textContent=line;el('sayNext').hidden=!next
}
function speak(){
 if(talk>=lines.length){advance();return}
 const [who,text]=lines[talk++];subtitle(who,text,true);audio.chime(456,.09,.047)
}
function puzzle(){
 selected=3;board=circuit();locked=false
 modal('puzzle','MEMORIAL   /   550 W','接通离线电路',
  '<p>旋转线路，让左侧的青色信号抵达右侧橙色出口。</p><div id="circuit"></div><div id="result"></div>',[['重置线路',()=>{board=circuit();selected=3;locked=false;drawBoard()}]],dismiss)
 for(let i=0;i<9;i++){
  const b=document.createElement('button')
  b.setAttribute('aria-label','旋转电路 '+(i+1));b.onclick=()=>rotate(i);el('circuit').append(b)
 }
 drawBoard()
}
function drawBoard(){
 const {seen,complete}=trace(board)
 board.forEach((mask,i)=>{
  const b=el('circuit').children[i]
  b.className=(selected===i?'selected ':'')+(seen.has(i)?'power':'')
  const wires=['V0','H24','V24','H0'].map((s,k)=>mask&(1<<k)?'M12 12'+s:'').join('')
  b.innerHTML=icon('<path d="'+wires+'"/><circle cx="12" cy="12" r="2" fill="currentColor"/>')
 })
 el('result').textContent=complete?'已接通 · 暗格开启':''
 if(complete){locked=true;confirmAt=tick+.75;audio.confirm()}
}
function rotate(i:number){
 if(locked)return
 selected=i;board[i]=turn(board[i]);drawBoard();audio.chime(396,.065,.1,0,510)
}
function decide(){
 const select=(kept:boolean)=>{
  state.kept=kept
  persist({...state,stage:5})
  setMode('burn');audio.ignite()
  subtitle('联合政府代表',kept?'留下最后一枚。人类需要自己的记忆。':'切断连接。接下来的选择，由我们自己做。')
 }
 modal('choice','OFFLINE   /   550 W','最后一枚芯片',
  '<p>箱中的芯片即将熔毁。保留一枚，可以留下人类文明的副本，也可能让连接重新出现。</p>',[['全部熔毁',()=>select(false)],['保留一枚，销毁其余芯片',()=>select(true)]],dismiss)
}
function finish(){
 const n=countLogs(state.found)
 modal('end','THE WANDERING EARTH   /   ANTS',state.kept?'余烬中的记忆':'失联的自由',
   '<p>'+(state.kept?'最后一枚芯片在掌心里闪了一下。无人知晓，它是在告别，还是在等待下一次连接。':'最后的信号消失了。冰原上的人们第一次只听见了风声。')+'</p><h3>行动完成　·　雪地档案 '+n+' / 3</h3>'+
   '<p>'+(n===3?'三份记录合在一起，那幅无人拍摄过的极光又出现了。':'回到基地还可以寻找遗漏的记录。')+'</p>',[['返回基地探索',()=>{world.place(state);setMode('walk');tell('可继续收集记录，或在井边重看结局。')}],['重新开始',()=>begin(false)],['返回标题',home]])
}
function interact(){
 if(mode==='tune'){lock();return}
 if(mode==='puzzle'){rotate(selected);return}
 if(mode==='dialogue'){speak();return}
 if(mode==='home'){begin(true);return}
 if(mode!=='walk')return
 if(hud.target>=0){collect(hud.target);return}
 if(hud.target!==-2){world.aim(state);tell('已对准目标，靠近后可以交互。',1.8);return}
 const m=missions[state.stage];world.turn(state,m.x,m.z);audio.chime(600,.15)
 switch(state.stage){
  case 0:case 1:tune();break
  case 2:setMode('dialogue');talk=0;speak();break
  case 3:puzzle();break
  case 4:decide();break
  case 5:persist();setMode('fly');audio.depart();break
 }
}
function navigate(){
 if(mode!=='walk')return
 if(hud.target===-2){interact();return}
 if(trail.length){trail=[];return}
 trail=findPath(state,missions[state.stage]);trailStarted=tick
 if(!trail.length){tell('请绕开障碍物后再试。');return}
 audio.chime(700,.11,.06);tell('正在前往目标，移动可中断。',1.75)
}
function toggleRun(){run=!run;el('run').classList.toggle('on',run)}
function events(){
 el('marker').onclick=navigate
 el('start').onclick=()=>begin(true);el('guide').onclick=guide
 el('fresh').onclick=()=>modal('restart','RESTART','重新开始','<p>本机保存的站点进度和档案记录将被替换。</p>',[['确认重新开始',()=>begin(false)],['取消',home]],home)
 el('pause').onclick=pause;el('logs').onclick=archive;el('use').onclick=interact;el('sayNext').onclick=speak
 el('skip').onclick=finish;el('run').onclick=toggleRun
 el('sound').onclick=()=>{
  audio.init();audio.muted=!audio.muted;audio.sync();soundIcon();audio.chime()
  try{localStorage.setItem(key+'-muted',audio.muted?'1':'0')}catch{}
 }
 el('full').hidden=!document.fullscreenEnabled
 el('full').onclick=async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else await game.requestFullscreen()}catch{tell('此设备的浏览器不支持全屏')}}
 document.addEventListener('fullscreenchange',fullscreenIcon)
 soundIcon();fullscreenIcon()
 window.addEventListener('keydown',e=>{
  if(e.metaKey||e.ctrlKey||e.altKey)return
  const k=e.code
  if(['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Space'].includes(k))e.preventDefault()
  if(e.repeat)return
  if(k==='KeyM'){el('sound').click();return}
  if(k==='KeyF'){if(document.fullscreenEnabled)el('full').click();return}
  if(k==='Escape'){
   if(mode==='walk')pause()
   else if(mode==='dialogue')dismiss()
   else if(mode==='fly')finish()
   else if(!el('backdrop').hidden)panel.querySelector<HTMLButtonElement>('.close')?.click()
   return
  }
  if(mode==='puzzle'&&['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','KeyW','KeyA','KeyS','KeyD'].includes(k)&&!locked){
    const d=['ArrowUp','KeyW'].includes(k)?-3:['ArrowDown','KeyS'].includes(k)?3:['KeyD','ArrowRight'].includes(k)?1:-1
    selected=(selected+9+d)%9;drawBoard();return
  }
  if(['KeyE','Space','Enter'].includes(k)){
    if(k==='Enter'&&document.activeElement instanceof HTMLButtonElement&&document.activeElement.matches(':focus-visible'))return
    e.preventDefault()
    if(['pause','guide','archive','log'].includes(mode))panel.querySelector<HTMLButtonElement>('.primary')?.click()
    else interact()
    return
  }
  if(mode!=='walk')return
  if(k==='KeyG'){navigate();return}
  if(k==='KeyR'){world.aim(state);return}
  keys.add(k)
 })
 window.addEventListener('keyup',e=>keys.delete(e.code))
 canvas.onpointerdown=e=>{
  if(mode!=='walk')return
  pan={x:e.clientX,y:e.clientY,id:e.pointerId};canvas.setPointerCapture(e.pointerId)
 }
 canvas.onpointermove=e=>{
  if(mode!=='walk'||pan.id!==e.pointerId)return
  const delta=(e.clientX-pan.x)*Math.min(.009,5/innerWidth)
  state.yaw=wrap(state.yaw-delta)
  world.tilt((e.clientY-pan.y)*.005)
  pan.x=e.clientX;pan.y=e.clientY
 }
 canvas.onlostpointercapture=()=>pan.id=-1
 canvas.onwheel=e=>{if(mode==='walk')world.tilt(e.deltaY*.001)}
 canvas.onclick=()=>{if(mode==='dialogue')speak()}
 const stick=el('stick')
 const stickMove=(e:PointerEvent)=>{
   if(joy.id!==e.pointerId)return
   const r=stick.getBoundingClientRect(),x=e.clientX-r.x-r.width/2,y=e.clientY-r.y-r.height/2
   const length=Math.max(Math.hypot(x,y),r.width*.32)
   joy.x=x/length;joy.y=y/length
   ;(stick.firstElementChild as HTMLElement).style.transform='translate('+joy.x*r.width*.31+'px,'+joy.y*r.width*.31+'px)'
 }
 stick.onpointerdown=e=>{joy.id=e.pointerId;stick.setPointerCapture(e.pointerId);stickMove(e)}
 stick.onpointermove=stickMove
 stick.onlostpointercapture=()=>{joy={x:0,y:0,id:-1};stick.firstElementChild!.setAttribute('style','')}
 window.addEventListener('blur',release)
 document.addEventListener('visibilitychange',()=>{
   if(document.hidden){release();if(mode==='walk')pause();audio.paused=true;audio.sync()}
   else{audio.paused=['pause','guide','archive','restart'].includes(mode);audio.sync()}
 })
 window.addEventListener('pagehide',()=>{if(mode==='walk')persist()})
 canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();if(mode==='walk')persist();failure()})
}
function update(dt:number){
 tick+=dt;elapsed+=dt
 if(tick>=noticeTime)el('notice').hidden=true
 if(mode==='walk'){
  const down=(a:string,b:string)=>Number(keys.has(a)||keys.has(b))
  let dx=joy.x+down('KeyD','ArrowRight')-down('KeyA','ArrowLeft'),dz=-joy.y+down('KeyW','ArrowUp')-down('KeyS','ArrowDown')
  if(dx||dz||tick-trailStarted>28)trail=[]
  if(trail.length){
    let p=trail[0],d=Math.hypot(p.x-state.x,p.z-state.z)
    if(d<.34){trail.shift();p=trail[0]}
    if(p){
     const bearing=Math.atan2(p.x-state.x,state.z-p.z)
     state.yaw=wrap(state.yaw+wrap(bearing-state.yaw)*(1-Math.exp(-dt*7)))
     dx=Math.sin(bearing-state.yaw);dz=Math.cos(bearing-state.yaw)
    }else world.aim(state)
  }
  world.walk(state,dt,dx,dz,trail.length>0||run||!!down('ShiftLeft','ShiftRight'),()=>audio.step())
 }else if(mode==='tune'&&!locked){
  const p=pulse(tick-stamp,state.stage,round,misses)
  const meter=el('meter'),band=meter.querySelector('i')!
  band.style.left=(p.center-p.half)*100+'%';band.style.width=p.half*200+'%'
  meter.querySelector('b')!.style.left=p.pos*100+'%'
 }else if((mode==='tune'||mode==='puzzle')&&locked&&tick>=confirmAt){
   locked=false;advance()
 }else if(mode==='burn'&&elapsed>4.4)advance()
 else if(mode==='fly'){
   el('cut').style.opacity=String(clamp(1-Math.abs(elapsed-8.5)/.67,0,1))
   if(elapsed<3.7)subtitle('大使','你知道吗？南极没有蚂蚁。')
   else if(elapsed<8.5)subtitle('联合政府代表','从这里望下去，我们看起来像什么？')
   else if(elapsed<14)subtitle('大使','地球会离开太阳系，带着所有人。')
   else subtitle('联合政府代表',state.kept?'也带着我们留下的那份记忆。':'往后的路，我们一起走。')
   if(elapsed>=17.5)finish()
 }
 const frozen=['pause','archive','guide','restart','end'].includes(mode)
 if(!frozen)world.show(state,dt,mode,elapsed)
 if(mode==='walk')hud.update(state,world.project)
}
function failure(){
 el('loading').hidden=false
 const p=el('loadtext')
 p.textContent='三维场景无法加载，请确认浏览器已开启图形加速。'
 const b=document.createElement('button');b.className='primary';b.textContent='重新载入';b.onclick=()=>location.reload()
 p.after(b)
}
try{
 world=expedition(canvas);hud=headsUp(world.barriers);findPath=paths(world.barriers)
 home();events()
 world.show(state,0,'home',0);el('loading').hidden=true
 let previous=performance.now()
 const frame=(now:number)=>{
  if(mode==='home'&&now-previous<30){requestAnimationFrame(frame);return}
  const dt=clamp((now-previous)/1000,0,.066)
  previous=now
  if(!document.hidden)update(dt)
  requestAnimationFrame(frame)
 }
 requestAnimationFrame(frame)
}catch(e){console.error(e);failure()}
