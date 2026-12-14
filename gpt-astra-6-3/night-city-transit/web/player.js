import {movies} from './movies.js';

const routes=[
  ['市政中心','CITY CENTER'],['沃森区','WATSON'],['日本街','JAPANTOWN'],
  ['圣多明戈','SANTO DOMINGO'],['太平洲','PACIFICA'],['公司广场','CORPO PLAZA']
];
const $=selector=>document.querySelector(selector);
const all=selector=>document.querySelectorAll(selector);
const video=$('video'), cinema=$('#cinema'), picker=$('#picker'), credits=$('#credits');
const seek=$('#progress'), quality=$('#quality'), cue=$('#cue');
const loading=$('#load'), error=$('#error'), toggle=$('#toggle');
const timecode=t=>'0'+Math.floor(t/60)+':'+String(Math.floor(t%60)).padStart(2,'0');
const icon=(el,name)=>el.querySelector('use').setAttribute('href','#'+name);
let chapter=-1, origin, waitTime, hideTime, cueTime, pending=null, changing=false;
let playingBeforePicker=false;
if(navigator.connection?.saveData || /(^|-)2g$|3g/.test(navigator.connection?.effectiveType))
  quality.value='720';
$('#source').href=movies['4k'];

function controls(){
  clearTimeout(hideTime);
  cinema.classList.remove('idle');
  if(!video.paused && !picker.open && error.hidden){
    hideTime=setTimeout(()=>cinema.classList.add('idle'),2450);
  }
}
function showCue(){
  clearTimeout(cueTime);
  cue.classList.add('show');
  cueTime=setTimeout(()=>cue.classList.remove('show'),2500);
}
function updateTime(t=video.currentTime){
  const next=Math.min(routes.length-1,Math.floor(t/10));
  $('output').textContent=timecode(t)+' / 01:00';
  seek.style.setProperty('--pct',t/60*100+'%');
  seek.value=t;
  if(next===chapter)return;
  chapter=next;
  cinema.style.setProperty('--scene','url("'+(chapter+1)+'.jpg")');
  const [cn,en]=routes[chapter];
  $('#current').textContent=cn;
  $('#cue small').textContent='0'+(chapter+1)+'  /  '+en;
  $('#cue strong').textContent=cn;
  all('.tile').forEach(btn=>btn.classList.toggle('active',Number(btn.dataset.index)===chapter));
  if(!video.paused && video.readyState>=3)showCue();
}
function updateControls(){
  controls();
  const paused=video.paused;
  icon(toggle,paused?'play':'pause');
  toggle.setAttribute('aria-label',paused?'播放':'暂停');
  $('#mainplay').hidden=!paused||changing||!error.hidden||picker.open;
}
function loaded(){
  clearTimeout(waitTime);
  loading.hidden=true;
}
function waiting(){
  loaded();
  waitTime=setTimeout(()=>{if(error.hidden&&!cinema.hidden) loading.hidden=false;},450);
}
function tryPlay(){
  video.play().catch(e=>{
    if(e.name==='AbortError'||cinema.hidden)return;
    changing=false;
    loaded();
    updateControls();
  });
}
function openMedia(time,play=true,reload=false){
  const src=movies[quality.value];
  error.hidden=true;
  if(!reload&&src===video.getAttribute('src')&&video.readyState>=1&&!video.error){
    video.currentTime=time;
    updateTime(time);
    if(play)tryPlay();
    if(!video.paused)showCue();
    return;
  }
  changing=true;
  pending=time;
  video.src=src;
  video.preload='auto';
  video.load();
  updateTime(time);
  updateControls();
  waiting();
  if(play)tryPlay();
}
function launch(index){
  if(cinema.hidden){
    origin=document.activeElement;
    $('#home').hidden=true;
    cinema.hidden=false;
    cinema.focus({preventScroll:true});
  }
  if(picker.open){playingBeforePicker=false;picker.close();}
  openMedia(index*10);
}
function home(){
  if(cinema.hidden)return;
  video.pause();
  loaded();
  clearTimeout(cueTime);
  cue.classList.remove('show');
  cinema.hidden=true;
  $('#home').hidden=false;
  origin?.focus({preventScroll:true});
}
function togglePlay(){
  if(!error.hidden)return;
  if(video.paused)tryPlay();
  else video.pause();
}
function sound(){
  video.muted=!video.muted;
  const label=video.muted?'声音关闭':'声音开启';
  $('.sound span').textContent=label;
  all('.sound').forEach(btn=>{
    icon(btn,video.muted?'muted':'audio');
    btn.setAttribute('aria-label',label);
    btn.setAttribute('aria-pressed',String(!video.muted));
  });
}
async function fullscreen(){
  try{
    if(document.fullscreenElement)await document.exitFullscreen();
    else if(document.documentElement.requestFullscreen)await document.documentElement.requestFullscreen();
    else if(video.webkitEnterFullscreen&&!cinema.hidden)video.webkitEnterFullscreen();
  }catch{if(video.webkitEnterFullscreen&&!cinema.hidden)video.webkitEnterFullscreen();}
}
document.addEventListener('fullscreenchange',()=>all('.full').forEach(btn=>{
  const active=!!document.fullscreenElement;
  btn.title=active?'退出全屏':'全屏';
  btn.setAttribute('aria-label',btn.title);
  icon(btn,active?'contract':'expand');
}));
all('.full').forEach(btn=>{
  if(!document.fullscreenEnabled && (btn.closest('header')||!video.webkitEnterFullscreen))btn.hidden=true;
  btn.onclick=fullscreen;
});
all('.sound').forEach(btn=>btn.onclick=sound);
all('.strip').forEach(container=>{
  routes.forEach(([cn],index)=>{
    const btn=document.createElement('button');
    btn.dataset.index=index;
    btn.className='tile';
    btn.setAttribute('aria-label',cn+'，从'+index*10+'秒播放');
    btn.innerHTML='<img src="'+(index+1)+'.jpg" alt=""><span class="n">0'+(index+1)+'</span><strong>'+cn+'</strong><span class="tc">'+timecode(index*10)+'</span>';
    btn.onclick=()=>launch(index);
    container.append(btn);
  });
});
$('#start').onclick=()=>launch(0);
$('#back').onclick=home;
$('#about').onclick=()=>credits.showModal();
$('#current').onclick=()=>{
  playingBeforePicker=!video.paused;
  picker.showModal();
  video.pause();
  updateControls();
};
all('dialog').forEach(dialog=>{
  dialog.querySelector('.dismiss').onclick=()=>dialog.close();
  dialog.onclick=e=>{
    const r=dialog.getBoundingClientRect();
    if(e.clientX<r.left || e.clientX>r.right || e.clientY<r.top || e.clientY>r.bottom)dialog.close();
  };
});
picker.onclose=()=>{
  if(playingBeforePicker)tryPlay();
  updateControls();
};
$('#nextScene').onclick=()=>launch((chapter+1)%routes.length);
$('#mainplay').onclick=togglePlay;
toggle.onclick=togglePlay;
$('#retry').onclick=()=>openMedia(pending??video.currentTime,true,true);
quality.onchange=()=>openMedia(pending??video.currentTime,!video.paused);
function jump(t){
  t=Math.min(60,Math.max(0,t));
  if(pending!==null)pending=t;
  else video.currentTime=t;
  updateTime(t);
  controls();
}
seek.oninput=()=>jump(+seek.value);
video.onloadedmetadata=()=>{
  if(pending!==null){
    video.currentTime=pending;
    pending=null;
  }
};
video.onloadeddata=()=>{changing=false;loaded();updateControls();};
video.onplaying=()=>{changing=false;loaded();updateControls();if(video.currentTime%10<2.5)showCue();};
video.onpause=updateControls;
video.onplay=updateControls;
video.onended=home;
video.onwaiting=waiting;
video.oncanplay=loaded;
video.onseeked=()=>{loaded();if(video.currentTime%10<.7)showCue();};
video.ontimeupdate=()=>{if(pending===null)updateTime();};
video.onerror=()=>{
  if(cinema.hidden)return;
  if(quality.value!=='720'){
    const t=pending??video.currentTime;
    quality.value='720';
    openMedia(t,!video.paused && !picker.open);
    return;
  }
  changing=false;
  loaded();
  error.hidden=false;
  updateControls();
};
video.onclick=e=>{
  if(e.pointerType==='touch'&&cinema.classList.contains('idle'))controls();
  else togglePlay();
};
cinema.onpointermove=e=>{if(e.pointerType!=='touch')controls();};
cinema.onfocusin=controls;
document.addEventListener('keydown',e=>{
  if(credits.open||picker.open||e.altKey||e.ctrlKey||e.metaKey)return;
  if(e.key==='Escape')return home();
  if(e.target.matches('select,input'))return;
  if(e.key.toLowerCase()==='f')fullscreen();
  if(e.key.toLowerCase()==='m')sound();
  if(e.code==='Space'&&!e.target.matches('button')){
    e.preventDefault();
    if(cinema.hidden)launch(0);else togglePlay();
  }
  if(cinema.hidden)return;
  if(e.key==='ArrowLeft'||e.key==='ArrowRight'){
    e.preventDefault();
    jump(video.currentTime+(e.key==='ArrowLeft'?-5:5));
  }
  controls();
});
