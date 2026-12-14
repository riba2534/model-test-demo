import * as T from 'three'
import {group,ball,box,mesh,tube,contact,seed,mat,bake,plate,paint,ring,pi,label,v} from './props.js'

export function sky(inside=false){
  return paint(1920,1080,(c,w,h)=>{
    const g=c.createLinearGradient(0,0,0,h)
    const colors=inside?['#83cce0','#c5ebe7','#fff1cb','#ebcaa8']:['#6bc9f3','#abe5fc','#fff7da','#ffdfab']
    colors.forEach((color,i)=>g.addColorStop([0,.45,.8,1][i],color))
    c.fillStyle=g;c.fillRect(0,0,w,h)
    const sun=c.createRadialGradient(150,300,0,250,330,1200)
    sun.addColorStop(0,'#fff7d988');sun.addColorStop(1,'#fff3d600')
    c.fillStyle=sun;c.fillRect(0,0,w,h)
    const rand=seed(45)
    const im=c.getImageData(0,0,w,h)
    for(let i=0;i<im.data.length;i+=4){let b=(rand()-.5)*3;for(let j=0;j<3;j++)im.data[i+j]+=b}
    c.putImageData(im,0,0)
  })[0]
}
function makeFlower(g,x,y,z,s,color,lean){
  const a=group(g,x,y,z);a.scale.setScalar(s);a.rotation.z=lean
  tube(a,0x568b32,[[0,-.07,0],[-.022,.2,-.06],[0,.38,0]],.019,6)
  const f=group(a,0,.38,0)
  f.rotation.y=lean*.7;f.rotation.x=-.32
  for(let i=0;i<6;i++){
    const q=i*pi/3
    ball(f,color,.117*Math.sin(q),.117*Math.cos(q),0,.074,.124,.055).rotation.z=-q
  }
  ball(f,0xffae19,0,0,.05,.099,.099,.064)
  ball(a,0x78ac36,.095,.109,0,.056,.135,.04).rotation.z=-.92
}
function shrubs(g,x,y,z,s,c,n=7){
  for(let i=0;i<n;i++){
    const a=(i/(n-1)-.5)
    ball(g,c,x+a*.86*s,y+.18*s,z+.11*Math.cos(i)*s,.14*s,(.49-.23*Math.abs(a)+.11*Math.sin(i*4))*s,.17*s).rotation.z=-a*2.2
  }
}
function cloud(g,x,y,z,s){
  const a=group(g,x,y,z)
  a.scale.setScalar(s)
  const m=mat(0xfffef9,{roughness:1,emissive:0x97969b})
  ball(a,m,0,0,0,1.5,.35,.48)
  for(const [x,y,r] of [[-1.05,.14,.33],[-.59,.25,.5],[-.05,.35,.77],[.64,.25,.49],[1.06,.09,.28]])
    ball(a,m,x,y,-.04,r,r*.91,r)
  return bake(a,false,false)
}
function woodenFence(g,x,z,angle){
  const p=group(g,x,.07,z);p.rotation.y=angle
  for(let i=-3;i<=3;i++){
    box(p,0xffdfab,i*.39,.3,0,.267,.88,.11,.116)
    ball(p,0xad7853,i*.39,.49,.065,.03)
  }
  for(let h of [.1,.49])box(p,0xe4b57b,0,h,-.095,2.9,.12,.11,.035)
}
function mailbox(g){
  const a=group(g)
  const red=mat(0xec4e32,{roughness:.37}),gold=mat(0xffbd58,{metalness:.23,roughness:.28})
  plate(a,0x45797b,0,.68,0,.105,1.5)
  for(let y of [.14,1.12])plate(a,0x26535b,0,y,0,.14,.14)
  box(a,0x31465b,0,1.25,0,1.31,.12,1.46,.063)
  box(a,red,0,1.7,0,1.25,.92,1.4,.15)
  plate(a,red,0,1.95,0,.623,1.29).rotation.x=pi/2
  const door=group(a,0,1.8,.684)
  box(door,0xcd3f2a,0,-.028,0,1.12,.9,.12,.056)
  plate(door,0xcd3f2a,0,.099,0,.56,.118).rotation.x=pi/2
  box(door,0x492d28,0,.139,.061,.84,.15,.05,.023)
  box(door,gold,0,.227,.123,.928,.069,.16,.03)
  label(door,'POST',0,-.154,.073,.92,.38)
  ball(door,gold,0,-.345,.068,.064,.067,.045)
  box(a,gold,-.71,2.28,0,.066,.99,.072,.03)
  box(a,red,-.716,2.654,-.194,.069,.3,.46,.037)
  ball(a,gold,-.706,1.81,0,.081,.153,.153)
  return a
}
export function meadow(root){
  const land=group(root)
  const far=group(land)
  const random=seed(47)
  const hillColors=[0x6cb8ae,0x8ac8b7,0x91be94,0x63bfb4]
  for(let i=-5;i<=5;i++){
    const r=1.75+random()*1.85
    ball(far,hillColors[(i+5)%4],i*3.35,-r*.84-1.55,-12+random()*1.1,4,r*(i===0?.93:1.26+random()*.73),2.45)
  }
  for(let i=-5;i<=5;i++){
    ball(far,[0x9bce79,0xa7d48d,0x8ebb61][(i+5)%3],i*2.51,-3.55,-5-random(),3.23,2.64+random()*.8,2.2)
  }
  const trees=group(land)
  for(const [x,z,s] of [[5.35,-2.2,1.3],[6.6,-3,1.78],[-6.16,-3.35,1.22],[-7.1,-3,1.47],[1.28,-5,.85],[-1.52,-5.16,.62],[-2.1,-5,.49]]){
    const a=group(trees,x,-.15,z);a.scale.setScalar(s)
    plate(a,0x996331,0,.6,0,.105,1.55)
    for(const [dx,dy,r,c] of [[.17,1.28,.55,0x60a963],[-.28,1.34,.47,0x79bc57],[0,1.89,.54,0x77bc66]]){
      ball(a,c,dx,dy,0,r,r*1.23,r)
    }
  }
  bake(far);bake(trees,true)
  const clouds=[[-7.8,5.2,-6,1.13],[-1.3,5.8,-7,.82],[7.16,4.1,-6.6,1.69],[1.54,2.49,-7,.59],[-5.54,1.35,-8,1.2],[8.85,6.42,-8,.83]].map(x=>cloud(land,...x))
  const grass=new T.MeshStandardMaterial({color:0x93c667,roughness:.98,envMapIntensity:.22})
  const turf=ball(land,grass,0,-5.02,0,12,5,10)
  turf.geometry=new T.SphereGeometry(1,128,80);turf.castShadow=false
  const groundY=(x,z)=>5*Math.sqrt(Math.max(.01,1-(x/12)**2-(z/10)**2))-5.02
  const detail=group(land)
  woodenFence(detail,-5.33,-1.9,.06);woodenFence(detail,4.86,-1.86,-.17)
  for(let i=0;i<32;i++){
    const x=(random()-.5)*14,z=-2.6-random()*1.88
    shrubs(detail,x,groundY(x,z),z,(.8+random()*.69)*(x<.15?.66:1),[0x71b337,0x4aab6c,0x68b463][i%3])
  }
  for(const [x,z,s] of [[-4.23,.85,1.32],[-3.77,1.34,.83],[-3.5,1.79,.79],[4.07,.65,1.34],[3.49,1.61,1.1],[3,1.53,.71],[-.27,-1.46,.62]]){
    shrubs(detail,x,groundY(x,z),z,s,0x459859)
  }
  for(let i=0;i<110;i++){
    const x=(random()-.5)*10,z=-1.63+random()*4.6
    if(Math.abs(x)<3&&z<1.6)continue
    const s=random()*.33+.06
    for(let j=-1;j<=1;j++)ball(detail,[0x82bb37,0x9ac640,0x68a747][i%3],x+.09*j,groundY(x,z)+s*.17,z,s*.123,s*.46,s*.13).rotation.z=-j*.8
  }
  for(let i=0;i<38;i++){
    const x=(random()-.5)*10,z=random()*3.8-1
    if(Math.abs(x)<3.09&&z<1.95)continue
    makeFlower(detail,x,groundY(x,z),z,.38+random()*.63,[0xfff5da,0xfffbe7,0xffad85,0xffce42][i%4],random()-.5)
  }
  for(let [x,z,s,c] of [[-3.66,1.3,1.36,0xffffff],[-3.17,1.47,.83,0xfffbdd],[3.58,1.12,1.26,0xfffbdd],[2.91,1.48,.65,0xff8b60],[.36,1.06,.78,0xffdd5c]])
    makeFlower(detail,x,groundY(x,z),z,s,c,x>0?-.26:.31)
  bake(detail,true)
  const post=mailbox(land);post.position.set(4.16,-.26,-.78);post.rotation.y=-.48;post.scale.setScalar(.87)
  const breezes=group(land)
  for(let i=0;i<85;i++){
    const x=(random()-.5)*13,y=-.12+random()*5.36,z=-random()*5.8
    const b=ball(breezes,new T.MeshBasicMaterial({color:i%5?0xfffbea:0xffd771}),x,y,z,.008+random()**3*.024)
    b.castShadow=b.receiveShadow=false
  }
  bake(breezes,false,false)
  return {land,post,pose(t){
    clouds.forEach((a,i)=>a.position.x=[-7.8,-1.3,7.16,1.54,-5.54,8.85][i]+Math.sin(t*.21+i)*.57)
    breezes.position.set(.43*Math.sin(t*.7),.18*Math.cos(t*1.08),0)
  }}
}
// A paper airplane diving through a white dotted flight path.
export function flight(root){
  const groupA=group(root)
  const curve=new T.CatmullRomCurve3([[-.84,3.06,-1.1],[-.51,3.24,-1.28],[.31,3.68,-1.45],[.41,3.98,-1.46],[.12,4.04,-1.55],[-.04,3.78,-1.49],[.27,3.54,-1.42],[.97,3.64,-1.29],[1.47,3.93,-1.25]].map(a=>v(...a)))
  const trail=group(groupA)
  const c=new T.MeshBasicMaterial({color:0xfff9e4})
  for(let i=0;i<25;i++)tube(trail,c,[curve.getPointAt(i/25).toArray(),curve.getPointAt((i+.54)/25).toArray()],.015,3)
  bake(trail,false,false)
  const a=group(groupA,1.5,3.96,-1.25)
  for(const s of [-1,1]){
    for(let i=0;i<2;i++){
      const coords=i===0?[.51,0,0,-.39,.08,s*.38,-.26,.026,s*.04]:[.51,0,0,-.26,.026,s*.04,-.31,-.17,0]
      const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(coords,3));geo.computeVertexNormals()
      mesh(a,geo,mat(i?0x88cede:0xfff9e4,{side:T.DoubleSide}))
    }
  }
  a.rotation.set(.56,-.15,.45)
  return groupA
}
