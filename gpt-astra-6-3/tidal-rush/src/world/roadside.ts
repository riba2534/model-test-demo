import { AdditiveBlending, type Scene } from 'three'
import type { Frame, Track } from '../types'
import { Batch, offset, paint, point, radial, randomSequence, TAU, V } from './mesh'
import { palette, turnSign, type CourseProps } from './road'

function palms(p:V,h:number,rnd:()=>number,solid:Batch) {
  const center=offset(p,rnd()*2-1,h,rnd()*2-1)
  const joint=offset(p,0,h*.47)
  solid.beam(p,joint,.6,.61,0x935947)
  solid.beam(joint,center,.43,.45,0xb47247)
  for(let i=0;i<11;i++) {
    const angle=TAU*(i/11+rnd()*.06)
    const r=(i%2?4:3.1)+rnd()*1.5
    const lift=i%2?1:2.7
    const mid=radial(center,r*.54,angle,lift)
    const left=radial(mid,.84,angle+1.57,-.38)
    const right=radial(mid,.84,angle-1.57,-.38)
    const end=radial(center,r,angle,lift-1.4-rnd()*2)
    const c=i%2?0x0c9c6e:0x73c429
    solid.tri(center,mid,left,c)
    solid.tri(center,mid,right,0x07894d)
    solid.tri(mid,end,left,c)
    solid.tri(mid,end,right,0x2aaa48)
    for(let j=0;j<5;j++) {
      const row=j/5
      const top=mid.clone().lerp(end,row)
      const tip=mid.clone().lerp(end,row+.28)
      const wing=radial(tip,1-row*.81,angle+1.57,-.45)
      solid.tri(top,tip,wing,c)
    }
  }
}

function flagMap() {
  return paint(128,512,g=>{
    g.fillStyle='#fdfbff'
    g.fillRect(0,0,128,512)
    g.fillStyle='#10193c'
    for(let x=0;x<4;x++) for(let y=0;y<3;y++) if((x+y)%2)g.fillRect(32*x,32*y,32,32)
    g.translate(64,310)
    g.rotate(-Math.PI/2)
    g.transform(1,0,-.22,1,0,0)
    g.textBaseline='middle'
    g.textAlign='center'
    g.font='1000 60px Arial, sans-serif'
    g.fillText('TIDAL RUSH',0,1,354)
  })
}

function haloMap() {
  return paint(128,128,g=>{
    const fog=g.createRadialGradient(64,64,0,64,64,64)
    fog.addColorStop(0,'#ffffffcd')
    fog.addColorStop(.12,'#ffffff80')
    fog.addColorStop(.34,'#ffffff3c')
    fog.addColorStop(.72,'#ffffff0a')
    fog.addColorStop(1,'#ffffff00')
    g.fillStyle=fog
    g.fillRect(0,0,128,128)
  })
}

function bridge(track:Track,solid:Batch,accent:Batch,s:number) {
  const {beam,steel,trim,bright,night}=palette(track)
  const f=track.at(s), m=track.halfWidth+2.55
  const p=(x:number,h:number,z=0)=>point(f,x,h,z)
  for(const side of [-1,1]) {
    const x=side*m
    solid.box(p(x,(5-f.point.y)/2),4.3,f.point.y+5,5.8,beam,f.right)
    solid.box(p(x,21),2.55,38,3.2,beam,f.right)
    solid.box(p(x,41),2.55,2,3.2,trim,f.right)
    solid.box(p(x,45.5),2.55,7,3.2,beam,f.right)
    solid.box(p(x,49.7),2.6,1.4,3.31,trim,f.right)
    accent.box(p(x,50.7),.46,.8,.46,0xff3933,f.right)
    accent.box(p(x,25,-1.63),.4,44,.07,night?bright:trim,f.right)
    solid.beam(p(x,9),p(side*(m-7),16),2,2.5,beam)
    for(const sign of [-1,1]) {
      for(let i=0;i<7;i++) {
        const y=23+i*3.8
        const a=p(x,y,sign*1.55)
        const b=point(track.at(s+sign*(12+6*i)),side*(m-1.6),1)
        // Follow the road at cable footings, even over curved spans.
        const mid=point(track.at(s+sign*(6+3*i)),side*(m-.7),y*.46)
        solid.beam(a,mid,.185,.185,night?trim:0xfffbef)
        solid.beam(mid,b,.185,.185,night?trim:0xfffbef)
        solid.box(b,.55,2.4,.55,steel)
      }
    }
  }
  for(const y of [15.7,44.5]) {
    solid.box(p(0,y),m*2,2.8,2.8,beam,f.right)
    accent.box(p(0,y,-1.415),m*2,.32,.055,night?trim:0x1a82da,f.right)
  }
}

function torii(f:Frame,m:number,solid:Batch,accent:Batch) {
  const p=(x:number,h:number)=>point(f,x,h)
  for(const side of [-1,1]) {
    const x=side*(m+2)
    solid.taper(p(x,-f.point.y),1.1,.72,f.point.y+13,0xed351a)
    solid.taper(p(x,-.5),1.18,1.16,3,0x2c1e2c)
    for(const j of [-1,1]) {
      const t=side*(m-1.8)+j*1.8
      solid.box(p(t,8.8),.1,1.4,.1,0x412434)
      accent.taper(p(t,6.9),.56,.56,1.4,0xffcf58)
      solid.taper(p(t,8.3),.6,.6,.19,0x352431)
      solid.taper(p(t,6.73),.55,.55,.2,0x352431)
    }
    solid.beam(p(0,12.7),p(side*(m+6),13.6),1.7,.77,0x311d31)
  }
  solid.box(p(0,10),2*m+10,.98,1,0xde391c,f.right)
  solid.box(p(0,12.1),2*m+9,.9,1,0xf34a1d,f.right)
  solid.box(p(0,11.3),2.3,3.2,1.2,0xc3331c,f.right)
  solid.box(point(f,0,11.3,-.64),1.8,2.6,.12,0x352435,f.right)
  accent.box(point(f,0,11.3,-.75),.27,1.6,.13,0xffc953,f.right)
}

function lightRing(f:Frame,m:number,solid:Batch,accent:Batch,color:number) {
  const curve=(i:number,z:number)=>point(f,(m+2)*Math.cos(Math.PI*i/12),.9+(m+1)*Math.sin(Math.PI*i/12),z)
  for(let i=0;i<12;i++) {
    solid.beam(curve(i,0),curve(i+1,0),.83,.84,0x303362)
    accent.beam(curve(i,-.44),curve(i+1,-.44),.23,.23,color)
  }
}

export function createRoadside(scene:Scene,track:Track,solid:Batch,accent:Batch,props:CourseProps) {
  const {night,sunset,steel,bright,trim,white}=palette(track)
  const m=track.halfWidth
  const rnd=randomSequence(3292)
  const flags=new Batch(), glow=new Batch()
  function flare(f:Frame,p:V,w:number,h:number,color:number) {
    const q=(x:number,y:number)=>offset(p,0,y).addScaledVector(f.right,x).addScaledVector(f.forward,-.44)
    glow.quad(q(-w,-h),q(w,-h),q(w,h),q(-w,h),color,0)
  }
  for(const s of props.gates) torii(track.at(s),m,solid,accent)
  for(const s of props.bridges) bridge(track,solid,accent,s)
  for(const s of props.tunnels) for(let i=0;i<6;i++) {
    const f=track.at(s+12*i)
    const color=i%2?trim:bright
    lightRing(f,m,solid,accent,color)
    for(const side of [-1,1]) flare(f,point(f,side*m,5,-.37),3,6,color)
  }

  for(let s=0;s<track.length;s+=11) {
    const f=track.at(s)
    const curve=(track.at(s+3).curvature+f.curvature+track.at(s-3).curvature)/3
    if(s>39 && Math.abs(curve)>.0055) turnSign(f,m,-Math.sign(curve),solid,accent,night)
  }

  for(let i=0;i<track.length/22;i++) for(const side of [-1,1]) {
    const s=i*22
    const f=track.at(s)
    const x=side*(m+1.14)
    if(Math.sign(f.curvature)!==side && Math.abs(f.curvature)>.0045) continue
    if(i%10<3 || i%10===9) {
      const p=(u:number,h:number)=>point(f,x+u*side,h,u*.59)
      solid.box(p(0,3.1),.11,6.7,.11,steel)
      flags.quad(p(0,1.7),p(1.34,2.1),p(1.34,6.3),p(0,6.3),i%2?0xffd124:0xffffff,side<0?1:0,0,side<0?0:1)
    } else if(night || (i%2===0 && side===1)) {
      const arm=point(f,x,7.9)
      const head=point(f,x-side*3.7,9.1)
      solid.beam(point(f,x,-.75),arm,.16,.16,steel)
      solid.beam(arm,head,.18,.18,steel)
      solid.box(head,1.45,.31,.43,steel,f.right)
      accent.box(offset(head,0,-.145),1.33,.16,.48,night?(i%2?trim:bright):white,f.right)
      if(night) {
        flare(f,offset(head,0,-.16),4.2,2,i%2?trim:bright)
        flare(f,offset(head,0,-.16),1.1,.37,0xffffff)
      }
    }
  }
  flags.build(scene,false,flagMap())
  for(const {s,x} of track.pads) {
    const f=track.at(s-4.2)
    flare(f,point(f,x,.22),4.45,1.36,0x21cfff)
  }
  if(track.pads.length || night) {
    const lights=glow.build(scene,false,haloMap(),true)!
    lights.material.blending=AdditiveBlending
    lights.material.fog=false
  }

  for(let i=0;i<track.length/13;i++) {
    const s=i*13
    const side=(Math.floor(i/6)%2)*2-1
    const f=track.at(s)
    if(night || (s>53 && s<238 && !sunset) || Math.abs(f.curvature)>.024 ||
      (Math.sign(f.curvature)!==side && Math.abs(f.curvature)>.0055)) continue
    const x=side*(m+5.8+rnd()*2)
    const base=point(f,x,-.55)
    solid.taper(offset(base,0,-f.point.y),6.2,4.8,f.point.y,0x7f8e9b)
    const turf=sunset?0xf9b435:0x68c537
    solid.taper(base,4.9,4.9,.4,turf)
    solid.disc(offset(base,0,.4),4.9,turf)
    const height=7+rnd()*4
    props.trees.push({s,x,h:height})
    if(!sunset) palms(base,height,rnd,solid)
    else for(let j=0;j<3;j++) {
      const p=radial(base,2.2,j*2.1)
      const h=rnd()*6+6
      solid.taper(p,.36,.24,h*.5,0x472341,5)
      for(let k=0;k<3;k++) solid.taper(offset(p,0,h*(.22+k*.17)),2.35-.48*k,0,h*.5,
        [0xad2836,0xed5122,0xff8821][k],7)
    }
  }
}
