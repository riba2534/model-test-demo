import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'

const V = (x,y,z) => new THREE.Vector3(x,y,z)
const {sin,cos,PI,abs,pow} = Math
const lerp = THREE.MathUtils.lerp
function child(parent,obj,x=0,y=0,z=0) {
  obj.position.set(x,y,z)
  parent.add(obj)
  return obj
}
const pivot = (parent,...p) => child(parent,new THREE.Group(),...p)
const standard = (color,roughness=.68,metalness=0) =>
  new THREE.MeshStandardMaterial({color,roughness,metalness,envMapIntensity:metalness ? .61 : .17})
function mesh(parent,geom,mat,...p) {
  const m = child(parent,new THREE.Mesh(geom,mat),...p)
  m.castShadow = m.receiveShadow = true
  return m
}
const oval = (g,mat,x,y,z,rx,ry,rz,n=20) => {
  const m = mesh(g,new THREE.SphereGeometry(1,n,Math.ceil(.7*n)),mat,x,y,z)
  m.scale.set(rx,ry,rz)
  return m
}
const box = (g,mat,x,y,z,w,h,d,r) =>
  mesh(g,new RoundedBoxGeometry(w,h,d,2,r),mat,x,y,z)
function pipe(g,mat,r,points,n=20,sides=8) {
  const path = new THREE.CatmullRomCurve3(points.map(p=>V(...p)))
  return mesh(g,new THREE.TubeGeometry(path,n,r,sides,false),mat)
}

// Soft contact shading from the ear cushions, face details and strap.
function contact(x,y,z){
  const gauss=(u,v)=>Math.exp(-u*u-v*v)
  const a=abs(x)
  const sides=gauss((a-1)/.155,(y-.31)/.48)
  const eyes=gauss((a-.416)/.209,(y-.342)/.255)
  const cheeks=gauss((a-.63)/.211,(y-.076)/.099)
  const strap=gauss((y+.37+.324*x)/.126,0)
  const shade=.53*sides+(z>0 ? .68*eyes+.36*cheeks+.42*strap : 0)
  return Math.max(.14,1-shade)*(.86+.14*y)
}

// A superellipsoid has a continuous curved profile even across the cheeks.
const rx=1.02, ry=1.06, rz=.765, exp=3.22, mid=1.445
function headGeometry() {
  const geom = new THREE.SphereGeometry(1,60,40)
  const {position,normal} = geom.attributes
  const grad = x=>Math.sign(x)*pow(abs(x),exp-1)
  const p = V(), nor = V(), colors=[]
  for(let i=0;i<position.count;i++){
    p.fromBufferAttribute(position,i)
    p.multiplyScalar(pow(pow(abs(p.x),exp)+pow(abs(p.y),exp)+pow(abs(p.z),exp),-1/exp))
    nor.set(grad(p.x)/rx,grad(p.y)/ry,grad(p.z)/rz).normalize()
    normal.setXYZ(i,nor.x,nor.y,nor.z)
    position.setXYZ(i,p.x*rx,p.y*ry,p.z*rz)
    const ao=contact(p.x*rx,p.y*ry,p.z*rz)
    colors.push(ao,ao,ao)
  }
  geom.setAttribute('color',new THREE.Float32BufferAttribute(colors,3))
  return geom
}
function faceZ(x,y){
  return rz*pow(1-pow(abs(x)/rx,exp)-pow(abs(y-mid)/ry,exp),1/exp)
}

// Static, tapered fibers sampled by surface area. A shared normal field removes
// the sparkling shadow noise that individual micron-sized ribbons would cast.
function plush(parent,surface) {
  let seed = 981
  const rnd = ()=>((seed=Math.imul(seed,1664525)+1013904223>>>0) / 4294967296)
  const {position,normal} = surface.attributes
  const idx = surface.index.array
  const a=V(),b=V(),c=V(),p=V(),n=V(),d=V(),tip=V()
  const col = new THREE.Color()
  const pos=[], no=[], rgb=[]
  const blend=(out,attr,i,j,k,u,v)=>{
    out.fromBufferAttribute(attr,i).multiplyScalar(1-u-v)
      .addScaledVector(b.fromBufferAttribute(attr,j),u)
      .addScaledVector(c.fromBufferAttribute(attr,k),v)
  }
  for(let f=0;f<idx.length;f+=3){
    const i=idx[f], j=idx[f+1], k=idx[f+2]
    a.fromBufferAttribute(position,i)
    b.fromBufferAttribute(position,j).sub(a)
    c.fromBufferAttribute(position,k).sub(a)
    const count=Math.floor(b.cross(c).length()*2940+rnd())
    for(let m=0;m<count;m++){
      let u=rnd(),v=rnd()
      if(u+v>1){ u=1-u;v=1-v }
      blend(p,position,i,j,k,u,v)
      blend(n,normal,i,j,k,u,v)
      n.normalize()
      const len=.011+.031*rnd()
      d.set(rnd()-.5,rnd()-.5,rnd()-.5).cross(n).setLength(.004+.004*rnd())
      tip.copy(p).addScaledVector(n,len)
      tip.x+=len*(.38*sin(12*p.y+8*p.z)+rnd()-.5)
      tip.y+=len*(rnd()-.88)
      tip.z+=len*(rnd()-.45)
      p.addScaledVector(n,-.002)
      pos.push(p.x+d.x,p.y+d.y,p.z+d.z,p.x-d.x,p.y-d.y,p.z-d.z,tip.x,tip.y,tip.z)
      n.addScaledVector(d,15).normalize()
      col.setHex(rnd()<.72 ? 0xdf5c1f : 0xe76521).multiplyScalar((.61+.68*rnd())*contact(p.x,p.y,p.z))
      for(let l=0;l<3;l++){
        no.push(n.x,n.y,n.z)
        const brightness=l===2?1.31:.79
        rgb.push(col.r*brightness,col.g*brightness,col.b*brightness)
      }
    }
  }
  const geom = new THREE.BufferGeometry()
  geom.setAttribute('position',new THREE.Float32BufferAttribute(pos,3))
  geom.setAttribute('normal',new THREE.Float32BufferAttribute(no,3))
  geom.setAttribute('color',new THREE.Float32BufferAttribute(rgb,3))
  const mat=standard(0xffffff,.99)
  mat.vertexColors=true
  mat.side=THREE.DoubleSide
  mat.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader.replace('#include <normal_fragment_begin>',
      THREE.ShaderChunk.normal_fragment_begin.replace('normal *= faceDirection;', ''))
  }
  const pile=mesh(parent,geom,mat,0,mid,0)
  pile.castShadow=false
}

function letter(parent,{cream,thread,gold}) {
  const g=pivot(parent)
  const paper=standard(0xbfae91), fold=standard(0x8e5f36)
  const wax=standard(0x982018,.33)
  box(g,fold,0,0,0,1.56,.876,.12,.057)
  box(g,paper,0,.016,.021,1.56,.875,.12,.057)
  const flap=new THREE.Shape()
  flap.moveTo(-.747,.408); flap.lineTo(.747,.408)
  flap.quadraticCurveTo(.753,.353,.672,.312)
  flap.lineTo(.104,-.068); flap.quadraticCurveTo(0,-.135,-.104,-.068)
  flap.lineTo(-.672,.312); flap.quadraticCurveTo(-.753,.353,-.747,.408)
  const flapGeo=new THREE.ExtrudeGeometry(flap,{depth:.019,bevelThickness:.009,bevelSize:.012,bevelSegments:3,curveSegments:6})
  mesh(g,flapGeo,cream,0,.002,.088)
  for(const s of [-1,1]){
    pipe(g,fold,.011,[[0,-.119,.089],[s*.71,.33,.089]],1)
    pipe(g,thread,.008,[[s*.265,.005,.082],[s*.711,-.367,.082]],1)
  }
  oval(g,wax,0,-.047,.13,.183,.176,.048,28)
  mesh(g,new THREE.TorusGeometry(.132,.014,8,40),wax,0,-.047,.17)
  const heart=new THREE.Shape()
  heart.moveTo(0,-.079)
  heart.bezierCurveTo(-.171,.038,-.05,.119,0,.051)
  heart.bezierCurveTo(.05,.119,.171,.038,0,-.079)
  mesh(g,new THREE.ExtrudeGeometry(heart,{depth:.008,bevelThickness:.005,bevelSize:.003,bevelSegments:2}),gold,0,-.046,.178)
  return g
}

function headphones(head,{cream,brown,leather,gold,teal}) {
  const band=[[ -1.1,1.88,-.08],[-.96,2.26,-.07],[-.6,2.48,-.065],[0,2.548,-.06],
              [.6,2.48,-.065],[.96,2.26,-.07],[1.1,1.88,-.08]]
  pipe(head,brown,.112,band,48,16)
  pipe(head,cream,.104,band.map(([x,y,z])=>[x*1.04,y+.06,z+.024]),48,16)
  for(const s of [-1,1]){
    const ear=pivot(head,s*1.024,1.756,.006)
    ear.rotation.y=s*PI/2
    ear.rotation.x=.094
    const ring=(radius,r,z,mat)=>mesh(ear,new THREE.TorusGeometry(radius,r,14,52),mat,0,0,z)
    ring(.303,.129,.006,brown)
    ring(.353,.033,.105,leather)
    oval(ear,cream,0,0,.163,.403,.403,.159,38)
    ring(.254,.022,.282,gold)
    oval(ear,teal,0,0,.301,.233,.233,.043,26)
    for(let i=0;i<3;i++)
      box(ear,cream,(i-1)*.072,0,.345,.032,i===1 ? .216 : .122,.033,.015)
  }
  const aerial=pivot(head,.77,2.415,.072)
  aerial.rotation.z=-.43
  oval(aerial,gold,0,.045,0,.116,.117,.116)
  pipe(aerial,brown,.031,[[0,.01,0],[0,.34,0]],1,12)
  oval(aerial,gold,0,.373,0,.121,.121,.121,24)
  return aerial
}

function satchel(head,{leather,brown,thread,gold}) {
  // Shoulder strap follows the same surface as the coat.
  const strap=[]
  for(let i=0;i<=24;i++){
    const x=-.988+i*.077, y=1.39-.599*i/24
    strap.push([x,y,faceZ(x,y)+.018])
  }
  const ribbon=pipe(head,leather,.092,strap,48,10)
  const pos=ribbon.geometry.attributes.position
  for(let i=0;i<pos.count;i++){
    pos.setZ(i,lerp(faceZ(pos.getX(i),pos.getY(i))||pos.getZ(i),pos.getZ(i),.65))
  }
  ribbon.geometry.computeVertexNormals()
  pipe(head,thread,.008,strap.map(([x,y,z])=>[x,y+.044,z+.055]),48,5)
  const bag=pivot(head,.953,.732,.46)
  bag.rotation.set(-.18,.45,-.18)
  box(bag,brown,0,0,0,.608,.564,.345,.098)
  box(bag,leather,0,.129,.073,.625,.345,.252,.08)
  box(bag,brown,0,-.032,.2,.136,.285,.071,.032)
  oval(bag,gold,0,-.077,.239,.059,.059,.024,16)
  return bag
}

export function makeMascot() {
  const group=new THREE.Group()
  const head=pivot(group)
  const palette={
    cream:standard(0xccc1b3,.56),brown:standard(0x2b1512,.75),leather:standard(0x623119,.65),
    gold:standard(0xe4a336,.29,.46),thread:standard(0xa67e55),teal:standard(0x0f5553,.37)
  }
  const {cream,brown,leather,gold,thread}=palette
  const orange=standard(0xc34a14,.95)
  const blush=standard(0xdf5551,.91)
  const glass=standard(0x1a0d0c,.22)
  glass.envMapIntensity=.19
  const shine=new THREE.MeshBasicMaterial({color:0xfffbef})
  const coat=headGeometry()
  const velvet=standard(0xcc5015,.98)
  velvet.vertexColors=true
  mesh(head,coat,velvet,0,mid,0)
  plush(head,coat)
  const aerial=headphones(head,palette)
  const bag=satchel(head,palette)
  const mail=letter(head,palette)
  const arms=[], shoes=[], eyes=[]
  const smile=pivot(head)
  pipe(smile,brown,.034,[[-.137,1.599,.802],[-.074,1.533,.802],[0,1.52,.802],[.074,1.533,.802],[.137,1.599,.802]])
  for(const s of [-1,1]){
    const eye=pivot(head,s*.416,1.786,faceZ(.416,1.786)+.027)
    eye.rotation.y=.103*s
    eye.rotation.x=-.066
    oval(eye,brown,0,0,-.014,.139,.198,.058,26)
    oval(eye,glass,0,.004,.015,.131,.186,.087,30)
    oval(eye,shine,-.04,.083,.09,.044,.047,.018,14)
    oval(eye,shine,.046,-.017,.1,.018,.018,.009,12)
    eyes.push(eye)
    oval(smile,brown,s*.137,1.599,.802,.034,.034,.034,12)
    const cheek=pivot(head,s*.63,1.527,faceZ(.63,1.527)+.02)
    cheek.rotation.y=s*.29
    oval(cheek,blush,0,0,0,.154,.083,.035)
    for(const x of [-.056,0,.056]) oval(cheek,cream,x,.006,.037,.009,.021,.007,8).rotation.z=-.28
    const arm=pivot(head,s*.872,1.031,.498)
    oval(arm,orange,0,0,.306,.195,.212,.42)
    oval(arm,leather,0,0,.484,.194,.212,.111)
    oval(arm,cream,0,0,.532,.206,.221,.094)
    oval(arm,orange,0,0,.674,.19,.202,.205,24)
    oval(arm,orange,-s*.108,.109,.691,.102,.113,.119,16)
    arms.push(arm)
    const shoe=pivot(group,s*.453,0,.097)
    oval(shoe,orange,0,.374,0,.207,.239,.223)
    oval(shoe,brown,0,.106,.12,.306,.106,.414,24)
    oval(shoe,leather,0,.191,.128,.306,.188,.41,24)
    oval(shoe,cream,0,.332,0,.25,.094,.285)
    for(const y of [0,.073]) pipe(shoe,thread,.022,[[-.121,.301+y*.6,.404-y],[0,.32+y*.6,.407-y],[.121,.301+y*.6,.404-y]],8)
    shoes.push(shoe)
  }
  function pose(t,{hold=1,wave=0,happy=0,walk=0}={}) {
    const step=t*9, breath=sin(t*2.83), sway=sin(t*1.97)
    const hop=walk*abs(sin(step)), cheer=happy*(.5-.5*cos(t*7.2))
    const squash=.013*breath+.02*hop+.021*cheer
    head.position.set(.032*sway,.051*hop+.019*cheer,.006*breath)
    head.scale.set(1-.43*squash,1+squash,1-.36*squash)
    head.rotation.set(-.011*breath-.04*happy,.038*sway,.024*sway+.062*wave+.067*walk*sin(step))
    aerial.rotation.z=-.43+.073*sin(3*t)+.121*walk*sin(step-.8)
    bag.rotation.z=-.18+.058*breath+.18*walk*sin(step+.6)
    const blink=Math.exp(-pow(sin(t*1.027-1.03)/.088,2))
    for(let i=0;i<2;i++){
      const s=2*i-1
      const arm=arms[i], shoe=shoes[i]
      const greet=i===0?wave:0
      const stride=walk*s*sin(step)
      shoe.position.y=.182*Math.max(0,stride)
      shoe.position.z=.097+.296*walk*s*cos(step)
      shoe.rotation.set(-.215*stride,.106*s,0)
      eyes[i].scale.y=(1-.94*blink)*(1-.148*cheer)
      arm.rotation.set(
        lerp(lerp(.91+.35*stride,.162,hold),-1.02-.32*sin(12*t),greet),
        lerp(s*lerp(.62,-.253,hold),-1.38,greet), -.32*s, 'YXZ')
    }
    smile.scale.x=1+.24*happy
    mail.visible=hold>.001
    mail.scale.setScalar(hold)
    mail.position.set(.041*wave,.905-.56*(1-hold),.966-.531*(1-hold))
    mail.rotation.set(-.096+.032*breath,.046*sway,.052+.036*sway+.124*wave)
  }
  pose(0)
  return {group,pose}
}
