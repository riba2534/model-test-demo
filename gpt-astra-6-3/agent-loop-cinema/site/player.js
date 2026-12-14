import {chapters,subtitles,downloads,duration} from './data.js'

const el=id=>document.getElementById(id)
const movie=el('movie'),stage=el('stage'),seek=el('seek'),menu=el('choices')
const num=n=>String(Math.floor(n)).padStart(2,'0')
const stamp=t=>num(t/60)+':'+num(t%60)
const small=matchMedia('(max-width: 640px)').matches
const icon=(name)=>'<svg aria-hidden="true"><use href="#'+name+'"/></svg>'
let quality=small||navigator.connection?.saveData?'720p':'1080p'
let speed=1,idleTimer,loadingTimer,menuKind='',selected=-1
const title=q=>q.toUpperCase()
const file=q=>'/Agent-Loop-'+q+'.mp4'
const button=(parent,html,handler)=>{
  const b=document.createElement('button')
  b.innerHTML=html
  b.addEventListener('click',handler)
  parent.append(b)
  return b
}
function control(id,symbol,text){
  const target=el(id)
  target.title=text
  target.setAttribute('aria-label',text)
  target.querySelector('use').setAttribute('href','#'+symbol)
}
function show(){
  clearTimeout(idleTimer)
  stage.classList.remove('idle')
  if(!movie.paused&&!menuKind)idleTimer=setTimeout(()=>stage.classList.add('idle'),2100)
}
function loading(value){
  clearTimeout(loadingTimer)
  if(value)loadingTimer=setTimeout(()=>{if(el('retry').hidden)el('busy').hidden=false},350)
  else el('busy').hidden=true
}
function hud(){
  const playing=!movie.paused
  control('toggle',playing?'pause':'play',playing?'暂停':'播放')
  control('sound',movie.muted?'mute':'volume',movie.muted?'取消静音':'静音')
  const fullscreen=Boolean(document.fullscreenElement)
  control('expand',fullscreen?'exit':'fullscreen',fullscreen?'退出全屏':'全屏')
  el('restart').hidden=!movie.ended
  show()
}
function sync(){
  el('restart').hidden=!movie.ended
  const t=movie.currentTime||0
  const active=Math.max(0,chapters.findLastIndex(ch=>ch.start<=t+.02))
  if(active!==selected){
    selected=active
    cards.forEach((card,i)=>card.setAttribute('aria-current',String(i===active)))
  }
  seek.value=t
  seek.setAttribute('aria-valuetext',stamp(t))
  seek.style.setProperty('--played',100*Math.min(t/duration,1)+'%')
  el('time').textContent=stamp(t)+' / '+stamp(duration)
}
function fail(){
  loading(false)
  show()
  el('retry').hidden=false
}
function play(){
  stage.classList.remove('initial')
  el('retry').hidden=true
  el('restart').hidden=true
  movie.playbackRate=speed
  movie.play().catch(e=>{if(!['AbortError','NotAllowedError'].includes(e.name))fail()})
}
function source(at,playing){
  el('restart').hidden=true
  movie.src=file(quality)
  movie.preload='auto'
  movie.load()
  movie.currentTime=at
  movie.playbackRate=speed
  el('quality').textContent=title(quality)
  el('retry').hidden=true
  if(playing)play()
}
function jump(t,bring=true){
  closeMenu()
  if(!movie.getAttribute('src')||movie.error)source(t,true)
  else {movie.currentTime=t;play()}
  const {top,bottom}=stage.getBoundingClientRect()
  if(bring&&(top<0||bottom>innerHeight))stage.scrollIntoView({block:'start'})
  stage.focus({preventScroll:true})
}
function toggle(){
  if(menuKind){closeMenu();return}
  if(!movie.getAttribute('src')||movie.ended)jump(0,false)
  else if(movie.paused)play()
  else movie.pause()
}
function closeMenu(){
  menu.hidden=true
  if(menuKind)el(menuKind).setAttribute('aria-expanded','false')
  menuKind=''
  show()
}
function openMenu(id){
  const was=menuKind
  closeMenu()
  if(id===was)return
  menuKind=id;show()
  menu.hidden=false
  el(id).setAttribute('aria-expanded','true')
  menu.replaceChildren()
  const isSpeed=id==='speed'
  for(const value of isSpeed?[.75,1,1.25,1.5,2]:['720p','1080p','4K']){
    const chosen=value===(isSpeed?speed:quality)
    const b=button(menu,isSpeed?value+'×':title(value),()=>{
      if(isSpeed){
        movie.playbackRate=speed=value
        el(id).textContent=value+'×'
      }else if(!chosen){
        quality=value
        source(movie.ended?0:movie.currentTime,!movie.paused)
      }
      closeMenu()
      stage.focus({preventScroll:true})
    })
    b.setAttribute('aria-pressed',String(chosen))
  }
}
const cards=chapters.map(({start,label},i)=>{
  const html='<span class="thumb"><img src="/'+i+'.webp" alt="" width="520" height="293"><time>'+stamp(Math.round(start))+'</time></span><small>'+num(i+1)+'</small>'+label
  const card=button(el('chapters'),html,()=>jump(start+(i===0?0:.25)))
  card.setAttribute('aria-label',label+'，从 '+stamp(Math.round(start))+' 播放')
  if(i>0){
    const tick=document.createElement('i')
    tick.style.left=start/duration*100+'%'
    el('ticks').append(tick)
  }
  return card
})
const lines=subtitles.map(([start,,line])=>{
  const b=button(el('captions'),'<time>'+stamp(start)+'</time>',()=>{
    el('script').close()
    jump(start)
  })
  b.append(document.createTextNode(line))
  return b
})
for(const {name,details,url} of downloads){
  const link=document.createElement('a')
  link.href=url;link.download=url.slice(1)
  link.innerHTML=name+'<span>'+details+'</span>'+icon('download')
  el('files').append(link)
}
for(const trigger of document.querySelectorAll('[data-dialog]')){
  const popup=el(trigger.dataset.dialog)
  trigger.onclick=()=>{
    closeMenu()
    const resume=!movie.paused,previous=movie.currentTime
    movie.pause()
    popup.showModal()
    popup.onclose=()=>{if(resume&&Math.abs(movie.currentTime-previous)<.03&&movie.paused)play()}
    if(popup.id==='script'){
      const idx=Math.max(subtitles.findLastIndex(([start])=>start<=movie.currentTime),0)
      lines.forEach((b,i)=>b.classList.toggle('current',i===idx))
      lines[idx].scrollIntoView({block:'center'})
    }
  }
  popup.querySelector('[data-close]').onclick=()=>popup.close()
  popup.onclick=event=>{if(event.target===popup)popup.close()}
}
el('begin').onclick=()=>jump(0,false)
el('restart').onclick=()=>jump(0,false)
el('retry').onclick=()=>{quality='720p';source(movie.currentTime||0,true)}
el('speed').onclick=()=>openMenu('speed')
el('quality').onclick=()=>openMenu('quality')
el('quality').textContent=title(quality)
el('toggle').onclick=()=>{toggle();stage.focus({preventScroll:true})}
el('sound').onclick=()=>{movie.muted=!movie.muted;stage.focus({preventScroll:true})}
el('expand').onclick=async()=>{
  try{
    if(document.fullscreenElement)await document.exitFullscreen()
    else if(stage.requestFullscreen)await stage.requestFullscreen()
    else movie.webkitEnterFullscreen?.()
  }catch{movie.webkitEnterFullscreen?.()}
  stage.focus({preventScroll:true})
}
seek.max=duration
seek.oninput=()=>{movie.currentTime=Number(seek.value);sync();show()}
seek.onpointerup=()=>stage.focus({preventScroll:true})
stage.onpointermove=show
stage.onpointerdown=show
stage.onkeydown=e=>{
  if(e.target!==stage&&e.target!==movie)return
  const actions={
    ' ':toggle,Enter:toggle,k:toggle,m:()=>el('sound').click(),f:()=>el('expand').click(),
    ArrowLeft:()=>{if(movie.src)movie.currentTime=Math.max(0,movie.currentTime-5)},
    ArrowRight:()=>{if(movie.src)movie.currentTime=Math.min(duration,movie.currentTime+5)},
    Escape:closeMenu
  }
  if(Object.hasOwn(actions,e.key)){e.preventDefault();actions[e.key]();show()}
}
document.addEventListener('pointerdown',e=>{
  if(menuKind&&!menu.contains(e.target)&&!e.target.closest('#speed,#quality,video'))closeMenu()
})
document.onfullscreenchange=hud
movie.onclick=toggle
movie.ontimeupdate=sync
movie.onplay=movie.onpause=movie.onended=movie.onvolumechange=hud
movie.onerror=fail
movie.onwaiting=movie.onseeking=()=>loading(true)
movie.onplaying=movie.oncanplay=movie.onseeked=()=>{loading(false);sync()}
el('duration').textContent=stamp(duration)
sync()
