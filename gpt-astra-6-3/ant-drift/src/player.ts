import { chapters, FPS, FRAMES, DURATION } from './film.ts'
import type { createCinema } from './cinema.ts'

function el<E extends HTMLElement=HTMLElement>(id:string){return document.getElementById(id) as E}
const host=el('player'),stage=el('stage'),screen=el<HTMLCanvasElement>('screen')
const sound=el('sound'),audio=el<HTMLAudioElement>('audio'),video=el<HTMLVideoElement>('video')
const play=el('play'),seek=el<HTMLInputElement>('seek'),tip=el('tip'),track=el('track')
const rates=el('rates'),list=el('list'),rate=el('rate'),menu=el('chapters'),full=el('full')
const icon=(s:string)=>'<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">'+s+'</svg>'
const solid=(s:string)=>icon('<path d="'+s+'" fill="currentColor" stroke="none"/>')
const symbols={
 play:solid('M6 4Q6 2 8 3L21 11Q22.5 12 21 13L8 21Q6 22 6 20Z'),
 pause:solid('M5 4Q5 3 6 3H9Q10 3 10 4V20Q10 21 9 21H6Q5 21 5 20ZM14 4Q14 3 15 3H18Q19 3 19 4V20Q19 21 18 21H15Q14 21 14 20Z'),
 replay:icon('<path d="M4 10a8 8 0 1 1 1 6M4 4v6h6"/>'),
 expand:icon('<path d="M3 9V4h6m6 0h6v5m0 6v5h-6m-6 0H3v-5"/>'),
 shrink:icon('<path d="M9 3v6H3m12-6v6h6M9 21v-6H3m12 6v-6h6"/>'),
 off:icon('<path d="M14 3 10 6M3 3l18 18M3 9h4l7 7v5L7 15H3zM14 10V3M18 6q3 3 2.5 8"/>'),
 on:icon('<path d="M2 9h5l6-6v18l-6-6H2zM17 9q3 3 0 6m2.5-9q6 6 0 12"/>')
}
el('prev').innerHTML=solid('M4 4H6.8V20H4ZM20 4V20L8 12Z')
el('next').innerHTML=solid('M17.2 4H20V20H17.2ZM4 4L16 12L4 20Z')
menu.querySelector('i')!.innerHTML=icon('<rect x="3" y="4" width="7" height="6" rx="1"/><rect x="14" y="4" width="7" height="6" rx="1"/><rect x="3" y="14" width="7" height="6" rx="1"/><rect x="14" y="14" width="7" height="6" rx="1"/>')
const pad=(n:number)=>String(Math.floor(n)).padStart(2,'0')
const clock=(seconds:number)=>pad(seconds/60)+':'+pad(seconds%60)
const at=(t:number)=>chapters.findLastIndex(c=>t>=c[0])
const clamp=(t:number)=>Math.max(0,Math.min(DURATION,t))
const isMobile=matchMedia('(pointer:coarse)').matches||innerWidth<780
const mode=new URLSearchParams(location.search).get('mode')
// The HLS muxer keeps one AAC priming packet ahead of the first picture.
const lead=1024/48000
const displayTime=()=>clamp(media.currentTime-(usingVideo?lead:0))
let film:ReturnType<typeof createCinema>|undefined
let media=audio
let playing=false, muted=true, speed=1, scrubbing=false, resume=false
let seconds=0, rendered=-1, current=-1, last=performance.now(), idle=0
let loaded=false, usingVideo=false, fallback=false
const bars=chapters.map(([start,name],i)=>{
  const item=document.createElement('button')
  item.innerHTML='<img src="/scene-'+(i+1)+'.webp" alt="">'+pad(i+1)+'　'+name+'<small>'+clock(start)+'</small>'
  item.onclick=()=>{closeMenus();jump(start);reveal()}
  list.append(item)
  const rail=document.createElement('b')
  rail.style.flexGrow=String((chapters[i+1]?.[0]??DURATION)-start)
  el('rail').append(rail)
  return rail
})
for(const v of [.5,.75,1,1.25,1.5,2]){
  const b=document.createElement('button')
  b.textContent=v+'×';b.setAttribute('aria-current',String(v===1))
  b.onclick=()=>{
    speed=v;media.playbackRate=v;rate.textContent=b.textContent
    for(const item of rates.children)item.setAttribute('aria-current',String(item===b))
    closeMenus();reveal()
  }
  rates.append(b)
}
function showFrame(force=false){
  const frame=Math.min(FRAMES-1,Math.floor(seconds*FPS+1e-5))
  if(!force && rendered===frame)return
  rendered=frame
  if(film)film.draw(frame)
  if(!scrubbing)seek.value=String(frame)
  const label=clock(seconds)
  seek.setAttribute('aria-valuetext',label+'　'+(frame+1)+' 帧')
  el('current').textContent=label
  track.style.setProperty('--pos',100*frame/(FRAMES-1)+'%')
  const selected=at(seconds)
  if(selected!==current||force){
    current=selected
    const [,title,english]=chapters[current]
    el('number').textContent='CHAPTER '+pad(current+1)
    el('name').textContent=title;el('ename').textContent=english
    bars.forEach((bar,i)=>{
      bar.style.setProperty('--fill',i<current?'100%':'0%')
      list.children[i].setAttribute('aria-current',String(i===current))
    })
  }
  const start=chapters[current][0]
  bars[current].style.setProperty('--fill',100*(seconds-start)/((chapters[current+1]?.[0]??DURATION)-start)+'%')
}
function jump(t:number){
  seconds=clamp(t)
  if(loaded&&(usingVideo||!muted)){
    // Aim inside the frame, never just before a rounded presentation timestamp.
    const frame=Math.min(FRAMES-1,Math.floor(seconds*FPS+1e-5))
    media.currentTime=usingVideo?(frame+.25)/FPS+lead:seconds
  }
  last=performance.now()
  showFrame(true);icons()
}
function icons(){
  const end=seconds>=DURATION
  play.innerHTML=end?symbols.replay:playing?symbols.pause:symbols.play
  play.setAttribute('aria-label',end?'重新播放':playing?'暂停':'播放')
  sound.querySelector('i')!.innerHTML=muted?symbols.off:symbols.on
  sound.classList.toggle('muted',muted)
  const a=muted?'开启声音':'关闭声音'
  sound.querySelector('span')!.textContent=a;sound.setAttribute('aria-label',a)
  const big=document.fullscreenElement
  full.hidden=!(document.fullscreenEnabled || (usingVideo&&'webkitEnterFullscreen' in video))
  full.innerHTML=big?symbols.shrink:symbols.expand
  full.setAttribute('aria-label',big?'退出全屏':'全屏')
}
function reveal(){
  clearTimeout(idle)
  host.classList.remove('quiet')
  if(playing&&!scrubbing&&!document.hidden){
    idle=window.setTimeout(()=>{
      if(playing&&!scrubbing&&rates.hidden&&list.hidden)host.classList.add('quiet')
    },seconds<9?6200:3200)
  }
}
function closeMenus(){
  list.hidden=rates.hidden=true
  rate.setAttribute('aria-expanded','false');menu.setAttribute('aria-expanded','false')
}
function popup(target:HTMLElement,button:HTMLElement){
  const open=target.hidden
  closeMenus();reveal()
  target.hidden=!open;button.setAttribute('aria-expanded',String(open))
}
function sync(){
  if(!loaded)return
  media.muted=muted;media.playbackRate=speed
  if(!playing||scrubbing||(!usingVideo&&muted)){media.pause();return}
  if(!usingVideo)media.currentTime=seconds
  const currentMedia=media
  media.play().catch(err=>{
    if(err.name==='AbortError'||media!==currentMedia)return
    if(!usingVideo){muted=true;icons()}
    else if(err.name==='NotAllowedError'){pause()}
    else recover()
  })
}
function start(){
  if(seconds>=DURATION)jump(0)
  playing=true;last=performance.now();sync();icons();reveal()
}
function pause(){
  if(playing&&usingVideo&&loaded&&!scrubbing&&seconds<DURATION&&!video.ended){
    seconds=displayTime()
    showFrame()
  }
  playing=false;sync();icons();reveal()
}
function toggle(){if(playing)pause();else start()}
function soundToggle(){
  muted=!muted;sync();icons();reveal()
}
function step(n:number){pause();jump(Math.max(0,Math.min(FRAMES-1,rendered+n))/FPS)}
function loop(now:number){
  if(loaded&&playing&&!scrubbing){
    if(usingVideo||!muted)seconds=displayTime()
    else seconds=clamp(seconds+Math.max(0,now-last)*.001*speed)
    if(seconds>=DURATION||((usingVideo||!muted)&&media.ended)){
      seconds=DURATION;pause()
    }
    showFrame()
  }
  last=now
  requestAnimationFrame(loop)
}
play.onclick=toggle
sound.onclick=soundToggle
el('prev').onclick=()=>step(-1)
el('next').onclick=()=>step(1)
menu.onclick=()=>popup(list,menu)
rate.onclick=()=>popup(rates,rate)
full.onclick=async()=>{
  closeMenus();reveal()
  try {
    if(document.fullscreenElement)await document.exitFullscreen()
    else if(document.fullscreenEnabled)await host.requestFullscreen()
    else if(usingVideo && 'webkitEnterFullscreen' in video)(video as HTMLVideoElement & {webkitEnterFullscreen:()=>void}).webkitEnterFullscreen()
  } catch {full.hidden=true;return}
  icons()
}
document.addEventListener('fullscreenchange',icons)
el('retry').onclick=()=>location.reload()
stage.onclick=()=>{
  if(!list.hidden||!rates.hidden){closeMenus();reveal();return}
  if(!isMobile||!playing)toggle()
  else if(host.classList.contains('quiet'))reveal()
  else host.classList.add('quiet')
}
host.addEventListener('pointermove',e=>{if(e.pointerType==='mouse')reveal()})
host.addEventListener('focusin',reveal)
host.addEventListener('click',e=>{
 if(e.target instanceof Element&&!e.target.closest('#chapters,#rate,.panel'))closeMenus()
})
seek.max=String(FRAMES-1)
seek.onpointerdown=e=>{
  seek.setPointerCapture(e.pointerId)
  resume=playing;scrubbing=true;media.pause();reveal()
}
seek.oninput=()=>jump(+seek.value/FPS)
seek.onlostpointercapture=()=>{
  if(!scrubbing)return
  scrubbing=false;tip.hidden=true
  if(resume)start();else pause()
}
seek.onpointermove=e=>{
  const box=seek.getBoundingClientRect()
  const x=Math.max(0,Math.min(box.width,e.clientX-box.left))
  const t=DURATION*x/box.width
  tip.textContent=clock(t)+' · '+chapters[at(t)][1]
  tip.style.left=Math.max(56,Math.min(box.width-56,x))+'px';tip.hidden=false
}
seek.onpointerleave=()=>{tip.hidden=true}
document.addEventListener('keydown',e=>{
  if(e.ctrlKey||e.altKey||e.metaKey)return
  const key=e.key.toLowerCase()
  if(key===' '&&e.target instanceof HTMLButtonElement&&e.target.matches(':focus-visible'))return
  switch(key){
    case ' ':case 'k':toggle();break
    case 'arrowleft':jump(seconds-5);break
    case 'arrowright':jump(seconds+5);break
    case ',':step(-1);break
    case '.':step(1);break
    case 'm':soundToggle();break
    case 'f':full.click();break
    case 'escape':closeMenus();icons();break
    default:return
  }
  reveal();e.preventDefault()
})
document.addEventListener('visibilitychange',()=>{if(document.hidden&&loaded)pause()})
function size(){
  if(!film)return
  const width=Math.min(1920,Math.max(760,Math.round(innerWidth*Math.min(1.6,devicePixelRatio))))
  film.resize(width,Math.round(width*1012/1920));showFrame(true)
}
window.addEventListener('resize',size)
let attempt=0
let unloadVideo=()=>{}
function ready(){
  loaded=true
  stage.classList.add('ready')
  el('busy').hidden=true
  host.dataset.mode=usingVideo?'video':'3d'
  if(seconds)jump(seconds)
  if(playing)start();else pause()
}
async function live(){
  usingVideo=false;media=audio
  const {createCinema}=await import('./cinema.ts')
  const gl=screen.getContext('webgl2',{powerPreference:'high-performance'})
  if(!gl)throw Error('WebGL2 unavailable')
  const ext=gl.getExtension('WEBGL_debug_renderer_info')
  if(mode!=='3d'&&!fallback&&ext&&/swiftshader|llvmpipe/i.test(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)))throw Error('Software renderer')
  film=createCinema(screen,isMobile);size()
  screen.hidden=false;video.hidden=true
  screen.addEventListener('webglcontextlost',e=>{e.preventDefault();if(!usingVideo)recover()},{once:true})
  ready()
}
async function stream(){
  usingVideo=true;media=video
  const source='/stream/film.m3u8'
  const id=attempt
  const timeout=window.setTimeout(()=>{if(!loaded&&attempt===id)recover()},15000)
  function begin(){
    if(id!==attempt||!playing||loaded)return
    video.muted=true
    void video.play().catch(e=>{
      if(e.name==='NotAllowedError'&&id===attempt){pause()}
    })
  }
  video.hidden=false;screen.hidden=true
  video.addEventListener('loadeddata',()=>{clearTimeout(timeout);if(id===attempt)ready()},{once:true})
  video.addEventListener('webkitendfullscreen',()=>{
    if(!usingVideo)return
    playing=!video.paused;muted=video.muted;seconds=displayTime();icons();showFrame();reveal()
  })
  video.addEventListener('waiting',()=>{if(usingVideo&&playing)el('busy').hidden=false})
  video.addEventListener('playing',()=>el('busy').hidden=true)
  video.addEventListener('seeked',()=>el('busy').hidden=true)
  video.addEventListener('error',()=>{if(id===attempt)recover()},{once:true})
  video.preload='auto'
  if(video.canPlayType('application/vnd.apple.mpegurl')){video.src=source;begin()}
  else {
    const {default:Hls}=await import('hls.js')
    if(id!==attempt)return
    if(!Hls.isSupported())throw Error('MediaSource unavailable')
    const h=new Hls({maxBufferLength:18,maxMaxBufferLength:32,capLevelToPlayerSize:true})
    h.on(Hls.Events.ERROR,(_,data)=>{
      if(data.fatal&&id===attempt)recover()
    })
    unloadVideo=()=>h.destroy()
    h.on(Hls.Events.MANIFEST_PARSED,begin)
    h.loadSource(source);h.attachMedia(video)
  }
}
function recover(){
  if(fallback){el('error').hidden=false;pause();return}
  fallback=true;loaded=false;attempt++;media.pause();film=undefined
  if(usingVideo)unloadVideo()
  stage.classList.remove('ready')
  void (usingVideo?live():stream()).catch(recover)
}
icons();showFrame();start()
requestAnimationFrame(loop)
setTimeout(()=>{if(!loaded)el('busy').hidden=false},1100)
void ((mode==='video'||(!mode&&isMobile))?stream():live()).catch(recover)
