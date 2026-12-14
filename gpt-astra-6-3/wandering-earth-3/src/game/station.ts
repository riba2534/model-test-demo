import {
  AdditiveBlending, BackSide, BoxGeometry, BufferGeometry, CanvasTexture, CircleGeometry,
  Color, CylinderGeometry, Euler, Float32BufferAttribute, Group, IcosahedronGeometry, InstancedMesh,
  Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, Points, PointsMaterial,
  Quaternion, RepeatWrapping, SRGBColorSpace, Vector3
} from 'three'
import { shaft, type Barrier, type BuildBase } from './world.ts'

const PI = Math.PI, TAU = PI * 2
const iron=0x374753, steel=0x667682, pale=0xaabac2, frost=0xd0dee3, white=0xebf2f4
const night=0x192732, glass=0x243c4b, orange=0xcb4728, warning=0xffaa48, amber=0xffbd68
type P = [number,number,number]
const up = new Vector3(0,1,0)
const p = (a:number,r:number,y:number):P => [Math.sin(a)*r,y,Math.cos(a)*r]
const pick = <T>(arr:T[],rand:()=>number)=>arr[Math.floor(rand()*arr.length)]

function paint(w:number,h:number,draw:(c:CanvasRenderingContext2D)=>void){
  const surface=document.createElement('canvas')
  surface.width=w; surface.height=h
  draw(surface.getContext('2d')!)
  const texture=new CanvasTexture(surface)
  texture.colorSpace=SRGBColorSpace
  texture.wrapS=RepeatWrapping
  texture.anisotropy=4
  return texture
}

function wear(c:CanvasRenderingContext2D,rand:()=>number,n:number){
  const {width:w,height:h}=c.canvas
  for(let i=0;i<n;i++){
    const x=rand()*w,y=rand()*h
    c.fillStyle=rand()<.15?'#ffffff37':'#17252e0b'
    c.fillRect(x,y,.25+rand()*1.5,rand()<.04?rand()*h*.072:.5+rand()*1.6)
  }
}

// Spherical paint coordinates are independent of the joints and their bevels.
// The second stencil faces the long aerial reverse shot.
function radome(rand:()=>number){
  const texture=paint(3072,1536,c=>{
    c.fillStyle='#fcfeff'; c.fillRect(0,0,3072,1536)
    for(let t=0;t<64;t++){
      const x=t*48
      c.fillStyle=t%8<2?'#bf4529':'#677887'
      c.fillRect(x,1011,47,9)
      c.fillStyle='#435361'
      c.fillRect(x+2,1004,t%4===0?30:8,2)
      if(t%4===0){
        c.font='bold 10px monospace'
        c.fillText('SA-'+(t+11),x,1000)
      }
    }
    for(const x of [0,1536,3072]){
      c.textAlign='center'; c.fillStyle='#192a36'
      c.font='900 211px "Arial Black", Arial, sans-serif'
      c.fillText('03',x,821,214)
      c.font='bold 17px Arial, sans-serif'
      c.fillText('ANTARCTIC STATION',x,850,216)
      c.fillRect(x-106,861,212,4)
      c.font='700 13px Arial, sans-serif'
      c.fillText('联 合 政 府   /   南 极 观 测 站',x,889,212)
      c.fillStyle='#bb422a'; c.fillRect(x-106,861,38,4)
      for(const sign of [-1,1]){
        const l=x+sign*136
        c.fillRect(l,707,5,52)
        c.fillRect(l,766,5,8)
      }
    }
    wear(c,rand,47000)
  })
  const geo=new IcosahedronGeometry(1,5)
  const src=geo.getAttribute('position')
  const pos:number[]=[],norm:number[]=[],uv:number[]=[],col:number[]=[]
  for(let i=0;i<src.count;i+=3){
    const vs=[0,1,2].map(j=>new Vector3().fromBufferAttribute(src,i+j))
    const center=vs[0].clone().add(vs[1]).add(vs[2]).multiplyScalar(1/3)
    const face=center.clone().normalize()
    const u=(v:Vector3)=>.5+(Math.atan2(v.x,v.z)+.43)/TAU
    const mid=u(center)
    const base=.76+.19*rand()
    function vert(k:number,edge:boolean){
      const v=vs[k].clone().lerp(center,edge?0:.053)
      const n=face.clone().lerp(v,.42).normalize()
      const s=(edge?.44:1)*(base+.08*v.y)*(.95+.055*rand())
      pos.push(...v.multiplyScalar(edge?9.077:9.1).toArray())
      norm.push(...n.toArray())
      col.push(s*.925,s*.968,s)
      const a=u(v)
      uv.push(a+Math.round(mid-a),Math.asin(v.normalize().y)/PI+.5)
    }
    for(let j=0;j<3;j++)vert(j,false)
    for(let j=0;j<3;j++){
      const k=(j+1)%3
      vert(j,true);vert(k,true);vert(k,false)
      vert(j,true);vert(k,false);vert(j,false)
    }
  }
  geo.dispose()
  const body=new BufferGeometry()
  body.setAttribute('position',new Float32BufferAttribute(pos,3))
  body.setAttribute('normal',new Float32BufferAttribute(norm,3))
  body.setAttribute('uv',new Float32BufferAttribute(uv,2))
  body.setAttribute('color',new Float32BufferAttribute(col,3))
  const globe=new Mesh(body,new MeshStandardMaterial({map:texture,vertexColors:true,roughness:.85}))
  globe.castShadow=globe.receiveShadow=true
  globe.name='03 • geodesic radome'
  return globe
}

type Kind='structure'|'pipe'|'lamp'|'beacon'|'contact'
type Piece={world:Matrix4,color:number}
const labels=[
  ['SN  71','UEG   /   03'],['SN  29','UEG   /   03'],['SN  88','UEG   /   03'],
  ['03','南极观测站'],['03','物资转运'],['CAUTION','低温管线']
]

function stencils(yard:Yard,rand:()=>number){
  const map=paint(512,128*labels.length,c=>{
    c.textAlign='center'
    for(const [i,[id,caption]] of labels.entries()){
      const y=i*128
      c.fillStyle=i===5?'#e6ab51':'#e2eaed'
      c.fillRect(0,y,512,128)
      c.fillStyle='#1c2a36'
      c.fillRect(6,y+5,500,118)
      c.fillStyle='#edf3f6'
      c.fillRect(12,y+11,488,106)
      c.fillStyle='#1c2a36'
      c.font='900 94px Arial'
      c.fillText(id,144,y+98,238)
      c.fillRect(270,y+25,5,78)
      c.font='800 37px Arial'
      c.fillText(caption,385,y+74,183)
      c.fillStyle=i<3?'#243b49':'#b84229'
      for(let j=0;j<12;j++)c.fillRect(299+15*j,y+87,9,8)
    }
    wear(c,rand,7100)
  })
  const geometry=new BufferGeometry()
  geometry.setAttribute('position',new Float32BufferAttribute(yard.signs,3))
  geometry.setAttribute('uv',new Float32BufferAttribute(yard.uvs,2))
  geometry.computeVertexNormals()
  const pieces=new Mesh(geometry,new MeshStandardMaterial({map,roughness:.8}))
  pieces.receiveShadow=true
  yard.root.add(pieces)
}

// Each construction yard is batched by material and cross-section. The well
// can therefore disappear from the draw list independently of the outpost.
class Yard{
  frames:Record<Kind,Piece[]>={structure:[],pipe:[],lamp:[],beacon:[],contact:[]}
  signs:number[]=[]
  uvs:number[]=[]
  private basis=new Matrix4()
  private center=new Vector3()
  readonly root:Group
  readonly markers:number[][]
  constructor(root:Group,markers:number[][]){
    this.root=root
    this.markers=markers
  }
  origin(x:number,y:number,z:number,yaw=0){
    this.basis.makeRotationY(yaw).setPosition(x,y,z)
  }
  private item(kind:Kind,color:number,location:P,size:P,q:Quaternion){
    const world=new Matrix4().compose(this.center.set(...location),q,new Vector3(...size)).premultiply(this.basis)
    this.frames[kind].push({world,color})
    return world
  }
  box(c:number,x:number,y:number,z:number,w:number,h:number,d:number,ry=0,rx=0,rz=0){
    this.item('structure',c,[x,y,z],[w,h,d],new Quaternion().setFromEuler(new Euler(rx,ry,rz,'YXZ')))
  }
  round(c:number,x:number,y:number,z:number,r:number,h:number,rz=0,rx=0){
    this.item('pipe',c,[x,y,z],[r,h,r],new Quaternion().setFromEuler(new Euler(rx,0,rz)))
  }
  beam(c:number,a:P,b:P,w:number,d=w,pipe=false){
    const axis=new Vector3(...b).sub(new Vector3(...a))
    const span=axis.length()
    const center=a.map((n,i)=>(n+b[i])*.5) as P
    const q=new Quaternion().setFromUnitVectors(up,axis.normalize())
    this.item(pipe?'pipe':'structure',c,center,[w,span,d],q)
  }
  lamp(c:number,x:number,y:number,z:number,w:number,h:number,d:number,ry=0,flare=0){
    const m=this.item(flare===2?'beacon':'lamp',c,[x,y,z],[w,h,d],new Quaternion().setFromAxisAngle(up,ry))
    if(flare) this.markers[flare-1].push(...this.center.setFromMatrixPosition(m).toArray())
  }
  contact(x:number,z:number,w:number,d:number){
    this.item('contact',0x233347,[x,.018,z],[w,d,1],new Quaternion().setFromAxisAngle(new Vector3(1,0,0),-PI/2))
  }
  sign(id:number,x:number,y:number,z:number,w:number,yaw=0){
    const matrix=new Matrix4().makeRotationY(yaw).setPosition(x,y,z).premultiply(this.basis)
    for(const [u,v] of [[0,0],[1,0],[1,1],[1,1],[0,1],[0,0]]){
      this.signs.push(...this.center.set((u-.5)*w,(v-.5)*w/4,0).applyMatrix4(matrix).toArray())
      this.uvs.push(u,1-(id+.98-v*.96)/labels.length)
    }
  }
}

function platform(yard:Yard){
  const b=yard.box.bind(yard),c=yard.round.bind(yard),g=yard.lamp.bind(yard),beam=yard.beam.bind(yard)
  yard.contact(0,0,21,21)
  c(iron,0,3.45,0,3.36,6.9)
  c(night,0,3.05,0,3.55,1.42)
  for(let i=0;i<8;i++){
    const a=i*TAU/8+PI/8, width=2*3.55*Math.tan(PI/8)
    const at=(r:number,y:number)=>p(a,r,y)
    b(glass,...at(3.31,3.1),width-.14,.94,.09,a)
    b(steel,...at(3.36,2.62),width,.11,.33,a)
    g(0xffcd8e,...at(3.39,3.37),1.6,.075,.055,a)
    b(pale,...at(6,2.67),1.09,5.34,1.28,a)
    b(iron,...at(6,.45),1.42,.9,1.56,a)
    b(frost,...at(6,.92),1.53,.12,1.69,a)
    b(orange,...at(6,3.9),1.13,.47,1.31,a)
    yard.sign(3,...at(6.673,3.91),.88,a)
    b(iron,...at(6,5.34),1.47,.67,1.56,a)
    for(let k=0;k<5;k++){
      const h=1.42+k*.62
      b(steel,...at(6.65,h),.91,.034,.064,a)
    }
    beam(steel,at(6,3.72),at(8.3,5.66),.33)
    beam(iron,at(6,3.25),at(3.75,5.7),.48)
    for(let j=0;j<3;j++){
      const A=a+.132+j*.049
      c(j===1?orange:steel,...p(A,5.65,2.72),.126,5.44)
      for(const y of [.88,2.1,4.2])c(night,...p(A,5.65,y),.16,.12)
    }
  }
  for(let i=0;i<32;i++){
    const a=i*TAU/32,a1=(i+1)*TAU/32
    const at=(r:number,y:number)=>p(a,r,y)
    const end=(r:number,y:number)=>p(a1,r,y)
    b(iron,...at(7.52,5.56),1.49,.26,3.37,a)
    b(steel,...at(7.65,6.62),1.54,.36,3.07,a)
    b(frost,...at(7.69,6.87),1.52,.15,3.01,a)
    b(i%8===0?orange:iron,...at(9.16,6.63),1.81,.37,.15,a)
    b(frost,...at(9.19,6.855),1.83,.09,.23,a)
    beam(steel,at(9.04,5.56),end(9.04,6.49),.108)
    beam(steel,at(9.04,6.49),end(9.04,5.56),.108)
    beam(iron,at(9.04,5.52),end(9.04,5.52),.13)
    b(iron,...at(9.04,6),.11,1,.12,a)
    b(steel,...at(9.05,7.39),.072,1.1,.075,a)
    for(const y of [7.35,7.93])beam(y>7.5?frost:steel,at(9.05,y),end(9.05,y),.071)
    if(i%4===0){
      g(amber,...at(9.22,6.09),.51,.16,.12,a,1)
      b(iron,...at(9.12,8.09),.19,.46,.19,a)
      g(0xff341a,...at(9.12,8.38),.133,.173,.133,a,2)
    }
    if(i%2===0){
      beam(pale,at(7.93,6.99),at(7.22,7.85),.22)
      b(iron,...at(7.26,7.78),.45,.36,.4,a)
    }
  }
  // Two runs of stairs and bolted side rails.
  for(let n=0;n<2;n++){
    const x=n===0?4.46:5.86
    const dz=n===0?-1:1
    for(let i=0;i<18;i++){
      const z=-(i-8.5)*.292*dz
      const y=(18*n+i+1)*.19
      b(steel,x,y,z,1.35,.112,.318)
      if(i%6===0||i===17)b(orange,x+.66,y+.46,z,.036,1,.036)
    }
    for(const side of [-.66,.66]){
      beam(iron,[x+side,3.42*n-.11,2.63*dz],[x+side,3.42*(n+1)-.1,-2.63*dz],.17)
      beam(orange,[x+side,3.42*n+1,2.63*dz],[x+side,3.42*(n+1)+1,-2.63*dz],.061)
    }
  }
  b(steel,5.14,3.42,3.25,2.8,.18,1.38)
  b(frost,5.14,3.56,3.25,2.83,.11,1.39)
  c(steel,0,22.92,0,.069,1.39)
  g(0xff3623,0,23.72,0,.19,.23,.19,0,2)
}

function hut(yard:Yard,w:number,accent:number,rand:()=>number){
  const b=yard.box.bind(yard),g=yard.lamp.bind(yard),c=yard.round.bind(yard),l=yard.beam.bind(yard)
  yard.contact(0,0,w*1.84,8)
  const edge=w*.5
  for(const sign of [-1,1])for(const z of [-1.6,1.6]){
    b(iron,sign*(edge-.5),.31,z,.43,.62,.45)
    b(pale,sign*(edge-.5),.1,z,.7,.2,.71)
  }
  b(iron,0,.61,0,w+.23,.4,4.37)
  b(pale,0,2.19,0,w,2.85,4.06)
  b(accent,0,2.7,0,w+.04,.43,4.11)
  b(iron,0,3.66,0,w+.25,.24,4.28)
  b(frost,0,3.89,0,w+.36,.21,4.41)
  for(let x=-edge+.12;x<edge+.001;x+=.435){
    for(const sign of [-1,1]){
      b(steel,x,2.22,sign*2.043,.044,2.67,.035)
      b(frost,x,3.28,sign*2.046,.051,.6,.043)
    }
  }
  for(const sign of [-1,1]){
    const z=sign*2.129
    for(let x=-edge;x<edge+.1;x+=w/4)b(iron,x,2.16,z,.142,2.98,.18)
    for(const s of [-1,1]){
      b(steel,edge*sign,2,s*2,.26,3.38,.27)
      b(pale,edge*sign,1,s*2,.28,.31,.31)
      b(orange,edge*sign,1.5,s*2,.28,.16,.31)
    }
    for(let j=0;j<3;j++){
      const x=-edge+w*(j+1.5)/4
      b(iron,x,2.4,z,w*.18+.17,1.2,.13)
      b(glass,x,2.4,z+sign*.071,w*.18,1,.075)
      if(rand()<.68)g(0xffca87,x,2.41,z+sign*.117,w*.171,.91,.033)
      b(steel,x,2.4,z+sign*.151,.073,1.05,.073)
      b(iron,x,2.57,z+sign*.151,w*.185,.067,.07)
      b(frost,x,1.86,z+sign*.136,w*.186,.089,.28)
      b(pale,x,3.14,z+sign*.211,w*.218,.09,.42)
    }
    for(let j=0;j<8;j++)b(steel,edge*sign,2.26,-1.7+j*.49,.06,2.74,.072)
    b(iron,edge*sign,2.72,0,.18,.95,1.89)
    for(let i=0;i<7;i++)b(steel,(edge+.14)*sign,2.33+.125*i,0,.14,.038,1.83)
    for(const y of [1.42,1.06])b(iron,(edge+.08)*sign,y,0,.16,.11,4.41)
    g(amber,(edge+.15)*sign,3.29,0,.094,.13,.61)
  }
  const door=-edge*.75
  b(iron,door,1.94,2.15,1.76,2.54,.37)
  b(accent,door,1.96,2.37,1.39,2.31,.13)
  b(iron,door,2.46,2.457,.74,.75,.065)
  b(glass,door,2.46,2.506,.63,.62,.043)
  b(pale,door+.48,1.81,2.5,.33,.077,.1)
  yard.sign(3,door,1.63,2.455,.87)
  b(pale,door,3.34,2.37,2.14,.15,.82)
  g(0xffd28c,door,3.19,2.52,.75,.14,.144,0,1)
  for(let i=0;i<4;i++)b(steel,door,.78-i*.2,2.46+i*.34,1.99,.2,.36)
  for(const x of [door+1,door-1]){
    b(orange,x,1.15,2.52,.08,.91,.08)
    b(orange,x,.55,3.48,.08,1.1,.08)
    l(orange,[x,1.63,2.52],[x,1.06,3.52],.073)
  }
  b(steel,2.12,4.33,.22,2.36,.88,1.6)
  b(frost,2.12,4.82,.22,2.44,.164,1.71)
  for(let j=0;j<9;j++)b(night,1.23+j*.21,4.33,1.04,.089,.64,.063)
  c(iron,-1.43,4.29,-.8,.326,.9)
  c(steel,-1.43,4.82,-.8,.45,.27)
  c(steel,1.1,5.46,-1.79,.064,3.15)
  g(0xff3528,1.1,7.09,-1.79,.103,.135,.103,0,2)
}

// Articulated polar carrier. Opposing suspension rollers, cleats and fenders
// remain separate profiles so the tracks read correctly against the snow.
function carrier(yard:Yard,trim:number,number:number){
  const b=yard.box.bind(yard),g=yard.lamp.bind(yard),c=yard.round.bind(yard),l=yard.beam.bind(yard)
  yard.contact(0,0,6.4,11.65)
  b(night,0,.91,0,2.81,.72,6.7)
  b(steel,0,1.33,0,3.56,.37,7.14)
  b(pale,0,2.52,-1.42,3.29,2.26,4.32)
  b(iron,0,2.02,-1.44,3.31,.14,4.33)
  b(trim,0,2.55,-1.44,3.32,.32,4.34)
  b(frost,0,3.68,-1.42,3.39,.2,4.42)
  b(pale,0,2.12,2.15,3.29,1.38,2.94)
  b(glass,0,3.03,2.06,3.27,.91,2.26)
  b(iron,0,3.52,1.96,3.37,.18,2.53)
  b(white,0,3.65,1.96,3.45,.12,2.58)
  b(glass,0,3.035,3.38,3.23,.98,.083,0,-.41)
  b(iron,0,3.035,3.44,.095,.98,.083,0,-.41)
  b(trim,0,2.36,3.66,3.31,.27,.12)
  b(night,0,1.99,3.73,1.53,.82,.15)
  for(let i=0;i<7;i++)b(steel,0,1.68+i*.103,3.84,1.5,.04,.09)
  b(iron,0,1.19,3.71,3.61,.37,.35)
  b(frost,0,1.4,3.74,3.64,.066,.4)
  for(const s of [-1,1]){
    const x=1.39*s
    for(let i=0;i<2;i++){
      const z=i===0?-1.72:1.72
      b(night,x,.62,z,.88,1.17,2.6)
      for(const dir of [-1,1])c(night,x,.62,z+dir*1.29,.579,.88,PI/2)
      for(let k=0;k<4;k++){
        const cz=z-.995+k*.67
        c(steel,1.871*s,.49,cz,.32,.115,PI/2)
        c(iron,1.946*s,.49,cz,.231,.071,PI/2)
        c(trim,1.99*s,.49,cz,.091,.042,PI/2)
      }
      for(let j=-6;j<=6;j++){
        b(iron,x,1.18,z+j*.21,.94,.113,.078)
        b(steel,x,.056,z+j*.21,.94,.096,.061)
      }
      for(let j=-3;j<=3;j++){
        const a=j*PI/8
        const d=Math.cos(a)*.577
        b(iron,x,.62+Math.sin(a)*.577,z+1.305+d,.94,.09,.102,0,a)
        b(iron,x,.62+Math.sin(a)*.577,z-1.305-d,.94,.09,.102,0,-a)
      }
    }
    b(trim,x,1.41,0,1.17,.22,7.25)
    b(frost,x,1.54,0,1.21,.095,7.32)
    b(iron,1.68*s,2.7,1.97,.09,1.65,.14)
    b(iron,1.68*s,2.68,1.06,.09,1.75,.14)
    b(iron,1.64*s,3.035,3.38,.116,1.018,.133,0,-.41)
    b(steel,1.67*s,2.34,1.54,.075,.093,.33)
    b(steel,1.88*s,3.05,3.12,.58,.076,.071)
    b(iron,2.12*s,2.87,3.12,.27,.51,.149)
    l(iron,[.1*s,2.59,3.65],[1.28*s,2.918,3.526],.044)
    b(iron,1.22*s,2.03,3.75,.79,.51,.28)
    g(0xffe6ad,1.24*s,2.07,3.91,.52,.23,.068,0,1)
    g(0xff712b,1.51*s,1.85,3.907,.097,.065,.056)
    g(0xff4225,x,1.87,-3.65,.258,.119,.1)
    for(let i=0;i<5;i++)b(steel,1.66*s,2.6,-3.46+i*1.008,.123,2.09,.096)
    b(iron,1.746*s,2.79,-1.379,.078,.642,2.401)
    yard.sign(number,1.798*s,2.79,-1.379,2.25,s*PI*.5)
    b(iron,1.12*s,3.87,1.96,.08,.48,.1)
    b(iron,1.12*s,3.87,-.6,.08,.48,.1)
  }
  yard.sign(number,0,2.93,-3.636,1.41,PI)
  yard.sign(number,0,1.19,3.9,.799)
  b(iron,0,4,2,2.47,.17,.154)
  for(let i=-2;i<=2;i++)g(0xffce93,i*.461,4,2.103,.27,.123,.089)
  c(steel,-1.19,4.73,.63,.028,2.24)
  c(orange,1,3.924,.78,.144,.42)
  g(0xff6531,1,4.07,.78,.224,.214,.224,0,2)
  if(number===0){
    c(iron,0,4,-1.81,.442,.41)
    b(steel,0,4.277,-1.81,2.33,.31,.55)
    b(white,0,4.472,-1.81,2.34,.091,.61)
  }
}

function container(yard:Yard,trim:number){
  const b=yard.box.bind(yard)
  yard.contact(0,0,2.58,2)
  b(iron,0,.56,0,1.54,1.05,1.21)
  b(trim,0,.64,0,1.61,.74,1.29)
  for(const s of [-1,1]){
    for(let i=-3;i<=3;i++)b(pale,i*.219,.59,s*.65,.049,.718,.057)
    b(iron,s*.768,.589,0,.119,1.09,1.39)
    b(steel,s*.782,.613,0,.137,.198,1.425)
    b(night,0,.76,s*.68,.383,.236,.054)
    b(warning,0,.79,s*.709,.327,.067,.047)
    yard.sign(4,0,.695,s*.718,.339,s<0?PI:0)
  }
  b(pale,0,1.08,0,1.67,.106,1.423)
  b(frost,0,1.163,0,1.696,.102,1.462)
}

function mast(yard:Yard,h:number){
  const b=yard.box.bind(yard),l=yard.beam.bind(yard),g=yard.lamp.bind(yard)
  yard.contact(0,0,4.3,4.3)
  const levels=Math.floor(h/1.74)
  for(let i=0;i<levels;i++){
    const a=h*i/levels, e=h*(i+1)/levels
    const r=1.04-.53*i/levels,s=1.04-.53*(i+1)/levels
    for(let j=0;j<3;j++){
      const t=j*TAU/3, u=(j+1)*TAU/3
      l(i%6<3?steel:orange,p(t,r,a),p(t,s,e),.129)
      l(steel,p(t,r,a),p(u,r,a),.074)
      l(iron,p(t,r,a),p(u,s,e),.071)
      if(i===0)b(pale,...p(t,r,.34),.52,.7,.53)
    }
    if(i===levels-3){
      b(iron,0,a,0,2.81,.165,2.81)
      b(frost,0,a+.106,0,2.87,.062,2.87)
      for(const sign of [-1,1]){
        b(steel,sign*1.163,a+1.209,0,.135,2.42,.154)
        b(pale,sign*1.23,a+1.609,0,.35,1.45,.739)
      }
    }
  }
  b(iron,0,h,0,3.46,.18,.33)
  for(let i=-4;i<=4;i++)b(pale,i*.356,h+.073,0,.067,.11,1.114-i*.091)
  b(steel,0,h+.71,0,.133,1.42,.132)
  g(0xff2813,0,h+1.49,0,.177,.245,.177,0,2)
}

// Repeated access panels become a continuous wrapping relief on the lower
// shaft. Larger braces, switchbacks and cantilevered modules are geometry.
function panelStrip(rand:()=>number){
  const map=paint(1024,1024,c=>{
    c.fillStyle='#0e1922'
    c.fillRect(0,0,1024,1024)
    for(let j=0;j<8;j++)for(let n=0;n<8;n++){
      const x=n*128,y=j*128
      c.fillStyle=pick(['#445362','#3d4e5a','#2b3e4b','#34444e'],rand)
      c.fillRect(x+2,y+2,123,121)
      c.fillStyle='#67737b';c.fillRect(x+2,y+3,123,3)
      for(let k=0;k<12;k++){
        c.fillStyle=pick(['#162834','#223440','#2f3f49','#586570','#607484'],rand)
        const l=x+6+rand()*45,h=y+7+rand()*93
        c.fillRect(l,h,18+rand()*49,2+rand()*16)
      }
      if(rand()<.6){
        c.fillStyle='#101c27'
        c.fillRect(x+49,y+30,69,78)
        for(let k=0;k<12;k++){
          c.fillStyle=k%3===0?'#67747c':'#364a58'
          c.fillRect(x+52,y+32+k*6,63,3)
        }
      }
      if(rand()<.31){
        c.fillStyle='#0f1d25'
        c.fillRect(x+7,y+95,98,7)
        c.fillStyle=rand()<.65?'#b6e2ff':'#f8b275'
        for(let i=0;i<6;i++)if(rand()>.3)c.fillRect(x+9+i*16,y+96,11,4)
      }
    }
    for(let i=0;i<9;i++){
      const x=rand()*1024
      c.fillStyle='#1e272c';c.fillRect(x,0,7,1024)
      c.fillStyle=rand()>.85?'#a05a37':'#5e6d75';c.fillRect(x+1,0,3.7,1024)
    }
    wear(c,rand,12000)
  })
  map.wrapT=RepeatWrapping
  map.repeat.set(17,5)
  return map
}

// Soft strata rotating at different speeds inside the pit; the alpha envelope
// falls to zero before the wall so it never stamps a hard circular edge.
function vapor(rand:()=>number){
  return paint(384,384,c=>{
    const grid=Float32Array.from({length:65536},()=>rand())
    const v=(x:number,y:number)=>grid[((x&255)<<8)+(y&255)]
    const f=(x:number,y:number)=>{
      const a=Math.floor(x),b=Math.floor(y)
      const s=x-a,t=y-b, u=s*s*(3-2*s),w=t*t*(3-2*t)
      return ((1-u)*v(a,b)+u*v(a+1,b))*(1-w)+((1-u)*v(a,b+1)+u*v(a+1,b+1))*w
    }
    const img=c.createImageData(384,384)
    for(let y=0;y<384;y++)for(let x=0;x<384;x++){
      const dist=Math.hypot(x-192,y-192)/192
      if(dist>=1)continue
      let a=0
      for(let j=1;j<64;j*=2)a+=f(4+x*j/85,5+y*j/85)/j**.79
      const i=(x+y*384)*4
      img.data[i]=img.data[i+1]=img.data[i+2]=255
      img.data[i+3]=Math.max(0,a-.63)*225*Math.min(1,4.3*(1-dist))
    }
    c.putImageData(img,0,0)
  })
}

function gantry(yard:Yard,h:number){
  const b=yard.box.bind(yard),g=yard.lamp.bind(yard),l=yard.beam.bind(yard)
  yard.contact(0,0,18,16)
  b(steel,0,.82,0,10.6,1.85,10)
  b(frost,0,1.85,0,10.8,.28,10.2)
  for(const i of [-1,1])for(const j of [-1,1]){
    b(iron,3.6*i,h/2,3.6*j,.92,h,.91)
    b(steel,3.55*i,h/2,3.96*j,.65,h,.53)
    b(orange,3.6*i,h*.82,3.6*j,1.13,1.15,1.14)
  }
  for(let n=0;n<5;n++){
    const y=h*n/5,top=h*(n+1)/5
    for(const s of [-1,1]){
      l(steel,[3.6*s,y,-3.6],[3.6*s,top,3.6],.43)
      l(steel,[3.6*s,y,3.6],[3.6*s,top,-3.6],.43)
      l(pale,[-3.6*s,y,3.6*s],[3.6*s,top,3.6*s],.43)
      b(iron,0,top,3.6*s,8,.67,.61)
      b(steel,3.6*s,top,0,.57,.63,7.3)
    }
    b(iron,0,top-1.12,0,4.66,2.11,4.5)
    g(amber,0,top-1,-2.31,3.15,.17,.24)
  }
  b(steel,0,h,0,9.3,1.9,13)
  b(frost,0,h+1.03,0,9.4,.38,13.1)
  for(const s of [-1,1]){
    b(iron,2.8*s,h+.21,-6.1,2.4,2.47,6.87)
    b(frost,2.8*s,h+1.51,-6.1,2.47,.26,6.99)
    b(orange,2.8*s,h+1.56,-8.1,2.52,.29,.81)
    l(steel,[3.49*s,h-6.2,-3.6],[3.49*s,h-.83,-9.1],.445)
    b(iron,3.5*s,h+2.65,-8.96,.19,2.3,.2)
    g(0xff371d,3.5*s,h+3.85,-8.96,.364,.374,.39,0,2)
    g(0xffc181,2.83*s,h-.33,-9.56,1.62,.31,.16,0,1)
  }
}

function buildWell(yard:Yard,rand:()=>number){
  const {x,z,r}=shaft
  const b=yard.box.bind(yard),g=yard.lamp.bind(yard),l=yard.beam.bind(yard)
  yard.origin(x,0,z)
  const taper=.061
  const shell=new CylinderGeometry(r,r-196*taper,196,160,14,true)
  const attr=shell.getAttribute('position'),colors:number[]=[]
  for(let i=0;i<attr.count;i++){
    const t=1-(98-attr.getY(i))/196
    const value=.032+1.37*t**2
    colors.push(value*.93,value*.959,value)
  }
  shell.setAttribute('color',new Float32BufferAttribute(colors,3))
  const lining=new MeshStandardMaterial({map:panelStrip(rand),side:BackSide,vertexColors:true,roughness:.72})
  // The blue vertex channel already stores a continuous falloff with depth.
  // Fade sky fog down the cylinder, matching the unlit end cap at its base.
  lining.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader.replace('#include <fog_fragment>',`
      vec3 interior = gl_FragColor.rgb;
      #include <fog_fragment>
      gl_FragColor.rgb = mix(interior,gl_FragColor.rgb,smoothstep(.032,1.2,vColor.b));
    `)
  }
  const skin=new Mesh(shell,lining)
  skin.position.set(x,-98,z);yard.root.add(skin)
  // Below the lip there is no sky-lit distance haze. Let the drifting layers
  // supply the scattering so the bottom stays dark even on the long pull-out.
  const floor=new Mesh(new CircleGeometry(r-10,120),new MeshBasicMaterial({color:0x07111a,fog:false}))
  floor.position.set(x,-195,z); floor.rotation.x=-PI*.5; yard.root.add(floor)
  const smoke=vapor(rand)
  const layers=[-119,-69,-40,-15,-4].map((y,i)=>{
    const haze=new Mesh(new PlaneGeometry(186,186),new MeshBasicMaterial({
      color:i<3?0x4b6578:0x96aebc, map:smoke, fog:false, depthWrite:false,transparent:true, opacity:[.44,.45,.39,.31,.17][i]
    }))
    haze.position.set(x,y,z)
    haze.rotation.order='YXZ'
    haze.rotation.x=-PI/2
    haze.renderOrder=i+1
    yard.root.add(haze)
    return haze
  })

  const sectors=112
  for(let i=0;i<sectors;i++){
    const a=i*TAU/sectors, da=TAU/sectors
    const at=(y:number,reach:number)=>p(a,r+y*taper-reach,y)
    b(steel,...at(-.58,.46),5.79,1.16,3.41,a)
    b(i%6===0?orange:iron,...at(-.34,2.13),5.59,.66,.27,a)
    b(frost,...at(.097,.38),5.764,.195,3.1,a)
    if(i%2===0)b(pale,...at(.211,-1.11),.37,.13,1.23,a)
    if(i%4===0)g(0xff682c,...at(-.22,2.32),1.09,.12,.19,a)
    if(i%7===0){
      const h=-32-rand()*26
      b(iron,...at(h/2,2.13),2.47,-h,3.2,a,-.061)
      for(const s of [-1,1]){
        const angle=a+.009*s
        l(steel,p(angle,r-3.9,-1),p(angle,r-3.9+taper*h,h),.48)
        for(let k=1;k<8;k++){
          b(pale,...p(angle,r-4+taper*k*h/8,k*h/8),.71,.49,1.15,a)
        }
      }
    }
    for(let j=0;j<9;j++){
      const y=-3-j*(6+j*1.02)
      const length=2*(r+y*taper-1.5)*Math.tan(da/2)
      b(j<2?steel:iron,...at(y,1.13),length,.66,2.58,a)
      if(j<4) b(j<1?pale:steel,...at(y+.32,1.63),length,.22,1.74,a)
      if(rand()>.48){
        b(pick([night,iron,steel,iron],rand),...at(y-1.87,1.1),2+rand()*2.8,1.92+rand()*1.55,2.45+rand()*.91,a)
      }
      if(rand()>.59){
        const color=rand()<.19?0xff9948:j>4?0x5784a6:0x96d1ec
        g(color,...at(y,2.55),.54+rand()*1.31,.144,.17,a)
      }
    }
  }
  // The access gantries sit outside the playfield, clear of the approach.
  for(const [angle,h] of [[-.72,25],[.93,23],[1.84,34],[2.71,27],[-2.43,25],[-1.54,32]]){
    const [dx,,dz]=p(angle,r+6.4,0)
    yard.origin(x+dx,0,z+dz,angle)
    gantry(yard,h)
  }
  return (time:number)=>{
    for(let i=0;i<layers.length;i++)layers[i].rotation.y=1.94*i+time*(i%2===0?1:-1)*(.006+i*.003)
  }
}

function cables(yard:Yard,waypoints:[number,number][],tint:number,count=2){
  const c=yard.beam.bind(yard)
  for(let j=0;j<count;j++){
    const dx=j*.12
    for(let i=0;i<waypoints.length-1;i++){
      const a=waypoints[i],b=waypoints[i+1]
      c(j===0?tint:iron,[a[0]+dx,.023,a[1]],[b[0]+dx,.023,b[1]],.034,.034,true)
    }
  }
}

function assemble(yard:Yard){
  const barriers:Barrier[]=[]
  const rect=(x:number,z:number,w:number,d:number)=>barriers.push({x,z,w,d})
  const circle=(x:number,z:number,r:number)=>barriers.push({x,z,r})
  const b=yard.box.bind(yard),g=yard.lamp.bind(yard),l=yard.beam.bind(yard)
  let seed=3171
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
  const cx=19.4,cz=-31.5
  const dome=radome(rand)
  dome.position.set(cx,13.3,cz)
  yard.root.add(dome);yard.origin(cx,0,cz)
  platform(yard)
  circle(cx,cz,6.95)
  rect(cx+5.4,cz+2.4,2.41,3.2)
  for(const [x,z,w,color] of [[31,-22,11,orange],[34,-33,12,steel],[-35,-31,11,orange],[-46,-31,8,steel],[-34,-38,9,steel]]){
    yard.origin(x,0,z)
    hut(yard,w,color,rand)
    rect(x,z,w+.51,4.69)
    rect(x-w*.375,z+2.91,2.21,1.6)
  }
  for(const [x,z,h] of [[9,-37,14],[-28,-28,16],[-39,-23,12],[39,-18,18]]){
    yard.origin(x,0,z)
    mast(yard,h)
    circle(x,z,1.34)
  }
  let id=0
  for(const [x,z,yaw,trim] of [[-21,-16,.41,orange],[-29,-17,.12,pale],[23,-10,-.76,steel]]){
    yard.origin(x,0,z,yaw)
    carrier(yard,trim,id++)
    for(const k of [-2,0,2])circle(x+k*Math.sin(yaw),z+k*Math.cos(yaw),2.02)
  }
  for(const [x,z,color,stack] of [
    [-20,-8,orange,1],[-22,-8,steel,2],[-21,-6.39,pale,1],
    [-32,-23,pale,2],[-30.24,-23,steel,1],[21,-17,orange,2],[22.82,-17,pale,1],
    [20,-3,steel,1],[19,-1.43,pale,1],[20.87,-1.43,orange,2],[29,-15,steel,2],
    [30.8,-15,frost,1],[-35,-11,pale,1],[-37,-11,orange,1],
  ]){
    for(let j=0;j<stack;j++){
      yard.origin(x,j*1.204,z)
      container(yard,j===0?color:steel)
    }
    rect(x,z,1.74,1.48)
  }
  // Survey markers leave the central sightline over the drop clear.
  for(const a of [.13,.19,.35,.41,.47]){
    const [dx,,dz]=p(a,shaft.r+3,0)
    yard.origin(shaft.x+dx,0,shaft.z+dz,a)
    b(iron,0,.68,0,.092,1.36,.092)
    b(orange,0,1.23,0,.116,.37,.116)
    b(frost,0,1.28,0,.12,.102,.12)
    g(amber,0,1.45,0,.117,.12,.117,0,1)
    circle(shaft.x+dx,shaft.z+dz,.096)
  }
  // Local maintenance lighting and the insulated conduit rack.
  for(const [x,z,sign] of [[-17,-16,1],[16,-21,-1],[-36,-25,1],[25,-16,-1]]){
    yard.origin(x,0,z)
    b(iron,0,2.213,0,.115,4.46,.113)
    b(steel,0,.58,0,.24,1.2,.24)
    b(orange,0,.84,0,.26,.29,.26)
    b(pale,0,.11,0,.51,.22,.51)
    b(iron,sign*.51,4.41,0,1.16,.127,.13)
    l(steel,[0,3.8,0],[sign*.72,4.42,0],.062)
    b(steel,sign*1.09,4.39,0,.79,.22,.46)
    b(frost,sign*1.09,4.52,0,.81,.079,.479)
    g(0xffdfa7,sign*1.09,4.26,0,.7,.095,.374,0,1)
    circle(x,z,.2)
  }
  yard.origin(0,0,0)
  for(const side of [-1,1]){
    const x=21+side*.27
    const path:P[]=[[x,2.82,-27],[x,2.82,-23],[x,1.16,-21.34],[x,1.16,-20.5],[26,1.16,-20.5+side*.38]]
    for(let i=1;i<path.length;i++)l(side>0?steel:orange,path[i-1],path[i],.187,.187,true)
    for(let j=0;j<4;j++){
      b(iron,x,1.16,-24-j*.91,.374,2.32,.17)
      b(frost,x,2.32,-24-j*.91,.481,.08,.22)
    }
  }
  rect(21,-23.96,1.12,7.36);rect(23.32,-20.47,5.21,1.22)
  b(iron,23.33,1.14,-19.86,1.53,.429,.092)
  yard.sign(5,23.33,1.14,-19.795,1.45)
  cables(yard,[[-21,-8],[-18,-9],[-17,-11],[-17.4,-14],[-17,-16],[-18,-19],[-23,-23],[-28,-28]],iron)
  cables(yard,[[9,-37],[10,-34],[10.8,-31],[11.3,-28],[11,-25],[10.1,-21],[11,-17],[10,-13],[9,-9]],orange)
  cables(yard,[[16,-21],[18,-18],[19.2,-18],[21,-17],[25,-16],[27,-17],[27.6,-21]],iron)
  stencils(yard,rand)
  return barriers
}

function feather(flare:boolean){
  return paint(128,128,c=>{
    const g=c.createRadialGradient(64,64,0,64,64,64)
    g.addColorStop(0,'#ffffffff')
    g.addColorStop(flare?.11:.29,flare?'#ffffff92':'#ffffffe8')
    g.addColorStop(flare?.41:.7,flare?'#ffffff26':'#ffffff46')
    g.addColorStop(1,'#ffffff00')
    c.fillStyle=g;c.fillRect(0,0,128,128)
  })
}

export const buildBase:BuildBase=(scene)=>{
  const home=new Group(),pit=new Group()
  home.name='station-03'; pit.name='engine-well'
  scene.add(home,pit)
  const markers:number[][]=[[],[]]
  const outpost=new Yard(home,markers),well=new Yard(pit,markers)
  const barriers=assemble(outpost)
  let seed=6631131
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
  const currents=buildWell(well,rand)
  const lamp=new MeshBasicMaterial({toneMapped:false})
  const beacon=new MeshBasicMaterial({toneMapped:false})
  const contact=new MeshBasicMaterial({map:feather(false),depthWrite:false,transparent:true,opacity:.56,polygonOffset:true,polygonOffsetFactor:-2})
  const trim=paint(256,256,c=>{
    c.fillStyle='#f5f7f8'
    c.fillRect(0,0,256,256)
    wear(c,rand,4600)
    const a=c.createLinearGradient(0,0,0,256)
    a.addColorStop(0,'#293a4426');a.addColorStop(.09,'#293a4400')
    a.addColorStop(.85,'#293a4400');a.addColorStop(1,'#293a443d')
    c.fillStyle=a;c.fillRect(0,0,256,256)
  })
  const paintwork=new MeshStandardMaterial({map:trim,metalness:.16,roughness:.68})
  const tube=new CylinderGeometry(1,1,1,10),box=new BoxGeometry(),plane=new PlaneGeometry()
  const materials={structure:paintwork,pipe:paintwork,lamp,beacon,contact}
  for(const yard of [outpost,well]){
    for(const k of Object.keys(yard.frames) as Kind[]){
      const batch=yard.frames[k]
      if(!batch.length)continue
      const mesh=new InstancedMesh(k==='pipe'?tube:k==='contact'?plane:box,materials[k],batch.length)
      const ink=new Color()
      for(let i=0;i<batch.length;i++){
        mesh.setMatrixAt(i,batch[i].world)
        mesh.setColorAt(i,ink.setHex(batch[i].color))
      }
      mesh.castShadow=yard===outpost&&(k==='structure'||k==='pipe')
      mesh.receiveShadow=k==='structure'||k==='pipe'
      mesh.name=yard.root.name+' · '+k
      yard.root.add(mesh)
      batch.length=0
    }
  }
  const flare=feather(true)
  const pulses=markers.map((m,i)=>{
    const geom=new BufferGeometry()
    geom.setAttribute('position',new Float32BufferAttribute(m,3))
    const mat=new PointsMaterial({map:flare,size:i?2.68:1.71,blending:AdditiveBlending,depthWrite:false,
      transparent:true,toneMapped:false,color:i?0xff3813:0xffaa48,opacity:i?.86:.52})
    const halo=new Points(geom,mat)
    halo.renderOrder=7
    home.add(halo)
    return mat
  })
  return {
    barriers,
    update(time){
      currents(time)
      const flash=Math.max(0,Math.cos(time*3.25))**5
      beacon.color.setScalar(.29+.71*flash)
      pulses[1].opacity=.15+.84*flash
    }
  }
}
