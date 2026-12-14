// The four model close-ups use a common sorting belt, lit by the main studio.
import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'

const navy = '#243e55', teal = '#168787', mint = '#8cddd1', orange = '#ff7845'
const ivory = '#fff0cf', brass = '#efaa46', dark = '#102637', ink = '#172d41'
const colors = [orange, '#64d6bc', '#ffcc5e', '#7cc5f2', '#d3a4eb', '#ff9f92', '#ffa62b']
const words = ['空','购物车','报错，','请','修复','并跑','测试。']
const widths = [0.97,1.81,1.42,0.97,1.29,1.29,1.46]
const halfWidth = widths.reduce((s,w)=>s+w+.16,-.16)/2
const centers = widths.map((w,i)=>widths.slice(0,i).reduce((s,w)=>s+w+.16,0) + w/2 - halfWidth)
const lerp = THREE.MathUtils.lerp
const step = (x,a,b)=>THREE.MathUtils.smoothstep(x,a,b)
const bell = (x,a,b)=>Math.sin(Math.PI*step(x,a,b))
const V = (x,y,z)=>new THREE.Vector3(x,y,z)

function add(parent, node, x, y, z) {
  node.position.set(x,y,z)
  parent.add(node)
  return node
}
const nest = (parent,x=0,y=0,z=0)=>add(parent,new THREE.Group(),x,y,z)
const mats = new Map()
function material(color) {
  if (color.isMaterial) return color
  if (!mats.has(color)) {
    const metal = color === brass
    mats.set(color, new THREE.MeshStandardMaterial({
      color:new THREE.Color(color).multiplyScalar(metal ? .94 : .66),
      roughness:metal ? .31 : .43, metalness:metal ? .55 : .035, envMapIntensity:.31
    }))
  }
  return mats.get(color)
}
function mesh(parent,geo,col,x,y,z) {
  const m = new THREE.Mesh(geo, material(col))
  m.castShadow = m.receiveShadow = true
  return add(parent,m,x,y,z)
}
function block(parent,w,h,d,r,col,x,y,z) {
  return mesh(parent,new RoundedBoxGeometry(w,h,d,r>.08 ? 3 : 1,r),col,x,y,z)
}
const ballGeo = new THREE.SphereGeometry(1,20,14)
function dot(parent,r,col,x,y,z) {
  const b = mesh(parent,ballGeo,col,x,y,z)
  b.scale.setScalar(r)
  return b
}
function disc(parent,r,d,col,x,y,z) {
  const b = mesh(parent,new THREE.CylinderGeometry(r,r,d,32),col,x,y,z)
  b.rotation.x = Math.PI/2
  return b
}
function path(parent,curve,r,col) {
  return mesh(parent,new THREE.TubeGeometry(curve,48,r,8,false),col,0,0,0)
}
function letter(parent,text,h,x,y,z,color=ink,mono=false,maxWidth=Infinity) {
  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d')
  const font = mono ? 'bold 128px Menlo,monospace' : '800 128px "PingFang SC",sans-serif'
  ctx.font = font
  canvas.width = Math.ceil(ctx.measureText(text).width+30)
  canvas.height = 176
  ctx.font = font
  ctx.fillStyle = color
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(text,canvas.width/2,canvas.height/2+5)
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 4
  const m = new THREE.MeshBasicMaterial({ map:tex, transparent:true, depthWrite:false })
  const scale = Math.min(h/128,maxWidth/canvas.width)
  return add(parent,new THREE.Mesh(new THREE.PlaneGeometry(canvas.width*scale,canvas.height*scale),m),x,y,z)
}

function sorter(parent) {
  const g = nest(parent,0,-1.13,0)
  block(g,10.82,.69,2.06,.29,teal,0,-.06,0)
  block(g,10.72,.64,1.92,.24,ivory,0,.08,0)
  block(g,10.47,.37,1.65,.18,navy,0,.32,0)
  const belt = []
  for (let i=0; i<26; i++) {
    belt.push(block(g,.36,.075,1.52,.035,'#435e71',0,.51,0))
  }
  for (const side of [-1,1]) {
    block(g,1.13,.26,1.3,.1,dark,4.32*side,-.43,0)
    disc(g,.26,.12,navy,4.98*side,.04,.986)
    disc(g,.175,.13,brass,4.98*side,.04,1.021)
    disc(g,.072,.14,dark,4.98*side,.04,1.043)
    for(let i=0;i<4;i++) block(g,.08,.24,.05,.02,teal,side*(4.35-.15*i),.085,.966).rotation.z=-.25
    block(g,1.85,.058,.09,.027,brass,2.48*side,.054,.976)
    for (let i=0;i<3;i++) disc(g,.062,.08,[orange,mint,brass][i],side*(1.32-.2*i),.058,.993)
  }
  block(g,1.35,.45,.17,.085,navy,0,.058,1.005)
  for (const x of [-.29,0,.29]) {
    for (const s of [-1,1]) block(g,.18,.069,.06,.027,ivory,x,s*.055,1.092).rotation.z=-s*.72
  }
  const canvas=document.createElement('canvas')
  canvas.width=canvas.height=128
  const ctx=canvas.getContext('2d')
  const shade=ctx.createRadialGradient(64,64,0,64,64,64)
  shade.addColorStop(0,'rgba(12,24,56,.68)')
  shade.addColorStop(.45,'rgba(12,24,56,.45)')
  shade.addColorStop(1,'rgba(12,24,56,0)')
  ctx.fillStyle=shade
  ctx.fillRect(0,0,128,128)
  const shadow=new THREE.MeshBasicMaterial({map:new THREE.CanvasTexture(canvas),transparent:true,depthWrite:false})
  centers.forEach((x,i)=>{
    const m = new THREE.Mesh(new THREE.PlaneGeometry(widths[i]*1.26,1.45),shadow)
    add(g,m,x,.55,0).rotation.x=-Math.PI/2
  })
  return t=>{
    belt.forEach((b,i)=>{ b.position.x=((i*.4+t*1.05)%10.4)-5.2 })
  }
}

// Each parcel is one illustrative token, not a reconstruction of Claude's tokenizer.
function parcel(parent,i) {
  const g = nest(parent)
  const w = widths[i]
  block(g,w,.97,.8,.155,colors[i],0,0,0)
  block(g,w-.15,.71,.094,.075,ivory,0,.018,.397)
  const x = /[，。]$/.test(words[i]) ? .065 : 0
  letter(g,words[i],.42,x,.036,.451,ink,false,w-.22)
  block(g,.22,.043,.63,.02,brass,0,.474,-.017)
  return g
}

function tokenize(parent) {
  const parcels = words.map((_,i)=>{
    const sheet = nest(parent)
    const w = widths[i]+.16
    block(sheet,w,1.82,.25,.04,ivory,0,0,0)
    for(const y of [-.74,.74]) {
      for(const x of [-1,0,1]) {
        block(sheet,w*.175,.119,.024,.01,(x+i)%2?orange:teal,x*w/3,y,.126).rotation.z=-.44
      }
    }
    letter(sheet,words[i],.517,0,.03,.139,ink,false,w-.12)
    const g = parcel(parent,i)
    const vec = nest(parent,centers[i],.12,0)
    block(vec,widths[i]-.03,1.48,.39,.125,navy,0,0,-.08)
    block(vec,widths[i]-.15,1.35,.11,.045,dark,0,0,.105)
    const nums = [0,1,2].map(j=>{
      const value = Math.sin(17*i+2.6*j+.38)
      return letter(vec,value.toFixed(2),.26,0,.43-j*.425,.169,value<0?'#ffb073':'#b5ffdf',true,widths[i]-.24)
    })
    const position = nest(parent,centers[i],2.31,0)
    disc(position,.22,.115,brass,0,0,0)
    disc(position,.18,.124,ivory,0,0,.016)
    letter(position,String(i+1),.25,0,.005,.09,navy,true)
    return {g,vec,nums,position,sheet}
  })
  const scanner = nest(parent)
  block(scanner,.28,1.76,1.56,.14,teal,0,0,0)
  block(scanner,.11,1.6,.052,.025,'#abfbd9',0,0,.78)
  disc(scanner,.085,.08,brass,0,.65,.825)
  return (p,t)=>{
    const split = THREE.MathUtils.clamp((p-.10)/.18,0,1)
    scanner.visible = p>.07&&p<.35
    scanner.position.set(lerp(-5.22,5.22,split),.49,.35)
    scanner.scale.setScalar(step(p,.07,.12)*(1-step(p,.28,.35)))
    parcels.forEach(({g,vec,nums,position,sheet},i)=>{
      const cut = .1+.18*(centers[i]+5.22)/10.44
      const open = step(p,cut,cut+.059)
      const turning=step(p,cut-.05,cut)
      sheet.visible=p<cut
      sheet.position.set(centers[i],.57+.037*Math.sin(t*3)+.19*turning,.03)
      sheet.rotation.set(-.12,-Math.PI*.5*turning,0)
      const lift = step(p,.31+i*.022,.47+i*.022)
      const launch = bell(p,cut,cut+.115)
      g.visible = open>0
      g.scale.setScalar(.35+.65*open+.084*launch)
      g.position.set(centers[i],.76-.805*open+.39*launch+1.51*lift+.026*Math.cos(t*2+i),.03)
      g.rotation.set(-.11,1.57*(1-open),.14*launch)
      vec.visible = lift>0
      vec.scale.y = Math.max(.001,lift)
      vec.position.y = -.565+.767*lift
      nums.forEach((n,j)=>n.visible=lift>.85-j*.24)
      const reveal = step(p,.72+.022*i,.784+.022*i)
      position.visible = reveal>0
      position.scale.setScalar(reveal+.18*bell(p,.744+.022*i,.814+.022*i))
      position.position.y=2.37+.046*Math.sin(t*3+i)
    })
  }
}

function attention(parent) {
  const last = words.length-1
  const focus = centers[last]
  const arcs = []
  const parcels = words.map((_,i)=>parcel(parent,i))
  for(let i=0; i<last;i++) {
    const c = new THREE.CubicBezierCurve3(
      V(centers[i],.41,-.13), V(centers[i],3.54-i*.48,-.46),
      V(focus,3.54-i*.48,-.46), V(focus,.41,-.13))
    const r = [.069,.045,.026,.016,.022,.014][i]
    const light=material(colors[i]).clone()
    light.emissive.set(colors[i])
    const tube = path(parent,c,r,light)
    const pellets = Array.from({length:3},()=>{
      const b = nest(parent)
      dot(b,r+.068,colors[i],0,0,0)
      dot(b,(r+.068)*.53,'#fff8de',0,.032,.068)
      return b
    })
    arcs.push({tube,c,pellets})
  }
  const pointer = nest(parent,focus,1.13,.31)
  block(pointer,1.78,.51,.17,.085,navy,0,0,0)
  letter(pointer,'当前位置',.315,0,0,.091,ivory)
  mesh(pointer,new THREE.ConeGeometry(.125,.18,4),navy,0,-.31,0).rotation.z=Math.PI
  return (p,t)=>{
    const gather = step(p,.4,.82)
    pointer.position.y=1.08+.045*Math.sin(t*4)
    pointer.scale.setScalar(1-step(p,.20,.30))
    pointer.visible=p<.3
    arcs.forEach(({tube,c,pellets},i)=>{
      const start=.15+i*.048
      const extend=step(p,start,start+.225)
      tube.visible=extend>0
      tube.material.emissiveIntensity=.23*bell(p,start+.085,start+.29)
      const n=tube.geometry.index.count
      tube.geometry.setDrawRange(n-48*Math.ceil(extend*n/48),48*Math.ceil(extend*n/48))
      pellets.forEach((b,j)=>{
        const u=((p-start-.16)*2.33+j/3+1)%1
        b.visible=extend>.93
        b.position.copy(c.getPointAt(u))
        b.scale.setScalar(.5+.69*Math.sin(u*Math.PI))
      })
    })
    parcels.forEach((g,i)=>{
      const src = i<last?bell(p,.265+.048*i,.495+.048*i):0
      const dest = i===last?bell(p,0,.28)+gather*(.6+.4*Math.cos(t*5)):0
      g.position.set(centers[i],-.077+.1*src+.11*dest,.16*src+.23*dest)
      g.rotation.set(-.11,i===last?-.1*dest:0,.026*Math.sin(t*4+i)*src)
      g.scale.setScalar(1+.11*src+.119*dest)
    })
  }
}

// The left station mixes earlier positions into later ones. Inside the right
// station each row has its own independent path through the same function.
function network(parent) {
  const pair = nest(parent)
  const layers = []
  for (let i=1;i<=6;i++) {
    const g=nest(parent)
    block(g,8.83,3.2,.51,.25,colors[i],0,0,0)
    block(g,8.52,3.02,.54,.21,ivory,0,0,0)
    block(g,1.05,.3,.38,.12,brass,3.4,1.64,0)
    for (let j=-1;j<=1;j++) disc(g,.088,.08,teal,4.11,j*.32,.28)
    layers.push(g)
  }
  const packets = []
  const status = []
  for (let panel=0;panel<2;panel++) {
    const g=nest(pair,panel?2.35:-2.35,.94,0)
    const enamel=panel?orange:teal
    block(g,4.34,3.1,1.15,.26,enamel,0,0,0)
    block(g,4.12,2.91,.45,.22,ivory,0,.035,.45)
    block(g,3.82,2.03,.36,.18,navy,0,-.29,.567)
    block(g,3.65,1.84,.18,.09,dark,0,-.285,.679)
    letter(g,panel?'前馈网络':'注意力',.465,0,1.034,.693)
    const lampMat=new THREE.MeshStandardMaterial({color:brass,emissive:'#ff900d'})
    const lamp=disc(g,.12,.18,lampMat,-1.56,1.016,.651)
    status.push(lamp)
    for (let i=-1;i<=1;i++) block(g,.09,.31,.09,.044,enamel,1.52+i*.18,1.015,.67).rotation.z=-.32
    for (let i=0;i<4;i++) {
      const y=.36-i*.43
      for(const sign of [-1,1]) {
        disc(g,.166,.12,ivory,sign*1.5,y,.791)
        dot(g,.133,colors[i],sign*1.5,y,.86)
      }
      if (!panel) {
        block(pair,.92,.185,.18,.088,brass,0,y+.94,.12)
        block(pair,.58,.109,.12,.05,ivory,0,y+.94,.19)
      }
      for (let j=i;j<(panel?i+1:4);j++) {
        const dest=.36-j*.43
        const c=panel
          ? new THREE.CatmullRomCurve3(Array.from({length:19},(_,n)=>V(-1.5+n/6,y+.11*Math.sin(n*Math.PI/3),.855)))
          : new THREE.CubicBezierCurve3(V(-1.5,y,.858),V(-.15,y,.9),V(.15,dest,.9),V(1.5,dest,.858))
        path(g,c,i===j ? .029 : .019,i===j ? colors[i] : '#94aaba')
        const b=dot(g,.096,colors[i],0,0,0)
        packets.push({panel,c,b,offset:i*.15+j*.065})
      }
    }
  }
  return (p,t)=>{
    const fan=step(p,.685,.945)
    pair.scale.setScalar(1-.29*fan)
    pair.rotation.y=.38*fan
    pair.position.set(-1.61*fan,-.31*fan,.88*fan)
    layers.forEach((l,i)=>{
      const open=step(p,.672+i*.032,.805+i*.032)
      l.visible=open>0
      l.scale.setScalar(.71*open)
      l.rotation.y=.38*fan
      l.position.set(pair.position.x+.74*(i+1)*open,.47+.243*(i+1)*open,pair.position.z-.65*(i+1))
    })
    status.forEach((lamp,i)=>{
      lamp.material.emissiveIntensity=step(p,i ? .421 : .074,i ? .473 : .128)*(1.62+.35*Math.cos(t*8))
    })
    packets.forEach(({panel,c,b,offset})=>{
      const start=panel ? .418 : .075
      const u=((p-start)*4.7+offset+2)%1
      b.visible=p>start
      b.position.copy(c.getPointAt(u))
      b.position.z+=.06
      b.scale.setScalar(.066+.046*Math.sin(Math.PI*u))
    })
  }
}

// Two successive softmax examples over tiny candidate sets, not telemetry.
function decode(parent) {
  const board=nest(parent,-2.32,1.03,0)
  block(board,5.44,3.24,1.21,.25,teal,0,0,0)
  block(board,5.28,3.09,.53,.22,ivory,0,.026,.45)
  block(board,5.01,2.27,.29,.144,navy,0,-.265,.62)
  const title1=letter(board,'候选词元  ·  分数示例',.41,0,1.105,.725)
  const title2=letter(board,'候选词元  ·  概率示例',.41,0,1.105,.725)
  const rows=[]
  const options=[['npm','node','echo'],[' test',' run',' start']]
  const scores=[[2,1,0],[2.6,1.2,.6]]
  const probs=scores.map(set=>{
    const sum = set.reduce((s,n)=>s+Math.exp(n),0)
    return set.map(n=>Math.exp(n)/sum)
  })
  for(let i=0;i<3;i++) {
    const g=nest(board,0,.41-i*.679,.785)
    block(g,1.38,.539,.156,.072,ivory,-1.645,0,.042)
    block(g,2,.305,.099,.048,dark,.146,0,.023)
    const bar=block(g,1,.26,.128,.06,[orange,mint,'#a9c5f9'][i],0,0,.055)
    const labels=options.map((set,k)=>({
      name:letter(g,set[i],.36,-1.645,0,.133,ink,true,1.25),
      score:letter(g,scores[k][i].toFixed(1),.32,1.748,0,.126,ivory,true),
      prob:letter(g,(probs[k][i]*100).toFixed(1)+'%',.322,1.748,0,.126,ivory,true,1.16)
    }))
    rows.push({g,bar,labels})
  }
  const printer=nest(parent,2.80,0,0)
  block(printer,4.04,1.624,1.42,.244,orange,0,.24,.045)
  block(printer,3.87,1.357,.61,.2,ivory,0,.24,.537)
  block(printer,3.43,.206,.22,.076,navy,0,.775,.759)
  letter(printer,'Bash',.515,-.63,.174,.859,ink,true)
  const led=dot(printer,.174,'#48d295',1.288,.148,.843)
  for(let i=-1;i<=1;i++) block(printer,.067,.328,.075,.03,orange,.665+i*.14,.145,.83)
  const page=nest(printer,0,1,0)
  block(page,3.21,1.817,.14,.057,ivory,0,0,0)
  for(let i=-5;i<=5;i++) block(page,.182,.075,.044,.02,i%2?orange:teal,i*.261,.713,.076)
  letter(page,'command',.302,0,.311,.077,teal,true)
  const output=options.map((set,i)=>letter(page,set[0],.491,i ? .424 : -.791,-.197,.077,ink,true))
  const cursor=block(page,.064,.479,.044,.018,orange,0,-.21,.078)
  const selected=options.map(set=>{
    const stamp=nest(parent)
    block(stamp,1.378,.63,.34,.109,brass,0,0,0)
    letter(stamp,set[0],.375,0,0,.174,ink,true)
    return stamp
  })
  return (p,t)=>{
    const k=p<.714?0:1
    const probsOn=p>.388
    title1.visible=!probsOn
    title2.visible=probsOn
    const pick=k ? .831 : .554, drop=k ? .927 : .691
    const u=step(p,pick,drop)
    rows.forEach(({g,bar,labels},i)=>{
      g.position.z=.785+(i===0 ? .13*bell(p,pick-.055,pick+.057) : 0)
      const score=(scores[0][i]+.12)/2.68
      const length=lerp(score,lerp(probs[0][i],probs[1][i],step(p,.705,.778)),step(p,.35,.456))
      bar.scale.x=.02+1.88*length*step(p,.042,.296-i*.026)
      bar.position.x=-.798+bar.scale.x/2
      for(let j=0;j<2;j++) {
        labels[j].name.visible=k===j
        labels[j].score.visible=k===j&&!probsOn&&p>.118+.06*i
        labels[j].prob.visible=k===j&&probsOn
      }
    })
    page.position.set(0,1.208+step(p,.29,.57)*.55,.01)
    page.rotation.x=-.158
    output[0].visible=p>=.691
    output[1].visible=p>=.927
    cursor.position.x=p<.691?-1.26:p<.927?-.251:1.269
    cursor.visible=Math.sin(t*8)>-.32 && p<.928
    led.scale.setScalar(.157+.045*Math.sin(t*6))
    for(let j=0;j<2;j++) {
      const stamp=selected[j]
      stamp.visible=k===j&&u>0&&u<1
      stamp.position.set(lerp(-3.965,j?3.224:2.009,u),1.44+1.36*Math.sin(u*Math.PI)+u*.12,1.32-1.17*step(u,.62,1))
      stamp.rotation.z=.138*Math.sin(u*Math.PI)
      stamp.scale.setScalar(1+.125*Math.sin(u*Math.PI))
    }
  }
}

export function makeInside() {
  const group=new THREE.Group()
  const belt=sorter(group)
  const scenes=Object.entries({token:tokenize,attend:attention,network,decode}).map(([id,build])=>{
    const g=nest(group)
    return {id,g,animate:build(g)}
  })
  return {
    group,
    pose(id,p,t) {
      belt(t)
      const glide=step(p,.038,.961)
      group.rotation.y=lerp(.078,-.092,glide)
      group.rotation.x=-.016*Math.sin(glide*Math.PI)
      group.position.set(0,0, .32*Math.sin(glide*Math.PI))
      for(const s of scenes) {
        s.g.visible=s.id===id
        if(s.g.visible) s.animate(p,t)
      }
    }
  }
}
