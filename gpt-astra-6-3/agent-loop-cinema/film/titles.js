import {inside,shots} from './story.js'
import {text,rect,step} from './props.js'
// The route is redrawn each turn so the tool result has a visible destination.
function route(c,id,t){
  const turns={
    permission:[['执行请求','等待授权',0],['本机执行','npm test',5.47]],
    fail:[['本机执行','npm test',0],['测试结果','1 项失败',6.37]],
    read:[['请求读文件','Read',0],['文件内容','cart.js',3.25]],
    edit:[['请求修改','Edit',0],['编辑结果','保存成功',6.38]],
    pass:[['请求复测','Bash',0],['测试结果','2 项通过',6.08]],
    reply:[['回复用户','已修复',0]]
  }
  if(!turns[id])return
  const list=turns[id],item=list.findLast(r=>r[2]<=t)
  const left=id==='reply'?'用户':'本机',right='模型'
  const localRun=item[0]==='本机执行'
  const toModel=!localRun&&(id==='fail'||item!==list[0])
  const ink='#203853',a=toModel?'#ef6033':'#0e776c'
  c.save()
  c.translate(884,93)
  rect(c,-366,-45,732,90,45,'rgba(255,253,235,.94)')
  text(c,left,-286,1,34,ink,700,'center')
  text(c,right,286,1,34,ink,700,'center')
  const str=item[0]+'  /  '+item[1]
  text(c,str,0,-10,29,a,700,'center')
  if(!localRun){
    c.scale(toModel?1:-1,1)
    rect(c,-186,17,373,4,2,a)
    c.beginPath();c.moveTo(170,10);c.lineTo(199,19);c.lineTo(170,28);c.fillStyle=a;c.fill()
    const offset=-188+371*step(t,item[2]+.24,item[2]+2.23)
    c.translate(offset,19)
    rect(c,-21,-14,42,28,5,a)
    c.strokeStyle='#fff9ea';c.lineWidth=3;c.beginPath();c.moveTo(-17,-10);c.lineTo(0,2);c.lineTo(17,-10);c.stroke()
  }else{
    rect(c,-187,17,375,6,3,'#c8ded7')
    rect(c,-187,17,375*step(t,item[2],item[2]+3),6,3,a)
  }
  c.restore()
}
function cover(c,mode){
  c.save()
  const light=c.createRadialGradient(475,516,150,460,501,688)
  light.addColorStop(0,'rgba(255,253,230,.76)')
  light.addColorStop(1,'rgba(255,252,227,0)')
  c.fillStyle=light;c.fillRect(0,0,1920,1080)
  c.translate(124,0)
  const ink='#203656',orange='#f56d3c'
  const font='"Avenir Next","Arial Rounded MT Bold",sans-serif'
  c.lineJoin='round'
  c.letterSpacing='0px'
  for(const [line,y,sz,col] of [['Claude Code',326,115,ink],['Agent Loop',471,131,orange]]){
    c.textBaseline='middle';c.textAlign='left'
    c.font='900 '+sz+'px '+font
    c.strokeStyle='#fff7e8';c.lineWidth=17
    c.shadowColor='#34527544';c.shadowOffsetY=9;c.shadowBlur=4;c.strokeText(line,0,y)
    c.shadowColor='transparent';c.fillStyle=col;c.fillText(line,0,y)
  }
  c.letterSpacing='1px'
  c.strokeStyle='#ffffea';c.lineWidth=6;c.font='700 43px "PingFang SC"'
  c.strokeText('一条指令，如何变成一次修复？',4,615)
  text(c,'一条指令，如何变成一次修复？',4,615,43,ink,700)
  if(mode==='film'){
    rect(c,4,730,450,91,46,ink)
    text(c,'3D 短片    /    @riba2534',226,777,34,'#fff5dc',700,'center')
  }
  c.restore()
}
export function paintTitles(c,b,t,beats,total,mode){
  if(b.id==='cover'){cover(c,mode);return}
  const {id,start,dur}=b, i=beats.indexOf(b)
  const label=shots[i][1],ink='#19334d'
  const phase=t-start, end=dur-phase
  const inner=inside.includes(id)
  c.save()
  const w=146+label.length*38
  rect(c,64,54,w,87,43,'rgba(21,45,65,.92)')
  rect(c,76,66,68,63,32,'#ff824c')
  text(c,String(i).padStart(2,'0'),110,100,31,'#fff',800,'center','"Avenir Next"')
  text(c,label,166,99,36,'#fff9e8',700)
  const terms=b.terms.filter(([key])=>phase>Math.max(.6,b.text.indexOf(key)/b.text.length*b.voice_dur-.5))
  if(terms.length){
    const [,cn,en]=terms.at(-1)
    c.font='700 34px "PingFang SC"'
    const tw=c.measureText(cn+'   '+en).width+94
    const startX=1856-tw
    rect(c,startX,54,tw,84,42,'rgba(255,252,237,.93)')
    text(c,cn,startX+32,99,34,ink)
    text(c,en,1821,99,32,'#ae4b27',700,'right','"Avenir Next",sans-serif')
  }
  if(inner){
    text(c,'通用原理   ·   教学示意',887,99,31,ink,600,'center')
  }
  if(id==='ship'||id==='call'){
    for(const [x,name] of [[485,'本机工具'],[1424,'大模型']]){
      c.globalAlpha=1-step(phase/dur,.66,.75)
      rect(c,x-121,786,242,66,33,'#224357ed')
      text(c,name,x,821,34,'#fff7dc',700,'center')
      c.globalAlpha=1
    }
  }
  if(id==='fail'||id==='pass'){
    rect(c,144,788,391,63,31,'#233d50ee')
    text(c,'Node.js  ·  本机实测结果',338,821,31,'#fff5db',600,'center')
  }
  route(c,id,Math.max(0,t-b.voice_start))
  const sub=b.subs?.find(([a,z])=>t>=a&&t<z)
  if(sub){
    const str=sub[2]
    c.font='600 53px "PingFang SC",sans-serif'
    const sw=c.measureText(str).width+112
    rect(c,(1920-sw)/2,899,sw,109,40,'rgba(15,34,53,.92)')
    text(c,str,960,956,53,'#fffdf3',600,'center')
  }
  if(i>1){
    const cover=1-step(phase,0,.23)
    if(cover>0)rect(c,0,0,1920*cover,1080,0,'#ffba65')
  }
  if(i>0&&i<beats.length-1&&end<.26){
    const cover=1-step(end,0,.26)
    rect(c,1920*(1-cover),0,1920*cover,1080,0,'#ffba65')
  }
  c.restore()
}
