import { Group } from 'three'
import type { Scene } from 'three'
import type { Track } from '../types'
import { Batch, offset, paint, point, radial, randomSequence, TAU, V } from './mesh'
import { palette } from './road'

function windows(night:boolean) {
  const rnd=randomSequence(3845)
  return paint(256,512,g=>{
    g.fillStyle=night?'#181836':'#ecefff'
    g.fillRect(0,0,256,512)
    for(let i=0;i<10;i++) for(let j=0;j<19;j++) {
      const bright=rnd()
      g.fillStyle=night
        ? (bright<.12?'#fffadb':bright<.27?'#a9ebff':bright<.34?'#5d92ff':'#292854')
        : (bright<.16?'#adc6e9':'#629bcc')
      g.fillRect(i*26,j*27+5,22,18)
    }
    g.fillStyle=night?'#192450':'#ffffff'
    for(let i=0;i<2;i++) g.fillRect(i*130,0,5,512)
  })
}

function mountain(p:V,r:number,h:number,rnd:()=>number,solid:Batch,sunset:boolean) {
  const n=10
  const peak=radial(p,r*.24,rnd()*TAU,h)
  const ring=Array.from({length:n},(_,i)=>radial(p,r*(.46+.2*rnd()),TAU*i/n,h*(.34+.36*rnd())))
  for(let i=0;i<n;i++) {
    const a=radial(p,r,TAU*i/n), b=radial(p,r,TAU*(i+1)/n)
    const c=ring[(i+1)%n],d=ring[i]
    const a1=sunset?0x74304c:0x257d88
    const a2=sunset?0x912e4f:0x2c9a7c
    solid.tri(a,b,c,a1)
    solid.tri(a,c,d,a2)
    const u=c.clone().lerp(peak,.48),v=d.clone().lerp(peak,.48)
    solid.quad(c,d,v,u,rnd()>.5?a1:a2)
    solid.tri(u,v,peak,h>104?0xfff2ed:sunset?0xf46941:0x7fc956)
  }
}

function tower(p:V,w:number,d:number,h:number,rnd:()=>number,solid:Batch,accent:Batch,glass:Batch,night:boolean) {
  const trim=rnd()<.5?0x37eeff:0xff389b
  const steel=night?0x222042:0xe3eaff
  const corners=[[-w,-d],[w,-d],[w,d],[-w,d]].map(([x,z])=>offset(p,x/2,0,z/2))
  const tint=night?(rnd()<.5?0xf3a9ff:0x8bceff):0xffffff
  solid.box(offset(p,0,1.8),w+6,4.3,d+6,steel)
  solid.box(offset(p,0,4.4),w+3,3,d+3,steel)
  accent.box(offset(p,0,3.9),w+6.1,.38,d+6.1,night?trim:0x75d0ed)
  for(let i=0;i<4;i++) {
    const a=corners[i],b=corners[(i+1)%4]
    glass.quad(a,b,offset(b,0,h),offset(a,0,h),tint,0,0,Math.round((i%2?d:w)/15),h/35)
    if(night && (i===0 || i===2)) accent.beam(a,offset(a,0,h),.43,.43,trim)
  }
  solid.box(offset(p,0,h),w+.6,1.8,d+.6,steel)
  solid.box(offset(p,0,h+1.2),w*.6,3,d*.62,steel)
  if(night) {
    for(let i=0;i<2;i++) accent.box(offset(p,0,h-2-i*2),w+.5,.58,d+.5,trim)
  }
  if(rnd()>.48) {
    solid.taper(offset(p,0,h),.67,.19,14,steel,5)
    accent.box(offset(p,0,h+14),.87,.87,.87,0xff2349)
  }
}

function lighthouse(p:V,solid:Batch,accent:Batch) {
  solid.taper(p,13,8,6,0x8d96a8)
  solid.disc(offset(p,0,6),8,0x8d96a8)
  for(let i=0;i<6;i++) solid.taper(offset(p,0,6+i*4),5-i*.35,4.65-i*.35,4,i%2?0xff3837:0xfdfcf3,12)
  solid.taper(offset(p,0,30),4.5,4.5,1,0x14315c,12)
  accent.taper(offset(p,0,31),2.9,2.9,3,0xffeb77,12)
  solid.taper(offset(p,0,34),4,0,4,0xe02e37,12)
}

function pagoda(p:V,solid:Batch,accent:Batch) {
  solid.taper(p,16,12,9,0x773345)
  solid.disc(offset(p,0,9),12,0xd7462c)
  for(let i=0;i<5;i++) {
    const b=offset(p,0,9+i*6)
    const r=12-i*1.4
    solid.box(offset(b,0,1.5),r,3,r,0xdd3225)
    accent.box(offset(b,0,2),r+.2,1,r+.2,0xffb23e)
    solid.taper(offset(b,0,3),r*1.28,r*.55,3,0x391d36,4)
    accent.taper(offset(b,0,2.77),r*1.32,r*1.28,.23,0xff9822,4)
  }
  solid.taper(offset(p,0,38),.35,.06,8,0x342040)
}

function sail(p:V,rnd:()=>number,solid:Batch) {
  const h=9+rnd()*10
  const color=[0xff4634,0xffb904,0x09adf3][Math.floor(rnd()*3)]
  solid.box(offset(p,0,.45),1.9,1,7,0xfcf9f6)
  solid.box(offset(p,0,h/2),.14,h,.14,0x384560)
  solid.tri(offset(p,0,1.7),offset(p,0,h),offset(p,2,1.7,5),0xfffcee)
  solid.tri(offset(p,0,2),offset(p,0,h*.88),offset(p,-1.5,2,-3.6),color)
}

function rotor(scene:Scene,center:V,solid:Batch,night:boolean) {
  const blades=new Batch(), hub=new Group()
  const p=new V()
  if(night) {
    for(const sign of [-1,1]) solid.beam(offset(center,sign*18,-center.y,2),offset(center,0,0,2),2.2,2.2,0x425497)
    for(let i=0;i<36;i++) {
      const a=TAU*i/36, b=TAU*(i+1)/36
      const at=(r:number,t:number)=>new V(r*Math.cos(t),r*Math.sin(t),0)
      const c=i%2?0x45ffff:0xff22bc
      blades.beam(at(38,a),at(38,b),.7,.7,c)
      blades.beam(at(34,a),at(34,b),.4,.4,0xfe55ea)
      blades.beam(p,at(38,a),.2,.2,0x818fff)
      blades.box(at(38,a),2.4,2.4,2.4,c)
    }
  } else {
    solid.taper(offset(center,0,-center.y,1.8),1.6,.77,center.y,0xfffff5)
    solid.box(offset(center,0,0,1.4),2.7,2.8,4.6,0xfdfaff)
    for(let i=0;i<3;i++) {
      const t=i*TAU/3
      const a=new V(Math.cos(t)*22,Math.sin(t)*22,0)
      const b=new V(Math.cos(t+.3)*6,Math.sin(t+.3)*6,0)
      const c=new V(Math.cos(t-.12)*6,Math.sin(t-.12)*6,0)
      blades.tri(p,b,c,0xe6f8ff)
      blades.tri(a,b,c,0xffffff)
    }
  }
  const disc=blades.build(scene)!
  hub.add(disc)
  hub.position.copy(center)
  hub.rotation.y=.62
  scene.add(hub)
  return (t:number)=>{disc.rotation.z=t*(night ? .1 : .73)+center.x}
}

export function createLandscape(scene:Scene,track:Track,solid:Batch,accent:Batch) {
  const {night,sunset}=palette(track)
  const glass=new Batch()
  const rnd=randomSequence(5135)
  const rotors:((t:number)=>void)[]=[]
  // Always keep full footprints outside the playable area, including hairpins.
  const samples:V[]=[]
  for(let i=0;i<track.length;i+=5) samples.push(track.at(i).point)
  const clear=(p:V,r:number)=>samples.every(q=>(p.x-q.x)**2+(p.z-q.z)**2>(track.halfWidth+r+4)**2)
  const footprints:{p:V,r:number}[]=[]
  const fits=(p:V,r:number)=>clear(p,r) && footprints.every(a=>(p.x-a.p.x)**2+(p.z-a.p.z)**2>(r+a.r)**2)
  if(!sunset) {
    for(let i=0;i<3;i++) {
      const p=point(track.at(track.length*(.07+.32*i)),80)
      p.y=0
      if(fits(p,14)) {
        lighthouse(p,solid,accent)
        footprints.push({p,r:14})
      }
    }
    for(let s=69;s<track.length;s+=night?325:171) {
      const p=point(track.at(s),-(96+rnd()*56))
      p.y=night?56:40+rnd()*22
      const r=night?40:24
      if(fits(p,r)) {
        rotors.push(rotor(scene,p,solid,night))
        footprints.push({p,r})
      }
    }
  }
  for(let s=16;s<track.length;s+=night?29:50) {
    for(const sign of [-1,1]) {
      const f=track.at(s)
      const p=point(f,sign*(night?42+rnd()*125:70+rnd()*250))
      p.y=-.3
      if(!fits(p,25)) continue
      if(sunset) {
        if(s%200<50) {
          pagoda(p,solid,accent)
          footprints.push({p,r:16})
        }
        else {
          const r=20+rnd()*42
          if(fits(p,r)) mountain(p,r,18+63*rnd(),rnd,solid,true)
        }
      } else if(night || rnd()<.47) {
        const h=night?30+rnd()*120:17+rnd()*75
        tower(p,14+18*rnd(),12+16*rnd(),h,rnd,solid,accent,glass,night)
        footprints.push({p,r:22})
      } else {
        sail(p,rnd,solid)
      }
    }
  }
  for(let i=0;i<44;i++) {
    const p=radial(new V(),580+95*rnd(),i*TAU/44,-1)
    const r=65+rnd()*115
    if(fits(p,r)) mountain(p,r,(sunset?120:40)+rnd()*(sunset?135:95),rnd,solid,sunset)
  }
  if(!sunset) glass.build(scene,false,windows(night))
  return (t:number)=>{for(const spin of rotors) spin(t)}
}
