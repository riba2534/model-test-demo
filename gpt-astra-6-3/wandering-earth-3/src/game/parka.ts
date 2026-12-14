/** Antarctic expedition crew. All surfaces are sewn in metres in a single bind
 * pose. Each performance uses one skinned draw and the same printed-cloth atlas. */
import {
  Bone, BufferGeometry, CanvasTexture, Color, DoubleSide, Float32BufferAttribute, Group,
  MeshStandardMaterial, Skeleton, SkinnedMesh, SRGBColorSpace, Uint16BufferAttribute,
  Vector3
} from 'three'
import type { CreateBody, Costume } from './world.ts'

const { PI,cos,sin,abs,sqrt,pow,min,max,acos,atan2,exp }=Math
const TAU=2*PI
const sat=(x:number)=>min(1,max(0,x))
const lerp=(a:number,b:number,k:number)=>a+(b-a)*k
const polar=(x:number,n:number)=>Math.sign(x)*pow(abs(x),n)
const gauss=(x:number)=>exp(-x*x)

function randomStream(seed:number){
  return ()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296)
}
let textile:MeshStandardMaterial
function printFabric(){
  if(textile)return textile
  const canvas=document.createElement('canvas')
  canvas.width=canvas.height=1024
  const c=canvas.getContext('2d')!
  const rand=randomStream(56009)
  c.fillStyle='#ffffff'; c.fillRect(0,0,1024,1024)

  // Polar graticule, continents and two branches, drawn at print resolution.
  function insignia(x:number,y:number,size:number,ink:string){
    c.save()
    c.translate(x,y); c.scale(size/200,size/200)
    c.strokeStyle=c.fillStyle=ink
    c.lineWidth=2.5
    for(let i=1;i<=4;i++){
      c.beginPath(); c.arc(0,-6,16*i,0,TAU); c.stroke()
    }
    for(let i=0;i<6;i++){
      const a=i*PI/6
      c.beginPath(); c.moveTo(64*cos(a),-6+64*sin(a)); c.lineTo(-64*cos(a),-6-64*sin(a)); c.stroke()
    }
    for(const points of [
      [-52,-14,-46,-40,-27,-43,-19,-32,-5,-34,4,-26,-6,-14,-14,-9,-34,-17,-29,-5,-44,5],
      [-42,11,-29,7,-21,16,-16,30,-25,36,-39,30,-41,21],
      [5,-39,27,-48,45,-32,51,-15,41,-4,31,-16,25,-5,7,-10,-3,-16],
      [5,8,18,2,31,5,33,12,44,19,31,23,28,36,17,42,14,23,6,20],
      [-6,-5,-17,-2,-14,10,-6,12,1,8,4,1]
    ]){
      c.beginPath();for(let i=0;i<points.length;i+=2)c.lineTo(points[i],points[i+1]);c.closePath();c.fill()
    }
    for(const s of [-1,1]){
      c.save(); c.scale(s,1)
      c.lineWidth=3;c.beginPath();c.moveTo(-24,92);c.bezierCurveTo(30,60,106,61,83,-49);c.stroke()
      for(let i=0;i<8;i++){
        const a=i*.282-.035
        const x=83*sin(a)+3,y=74*cos(a)-5
        c.save();c.translate(x,y);c.rotate(-a)
        for(const side of [-1,1]){
          c.beginPath();c.moveTo(0,0);c.quadraticCurveTo(15,side*12,34,side*14)
          c.quadraticCurveTo(16,side*2,0,0);c.fill()
        }
        c.restore()
      }
      c.restore()
    }
    c.restore()
  }
  const text=(t:string,x:number,y:number,size:number,ink:string)=>{
    c.font='bold '+size+'px Arial,sans-serif';c.textAlign='center';c.fillStyle=ink;c.fillText(t,x,y)
  }
  const navy='#415363', ink='#e2e6df'
  c.fillStyle=navy;c.fillRect(0,0,624,704)
  c.strokeStyle='#637180'; c.lineWidth=1.4;c.setLineDash([3,2])
  for(const y of [116,121,529,534]){
    c.beginPath();c.moveTo(0,y-12);c.quadraticCurveTo(312,y+19,624,y-12);c.stroke()
  }
  c.setLineDash([])
  insignia(312,259,232,ink)
  text('UNITED EARTH',312,411,44,ink)
  text('GOVERNMENT',312,450,32,ink)
  for(const s of [-1,1]){c.fillStyle=ink;c.fillRect(312+s*127-15,438,30,3)}
  c.fillStyle='#1a2732';c.fillRect(632,0,392,365)
  insignia(826,182,342,'#dee6e3')
  c.fillStyle='#1d2a35';c.fillRect(634,372,384,114)
  text('UEG  /  联合政府',826,430,41,'#d9ded9')
  c.fillStyle='#9faeb2'; c.fillRect(663,449,328,5)
  c.fillStyle='#c9d0cd'; c.fillRect(647,501,226,335)
  c.fillStyle='#2a404b'; c.fillRect(647,501,226,48)
  text('UEG   •   03',760,538,31,'#ffffff')
  insignia(760,632,155,'#547682')
  text('ANTARCTICA',760,733,27,navy)
  for(let i=0;i<52;i++){
    c.fillStyle=navy;c.fillRect(668+i*3.5,757,1+rand()*2,37)
  }
  // Fine dye mottling plus warp and weft in the neutral cloth swatch.
  const data=c.getImageData(0,0,1024,1024)
  for(let y=0;y<920;y++)for(let x=0;x<1024;x++){
    const i=4*(y*1024+x)
    const grit=1+(rand()-.56)*.32+.045*sin(.9*x+1.9*y)
    for(let j=0;j<3;j++)data.data[i+j]*=grit
  }
  c.putImageData(data,0,0)
  const tex=new CanvasTexture(canvas)
  tex.colorSpace=SRGBColorSpace
  tex.anisotropy=4
  textile=new MeshStandardMaterial({map:tex,roughness:.77,metalness:.03,vertexColors:true,side:DoubleSide})
  // A broad snowy sky reflected in the fabric, including the grazing-angle sheen
  // of the nylon shell. Keep the blue fill subtle on skin and warm fur.
  textile.onBeforeCompile=shader=>{
    shader.vertexShader='varying vec3 vTailoring;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      vTailoring=position;
    `)
    shader.fragmentShader='varying vec3 vTailoring;\n'+shader.fragmentShader
    shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
      float nap=pow(1.-clamp(dot(normalize(vViewPosition),normal),0.,1.),2.7);
      float shell=smoothstep(-.01,.021,diffuseColor.b-diffuseColor.r);
      // Small gathered folds at the elbow, tuck and knee. Bind-space weave
      // stays on cloth while walking. Suppress detail beyond pixel coverage.
      vec3 p=vTailoring;
      float joint=exp(-64.*(p.y-1.03)*(p.y-1.03))+exp(-64.*(p.y-.49)*(p.y-.49));
      float coord=123.*p.y+2.3*sin(21.*p.z+7.*p.y)+1.7*sin(43.*p.x+9.*p.y);
      float fabric=shell*(1.-smoothstep(1.51,1.58,p.y));
      float fold=sin(coord)+.48*sin(1.73*coord);
      fold*=1.-smoothstep(1.05,3.1,fwidth(coord));
      float grain=fract(sin(dot(floor(370.*p),vec3(37.35,45.6,83.1)))*583.1)-.5;
      float detail=1.-smoothstep(.001,.009,length(fwidth(p)));
      outgoingLight+=vec3(.39,.59,.77)*(.009+.073*nap)*shell;
      outgoingLight*=1.+fabric*(fold*(.05+.14*joint)+.25*detail*grain);
      outgoingLight+=vec3(.048,.044,.04)*nap*(1.-shell);
      #include <opaque_fragment>
    `)
  }
  return textile
}

// A profile is a list of [height, lateral radius, fore-aft radius, centre Z, centre X].
type Row=[number,number,number,number?,number?]
type P=[number,number,number]
type Print=[number,number,number,number]
const back:Print=[6,6,612,692], cap:Print=[641,5,370,355], plate:Print=[640,379,370,104], id:Print=[650,504,220,328]
const graphite=0x323f48,nylon=0x415363,leather=0x28313a,trim=0x586877,silver=0x9daaaa
const paint=new Map<number,Color>()
function rgb(hex:number){
  if(!paint.has(hex))paint.set(hex,new Color(hex))
  return paint.get(hex)!
}

class Pattern {
  xyz:number[]=[]
  uv:number[]=[]
  colors:number[]=[]
  joints:number[]=[]
  weights:number[]=[]
  faces:number[]=[]
  seams:number[]=[]
  joint=0
  skin2=0
  blend=0
  pattern:Print|undefined
  constructor(readonly low:boolean,readonly hero:boolean,readonly rand:()=>number){}
  bind(b:number){this.joint=b;this.blend=0;this.pattern=undefined}
  pt(x:number,y:number,z:number,color:number,lum=1,u=.5,v=.5){
    const tint=rgb(color)
    this.xyz.push(x,y,z)
    this.colors.push(tint.r*lum,tint.g*lum,tint.b*lum)
    const p=this.pattern
    if(p)this.uv.push((p[0]+u*p[2])/1024,1-(p[1]+(1-v)*p[3])/1024)
    else this.uv.push(.93,.03125)
    this.joints.push(this.joint,this.skin2,0,0)
    this.weights.push(1-this.blend,this.blend,0,0)
  }
  grid(cols:number,rows:number,f:(u:number,v:number,i:number,j:number)=>void,wrap=true){
    const base=this.xyz.length/3
    for(let j=0;j<=rows;j++){
      for(let i=0;i<=cols;i++){
        f(i/cols,j/rows,i,j)
        if(i<cols&&j<rows){
          const a=base+i+j*(cols+1),b=a+1,c=b+cols
          this.faces.push(a,b,c,b,c+1,c)
        }
      }
      if(wrap)this.seams.push(base+j*(cols+1),base+j*(cols+1)+cols)
    }
  }
  ell(col:number,x:number,y:number,z:number,rx:number,ry:number,rz:number,n=10,roll=0,tilt=0){
    const sides=this.low?6:n
    this.grid(sides,Math.max(4,sides>>1),(u,v)=>{
      const a=TAU*u,b=(v-.5)*PI
      const px=rx*cos(b)*sin(a),py=ry*sin(b),pz=rz*cos(b)*cos(a)
      const by=py*cos(tilt)-pz*sin(tilt)
      this.pt(x+px*cos(roll)-by*sin(roll),y+px*sin(roll)+by*cos(roll),z+py*sin(tilt)+pz*cos(tilt),col,.96+.04*sin(b))
    })
  }
  shell(col:number,profile:Row[],sides=16,shape=1,crease=0){
    this.grid(this.low?8:sides,profile.length-1,(u,v,i,j)=>{
      const [y,rx,rz,z=0,x=0]=profile[j]
      const a=u*TAU,c=polar(cos(a),shape),s=polar(sin(a),shape)
      const f=crease*(.03*cos(7*a+y*20)+.025*sin(3*a+51*y))
      this.pt(x+s*rx*(1+f),y+crease*.006*sin(3*a+11*y),z+c*rz*(1+f),col,1+f*2+.035*sin(5*a),u,v)
    })
  }
  // Narrow strips on a spine, useful for piping, boot laces and facial detail.
  cord(col:number,path:P[],radius:number,sides=5){
    const n=path.length
    const t=new Vector3(),a=new Vector3(),b=new Vector3()
    this.grid(sides,n-1,(u,v,i,j)=>{
      if(i===0){
        t.fromArray(path[min(n-1,j+1)]).sub(b.fromArray(path[max(0,j-1)])).normalize()
        if(abs(t.z)<.9)a.set(0,0,1);else a.set(1,0,0)
        a.cross(t).normalize()
        b.crossVectors(t,a)
      }
      const p=path[j],px=radius*cos(TAU*u),py=radius*sin(TAU*u)
      this.pt(p[0]+a.x*px+b.x*py,p[1]+a.y*px+b.y*py,p[2]+a.z*px+b.z*py,col)
    })
  }
  panel(col:number,x:number,y:number,z:number,w:number,h:number,slope=0,curve=0,print?:Print){
    this.pattern=print
    this.grid(curve?6:1,1,(u,v)=>{
      const dx=(u-.5)*w
      this.pt(x+dx,y+(v-.5)*h,z+dx*slope-dx*dx*curve,col,1,u,v)
    },false)
    this.pattern=undefined
  }
  geometry(){
    const geom=new BufferGeometry()
    geom.setAttribute('position',new Float32BufferAttribute(this.xyz,3))
    geom.setAttribute('uv',new Float32BufferAttribute(this.uv,2))
    geom.setAttribute('color',new Float32BufferAttribute(this.colors,3))
    geom.setAttribute('skinIndex',new Uint16BufferAttribute(this.joints,4))
    geom.setAttribute('skinWeight',new Float32BufferAttribute(this.weights,4))
    geom.setIndex(this.faces)
    geom.computeVertexNormals()
    const normals=geom.getAttribute('normal')
    const n=new Vector3(),t=new Vector3()
    for(let i=0;i<this.seams.length;i+=2){
      const a=this.seams[i],b=this.seams[i+1]
      n.fromBufferAttribute(normals,a).add(t.fromBufferAttribute(normals,b)).normalize()
      normals.setXYZ(a,n.x,n.y,n.z);normals.setXYZ(b,n.x,n.y,n.z)
    }
    return geom
  }
}

// Compound sleeves and panels use an asymmetric cloth profile. The back print is
// on the actual vertices of the coat, so both the fabric and its ink bend together.
function tunic(g:Pattern,uniform:boolean,tone:number,torso:number,thighs:number[],hood:boolean){
  g.bind(torso)
  const rows:Row[]=[
    [.704,.19,.14,-.007],[.712,.22,.155,-.005],[.736,.222,.153,-.005],
    [.79,.212,.151,-.005],[.84,.208,.154,0],[.9,.199,.15,.004],[.96,.184,.139,.002],
    [1.015,.179,.135,.001],[1.05,.182,.14,.006],[1.072,.181,.143,.005],
    [1.1,.187,.153,.008],[1.153,.194,.159,.014],[1.188,.2,.162,.014],
    [1.225,.204,.16,.012],[1.28,.212,.153,.009],[1.32,.222,.144,.005],
    [1.35,.211,.135,.001],[1.374,.179,.118,0],[1.397,.099,.104,0],[1.41,.05,.086,0]
  ]
  const seg=g.low?16:g.hero?56:36
  const sub=g.low?1:3
  // Split the two half-patterns so the UV islands don't cross the side seams.
  for(const side of [1,-1]){
    const printed=side<0&&uniform
    g.pattern=printed?back:undefined
    g.grid(seg/2,sub*(rows.length-1),(u,v,i,j)=>{
      const r=min(rows.length-2,Math.floor(j/sub)),k=j/sub-r
      const a=side>0?(u-.5)*PI:(u+.5)*PI
      const X=polar(sin(a),.86),Z=polar(cos(a),.91)
      const y=lerp(rows[r][0],rows[r+1][0],k),z=lerp(rows[r][3]!,rows[r+1][3]!,k)
      const rx=lerp(rows[r][1],rows[r+1][1],k),rz=lerp(rows[r][2],rows[r+1][2],k)
      const gusset=abs(X)
      const drape=.008*sin(3*a-23*y)+.005*cos(9*a+20*y)+.003*cos(a*13-17*y)
      const foldY=(y+drape-.66)*8
      const fill=.5+.5*cos(TAU*foldY)
      const welt=gauss(22*(fill-1))
      const lump=.0028*(1-fill)-.0022*welt+(.0025+.003*gusset)*sin(8*a+1.65*sin(34*y))+
        .0028*sin(5*a+19*y)*gusset+.006*gauss((y-.964)/.114)*sin(80*y-3*a)
      const px=X*(rx+lump),py=y+drape*.54,pz=z+Z*(rz+lump)
      // Soft contact shadow below the hood, sleeve channels and seam gathers.
      const lum=(1-.47*gauss((y-1.325)/.071)-.32*pow(gusset,6))*
        (.94-.15*fill-.19*welt+.04*sin(7*a+23*y))*(.84+.16*sat((y-.703)*35))
      g.skin2=thighs[px>0?1:0]
      g.blend=.87*sat((.91-y)/.21)*sat(.4+abs(px)*13)
      g.pt(px,py,pz,printed?0xffffff:tone,lum,sat(.5-px/.499),sat((py-.692)/.716))
    },false)
  }
  g.bind(torso)
  // Inner storm collar, zipper tape and the outer closure.
  g.shell(0x25333e,[[1.29,.132,.124,.036],[1.388,.118,.112,.03],[1.415,.108,.103,.027],[1.422,.091,.084,.023]],24,.87,.7)
  g.shell(0x323e46,[[1.401,.11,.108,.026],[1.414,.114,.111,.026],[1.421,.103,.101,.025],
    [1.43,.092,.093,.018],[1.425,.056,.072,.017]],24,.91,.44)
  if(!g.low){
    for(const offset of [-.026,.015,.021]){
      const path:P[]=rows.slice(5,16).map(([y,,rz,z])=>[offset,y,(z??0)+rz+.006])
      g.cord(offset===.021?trim:0x131e28,path,.003)
    }
    for(const s of [-1,1]){
      g.cord(trim,[[.138*s,1.283,.136],[.154*s,1.173,.114],[.133*s,1.031,.11],[.157*s,.89,.11]],.0022)
      g.cord(0x101b25,[[.156*s,1.02,.099],[.094*s,.865,.142]],.009)
      g.cord(0x3f5060,[[.152*s,1.02,.108],[.09*s,.865,.151]],.004)
      g.ell(silver,.15*s,1.008,.113,.005,.013,.003,6)
      for(const y of [1.083,1.088])
        g.cord(0x16222b,[[.076*s,y,.151],[.149*s,y+.01,.115]],.003)
      g.cord(0x141f26,[[.168*s,1.318,-.095],[.176*s,1.192,-.076],[.162*s,1,-.076],[.184*s,.817,-.083]],.0036)
      g.cord(0x465969,[[.17*s,1.312,-.099],[.178*s,1.195,-.08],[.164*s,1,-.08],[.186*s,.817,-.087]],.0016)
    }
    for(const r of [5,8,11,14]){
      const [y,,rz,z]=rows[r]
      g.ell(0x5b6870,-.008,y,(z??0)+rz+.006,.005,.005,.003,6)
    }
    g.cord(0x596568,[[.017,1.348,.153],[.022,1.303,.17]],.0043)
    g.cord(0x141e28,[[.02,1.341,.157],[.019,1.301,.174]],.0025)
    g.panel(0xffffff,.096,1.232,.169,.109,.03,-.38,2.4,plate)
    if(!uniform||hood){
      for(const s of [-1,1])g.cord(0x282c30,[[.076*s,1.407,.084],[.09*s,1.373,.141],[.066*s,1.28,.168],[.005*s,1.144,.191]],.005)
      g.panel(0x343a3f,0,1.092,.185,.083,.119)
      g.panel(0xffffff,0,1.092,.187,.076,.107,0,0,id)
      g.ell(silver,0,1.15,.188,.009,.011,.003,8)
    }
  }else if(!uniform)g.panel(0xe7e9e4,0,1.136,.184,.074,.099,0,0,id)
}

// Two types of fur ruff. A shaped knit core fills the interior. Each clump is a
// tapered, swept blade with root occlusion and frosted tips, lit from both sides.
function ruff(g:Pattern,hood:boolean,blonde:boolean){
  const base=blonde?0xc6a47f:0x88725f
  const palette=blonde?[0xa38063,0x906e54,0xb99a7c,0xb39379,0x81624b,0xd2ba9a]:
    [0x786052,0x604e40,0x886b5d,0x635349,0x42352f,0xae947c]
  if(hood){
    g.ell(0x1d2730,0,1.527,-.058,.161,.196,.125,16)
    g.ell(0x304050,0,1.374,-.057,.194,.085,.104,14)
  }else{
    g.ell(0x304251,0,1.338,-.124,.17,.075,.046,18)
    g.shell(0x344452,[[1.289,.131,.092,-.037],[1.35,.183,.152,-.006],[1.399,.182,.152,0]],18)
  }
  // In polar coordinates a raised hood is vertical while the loose ruff is horizontal.
  function fiber(a:number,b:number,len:number):P{
    const arc=hood?(a-.5)*5.01:(a-.5)*4.91
    const s=sin(arc),c=cos(arc)
    const span=.54+.46*sat(min(a,1-a)*19)
    const r=(hood?.048:.069)*span+len
    if(hood)return [(.141+r*cos(b))*s,1.519+(.169+r*cos(b))*c,.056+.024*c+r*sin(b)]
    return [(.176+r*cos(b))*s,1.397+.012*c+.006*cos(3*arc)+r*sin(b),-.005-(.154+r*cos(b))*c]
  }
  g.grid(g.low?18:44,g.low?6:12,(u,v)=>{
    const b=v*TAU
    const p=fiber(u,b,g.rand()*.008)
    g.pt(...p,base,(.67+.22*cos(b)+.125*sin(b))*(.9+g.rand()*.2))
  },false)
  const clumps=g.low?152:g.hero?6200:1880
  for(let i=0;i<clumps;i++){
    const u=g.rand(),v=(g.rand()-.435)*4.7
    const length=(.011+g.rand()*.028)*(g.low?1.05:1),w=g.low?.008:.0009+g.rand()*.0025
    const tint=palette[Math.floor(g.rand()*palette.length)]
    const root=fiber(u,v,-.006)
    const tip=fiber(u+.015*(g.rand()-.41),v+.21*(g.rand()-.5),length)
    tip[0]+=.018*(g.rand()-.4)
    tip[1]-=.003+g.rand()*.011
    tip[2]+=.018*(g.rand()-.5)
    const mid:P=[lerp(root[0],tip[0],.56),lerp(root[1],tip[1],.56)+.005,lerp(root[2],tip[2],.56)]
    const k=g.xyz.length/3
    const axis=g.rand()*TAU
    const dx=w*cos(axis),dy=w*sin(axis),dz=w*cos(v+axis)
    const lum=1.16+.16*sin(v)+.21*cos(v)
    g.pt(root[0]+dx,root[1]+dy,root[2]+dz,tint,.32*lum)
    g.pt(root[0]-dx,root[1]-dy,root[2]-dz,tint,.32*lum)
    g.pt(mid[0]+dx*.52,mid[1]+dy*.52,mid[2]+dz*.52,tint,.94*lum)
    g.pt(mid[0]-dx*.52,mid[1]-dy*.52,mid[2]-dz*.52,tint,.94*lum)
    g.pt(...tip,tint,(1.53+g.rand()*.63)*lum)
    g.faces.push(k,k+1,k+2,k+1,k+3,k+2,k+2,k+3,k+4)
  }
  // Stray ice crystals settle in the upper pile and catch the skylight.
  if(g.hero)for(let i=0;i<130;i++){
    const [x,y,z]=fiber(g.rand(),.41+g.rand()*1.12,.009+.012*g.rand())
    const k=g.xyz.length/3,r=.0006+.0015*g.rand(),ice=0xc3d5e5
    g.pt(x+r,y,z,ice);g.pt(x-r,y,z+r,ice);g.pt(x,y+r,z-r,ice)
    g.faces.push(k,k+1,k+2)
  }
}

// Face ring measurements, with a flattened cheek plane. Secondary features are
// evaluated on that same surface so the lashes and lids follow the skin at close range.
function portrait(g:Pattern,female:boolean,older:boolean,variant:number,blink:number){
  const skull=g.joint
  const skin=[0xd69b81,0xd8a18c,0xb77f62,0xebbc9f,0x8a5e47,0xc89476][variant%6]
  const hair=older?0x594d43:female?0x19191c:0x33261f
  const widths:Row[]=[
    [1.426,.005,.012,.068],[1.433,.029,.037,.049],[1.445,.045,.059,.035],
    [1.464,.058,.071,.026],[1.479,.063,.075,.022],[1.5,.068,.083,.014],
    [1.517,.072,.087,.011],[1.535,.073,.091,.008],[1.554,.074,.094,.006],
    [1.572,.073,.097,.005],[1.6,.072,.094,.004],[1.626,.064,.084,.001],[1.65,.044,.055,0],[1.66,.005,.011,0]
  ]
  const shape=(y:number)=>{
    let j=0
    while(j<widths.length-2&&y>widths[j+1][0])j++
    const a=widths[j],b=widths[j+1],k=sat((y-a[0])/(b[0]-a[0]))
    return [lerp(a[1],b[1],k)*(female?1:1.045),lerp(a[2],b[2],k),lerp(a[3]!,b[3]!,k)]
  }
  const relief=(x:number,y:number)=>{
    const l=abs(x)
    return .005*gauss((l-.036)/.021)*gauss((y-1.509)/.017)         // cheeks
      -.006*gauss((l-.03)/.021)*gauss((y-1.536)/.014)             // orbits
      +.0038*gauss((l-.027)/.025)*gauss((y-1.555)/.012)
      +.015*gauss(x/.009)*gauss((y-1.518)/.033)                 // bridge
      +.018*gauss(x/.012)*gauss((y-1.494)/.010)
      +.009*gauss((l-.012)/.007)*gauss((y-1.491)/.007)
      +.0045*gauss(x/.022)*gauss((y-1.465)/.013)
      +.0045*gauss(x/.019)*gauss((y-1.442)/.009)
      -.0028*gauss(x/.022)*gauss((y-1.454)/.005)
      -.0025*gauss((l-.019-abs(y-1.49)*.21)/.005)*gauss((y-1.479)/.021)
  }
  const surface=(x:number,y:number)=>{
    const [rx,rz,z]=shape(y)
    return z+rz*pow(max(0,1-(x/rx)**2),.352)+relief(x,y)
  }
  g.shell(skin,[[1.365,.059,.06,.015],[1.484,.051,.054,.013],[1.545,.056,.064,.01]],14)
  const faceDetail=g.low?12:g.hero?80:52
  g.grid(faceDetail,g.low?10:g.hero?66:46,(u,v)=>{
    const a=TAU*u,y=lerp(1.426,1.66,v)
    const [rx,rz,z]=shape(y)
    const x=rx*sin(a),front=cos(a)>0
    const f=front?surface(x,y):z+rz*cos(a)
    const socket=gauss((abs(x)-.03)/.023)*gauss((y-1.536)/.014)
    const nasalCrease=gauss((abs(x)-.013)/.005)*gauss((y-1.509)/.021)
    const smile=gauss((abs(x)-.017-(1.49-y)*.38)/.004)*gauss((y-1.474)/.02)
    const jaw=gauss(x/.021)*gauss((y-1.456)/.006)
    const lum=1-.27*socket-.33*gauss((y-1.486)/.005)*gauss(x/.021)-.27*gauss((y-1.568)/.013)
      -.19*nasalCrease-.135*smile-.125*jaw+.14*gauss(x/.01)*gauss((y-1.508)/.024)
    const blush=gauss((abs(x)-.044)/.022)*gauss((y-1.505)/.016)
    const shade=front?lum*(.82+.33*cos(a)):.74
    g.pt(x,y,f,skin,shade)
    const n=g.colors.length
    g.colors[n-2]*=1-.15*blush
    g.colors[n-1]*=1-.09*blush
  })
  // Hair cap with swept temples and a tucked nape.
  g.grid(g.low?12:36,g.low?5:14,(u,v)=>{
    const a=u*TAU,ca=cos(a)
    const hairline=1.485+.101*sat(1.22*ca+.12)+.019*ca+.006*sin(3*a)
    const y=lerp(hairline,1.662,v),[rx,rz,z]=shape(y)
    const halo=.006+.002*sin(a*29+y*81)
    g.pt((rx+halo)*sin(a),y,z+(rz+halo)*polar(ca,.81),hair,.87+.27*sin(a*18+y*33))
  })
  if(female&&!g.low)g.ell(hair,0,1.521,-.093,.057,.052,.047,18)
  for(const s of [-1,1]){
    g.ell(skin,s*.072,1.509,.005,.011,.031,.016,10,s*.08)
    if(g.low){
      g.ell(hair,.029*s,1.535,.094,.014,.003,.005,6)
      g.ell(0x914740,.003*s,1.466,.101,.016,.003,.004,6)
      continue
    }
    g.ell(0xaf7162,s*.079,1.512,.007,.006,.018,.012,10)
    g.ell(hair,.069*s,1.551,.042,.004,.022,.008,10,-.04*s)
    const line=(col:number,r:number,n:number,curve:(t:number)=>P)=>{
      const pts:P[]=[]
      for(let i=0;i<=n;i++){
        const [x,y,d]=curve(i/n)
        pts.push([x*s,y,surface(x,y)+d])
      }
      g.cord(col,pts,r,5)
    }
    const eye=(t:number,v:number):P=>{
      const x=lerp(.014,.045,t),width=sin(PI*t)
      const y=1.533+.002*t+width*lerp(-.0034,.0049,v)
      return [x,y,.0017+.0018*width]
    }
    g.bind(blink)
    g.grid(14,6,(u,v)=>{
      const [x,y,d]=eye(u,v)
      const r=Math.hypot(x-.029,y-1.534)
      g.pt(x*s,y,surface(x,y)+d,r<.003?0x100f10:r<.006?0x3e261c:0xe7cfc0,1)
    },false)
    const xx=.027*s
    g.ell(0xffffff,xx,1.536,surface(xx,1.536)+.004,.00095,.00095,.0007,6)
    line(0x5f4135,.00072,13,t=>eye(t,0))
    line(0x271927,.00115,15,t=>eye(t,1))
    line(0xb57865,.00063,12,t=>{const [x,y]=eye(t,1);return [x,y+.003,.001]})
    g.bind(skull)
    line(0xad6954,.00061,10,t=>[.018+t*.025,1.529-.003*sin(PI*t),.0004])
    for(let b=0;b<3;b++)line(hair,(female?.0015:.0019),13,t=>[
      .012+.04*t,1.549+.006*sin(PI*t*.87)-.001*t+b*.00115*(1-t),.0017-t*.001
    ])
    g.ell(0x65362e,.009*s,1.487,surface(.009,1.487),.0031,.00155,.0024,10,s*-.16)
    if(older){
      line(0xad7564,.00071,10,t=>[.017+.012*t,1.49-.026*t,.0004])
      line(0xb87e6e,.00066,10,t=>[.043+.017*t,1.533+.002*t,.00065])
    }
  }
  if(!g.low){
    g.grid(14,5,(u,v)=>{
      const x=lerp(-.021,.021,u),lip=sin(PI*u)
      const y=1.466+(v-.5)*lip*.008+.0016*gauss((abs(x)-.006)/.004)
      g.pt(x,y,surface(x,y)+.003*lip*sin(v*PI)+.001,female?0xa95d54:0xad705e,.9+.24*(1-v))
    },false)
    const lips:P[]=[]
    for(let i=0;i<15;i++){
      const t=i/14,x=lerp(-.021,.021,t),y=1.466+.00075*sin(PI*t*3)
      lips.push([x,y,surface(x,y)+.004*sin(PI*t)+.001])
    }
    g.cord(0x703c37,lips,.00095)
    if(older&&!female){
      for(const s of [-1,1]){
        const beard:P[]=[]
        for(let i=0;i<=10;i++){
          const x=s*(.001+.0022*i),y=1.476+.0019*sin(.45*i)-.003*i/10
          beard.push([x,y,surface(x,y)+.0011])
        }
        g.cord(0x806a59,beard,.0029)
      }
    }
  }
}

function headdress(g:Pattern,style:Costume){
  if(style==='officer'||style==='guard'){
    // Felt service hat. Its side brims roll up onto the band near the temples.
    g.shell(0x354754,[
      [1.565,.085,.103,0],[1.579,.092,.11,0],[1.602,.095,.113,-.002],
      [1.653,.092,.111,-.005],[1.665,.09,.108,-.005],[1.67,.079,.097,-.005],
      [1.671,.017,.022,-.005],[1.668,.0002,.0002,-.005]
    ],40,.91)
    g.shell(0x192935,[[1.568,.093,.112,0],[1.596,.096,.114,-.002],[1.599,.095,.112,-.002]],32,.9)
    const brim:P[]=[]
    g.grid(g.low?14:50,g.low?2:7,(u,v,i,j)=>{
      const a=u*TAU,x=sin(a),z=cos(a)
      const sweep=(style==='guard'?.28:1)*pow(abs(x),2.25)
      const rise=(.004+.048*sweep-.009*z)*v*v
      const p:P=[x*(.086+.033*v-.01*sweep*v*v),1.572+rise,z*(.105+v*(.042+.014*z))]
      g.pt(...p,j===(g.low?2:7)?0x4d6270:0x304353,.9+.15*v)
      if(j===7)brim.push(p)
    })
    if(!g.low){
      g.cord(0x3f4e58,brim,.0021)
      const braid:P[]=[]
      for(let i=0;i<=20;i++){
        const a=-1.35+i*.135
        braid.push([.098*sin(a),1.577+.008*(1-cos(a)),.119*cos(a)])
      }
      g.cord(0x384551,braid,.0032)
      for(const s of [-1,1])g.ell(silver,.095*s,1.585,.026,.004,.006,.006,8)
      const piping:P[]=[]
      for(let i=0;i<=40;i++){
        const a=TAU*i/40
        piping.push([.089*polar(sin(a),.91),1.666,.107*polar(cos(a),.91)-.005])
      }
      g.cord(0x52616a,piping,.001)
      for(let i=0;i<72;i++){
        const radius=sqrt(g.rand()),a=TAU*g.rand(),x=.089*radius*sin(a),z=.107*radius*cos(a)-.005
        const k=g.xyz.length/3,r=.0008+g.rand()*.0013
        g.pt(x-r,1.671,z+r,0xaab4b7);g.pt(x,1.673,z-r,0x9aa8b3);g.pt(x+r,1.67,z,0x9da7b1)
        g.faces.push(k,k+1,k+2)
      }
    }
    g.ell(0xd2cdb7,0,1.597,.114,.028,.027,.006,18)
    g.pattern=cap
    g.grid(g.low?8:28,2,(u,v)=>{
      const a=TAU*u,px=sin(a)*v,py=cos(a)*v
      g.pt(.025*px,1.597+.025*py,.121-.003*v*v,0xffffff,1,.5+.5*px,.5+.5*py)
    })
    g.pattern=undefined
  }else if(style!=='researcher'){
    const beanie=style==='ambassador'?0x383e45:0x273746
    g.shell(beanie,[[1.563,.085,.106,-.006],[1.584,.091,.112,-.003],[1.626,.087,.11,-.006],
      [1.67,.072,.084,-.024,-.005],[1.698,.04,.052,-.03,-.013],[1.713,.002,.002,-.045,-.019]],28,.93,.54)
    g.shell(0x3f4851,[[1.561,.083,.099,-.002],[1.564,.092,.115,-.005],[1.609,.096,.119,-.005],[1.617,.089,.11,-.004]],32,.9)
    if(!g.low){
      g.grid(104,3,(u,v,i)=>{
        const a=TAU*u,r=i%2?.002:0
        g.pt((.092+.005*v+r)*polar(sin(a),.89),1.565+.045*v-.011*sin(a)**2,(.116+.004*v+r)*polar(cos(a),.89)-.004,beanie,i%2?1:.7)
      })
    }
  }
}

function leg(g:Pattern,s:number,thigh:number,knee:number,ankle:number){
  const x=s*.102
  g.bind(thigh)
  g.shell(0x232e39,[
    [.474,.066,.077,.008,x],[.509,.072,.084,.003,x],[.577,.078,.08,-.009,x],
    [.61,.081,.093,.001,x],[.711,.09,.102,-.006,x],[.757,.082,.091,0,x],[.85,.065,.061,0,x]
  ],16,.85,1.22)
  if(!g.low){
    g.shell(graphite,[[.586,.025,.061,0,x+s*.068],[.598,.027,.063,0,x+s*.068],[.707,.026,.068,0,x+s*.07],[.709,.018,.06,0,x+s*.068]],10,.47)
    g.shell(trim,[[.68,.028,.063,0,x+s*.068],[.713,.029,.064,0,x+s*.068]],10,.37)
  }
  g.bind(knee)
  g.ell(0x222d37,x,.492,.009,.073,.077,.082,12)
  g.shell(0x26323e,[[.171,.062,.061,0,x],[.195,.073,.074,.002,x],[.243,.069,.073,0,x],
    [.34,.068,.078,-.011,x],[.397,.074,.079,-.007,x],[.426,.067,.071,-.009,x],
    [.451,.074,.075,0,x],[.503,.069,.079,.003,x]],16,.87,1.42)
  g.shell(leather,[[.066,.068,.063,-.004,x],[.112,.067,.077,0,x],[.191,.066,.07,-.003,x],
    [.224,.072,.078,0,x],[.236,.071,.073,0,x]],14,.76)
  if(!g.low){
    g.shell(0x40474d,[[.187,.07,.076,0,x],[.202,.071,.079,0,x]],16,.77)
    g.shell(0x30383e,[[.105,.069,.077,0,x],[.14,.071,.081,0,x]],16,.82)
    g.panel(0x475158,x,.466,.09,.079,.015)
    for(let i=0;i<4;i++){
      const y=.112+i*.023
      g.cord(0x414950,[[x-.031,y,.073],[x+.029,y+.019,.075]],.0023)
      g.cord(0x4e555a,[[x+.031,y,.073],[x-.029,y+.019,.075]],.0023)
    }
    g.panel(0x737b7f,x,.18,-.078,.038,.013)
  }
  g.bind(ankle)
  g.shell(0x14191f,[[.002,.001,.001,.058,x],[.004,.069,.134,.066,x],[.024,.073,.143,.067,x],
    [.047,.073,.144,.067,x],[.053,.065,.134,.067,x]],20,.55)
  g.shell(0x252d33,[[.041,.071,.142,.065,x],[.06,.07,.141,.065,x],[.086,.069,.132,.058,x],
    [.103,.065,.102,.034,x],[.134,.061,.059,.002,x],[.142,.002,.002,0,x]],16,.66)
  if(!g.low){
    g.shell(0x384047,[[.046,.072,.144,.066,x],[.054,.073,.145,.066,x]],18,.53)
    for(let i=0;i<7;i++){
      const z=-.04+i*.037
      g.ell(0x1d2327,x,.014,z,.075,.012,.013,7)
    }
  }
}

function sleeve(g:Pattern,s:number,upper:number,lower:number,hand:number,uniform:boolean,tone:number){
  const x=s*.244
  g.bind(upper)
  g.shell(tone,[
    [1.019,.066,.08,-.013,x],[1.045,.074,.087,-.012,x],[1.078,.077,.082,-.012,x],
    [1.102,.067,.076,-.008,x],[1.136,.072,.079,-.006,x],[1.17,.077,.084,-.005,.237*s],
    [1.239,.078,.089,.001,.228*s],[1.301,.084,.09,.004,.216*s],[1.339,.073,.082,.003,.207*s],
    [1.361,.054,.06,0,.2*s],[1.368,.021,.027,0,.196*s],[1.369,.002,.002,0,.196*s]
  ],20,.93,.85)
  g.ell(tone,x,1.047,-.012,.077,.076,.078,14)
  if(!g.low){
    g.cord(0x172430,[[.262*s,1.065,-.093],[.271*s,1.145,-.078],[.252*s,1.256,-.084],[.211*s,1.33,-.082]],.0027)
    g.cord(trim,[[.257*s,1.066,-.097],[.264*s,1.145,-.081],[.245*s,1.256,-.086],[.21*s,1.33,-.085]],.0016)
    g.shell(0x1a252e,[[1.157,.019,.046,0,.297*s],[1.259,.018,.049,0,.287*s]],14,.6)
    const shoulderPatch:Print=uniform?cap:plate
    g.pattern=shoulderPatch
    g.grid(6,2,(u,v)=>{
      const f=u-.5
      g.pt(s*(.318-.01*v-.008*f*f),1.184+.066*v,-s*f*.067,0xffffff,1,u,v)
    },false)
    g.pattern=undefined
    for(const y of [1.165,1.174]){
      g.shell(0x899799,[[y,.006,.037,0,.31*s],[y+.004,.006,.037,0,.31*s]],8,.58)
    }
  }
  g.bind(lower)
  const lx=.254*s
  g.shell(tone,[[.759,.053,.054,.054,lx],[.777,.065,.061,.051,lx],[.83,.064,.072,.038,lx],
    [.886,.067,.074,.027,lx],[.926,.071,.076,.012,x],[.976,.066,.072,0,x],
    [1.009,.07,.078,-.01,x],[1.044,.074,.081,-.012,x]],18,.88,1.1)
  g.shell(0x222b36,[[.75,.053,.059,.052,lx],[.762,.062,.068,.052,lx],[.789,.072,.073,.048,lx],[.799,.072,.078,.047,lx]],16,.92)
  if(!g.low){
    g.cord(trim,[[.277*s,.811,-.02],[.265*s,.898,-.047],[.256*s,1.012,-.087]],.0022)
    g.shell(0x556375,[[.769,.067,.072,.053,lx],[.778,.071,.074,.051,lx]],16,.93)
    g.ell(silver,.312*s,.77,.052,.004,.008,.008,8)
  }
  g.bind(hand)
  g.ell(leather,lx,.736,.065,.039,.069,.05,14,0,-.12)
  g.ell(leather,.23*s,.705,.103,.021,.04,.021,10,-.11*s,-.45)
  if(!g.low){
    g.shell(0x2b333e,[[.709,.032,.036,.068,lx],[.723,.042,.049,.067,lx],[.741,.041,.043,.065,lx]],12,.81)
    for(let i=0;i<4;i++){
      const z=.031+.022*i,l=.035-.004*abs(i-1.8)
      g.ell(0x202831,lx,.689,z,.018,l,.014,10,-s*.37)
      g.ell(0x1b2229,lx-.022*s,.67,z,.022,.015,.014,8,-s*.2)
    }
  }else g.ell(leather,.243*s,.685,.069,.034,.041,.046,8)
}

const hipHeight=.887, shank=.398, femur=.405
function rig(){
  const bones:Bone[]=[]
  function make(name:string,parent:number,x:number,y:number,z:number){
    const b=new Bone()
    b.name=name;b.position.set(x,y,z)
    if(parent>=0){
      b.position.sub(new Vector3().setFromMatrixPosition(bones[parent].matrixWorld))
      bones[parent].add(b)
    }
    b.updateMatrixWorld(true)
    return bones.push(b)-1
  }
  const hip=make('pelvis',-1,0,hipHeight,0)
  const spine=make('spine',hip,0,.942,0)
  const head=make('head',spine,0,1.434,.015)
  const blink=make('lids',head,0,1.534,.091)
  const limbs=[-1,1].map(s=>{
    const name=s<0?'right.':'left.'
    const upper=make(name+'shoulder',spine,.196*s,1.32,0)
    const elbow=make(name+'elbow',upper,.244*s,1.04,-.013)
    const wrist=make(name+'wrist',elbow,.254*s,.761,.054)
    const thigh=make(name+'thigh',hip,.102*s,hipHeight,0)
    const knee=make(name+'knee',thigh,.102*s,hipHeight-femur,0)
    const ankle=make(name+'ankle',knee,.102*s,hipHeight-femur-shank,0)
    return {s,upper,elbow,wrist,thigh,knee,ankle}
  })
  return {bones,hip,spine,head,limbs,blink}
}

const templates=new Map<string,BufferGeometry>()

export const createBody:CreateBody=(role,variant=0,background=false)=>{
  variant=Number.isFinite(variant)?Math.abs(Math.floor(variant)):0
  const character=rig()
  const {hip,spine,head,limbs,bones,blink}=character
  const root=new Group()
  root.name='UEG / '+role+' '+variant
  const uniform=role==='officer'||role==='guard'||(role==='delegate'&&variant%3===1)
  const hero=role==='officer'&&!background
  const female=role==='officer'||role==='researcher'||(role==='delegate'&&variant%3===2)
  const older=role==='ambassador'||(!female&&variant%3===1)
  const hood=role==='researcher'||(role==='delegate'&&variant%3===2)
  const color=uniform?nylon:[0x252d35,0x343c45,0x35424b,0x2c343a,0x3b4141,0x414a50][variant%6]
  const key=role+'-'+(variant%6)+'-'+background
  let shape=templates.get(key)
  if(!shape){
    const g=new Pattern(background,hero,randomStream(7327+97*(variant%6)))
    tunic(g,uniform,color,spine,limbs.map(l=>l.thigh),hood)
    for(const l of limbs){
      leg(g,l.s,l.thigh,l.knee,l.ankle)
      sleeve(g,l.s,l.upper,l.elbow,l.wrist,uniform,color)
    }
    g.bind(head)
    portrait(g,female,older,role==='officer'?0:variant,blink)
    headdress(g,hood?'researcher':role)
    g.bind(hood?head:spine)
    ruff(g,hood,uniform||role==='researcher')
    shape=g.geometry()
    templates.set(key,shape)
  }
  const mesh=new SkinnedMesh(shape,printFabric())
  mesh.name=role+' / insulated shell'
  mesh.castShadow=!background
  mesh.receiveShadow=true
  mesh.add(bones[hip])
  mesh.bind(new Skeleton(bones))
  // Include the complete moving envelope in the frustum test.
  mesh.geometry.computeBoundingSphere()
  mesh.boundingSphere=mesh.geometry.boundingSphere!.clone()
  mesh.boundingSphere.radius+=.37
  const scale=hero?1:(female?.976:1.042)+.024*sin(variant*4.415)
  mesh.scale.set(scale*(female?1:1.07),scale,scale*(female?1:1.056))
  root.add(mesh)
  const phase=variant*5.74+role.length*.67

  function pose(time:number,stride:number,speed:number,gesture:number,look:number){
    const gait=sat(speed),run=sat((gait-.56)/.44),walk=sat(gait/.56)
    const breath=sin(time*2.15+phase)
    const clock=(time+phase)%(3.54+.21*sin(phase))
    bones[blink].scale.y=1-.96*gauss((clock-.3)/.069)
    const wave=cos(stride), push=sin(stride)
    const move=walk*(.24+.135*run)
    const dip=.008*walk+(.029+.033*run)*walk*wave*wave
    bones[hip].position.set(.019*walk*push,hipHeight-dip+.0018*breath,0)
    bones[hip].rotation.set(0,walk*wave*.043,walk*push*.022)
    bones[spine].rotation.set(.018+gait*.109+.04*gesture+breath*.005,-wave*walk*.136-.096*gesture,-push*walk*.04)
    bones[head].rotation.set(-.014-.067*gait-.014*breath+.106*gesture,
      max(-1,min(1,look))*(hood?.43:.82)+.033*sin(.96*time+phase)+wave*.062*walk,-.016*sin(time*1.14+phase))
    for(const l of limbs){
      const s=l.s, action=s<0?sat(gesture):0
      // A planted heel travels at nearly constant speed relative to the ground.
      // During swing the calf tucks under the leg before the toe extends.
      const cycle=(stride/TAU+(s>0?.5:0))
      const stage=cycle-Math.floor(cycle),duty=.58-.2*run
      const swing=sat((stage-duty)/(1-duty))
      const land=sin(PI*swing)
      const footZ=move*(stage<=duty?1-2*stage/duty:-cos(PI*swing)-.25*run*sin(TAU*swing))
      const lift=walk*land*land*(.102+.165*run)*(.93+.32*cos(PI*swing))
      const drop=bones[hip].position.y-.084-lift
      const extension=min(femur+shank-.00006,Math.hypot(drop,footZ))
      const hipSwing=-atan2(footZ,drop)-acos(sat((femur*femur+extension*extension-shank*shank)/(2*extension*femur)))
      const kneeBend=acos(max(-1,min(1,(extension*extension-femur*femur-shank*shank)/(2*femur*shank))))
      bones[l.thigh].rotation.set(hipSwing,0,-push*walk*.025)
      bones[l.knee].rotation.x=kneeBend
      bones[l.ankle].rotation.set(-hipSwing-kneeBend+land*land*walk*(.21+.52*run)*(.68+.88*cos(PI*swing)),s*.058,0)
      const shoulder=-s*walk*wave*(.294+.24*run)
      bones[l.upper].rotation.set(lerp(.056+shoulder+.15*run,-.89,action),
        -s*(.028+action*.19),s*(.046+.066*run+.03*action+.02*sin(time+phase)))
      bones[l.elbow].rotation.set(lerp(-.18-.14*walk-.55*run,-.72,action),-s*.046,-s*(.05+.3*action))
      bones[l.wrist].rotation.x=.041*cos(time+phase)+.12*action
    }
  }
  pose(0,0,0,0,0)
  return {root,pose}
}
