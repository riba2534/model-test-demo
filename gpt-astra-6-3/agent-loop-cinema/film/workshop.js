import * as T from 'three'
import {group,ease,mix,step,ball,box,tube,contact,mat,bake,plate,paint,ring,pi,label,rect,text,panel,envelope,pal} from './props.js'

const {ink,mint,cream,orange,brass}=pal
const navy='#20364a',white='#fff7df',aqua='#80edce',red='#ff8864',gold='#ffcd77'
const mono='"Maple Mono NF CN","Menlo",monospace'
function display(c,id,s){
  c.clearRect(0,0,1600,940)
  const color=c.createLinearGradient(0,0,0,940)
  color.addColorStop(0,'#223e51');color.addColorStop(1,'#112635')
  rect(c,0,0,1600,940,83,color)
  const line=(str,y,col=white,sz=79,x=86)=>text(c,str,x,y,sz,col,600,'left',mono)
  const typed=(str,t,d)=>str.slice(0,Math.round(str.length*step(s,t,t+d)))+(s<t+d&&s%1<.6?'▎':'')
  const dots=['#ff906f','#ffcd67','#75dbac']
  dots.forEach((color,i)=>{c.fillStyle=color;c.beginPath();c.arc(95+i*57,86,17,0,2*pi);c.fill()})
  line(id==='edit'||id==='read'?'cart.js':'Claude Code',86,'#fcd7ac',57,277)
  line(({question:'~/shop',permission:'Bash',fail:'npm test',read:'Read',edit:'Edit',pass:'Bash',reply:'end_turn'})[id]||'',86,'#93b3c9',53,1160)
  rect(c,70,146,1460,3,1,'#537285')
  if(id==='question'){
    line('› '+typed('空购物车报错，',-.32,1.41),302,white,105)
    if(s>1.05)line(typed('请修复并跑测试。',1.04,1.52),466,white,105,201)
    rect(c,86,635,1418,3,1,'#4d677b')
    line(s<3.45?'Enter   发送':'已发送   ·   正在收集上下文',763,s<3.45?gold:aqua,66)
  }
  if(id==='permission'){
    line('允许执行这条命令吗？',280,white,95)
    line('$ npm test',463,gold,109)
    const approved=s>4.77
    rect(c,82,624,638,187,48,approved?'#81ebc9':'#395769')
    line(approved?'已允许':'允许一次',728,approved?navy:white,79,193)
    line(approved?'本机运行中…':'拒绝',728,approved?aqua:'#c1d0d6',72,870)
    if(!approved&&s>1){
      const x=mix(1310,631,step(s,1.65,4.72)),y=mix(522,732,step(s,2.25,4.72))
      c.save();c.translate(x,y);c.rotate(-.3);c.fillStyle=white;c.strokeStyle=navy;c.lineWidth=11
      c.beginPath();c.moveTo(0,0);c.lineTo(15,139);c.lineTo(47,99);c.lineTo(103,108);c.closePath();c.stroke();c.fill();c.restore()
    }
  }
  if(id==='fail'||id==='pass'){
    const pass=id==='pass',o=pass?3.05:0
    line('$ '+(pass?typed('npm test',2.14,1.27):'npm test'),269,white,83)
    if(s<o+1.23)line(pass&&s<2.14?'等待重新验证':'运行中'+'.'.repeat(1+Math.floor((s+1)*3)%3),493,gold,75)
    else line('PASS   两件商品        20',435,aqua,74)
    if(s>(pass?5.28:2.72)){
      line(pass?'PASS   空购物车         0':'FAIL   空购物车',551,pass?aqua:red,74)
      if(pass){
        rect(c,85,672,1430,161,38,'#2f675e')
        line('2 / 2  测试通过',755,aqua,80,147)
      }else{
        line('TypeError: Reduce of empty array',709,'#ffcdb9',62)
        line('with no initial value',803,'#ffcdb9',62)
      }
    }
  }
  if(id==='read'||id==='edit'){
    const edit=id==='edit'
    const show=edit||s>2.57
    if(!show){
      line('› Read   cart.js',351,gold,93)
      line('正在读取源文件…',575,aqua,74)
    }else{
      line('function total(prices) {',266,aqua,72)
      line('  return prices.reduce(',376,white,72)
      const fixed=edit&&s>4.33
      rect(c,95,433,1390,111,15,fixed?'#2f675e':'#553f3d')
      line('    (a, b) => a + b'+(edit?typed(', 0',4.33,.49):''),493,fixed?aqua:'#ffca8d',72)
      line('  )',603,white,72)
      line('}',699,aqua,72)
      if(!edit||s>5.72)line(edit?'初始值 = 0    ·    已保存':'缺少求和的初始值',815,edit?aqua:red,70)
      else line(s>2.86?'允许编辑   ·   写入中…':'请求修改 cart.js',815,gold,70)
    }
  }
  if(id==='reply'){
    line('已修复空购物车报错',269,aqua,94)
    line(typed('求和从 0 开始。',1.38,1.55),451,white,82)
    if(s>=2.86)line(typed('空购物车现在返回 0。',2.86,1.18),577,white,82)
    if(s>4.03)line('npm test   ·   2 / 2 通过',769,gold,78)
  }
  for(let i=0;i<940;i+=6)rect(c,35,i,1530,1,0,'rgba(170,227,255,.045)')
}
function terminal(parent){
  const a=group(parent),body=group(a)
  const enamel=mat(cream,{roughness:.48})
  box(body,0x9b6641,0,.064,.18,5.18,.25,2.68,.119)
  box(body,0xedb670,0,.19,.18,5.31,.2,2.72,.096)
  box(body,0x437176,0,.43,-.25,3.92,.36,1.41,.158)
  box(body,0x379f99,0,1.99,-.56,4.52,2.98,1.49,.39)
  box(body,enamel,0,1.99,.04,4.63,3.06,1.02,.29)
  box(body,0x9d785b,0,2.06,.524,4.22,2.58,.17,.077)
  box(body,ink,0,2.06,.61,4.11,2.48,.19,.091)
  const [tex,ctx]=paint(1600,940)
  const screen=panel(a,0,2.06,.711,4.03,2.37,tex)
  screen.material.toneMapped=false
  const indicator=ball(a,mint,1.84,.673,.565,.058,.045,.032)
  for(let i=0;i<8;i++)box(body,0x936d49,-1.91+i*.103,.67,.557,.052,.104,.05,.024)
  box(body,0x204858,0,.34,1.077,3.85,.134,.731,.062)
  const keys=[]
  for(let j=0;j<3;j++){
    for(let i=0;i<14;i++){
      if(j===2&&i>3&&i<11)continue
      const wide=j===2&&i===3
      keys.push(box(a,i===13?orange:i===0?mint:cream,wide?0:(i-6.5)*.258,.438, .873+.21*j,wide?2.031:.231,.12,.18,.041))
    }
  }
  bake(body,true)
  contact(a,0,.012,.25,7,4)
  let last=''
  return {a,pose(id,s){
    const key=id+':'+Math.floor(s*14)
    if(key!==last){display(ctx,id,s);tex.needsUpdate=true;last=key}
    indicator.material=mat(id==='fail'&&s>2.7?0xff4033:0x74dfac,{emissive:0x553711})
    const typing=id==='question'&&s<2.64||id==='pass'&&s>2&&s<3.5||id==='edit'&&s>4.29&&s<5
    for(let i=0;i<keys.length;i++)keys[i].position.y=.438-(typing&&Math.floor((s+1)*127)%keys.length===i?.059:0)
  }}
}
function slip(g,x,y,z,title,subtitle,color){
  const a=group(g,x,y,z)
  box(a,color,0,0,0,3.19,.7,.157,.078)
  const [tex]=paint(1344,260,(c,w,h)=>{
    text(c,title,61,128,132,navy,800)
    text(c,subtitle,w-56,133,82,navy,700,'right',mono)
  })
  panel(a,0,0,.083,3.16,.66,tex)
  return a
}
function packet(parent){
  const a=group(parent),notes=[]
  for(const [i,arr] of [['对话','messages',0xffdfad],['系统指令','system',0x94ded5],['项目说明','CLAUDE.md',0xffb497],['工具清单','tools',0xa8cdef]].entries()){
    notes.push(slip(a,-1.52,3.13-i*.786,.52,...arr))
  }
  const pouch=envelope(a)
  return {a,pose(s){
    const gather=step(s,5.86,6.98)
    for(let i=0;i<notes.length;i++){
      const card=notes[i],p=step(s,2.75+i*.74,3.21+i*.74)
      card.scale.setScalar(.001+(.924+.12*Math.sin(p*pi))*p*(1-gather))
      card.position.set(-1.61+gather*2.76,3.05-i*.807+.12*Math.sin(s*2+i)-gather*(2.04-i*.8),.52)
      card.rotation.z=(1-p)*.21+.024*Math.sin(s+i)
    }
    pouch.visible=s<2.97
    pouch.position.set(-1.62,1.84+.08*Math.cos(2*s),0)
    pouch.rotation.set(-.13,-.22*Math.cos(s),.09*Math.sin(s))
    pouch.scale.setScalar((1-step(s,2.21,2.96))*1.95)
  }}
}
function hub(parent){
  const a=group(parent),stand=group(a)
  for(const [r,y,h,col] of [[1.45,.28,.55,0x234e65],[1.5,.52,.15,0xffb44b],[1.4,.67,.18,0x458ca3],[1.24,.8,.14,0x8fe2cb]])
    plate(stand,col,0,y,0,r,h)
  const stacks=[]
  for(let i=0;i<3;i++){
    const j=group(a,0,1.17+i*.44,0)
    box(j,[0x59aaa9,0x73d6c6,0xffdda6][i],0,0,0,2,.37,1.39,.15)
    for(let k=0;k<7;k++)ball(j,k<=i+1?0xff893d:0xfffcdc,-.655+k*.212,.01,.697,.047)
    stacks.push(bake(j,true))
  }
  const globe=group(a,0,2.7,0)
  ball(globe,mat(0xff7739,{roughness:.28}),0,0,0,.45)
  for(let i=0;i<3;i++)ring(globe,[0xffe187,0x2988a2,cream][i],0,0,0,.72+i*.079,.039).rotation.set(i*.94,.75,i*.95)
  contact(a,0,.014,0,4,3.2)
  bake(stand,true)
  return {a,pose(t){
    globe.rotation.set(.14*t,.77*t,.16*t)
    globe.position.y=2.91+.12*Math.sin(1.91*t)
    stacks.forEach((j,i)=>{j.rotation.y=.21*Math.sin(t*1.6-i*.85);j.position.y=1.107+i*.46+.075*Math.sin(2*t-i)})
  }}
}
export function makeWorkshop(root,artist,frame){
  const crt=terminal(root),pack=packet(root),model=hub(root)
  const courier=envelope(root)
  const badge=slip(root,0,0,0,'工具请求','tool_use',0xffd49f)
  const cmd=slip(root,0,0,0,'Bash','npm test',0x9feadc)
  const road=group(root)
  for(let i=0;i<23;i++)ball(road,0xfffdcf,-2.31+i*.207,.57+.61*Math.sin(i*pi/22),-.14,.054)
  bake(road,false,false)
  const back=group(root)
  const rows=[slip(back,0,0,0,'词元接龙','Decode',0xffd799),slip(back,0,0,0,'工具往返','Agent Loop',0x95e1cc)]
  const links=[]
  for(let i=0;i<2;i++){
    const a=group(back,-1.82,2.73-1.61*i,.1)
    const dots=[]
    for(let j=0;j<13;j++){
      const d=j/13*pi*2
      dots.push(ball(a,i?0x2d9a93:0xff843b,1.993*Math.cos(d),.614*Math.sin(d),-.055,.072))
    }
    rows[i].position.copy(a.position)
    links.push(dots)
  }
  const active=(e,t,x,y,z,a)=>{e.visible=true;e.position.set(x,y,z);e.scale.setScalar(t);e.rotation.y=a}
  return function action(id,p,t,s){
    for(const el of [crt.a,pack.a,model.a,courier,road,badge,cmd,back])el.visible=false
    if(id==='cover'){
      frame(0,3,9.5,0,1.54,0)
      artist(0,1.79,-.107,.24,1.18,-.39,{hold:1})
      return [9.25,1.25]
    }
    const sway=Math.sin(t*1.9)
    if(id==='package'){
      pack.a.visible=true
      pack.pose(s)
      const move=step(s,5.85,6.96)
      frame(-.51+1.08*p,3.04,9.61-.38*p,0,1.67,0)
      artist(t,1.67,-.077,.07,1.055,-.5+.26*move,{wave:step(s,.25,.68)*(1-step(s,2.02,2.55)),hold:move})
      return [9.44,1.24]
    }
    if(id==='ship'||id==='call'){
      const send=id==='ship'
      const flight=send?step(s,-.45,3):1-step(s,-.4,2.85)
      const zoom=send?step(s,7.25,10.78):0
      active(model.a,.98,2.43,-.146,0,-.25)
      model.pose(t)
      const show=step(s,2.55,3.47)
      active(courier,(.74+.26*Math.sin(flight*pi))*(send?step(s,-.4,.45)*(1-step(s,2.5,3.15)):1-show),
        mix(-1.84,2.38,flight),.65+1.13*flight+1.35*Math.sin(flight*pi)+.083*sway,.93,.13)
      courier.rotation.z=.25*Math.cos(pi*flight)
      artist(t,-2.49,-.135,.03,.922,.46,{hold:send?1-step(s,-.35,.38):show,wave:send?step(s,2.5,3.39)*(1-step(s,5.4,6)):0})
      road.visible=true
      if(!send){
        const scale=step(s,2.8,3.54)
        active(badge,.844*scale,0,2.68+.052*sway,.72,-.04)
        active(cmd,.842*step(s,3.54,4.6),0,1.97+.05*sway,.81,.02)
      }
      const x=send?mix(-.83,1.06,p):mix(1.05,-1.03,p)
      frame(mix(x,2.43,zoom),mix(3.36,3.03,zoom),mix(10.1,2.05,zoom),2.43*zoom,mix(1.68,2.86,zoom),0)
      return [mix(9.7,2,zoom),.88]
    }
    if(id==='outro'){
      frame(.65-.94*p,2.94,9.96-.48*p,0,1.63,0)
      back.visible=true
      artist(t,2.09,-.08,.08,1.041,-.45+.34*step(p,.58,.91),{wave:step(p,.73,.84),hold:1,happy:step(p,.59,.84)})
      for(let i=0;i<2;i++){
        const active=i===0?s>1.48&&s<5.6:s>=5.6
        links[i].forEach((o,j)=>{o.scale.setScalar(.066+(active?.082*Math.pow((1+Math.cos(s*3.3+j/13*2*pi))/2,4):0))})
        rows[i].rotation.z=.022*Math.cos(t+i)
        rows[i].scale.setScalar(active?1.032:.98)
      }
      return [9.45,1.19]
    }
    const left=['read','edit'].includes(id)
    const side=left?-1:1
    const adjust=id==='pass'?step(p,.54,.77):0
    const tilt=side*(.53-.87*ease(p))
    const crtX=-1.419*side
    active(crt.a,.98,crtX,-.048,-.22,side*.094)
    crt.pose(id,s)
    const close=left?.49:id==='fail'?.42:.29
    const zoom=close*(step(p,.12,.43)-step(p,.78,1))
    frame(tilt,3.11-.55*zoom,9.66-.32*p-1.62*zoom,crtX*.19*zoom,1.646+.146*zoom,0)
    const walking=id==='question'?1-step(s,.65,3.27):0
    let x=side*(2.28+1.84*walking)
    const deliver=id==='fail'?step(s,6.31,7.71):0
    const hold=id==='reply'?1-step(s,.43,1.86):id==='fail'?deliver*(1-step(s,7.7,8.2)):0
    if(id==='fail'&&s>7.64){
      const k=step(s,7.64,10.12)
      active(courier,(.4+.6*step(s,7.64,7.91))*(1-step(s,9.91,10.19)),2.09-4.9*k,1+4.78*k,1.51,-k*.52)
      courier.rotation.z=.25*Math.cos(k*pi)
    }
    const cheers=id==='pass'?adjust:id==='reply'?step(p,.46,.66):0
    artist(t,x,-.134,.07,.944+.04*cheers,-side*(.52-.39*cheers+.12*Math.cos(2*p*pi)),{hold,walk:walking,wave:cheers,happy:cheers})
    return [9.43-1.6*zoom,1.14]
  }
}
