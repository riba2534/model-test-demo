import { NoColorSpace, type Scene } from 'three'
import type { Frame, Track } from '../types'
import { Batch, offset, paint, point, randomSequence, V } from './mesh'

export function palette(track:Track) {
  const night=track.theme==='night', sunset=track.theme==='sunset'
  return {
    night, sunset,
    white: night?0x9398de:sunset?0xffefd7:0xffffff,
    trim: night?0x33f8fe:sunset?0xf83231:0x0575e5,
    bright: night?0xff3ab5:sunset?0xffbc29:0x0eeeff,
    beam: night?0x383865:sunset?0xff5230:0xf3fcff,
    line: night?0xf7fdff:0xffd019,
    steel: night?0x182042:sunset?0x534059:0x384666,
  }
}

function asphalt(track:Track) {
  const {night,sunset}=palette(track)
  return paint(1024,1024,g=>{
    const rnd=randomSequence(924)
    const pixels=g.createImageData(1024,1024)
    const base=night?[45,48,84]:sunset?[98,84,100]:[89,100,118]
    for(let x=0;x<1024;x++) {
      const edge=Math.min(x,1023-x)
      const shade=8*Math.sin(x*.011)+rnd()*4-4-46*Math.exp(-edge/25)
      for(let y=0;y<1024;y++) {
        const i=4*(x+y*1024)
        const tint=shade+33*(rnd()-.5)+9*(rnd()-.5)+5*Math.sin(x*.06+Math.sin(y*.012))
        pixels.data[i]=base[0]+tint
        pixels.data[i+1]=base[1]+tint
        pixels.data[i+2]=base[2]+tint
        pixels.data[i+3]=255
      }
    }
    g.putImageData(pixels,0,0)
    for(let i=0;i<27000;i++) {
      g.fillStyle=rnd()>.4?'#ffffff14':'#05052a18'
      g.fillRect(rnd()*1024,rnd()*1024,.5+2*rnd(),rnd()*11)
    }
    // Expansion seams and narrow tar repairs, then the paint markings.
    g.fillStyle='#080d3045'
    g.fillRect(0,0,1024,3)
    for(const x of [237,786]) g.fillRect(x,0,2,1024)
    for(const x of [359,665]) {
      g.fillStyle=night?'#ccd8ff96':'#eef1ffbb'
      for(let i=0;i<3;i++) g.fillRect(x-5,i*1024/3,10,152)
    }
    for(let side=0;side<2;side++) {
      g.save()
      if(side){g.translate(1024,0);g.scale(-1,1)}
      g.fillStyle=night?'#0a1247':'#324467'
      g.fillRect(0,0,56,1024)
      g.fillStyle=night?'#6af2ff':sunset?'#ffbe38':'#ffd933'
      g.fillRect(58,0,5,1024)
      g.fillStyle=night?'#eaebff':'#fffff8'
      g.fillRect(67,0,11,1024)
      for(let i=0;i<12;i++) {
        const y=i*1024/12
        g.fillStyle=i%2?(night?'#e43abe':sunset?'#eb3d2f':'#0d6de6'):(night?'#a1d9ff':'#fffbf4')
        g.fillRect(4,y,44,87)
        g.fillStyle='#08112b58'
        g.fillRect(4,y,44,3)
        g.fillStyle='#ffffff73'
        g.fillRect(4,y+4,44,2)
      }
      g.fillStyle='#080e2b32'
      g.fillRect(2,0,21,1024)
      g.restore()
    }
    if(night) {
      const grad=g.createLinearGradient(0,0,0,1024)
      grad.addColorStop(0,'#21f6ff00')
      grad.addColorStop(.45,'#21f6ff1d')
      grad.addColorStop(.65,'#21f6ff07')
      grad.addColorStop(1,'#21f6ff00')
      for(let i=0;i<100;i++) {
        g.fillStyle=grad
        g.fillRect(rnd()*1024,0,2+14*rnd(),1024)
      }
    }
  })
}

const boostTexture=()=>paint(256,512,g=>{
  g.fillStyle='#00edff'
  g.fillRect(0,0,256,512)
  g.fillStyle='#027ce9'
  g.fillRect(9,9,238,494)
  for(let i=0;i<5;i++) {
    const y=i*90+10
    g.shadowColor='#4affff'
    g.shadowBlur=17
    g.fillStyle='#eeffff'
    g.beginPath()
    g.moveTo(20,y+55);g.lineTo(128,y+8);g.lineTo(236,y+55)
    g.lineTo(236,y+104);g.lineTo(128,y+57);g.lineTo(20,y+104)
    g.fill()
  }
})

function gateMap() {
  return paint(2048,256,g=>{
    g.fillStyle='#081c46'
    g.fillRect(0,0,2048,256)
    for(let side=0;side<2;side++) {
      g.save()
      if(side){g.translate(2048,0);g.scale(-1,1)}
      g.transform(1,0,-.27,1,100,0)
      for(let i=0;i<7;i++) for(let j=0;j<4;j++) {
        g.fillStyle=(i+j)%2?'#d9f5ff':'#124d9f'
        g.fillRect(64*i-64,64*j,64,64)
      }
      for(let i=0;i<3;i++) {
        g.fillStyle=['#0c6bc5','#13baec','#51ffff'][i]
        g.fillRect(400+i*49,0,33,256)
      }
      g.restore()
    }
    g.save()
    g.translate(1024,128)
    g.transform(1,0,-.24,1,0,0)
    g.font='1000 146px Arial, sans-serif'
    g.textBaseline='middle'
    g.lineWidth=5
    g.textAlign='right'
    g.strokeStyle=g.fillStyle='white'
    g.strokeText('TIDAL',-25,7,390)
    g.fillText('TIDAL',-25,7,390)
    g.textAlign='left'
    g.strokeStyle=g.fillStyle='#ffd121'
    g.strokeText('RUSH',19,7,390)
    g.fillText('RUSH',19,7,390)
    g.restore()
  })
}

export function courseProps(track:Track) {
  const {sunset,night}=palette(track)
  const length=track.length
  return {
    bridges:sunset?[]:[87,197,length*.655,length*.655+110],
    gates:sunset?[.055,.067,.079,.42,.68,.91].map(r=>r*length):[],
    tunnels:night?[.022,.26,.47,.81].map(r=>r*length):[],
    trees:[] as {s:number,x:number,h:number}[],
  }
}
export type CourseProps = ReturnType<typeof courseProps>

// One full-lap light map gives the repeating asphalt unique shadows and skid
// marks under each structure, without a dynamic shadow pass on mobile.
function lighting(track:Track,props:CourseProps,count:number) {
  const {night,sunset}=palette(track)
  const rnd=randomSequence(121)
  const m=track.halfWidth
  const tex=paint(256,4096,g=>{
    g.fillStyle=night?'#6a6884':'#cbccda'
    g.fillRect(0,0,256,4096)
    g.translate(128,4096)
    g.scale(128/m,-4096/track.length)
    const line=(x:number,s:number,x2:number,s2:number,w:number,c:string)=>{
      g.beginPath()
      g.moveTo(x,s);g.lineTo(x2,s2)
      g.lineWidth=w
      g.strokeStyle=c
      g.stroke()
    }
    const shadow=sunset?'#40153ea9':'#0d24459c'
    for(let s=5;s<track.length-32;s+=21+rnd()*17) {
      const bend=track.at(s).curvature
      if(Math.abs(bend)<.004) continue
      const x=(rnd()-.5)*7
      const dir=Math.sign(bend)
      for(const dx of [-.87,.87]) {
        g.beginPath()
        g.moveTo(x+dx-dir*2,s)
        g.quadraticCurveTo(x+dx+dir*4,s+18,x+dx-dir*2,s+31)
        g.lineWidth=.24
        g.strokeStyle=night?'#06091965':'#21254d6f'
        g.stroke()
      }
    }
    if(night) {
      g.globalCompositeOperation='lighter'
      for(const side of [-1,1]) {
        for(let s=22;s<track.length;s+=22) {
          const x=side*(m-1)
          const spill=g.createRadialGradient(x,s,0,x,s,8)
          spill.addColorStop(0,Math.round(s/22)%2?'#14ebff':'#ff108d')
          spill.addColorStop(1,'#08052c00')
          g.fillStyle=spill
          g.fillRect(x-8,s-8,16,16)
        }
      }
      for(const start of props.tunnels) for(let j=0;j<6;j++)
        line(-m,start+j*12,m,start+j*12,4,j%2?'#28abc253':'#c322905a')
    } else {
      line(-m,20,m,22,4,shadow)
      for(const s of props.gates) line(-m,s-8,m,s-2,3.3,shadow)
      for(const s of props.bridges) {
        line(-m,s-11,m,s-8,3.5,shadow)
        line(m,s-12,m*.52,s-4,3,shadow)
        for(let i=-5;i<=5;i++) {
          line(m,s+i*6,m*.42,s+i*2-14,.48,'#16224b6a')
        }
      }
      for(const {x,s,h} of props.trees) {
        const side=Math.sign(x)
        const mid=x-h*side
        line(x,s,mid,s-5,.55,shadow)
        if(sunset) {
          g.fillStyle=shadow
          g.beginPath()
          g.moveTo(mid-2,s-5);g.lineTo(mid+2,s-5);g.lineTo(mid-side*5,s-9)
          g.fill()
        } else for(let i=0;i<9;i++) {
          const a=i*.692
          g.beginPath()
          g.moveTo(mid,s-5)
          g.quadraticCurveTo(mid+3*Math.cos(a),s-5+Math.sin(a),mid+4.7*Math.cos(a+.35),s-5+4.7*Math.sin(a))
          g.lineWidth=.94
          g.strokeStyle=shadow
          g.stroke()
        }
      }
    }
  })
  tex.repeat.y=1/count
  tex.colorSpace=NoColorSpace
  return tex
}

export function createRoad(scene:Scene,track:Track,solid:Batch,accent:Batch,props:CourseProps) {
  const {steel,trim,night,white,bright}=palette(track)
  const m=track.halfWidth
  const road=new Batch(), pads=new Batch(), gate=new Batch(), markings=new Batch()
  const n=Math.round(track.length/1.65)
  const count=Math.round(track.length/24)
  let f=track.at(0)
  for(let i=0;i<n;i++) {
    const a=track.at((i+1)/n*track.length)
    road.quad(point(f,-m),point(f,m),point(a,m),point(a,-m),0xffffff,0,i/n*count,1,(i+1)/n*count)
    for(const side of [-1,1]) {
      const edge=(x:number,y:number,x2:number,y2:number,color:number,batch=accent) =>
        batch.quad(point(f,x*side,y), point(f,x2*side,y2),point(a,x2*side,y2),point(a,x*side,y),color)
      edge(m,0,m+.4,.67,0x273455)
      edge(m+.4,.67,m+.4,1.06,night?0x5d5489:0xe8eefa)
      edge(m+.4,1.06,m+.77,1.06,i%6<3?white:trim)
      edge(m+.77,1.06,m+.77,-1.7,steel)
      edge(m+.77,-1.7,m,-1.7,steel)
      edge(m,-1.7,m,0,steel)
      edge(m+.238,.46,m+.326,.61,night?bright:i%10<5?white:trim)
      if(i%5===0) {
        solid.box(point(f,side*(m+.59),1.25),.22,.5,.32,steel,f.right)
        accent.box(point(f,side*(m+.59),1.48),.23,.12,.33,night?trim:0xff9e28,f.right)
      }
    }
    if(i%18===0) {
      solid.box(point(f,0,-1.4),2*m+1.55,1.5,2.2,steel,f.right)
      for(const side of [-1,1]) solid.box(point(f,m*.62*side,-f.point.y/2-1),2.6,f.point.y,2.6,steel,f.right)
    }
    f=a
  }
  const surface=road.build(scene,false,asphalt(track))!
  surface.material.lightMap=lighting(track,props,count)
  surface.material.lightMapIntensity=Math.PI*(night?2.08:1.31)

  function tile(s:number,x:number,w:number,l:number,c:number) {
    const a=track.at(s-l/2), b=track.at(s+l/2)
    markings.quad(point(a,x-w/2,.024),point(a,x+w/2,.024),point(b,x+w/2,.024),point(b,x-w/2,.024),c)
  }
  for(let i=0;i<32;i++) for(let j=0;j<3;j++)
    tile(.6*(j-1),m*1.76*((i+.5)/32-.5),m*1.76/32,.61,(i+j)%2?0xffffff:0x11172b)
  for(const [s,x] of [[0,0],[7,-3.5],[7,3.5],[14,-3.5],[14,3.5],[21,0]]) {
    tile(s+2.65,x,2.9,.16,0xffffff)
    for(const sign of [-1,1]) tile(s+2.3,x+sign*1.4,.13,.7,0xffffff)
  }
  markings.build(scene)

  for(const {s,x} of track.pads) {
    let a=track.at(s-4.5)
    for(let i=1;i<=9;i++) {
      const b=track.at(s-4.5+i)
      pads.quad(point(a,x-2.5,.046),point(a,x+2.5,.046),point(b,x+2.5,.046),point(b,x-2.5,.046),0xffffff,0,(i-1)/9,1,i/9)
      a=b
    }
  }
  pads.build(scene,false,boostTexture())

  f=track.at(26)
  const p=(x:number,y:number,z=0)=>point(f,x,y,z)
  for(const sign of [-1,1]) {
    const x=sign*(m+1)
    solid.box(p(x,4.6),1.18,9.2,1.4,steel,f.right)
    solid.beam(p(x,4.7),p(sign*(m-2.4),7.5),.62,1.2,trim)
    for(let j=0;j<6;j++) accent.box(p(x,1.6+j*.83),1.21,.26,1.44,j%2?white:trim,f.right)
  }
  solid.box(p(0,8.6),2*m+3.2,3.1,1.65,steel,f.right)
  gate.quad(p(-m-1.6,7.2,-.85),p(m+1.6,7.2,-.85),p(m+1.6,10,-.85),p(-m-1.6,10,-.85),0xffffff,0)
  gate.build(scene,false,gateMap())
  for(const y of [7.08,10.1]) accent.box(p(0,y),2*m+3.36,.16,1.78,bright,f.right)
  solid.box(p(0,6.61),6.4,.88,.62,steel,f.right)
  for(let i=-2;i<=2;i++) accent.box(p(i*1.21,6.61,-.34),.89,.45,.12,0x5feeff,f.right)
}

export function turnSign(f:Frame, m:number, side:number, solid:Batch, accent:Batch, night:boolean) {
  // Beam on the outside of a bend. The chevrons point back into the turn.
  const base=point(f,side*(m+2.23),1.5)
  const dir=f.right.clone().multiplyScalar(-side*.36).addScaledVector(f.forward,.93).normalize()
  const p=(x:number,h:number)=>offset(base.clone().addScaledVector(dir,x),0,h)
  const out=dir.clone().cross(new V(0,1,0)).multiplyScalar(side*.17)
  for(const x of [-2,2]) solid.box(p(x,-.18),.17,2,.17,0x253654)
  solid.beam(p(-3.4,1.42),p(3.4,1.42),.23,2.74,0x171d3b)
  const q=(x:number,h:number)=>p(x,h).sub(out)
  for(const y of [.15,2.67]) accent.quad(q(-3.4,y-.06),q(3.4,y-.06),q(3.4,y+.06),q(-3.4,y+.06),night?0xff51cf:0xffa91a)
  for(const x of [-2.72,-.57,1.58]) for(const h of [.36,2.46]) {
    accent.quad(q(x,h),q(x+1,h),q(x+1.78,1.41),q(x+.78,1.41),night?0x3affff:0xffdd27)
  }
}
